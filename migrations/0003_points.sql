-- 景品ポイント(1pt = 1円換算・還元率算出用)
ALTER TABLE catalog_items ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oripa_prizes ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
