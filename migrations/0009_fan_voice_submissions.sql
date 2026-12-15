CREATE TABLE IF NOT EXISTS fan_voice_submissions (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
  object_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new',
  permission_confirmed INTEGER NOT NULL DEFAULT 0,
  display_consent_confirmed INTEGER NOT NULL DEFAULT 0,
  adult_submitter_confirmed INTEGER NOT NULL DEFAULT 0,
  notification_status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE INDEX IF NOT EXISTS fan_voice_submissions_created_idx
  ON fan_voice_submissions(created_at DESC);

CREATE INDEX IF NOT EXISTS fan_voice_submissions_status_idx
  ON fan_voice_submissions(status);
