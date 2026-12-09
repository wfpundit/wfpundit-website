ALTER TABLE visitor_analytics ADD COLUMN device_type TEXT NOT NULL DEFAULT 'Unknown';
ALTER TABLE visitor_analytics ADD COLUMN browser TEXT NOT NULL DEFAULT 'Unknown';

CREATE INDEX IF NOT EXISTS idx_visitor_analytics_device
  ON visitor_analytics (visit_date, device_type, browser);
