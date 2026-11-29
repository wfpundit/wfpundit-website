import { adminAuthorised } from "./_auth.js";

function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}

export async function onRequestPost({request,env}){
 if(!(await adminAuthorised(request,env)))return json({success:false,error:"Unauthorised"},401);
 const bucket=env.WF_MEDIA_BUCKET;
 if(!bucket)return json({success:false,error:"Direct video storage is not connected yet. Add the WF_MEDIA_BUCKET R2 binding to your Cloudflare Pages project."},503);
 try{
  const form=await request.formData(),file=form.get("video");
  if(!file||typeof file.stream!=="function")return json({success:false,error:"Choose a video file first."},400);
  const types={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
  const ext=types[file.type];if(!ext)return json({success:false,error:"Only MP4, WebM and MOV videos are supported."},400);
  if(file.size<1||file.size>100*1024*1024)return json({success:false,error:"Video files must be smaller than 100 MB."},413);
  const key="wf-video-"+crypto.randomUUID()+"."+ext;
  await bucket.put(key,file.stream(),{httpMetadata:{contentType:file.type,cacheControl:"public, max-age=31536000, immutable"},customMetadata:{originalName:String(file.name||"video").slice(0,180),uploadedAt:new Date().toISOString()}});
  return json({success:true,video_url:"https://www.wfpundit.uk/api/media/"+key,video_type:"upload"});
 }catch(error){console.error("WF Pundit video upload failed:",error);return json({success:false,error:"Video upload failed. Please try again."},500);}
}
