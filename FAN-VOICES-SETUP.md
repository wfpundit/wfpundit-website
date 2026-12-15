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

The API creates required D1 tables and compatibility columns on first use as a fallback. Migrations `0009_fan_voice_submissions.sql`, `0010_fan_voice_ack_status.sql` and `0011_fan_voice_studio.sql` and `0012_fan_voice_whatsapp_contact.sql` are included for environments that apply D1 migrations through the normal deployment workflow. The API also checks for required columns as a compatibility fallback.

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
- A submission is not published automatically. Editorial staff must review it, independently verify permission and explicitly mark it as published before it appears in the public homepage showcase. Approval for follow-up is not publication. Only permission-checked records with the `published` status are served by the public showcase endpoint.
- Each completed website upload receives a reference such as `WFV-2026-XXXXXXXX`. If the contributor provides an email address, the system also attempts to send a receipt with the reference; the private inbox records whether that receipt was sent.
- The review inbox supports searching by contributor, email, country, filename or reference; filtering by status; marking a submission reviewed; approving it for follow-up; declining it; publishing it to the homepage after an additional permission check; removing it from the homepage; and permanently deleting both its D1 record and R2 object.
- The private inbox also displays a live storage summary (total bytes and object count) by paging through the dedicated R2 bucket. This is the bucket's current usage, not a quota meter; the 100 MB limit remains per video.
- Fan Voices Studio lets an authorised editor trim a submission, choose landscape/portrait/square framing and an overlay style, add the WF Pundit wordmark or upload a logo image, and render a branded MP4/WebM copy locally in the browser. The original submission remains untouched and private.
- The editor saves its rendered copy to a separate private R2 object. Homepage publication is blocked until this edited copy exists and the publication-permission checks pass. The public video endpoint serves the edited copy when available.
- The weekly question is editable from the private review page and displayed on the public submission page. The server snapshots the active question when a submission is received, so later weekly changes do not rewrite older submissions.
- Email alerts to `support@wfpundit.uk` contain the submission reference, details and a private review-page link, not the video attachment. Contributor receipt email is attempted only when the contributor provides an email address.
- Email submissions go to support@wfpundit.uk. For WhatsApp, contributors should use the WF Pundit contact shown on the About page and send the written permission statement before the video.

## Before announcing the feature

Test a short sample upload and a longer test clip (within the two-minute / 100 MB limits) with an authorised adult. Verify the editor alert and optional contributor receipt, confirm the displayed reference matches the review inbox, test all search and status filters, test the studio render/save flow on supported mobile and desktop browsers, change the weekly question and confirm it appears on the public form, check that unapproved videos cannot be retrieved publicly, test publish and unpublish, and test permanent deletion. Confirm the private R2 binding and Resend delivery before announcing submissions. An authorised adult should review the consent, retention, and contributor communications before public launch.
