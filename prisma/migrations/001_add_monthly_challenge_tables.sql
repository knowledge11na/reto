-- Monthly Challenge Tables Migration

-- Create monthly_challenge_attempts table
CREATE TABLE IF NOT EXISTS monthly_challenge_attempts (
  id SERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  month_seed INT NOT NULL,
  correct_count INT DEFAULT 0,
  answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_index INT NOT NULL DEFAULT 0,
  duration_ms INT,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  finished_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, month_seed),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_monthly_challenge_user ON monthly_challenge_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_monthly_challenge_month_seed ON monthly_challenge_attempts(month_seed);
CREATE INDEX IF NOT EXISTS idx_monthly_challenge_user_month ON monthly_challenge_attempts(user_id, month_seed);

-- Add comment
COMMENT ON TABLE monthly_challenge_attempts IS 'マンスリーチャレンジの挑戦記録（user_id と month_seed の組み合わせはユニーク）';
COMMENT ON COLUMN monthly_challenge_attempts.month_seed IS '月（YYYYMM 形式の数値。例：202412）';
COMMENT ON COLUMN monthly_challenge_attempts.correct_count IS '正解数（0-100）';
COMMENT ON COLUMN monthly_challenge_attempts.answers_json IS 'ユーザーの回答内容を JSON で保存';
COMMENT ON COLUMN monthly_challenge_attempts.duration_ms IS '挑戦に要した時間（ミリ秒）';
