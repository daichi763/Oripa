-- 当選チケット印刷の記録(セッションごとに1回だけ印刷)
ALTER TABLE draw_sessions ADD COLUMN tickets TEXT;
