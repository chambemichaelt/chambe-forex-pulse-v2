-- Generalize execution_runs from CALL/PUT-only signals to Deriv Options contract families.
-- Safe to run repeatedly.

ALTER TABLE execution_runs
  ADD COLUMN IF NOT EXISTS contract_type TEXT;

ALTER TABLE execution_runs
  ADD COLUMN IF NOT EXISTS contract_parameters JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE execution_runs
SET contract_type = direction
WHERE contract_type IS NULL;

ALTER TABLE execution_runs
  ALTER COLUMN contract_type SET NOT NULL;

ALTER TABLE execution_runs
  DROP CONSTRAINT IF EXISTS execution_runs_direction_check;

ALTER TABLE execution_runs
  DROP CONSTRAINT IF EXISTS execution_runs_duration_check;

ALTER TABLE execution_runs
  DROP CONSTRAINT IF EXISTS execution_runs_duration_nonnegative_check;

ALTER TABLE execution_runs
  ADD CONSTRAINT execution_runs_duration_nonnegative_check
  CHECK (duration >= 0);
