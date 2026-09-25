-- ポイント交換 可/不可
ALTER TABLE catalog_items ADD COLUMN exchangeable INTEGER NOT NULL DEFAULT 1;
ALTER TABLE oripa_prizes ADD COLUMN exchangeable INTEGER NOT NULL DEFAULT 1;
