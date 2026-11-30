-- Add optional editorial structure fields without changing existing article content.
ALTER TABLE articles ADD COLUMN kicker TEXT NOT NULL DEFAULT '';
ALTER TABLE articles ADD COLUMN pull_quote TEXT NOT NULL DEFAULT '';
