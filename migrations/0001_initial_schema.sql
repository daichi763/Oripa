-- オリパ抽選システム 初期スキーマ

-- システム設定(パスワード等)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT OR IGNORE INTO settings (key, value) VALUES ('admin_password', '0418');
INSERT OR IGNORE INTO settings (key, value) VALUES ('draw_password', '0418');

-- 景品カタログ(あたり・ハズレの名前と画像をインデックス化して再利用)
CREATE TABLE IF NOT EXISTS catalog_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('win','lose')),
  name TEXT NOT NULL,
  image TEXT,
  default_rank INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- オリパ本体
CREATE TABLE IF NOT EXISTS oripas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  thumbnail TEXT,
  price_per_ticket INTEGER NOT NULL DEFAULT 500,
  total_tickets INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','hidden','finished')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  published_at DATETIME
);

-- オリパごとの景品構成(確定時点のスナップショット)
CREATE TABLE IF NOT EXISTS oripa_prizes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  oripa_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('win','lose')),
  name TEXT NOT NULL,
  image TEXT,
  rank INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL,
  drawn INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (oripa_id) REFERENCES oripas(id)
);
CREATE INDEX IF NOT EXISTS idx_oripa_prizes_oripa ON oripa_prizes(oripa_id);

-- 番号→景品の割当マップ(確定時に固定・チャンク分割保存)
-- data: JSON配列 [prizeIdx, prizeIdx, ...] (チャンク内の連番に対応)
CREATE TABLE IF NOT EXISTS ticket_chunks (
  oripa_id INTEGER NOT NULL,
  chunk_no INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (oripa_id, chunk_no)
);

-- 引かれた番号(重複防止をPKで担保)
CREATE TABLE IF NOT EXISTS drawn_numbers (
  oripa_id INTEGER NOT NULL,
  number INTEGER NOT NULL,
  session_id INTEGER NOT NULL,
  PRIMARY KEY (oripa_id, number)
);
CREATE INDEX IF NOT EXISTS idx_drawn_session ON drawn_numbers(session_id);

-- 抽選セッション(履歴)
CREATE TABLE IF NOT EXISTS draw_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  oripa_id INTEGER NOT NULL,
  oripa_name TEXT NOT NULL,
  ticket_count INTEGER NOT NULL,
  numbers TEXT NOT NULL,
  results TEXT NOT NULL,
  best_rank INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sessions_oripa ON draw_sessions(oripa_id);
