import { adminAuthorised } from "../_auth.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function publicObjectUrl(baseUrl, key) {
  return baseUrl + "/" + key.split("/").map(encodeURIComponent).join("/");
}

async function listCloudinaryVideos(env) {
  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return { items: [], warning: "Cloudinary video credentials are not configured." };
  }

  const endpoint = new URL("https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloudName) + "/resources/video/upload");
  endpoint.searchParams.set("prefix", "wf-pundit/videos");
  endpoint.searchParams.set("max_results", "100");

  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: "Basic " + btoa(apiKey + ":" + apiSecret) },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      console.error("WF Pundit Media Library Cloudinary request failed:", response.status);
      return { items: [], warning: "Cloudinary videos could not be listed. Check the Cloudinary API credentials and permissions." };
    }
    const data = await response.json();
    return {
      items: (Array.isArray(data.resources) ? data.resources : []).map(resource => ({
        type: "video",
        url: resource.secure_url,
        name: resource.filename || resource.public_id?.split("/").pop() || "WF Pundit video",
        size: Number(resource.bytes) || 0,
        uploadedAt: resource.created_at || null,
        source: "Cloudinary"
      })).filter(item => /^https:\/\//i.test(item.url || "")),
      warning: ""
    };
  } catch (error) {
    console.error("WF Pundit Media Library Cloudinary error:", error);
    return { items: [], warning: "Cloudinary videos are temporarily unavailable." };
  }
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised" }, 401);
  }

  const bucket = env.MEDIA_BUCKET;
  if (!bucket || typeof bucket.list !== "function") {
    return json({ success: false, error: "R2 photo storage is not configured. Check the MEDIA_BUCKET binding." }, 503);
  }

  try {
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor") || undefined;
    const page = await bucket.list({ prefix: "uploads/", limit: 100, cursor });
    const mediaBaseUrl = String(env.MEDIA_PUBLIC_BASE_URL || "https://media.wfpundit.uk").trim().replace(/\/+$/, "");
    if (!/^https:\/\//i.test(mediaBaseUrl)) {
      return json({ success: false, error: "The configured media domain must use HTTPS." }, 500);
    }

    const images = (Array.isArray(page.objects) ? page.objects : []).map(object => ({
      type: "image",
      url: publicObjectUrl(mediaBaseUrl, object.key),
      name: object.customMetadata?.originalName || object.key.split("/").pop() || "WF Pundit image",
      size: Number(object.size) || 0,
      uploadedAt: object.uploaded ? new Date(object.uploaded).toISOString() : null,
      source: "R2"
    }));

    // Cloudinary is queried on the first page only; R2 pagination remains independent.
    const videos = cursor ? { items: [], warning: "" } : await listCloudinaryVideos(env);
    const media = images.concat(videos.items).sort((a, b) => {
      const aTime = a.uploadedAt ? Date.parse(a.uploadedAt) : 0;
      const bTime = b.uploadedAt ? Date.parse(b.uploadedAt) : 0;
      return bTime - aTime;
    });

    return json({
      success: true,
      media,
      nextCursor: page.truncated ? (page.cursor || "") : "",
      warnings: videos.warning ? [videos.warning] : []
    });
  } catch (error) {
    console.error("WF Pundit Media Library listing failed:", error);
    return json({ success: false, error: "Could not retrieve uploaded media. Please refresh and try again." }, 500);
  }
}
