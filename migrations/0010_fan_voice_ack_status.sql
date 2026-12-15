ALTER TABLE fan_voice_submissions
  ADD COLUMN contributor_ack_status TEXT NOT NULL DEFAULT 'not_requested';
