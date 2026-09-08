-- 演出動画(レア度=演出ランクごとにアップロード・R2に実体を保存)
-- rank: 0=ハズレ(白) 2=青 3=緑 4=赤 5=金 6=虹
CREATE TABLE IF NOT EXISTS fx_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rank INTEGER NOT NULL,
  title TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL DEFAULT 'video/mp4',
  size INTEGER NOT NULL DEFAULT 0,
  duration REAL,
  poster TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fx_videos_rank ON fx_videos(rank, enabled);
