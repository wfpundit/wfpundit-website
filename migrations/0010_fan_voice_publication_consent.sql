ALTER TABLE fan_voice_submissions
  ADD COLUMN publication_consent_confirmed INTEGER NOT NULL DEFAULT 0;

ALTER TABLE fan_voice_submissions
  ADD COLUMN publication_consent_text TEXT NOT NULL DEFAULT '';

ALTER TABLE fan_voice_submissions
  ADD COLUMN publication_consent_at TEXT;
