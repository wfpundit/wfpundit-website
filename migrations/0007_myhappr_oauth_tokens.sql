-- Store the MyHappr OAuth connection using application-level encryption.
-- Access and refresh tokens are encrypted before being written by the Pages Function.
CREATE TABLE IF NOT EXISTS myhappr_oauth_tokens (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  token_type TEXT NOT NULL DEFAULT 'Bearer',
  expires_at TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
