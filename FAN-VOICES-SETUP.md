# WF Pundit Fan Voices — deployment setup

The Fan Voices public page and private editorial inbox are intentionally separate from the article editor and `article.html`.

## Required Cloudflare setup

Before enabling public submissions, an authorised adult managing WF Pundit should:

1. Create a new Cloudflare R2 bucket named `wf-pundit-fan-voices`.
2. Keep the bucket private. Do **not** enable its public `r2.dev` URL and do **not** attach the `media.wfpundit.uk` custom domain. That domain is for public site media; Fan Voices submissions must remain private.
3. In Cloudflare Pages, open the `wfpundit` project → Settings → Bindings → R2 bucket bindings.
4. Add a binding with variable name `FAN_VOICES_BUCKET` and select the `wf-pundit-fan-voices` bucket. Add it to the Production environment. Add it to Preview only if preview testing is desired.
5. Confirm the existing `DB` D1 binding is available to Pages Functions.
6. Confirm `RESEND_API_KEY` is set as a Pages secret and that the configured sender `support@wfpundit.uk` is verified in Resend. Optionally set `RESEND_FROM_EMAIL` to `WF Pundit <support@wfpundit.uk>`. The endpoint sends a notification to `support@wfpundit.uk`; it does not attach the large video file.

The API creates the D1 table on first use as a fallback. Migration `0009_fan_voice_submissions.sql` is also included for environments that apply D1 migrations through the normal deployment workflow.

## Routes

- Public submission page: `/fan-voices`
- Public upload endpoint: `POST /api/fan-voices-submit`
- Private review page: `/fan-voices-review`
- Private moderation / video endpoint: `/api/admin/fan-voices`

The review page and API require the same verified site-administrator session used by the editorial control room. Video objects are stored in the separate private bucket and are never served through the public media domain.

## Submission and moderation

- Video formats: MP4, MOV and WebM; maximum file size: 50 MB.
- The form asks for permission to submit footage, an adult/parent/guardian confirmation, and permission to display optional credit details if a video is later approved.
- A submission is not published automatically. Editorial staff must review it and obtain separate, explicit publication permission before public use.
- The review inbox supports marking a submission reviewed, approving it for follow-up, declining it, and permanently deleting both its D1 record and R2 object.
- Email alerts contain submission details and a private review-page link, not the video attachment.
- The page does not yet expose a WhatsApp submission link because a dedicated WF Pundit WhatsApp contact number has not been configured.

## Before announcing the feature

Test one short sample upload with an authorised adult, verify that the support email arrives, confirm that the video can only be played while signed in as an administrator, and test deletion. Do not announce the public upload form until the private R2 binding and email delivery are confirmed.
