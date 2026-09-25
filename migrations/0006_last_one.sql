-- ラストワン賞(最後の1口を引いた人に別枠で渡す景品。演出には無関係・還元率に影響)
ALTER TABLE oripas ADD COLUMN last_one_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oripas ADD COLUMN last_one_name TEXT;
ALTER TABLE oripas ADD COLUMN last_one_image TEXT;
ALTER TABLE oripas ADD COLUMN last_one_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oripas ADD COLUMN last_one_exchangeable INTEGER NOT NULL DEFAULT 1;
ALTER TABLE oripas ADD COLUMN last_one_session_id INTEGER;
ALTER TABLE draw_sessions ADD COLUMN last_one TEXT;
