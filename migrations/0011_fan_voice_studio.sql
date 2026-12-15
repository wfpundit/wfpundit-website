-- Fan Voices Studio: private edited copies and the current weekly prompt.
ALTER TABLE fan_voice_submissions ADD COLUMN edited_object_key TEXT;
ALTER TABLE fan_voice_submissions ADD COLUMN edited_file_name TEXT;
ALTER TABLE fan_voice_submissions ADD COLUMN edited_mime_type TEXT;
ALTER TABLE fan_voice_submissions ADD COLUMN edited_file_size INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS fan_voice_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO fan_voice_settings (setting_key, setting_value, updated_at)
VALUES (
  'weekly_question',
  'If you could change one thing about women''s football, what would it be and why?',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
