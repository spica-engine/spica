DO $$
BEGIN
  IF to_regclass('apikeys') IS NOT NULL THEN
    ALTER TABLE apikeys ADD COLUMN IF NOT EXISTS expires_at timestamptz;
    ALTER TABLE apikeys ADD COLUMN IF NOT EXISTS last_used_at timestamptz;
    UPDATE apikeys SET expires_at = now() + interval '180 days' WHERE expires_at IS NULL;
  END IF;
END $$;
