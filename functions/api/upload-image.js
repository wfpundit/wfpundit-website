import { adminAuthorised } from "./_auth.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised" }, 401);
  }

  // The MEDIA_BUCKET binding points to the private R2 bucket. Article images
  // are delivered through the site's own /api/media endpoint, so the custom
  // media.wfpundit.uk public-domain configuration is not required.
  if (!env.MEDIA_BUCKET || typeof env.MEDIA_BUCKET.put !== "function") {
    return json({
      success: false,
      error: "R2 photo storage is not configured. Check the MEDIA_BUCKET binding in Cloudflare Pages."
    }, 503);
  }

  try {
    const form = await request.formData();
    const file = form.get("photo");

    if (!file || typeof file.arrayBuffer !== "function") {
      return json({ success: false, error: "Please choose a photo first." }, 400);
    }

    const allowedTypes = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif"
    };
    const extension = allowedTypes[file.type];

    if (!extension) {
      return json({
        success: false,
        error: "Please use a JPG, PNG, WEBP, or GIF image."
      }, 400);
    }

    // Keep the existing admin upload limit while moving storage from GitHub to R2.
    const MAX_FILE_SIZE = 24 * 1024 * 1024;

    if (file.size < 1) {
      return json({ success: false, error: "The selected photo is empty." }, 400);
    }

    if (file.size > MAX_FILE_SIZE) {
      return json({
        success: false,
        error: "Please choose an image smaller than 24 MB."
      }, 413);
    }

    const filename = `wf-pundit-${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}.${extension}`;
    const objectKey = `uploads/${filename}`;

    await env.MEDIA_BUCKET.put(objectKey, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type,
        contentDisposition: "inline",
        cacheControl: "public, max-age=31536000, immutable"
      },
      customMetadata: {
        site: "WF Pundit",
        originalName: String(file.name || "article-photo").slice(0, 180)
      }
    });

    // Store a site-managed image reference rather than depending on the
    // custom R2 public-domain URL being configured or returned correctly.
    // The /api/media endpoint streams this R2 object to article readers.
    const imageUrl = "https://www.wfpundit.uk/api/media?key=" + encodeURIComponent(objectKey);

    return json({
      success: true,
      image_url: imageUrl,
      storage: "r2",
      storage_key: objectKey
    });
  } catch (error) {
    console.error("WF Pundit R2 photo upload failed:", error);
    return json({
      success: false,
      error: "Photo upload failed. Please try again."
    }, 500);
  }
}
