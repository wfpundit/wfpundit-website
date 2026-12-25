-- Website-based donation support chat. Visitor access is protected by a hashed, browser-held token.
CREATE TABLE IF NOT EXISTS donation_chat_conversations (
  id TEXT PRIMARY KEY,
  access_token_hash TEXT NOT NULL UNIQUE,
  visitor_name TEXT NOT NULL,
  visitor_email TEXT NOT NULL,
  source_page TEXT NOT NULL DEFAULT '/support',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS donation_chat_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK(sender IN ('visitor','admin')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT,
  FOREIGN KEY(conversation_id) REFERENCES donation_chat_conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS donation_chat_conversations_updated_idx ON donation_chat_conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS donation_chat_messages_conversation_idx ON donation_chat_messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS donation_chat_messages_unread_idx ON donation_chat_messages(conversation_id, sender, read_at);
