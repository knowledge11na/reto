CREATE TABLE IF NOT EXISTS world_trigger_trion_soldiers (
  id BIGSERIAL PRIMARY KEY,
  unit_name TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  image_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
