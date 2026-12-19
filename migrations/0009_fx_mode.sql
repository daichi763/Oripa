-- 演出の種類(オリパごと): 'video' = 動画演出(従来) / 'dq' = ドパドパクエスト
ALTER TABLE oripas ADD COLUMN fx_mode TEXT NOT NULL DEFAULT 'video';
-- ドパドパクエストで見せた1回(JSON: points, seed, name, image, version)。もう一度見せるときも同じ演出になる
ALTER TABLE draw_sessions ADD COLUMN dq TEXT;
