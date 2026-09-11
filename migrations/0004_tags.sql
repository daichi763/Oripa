-- 景品タグ(カンマ区切り・検索対象)
ALTER TABLE catalog_items ADD COLUMN tags TEXT NOT NULL DEFAULT '';
ALTER TABLE oripa_prizes ADD COLUMN tags TEXT NOT NULL DEFAULT '';
