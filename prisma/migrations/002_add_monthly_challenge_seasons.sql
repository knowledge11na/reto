CREATE TABLE IF NOT EXISTS monthly_challenge_seasons (
  month_seed INT PRIMARY KEY,
  questions_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
