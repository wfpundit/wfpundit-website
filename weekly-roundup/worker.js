const ROUNDUP_ENDPOINT = "https://www.wfpundit.uk/api/weekly-roundup-send";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({
        success: true,
        worker: "WF Pundit Weekly Roundup",
        schedule: "Every Monday at 09:00 West Africa Time"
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

      try {
        const response = await fetch(ROUNDUP_ENDPOINT, {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + env.WEEKLY_ROUNDUP_CRON_SECRET,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ trigger: "scheduled", scheduledTime: controller.scheduledTime })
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
