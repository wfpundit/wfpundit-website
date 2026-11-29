const VIDEO_KEY=/^wf-video-[a-f0-9-]{36}\.(?:mp4|webm|mov)$/i;
function responseError(status,message){return new Response(message,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});}
export async function onRequestGet({request,env,params}){
 const bucket=env.WF_MEDIA_BUCKET;if(!bucket)return responseError(503,"Media storage is not configured.");
 const key=String(params.key||"");if(!VIDEO_KEY.test(key))return responseError(404,"Video not found.");
 try{
  const range=request.headers.get("Range");let object,headers;
  if(range){
   const match=range.match(/^bytes=(\d*)-(\d*)$/);if(!match)return responseError(416,"Invalid range.");
   const head=await bucket.head(key);if(!head)return responseError(404,"Video not found.");
   const start=match[1]?Number(match[1]):0,end=match[2]?Math.min(Number(match[2]),head.size-1):head.size-1;
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||start>=head.size)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+head.size}});
   object=await bucket.get(key,{range:{offset:start,length:end-start+1}});if(!object)return responseError(404,"Video not found.");
   headers=new Headers({"Content-Type":object.httpMetadata?.contentType||"video/mp4","Content-Length":String(end-start+1),"Content-Range":"bytes "+start+"-"+end+"/"+head.size,"Accept-Ranges":"bytes","Cache-Control":"public, max-age=31536000, immutable"});
   return new Response(request.method==="HEAD"?null:object.body,{status:206,headers});
  }
  object=await bucket.get(key);if(!object)return responseError(404,"Video not found.");
  headers=new Headers({"Content-Type":object.httpMetadata?.contentType||"video/mp4","Content-Length":String(object.size),"Accept-Ranges":"bytes","Cache-Control":"public, max-age=31536000, immutable"});
  return new Response(request.method==="HEAD"?null:object.body,{headers});
 }catch(error){console.error("WF Pundit media delivery failed:",error);return responseError(500,"Unable to load video.");}
}
export async function onRequestHead(context){return onRequestGet(context);}
