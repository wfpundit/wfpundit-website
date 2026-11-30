CREATE TABLE IF NOT EXISTS visitor_analytics (
  visit_date TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Unknown',
  region TEXT NOT NULL DEFAULT 'Unknown',
  city TEXT NOT NULL DEFAULT 'Unknown',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (visit_date, visitor_hash)
);

CREATE INDEX IF NOT EXISTS idx_visitor_analytics_date
  ON visitor_analytics (visit_date);

CREATE INDEX IF NOT EXISTS idx_visitor_analytics_location
  ON visitor_analytics (visit_date, country, region, city);
