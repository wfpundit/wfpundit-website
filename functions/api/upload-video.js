import { adminAuthorised } from "./_auth.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

async function sha1Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised" }, 401);
  }

  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || "").trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return json({
      success: false,
      error: "Cloudinary video storage is not configured. Check the three Cloudinary variables in Cloudflare Pages."
    }, 503);
  }

  if (!/^[a-z0-9-]+$/i.test(cloudName)) {
    return json({
      success: false,
      error: "The Cloudinary cloud name setting is invalid."
    }, 500);
  }

  try {
    const form = await request.formData();
    const file = form.get("video");

    if (!file || typeof file.stream !== "function") {
      return json({ success: false, error: "Choose a video file first." }, 400);
    }

    const allowedTypes = new Set([
      "video/mp4",
      "video/webm",
      "video/quicktime"
    ]);

    if (!allowedTypes.has(file.type)) {
      return json({
        success: false,
        error: "Only MP4, WebM and MOV videos are supported."
      }, 400);
    }

    if (file.size < 1 || file.size > 100 * 1024 * 1024) {
      return json({
        success: false,
        error: "Video files must be smaller than 100 MB."
      }, 413);
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = "wf-pundit/videos";
    const signature = await sha1Hex(
      "folder=" + folder + "&timestamp=" + timestamp + apiSecret
    );

    const cloudinaryForm = new FormData();
    cloudinaryForm.append("file", file, file.name || "wf-pundit-video");
    cloudinaryForm.append("api_key", apiKey);
    cloudinaryForm.append("timestamp", String(timestamp));
    cloudinaryForm.append("folder", folder);
    cloudinaryForm.append("signature", signature);

    const cloudinaryResponse = await fetch(
      "https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloudName) + "/video/upload",
      {
        method: "POST",
        body: cloudinaryForm
      }
    );

    const responseText = await cloudinaryResponse.text();
    let result = {};
    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      result = {};
    }

    if (!cloudinaryResponse.ok || !result.secure_url) {
      console.error(
        "WF Pundit Cloudinary video upload failed:",
        cloudinaryResponse.status,
        result.error?.message || responseText.slice(0, 500)
      );
      return json({
        success: false,
        error: result.error?.message || "Cloudinary could not complete this video upload. Check the file and your Cloudinary account limits."
      }, 502);
    }

    return json({
      success: true,
      video_url: result.secure_url,
      video_type: "upload"
    });
  } catch (error) {
    console.error("WF Pundit video upload failed:", error);
    return json({
      success: false,
      error: "Video upload failed. Please try again."
    }, 500);
  }
}
