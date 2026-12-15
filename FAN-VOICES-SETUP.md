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

- Video formats: MP4, MOV and WebM; maximum duration: 2 minutes; maximum file size: 100 MB. The browser sends the file in 8 MiB chunks and the Pages Function assembles a private R2 multipart upload.
- The form requires an unticked-by-default publication-permission checkbox before upload, plus confirmation that everyone identifiable in the video has agreed and an adult/parent/guardian confirmation. The exact consent wording and timestamp are stored with the submission.
- Email and WhatsApp contributors must send the publication-permission statement in writing first and wait for the editorial team to acknowledge it before sending the video.
- A submission is not published automatically. Editorial staff must review it and verify the recorded permission before any public use.
- The review inbox supports marking a submission reviewed, approving it for follow-up, declining it, and permanently deleting both its D1 record and R2 object.
- The private inbox also displays a live storage summary (total bytes and object count) by paging through the dedicated R2 bucket. This is the bucket's current usage, not a quota meter; the 100 MB limit remains per video.
- Email alerts contain submission details and a private review-page link, not the video attachment.
- Email submissions go to support@wfpundit.uk. For WhatsApp, contributors should use the WF Pundit contact shown on the About page and send the written permission statement before the video.

## Before announcing the feature

Test a short sample upload and a longer test clip (within the two-minute / 100 MB limits) with an authorised adult, verify that the support email arrives, confirm that the video can only be played while signed in as an administrator, and test deletion. Do not announce the public upload form until the private R2 binding and email delivery are confirmed.
