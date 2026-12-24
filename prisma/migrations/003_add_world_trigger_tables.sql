CREATE TABLE IF NOT EXISTS world_trigger_questions (
  id BIGSERIAL PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('image', 'text')),
  question TEXT NOT NULL,
  image_url TEXT,
  question_type TEXT NOT NULL CHECK (question_type IN ('single', 'multi', 'order', 'text')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_answer JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_world_trigger_questions_created
  ON world_trigger_questions (created_at DESC);
CREATE TABLE IF NOT EXISTS world_trigger_characters (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_world_trigger_characters_name
  ON world_trigger_characters (name);

CREATE TABLE IF NOT EXISTS world_trigger_vocabulary (
  id BIGSERIAL PRIMARY KEY,
  term TEXT NOT NULL,
  reading TEXT NOT NULL DEFAULT '',
  meaning TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_world_trigger_vocabulary_term
  ON world_trigger_vocabulary (term);
