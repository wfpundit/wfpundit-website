# WF Pundit Weekly Roundup

This separate Cloudflare Worker triggers the email-only weekly roundup every Monday at 09:00 Europe/London time. A private admin preview is generated automatically on Sunday at 18:00 Europe/London, ahead of Monday’s subscriber delivery. A Monday 07:00 UK-time fallback remains in place if the Sunday run did not create the preview.

## What it sends

The Pages Function at `/api/weekly-roundup-send` selects only:
- articles in the production `articles` table with `status = 'published'` from the previous seven days;
- newsletter subscribers with `status = 'active'` and `weekly_digest = 1`.

Each email contains article titles, the article summary saved in WF Pundit's CMS (or a short extract from the article body if no summary exists), category, optional image, and a link to the original WF Pundit article. It never adds a homepage section or sends to the whole Brevo list indiscriminately.

A per-week/per-email D1 log prevents repeat sends. Failed sends can be retried by the next manual invocation for the same week.

## Deployment and secrets

1. Deploy this Worker from this folder using its `wrangler.toml`.
2. Set a strong random value as the Worker secret:
   `npx wrangler secret put WEEKLY_ROUNDUP_CRON_SECRET`
3. Add the exact same value as a secret in the Cloudflare Pages project's production environment, also named `WEEKLY_ROUNDUP_CRON_SECRET`.
4. Ensure the Pages production environment has `BREVO_API_KEY`, `NEWSLETTER_FROM_EMAIL` (use a sender verified in Brevo; default is `support@wfpundit.uk`), and the existing D1 binding `DB`.
5. Deploy the Pages project after adding the new Function, then deploy the Worker.
6. Confirm the Worker health endpoint and run one protected test invocation before relying on the Monday schedule. Do not invoke the live send endpoint casually: it sends to every eligible subscriber.

The cron Worker has no D1 binding and does not use the separate news-monitoring test database. It calls the production Pages Functions, which use the Pages project's existing production D1 binding. An administrator can also request the private preview from the Admin Dashboard; that action never sends to subscribers. Subscriber delivery remains approval-gated and occurs on the next scheduled Monday at 09:00 Europe/London.
