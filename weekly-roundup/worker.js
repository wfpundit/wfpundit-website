const PREVIEW_ENDPOINT = "https://www.wfpundit.uk/api/weekly-roundup-preview";
const SEND_ENDPOINT = "https://www.wfpundit.uk/api/weekly-roundup-send";

function londonParts(value) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", weekday: "long", hour: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(value));
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({
        success: true,
        worker: "WF Pundit Weekly Roundup",
        preview: "Sunday 18:00 Europe/London",
        subscriberSend: "Monday 09:00 Europe/London",
        approvalRequired: true
      });
    }
    return new Response("Not found", { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      if (!env.WEEKLY_ROUNDUP_CRON_SECRET) {
        console.error("Weekly roundup cron secret is not configured.");
        return;
      }
      const local = londonParts(controller.scheduledTime);
      if (local.weekday !== "Monday") return;
      const isSundayPreview = local.weekday === "Sunday" && local.hour === "18";
      const isMondayFallbackPreview = local.weekday === "Monday" && local.hour === "07";
      const endpoint = isSundayPreview || isMondayFallbackPreview ? PREVIEW_ENDPOINT
        : local.weekday === "Monday" && local.hour === "09" ? SEND_ENDPOINT : null;
      if (!endpoint) return;
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + env.WEEKLY_ROUNDUP_CRON_SECRET,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            trigger: "scheduled",
            scheduledTime: controller.scheduledTime,
            londonLocalTime: local.weekday + " " + local.hour + ":00",
          previewReason: isSundayPreview ? "sunday-evening-preparation" : isMondayFallbackPreview ? "monday-fallback" : undefined
          })
        });
        const result = await response.text();
        if (!response.ok) {
          console.error("Weekly roundup endpoint returned", response.status, result.slice(0, 1500));
          return;
        }
        console.log("Weekly roundup result:", result.slice(0, 5000));
      } catch (error) {
        console.error("Weekly roundup request failed:", error);
      }
    })());
  }
};
