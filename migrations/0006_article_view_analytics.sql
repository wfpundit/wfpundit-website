CREATE TABLE IF NOT EXISTS article_view_analytics (
  visit_date TEXT NOT NULL,
  article_id INTEGER NOT NULL,
  visitor_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (visit_date, article_id, visitor_hash)
);

CREATE INDEX IF NOT EXISTS idx_article_view_analytics_article_date
  ON article_view_analytics (article_id, visit_date);

CREATE INDEX IF NOT EXISTS idx_article_view_analytics_date
  ON article_view_analytics (visit_date);
