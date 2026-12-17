-- キリ番賞(累計消化口数が指定口数に達した抽選セッションに別枠で渡す景品。複数ルール可)
-- kiri_rules: JSON配列 [{id,type:'at'|'every',counts?:number[],every?,from?,until?,name,image,points,exchangeable}]
ALTER TABLE oripas ADD COLUMN kiri_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oripas ADD COLUMN kiri_rules TEXT;
-- セッションごとの付与スナップショット(JSON配列)
ALTER TABLE draw_sessions ADD COLUMN kiri TEXT;
-- 付与記録(同じルール・同じ口数は一度だけ)
CREATE TABLE IF NOT EXISTS kiri_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  oripa_id INTEGER NOT NULL,
  rule_id TEXT NOT NULL,
  count_at INTEGER NOT NULL,
  session_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  exchangeable INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (oripa_id, rule_id, count_at)
);
CREATE INDEX IF NOT EXISTS idx_kiri_awards_oripa ON kiri_awards(oripa_id);
CREATE INDEX IF NOT EXISTS idx_kiri_awards_session ON kiri_awards(session_id);
