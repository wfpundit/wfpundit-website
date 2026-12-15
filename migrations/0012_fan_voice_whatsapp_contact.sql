-- Optional WhatsApp contact details for Fan Voices submissions and active uploads.
ALTER TABLE fan_voice_submissions
ADD COLUMN contact_whatsapp TEXT NOT NULL DEFAULT '';

ALTER TABLE fan_voice_upload_sessions
ADD COLUMN contact_whatsapp TEXT NOT NULL DEFAULT '';
