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
        privateRoundupEmail: "Sunday 20:00 Africa/Lagos (19:00 UTC)",
        subscriberSend: "Monday 07:00 Europe/London",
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
      const scheduledDate = new Date(controller.scheduledTime);
      const local = londonParts(controller.scheduledTime);
      const isSundayPreview = scheduledDate.getUTCDay() === 0 && scheduledDate.getUTCHours() === 19;
      const isMondayFallbackPreview = false;
      const endpoint = isSundayPreview || isMondayFallbackPreview ? PREVIEW_ENDPOINT
        : local.weekday === "Monday" && local.hour === "07" ? SEND_ENDPOINT : null;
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
            previewReason: isSundayPreview ? "sunday-2000-nigeria-weekly-roundup" : undefined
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
