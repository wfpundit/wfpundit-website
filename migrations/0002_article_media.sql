-- Additive article media fields. Existing article rows remain intact.
ALTER TABLE articles ADD COLUMN gallery_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE articles ADD COLUMN video_url TEXT NOT NULL DEFAULT '';
ALTER TABLE articles ADD COLUMN video_type TEXT NOT NULL DEFAULT '';
