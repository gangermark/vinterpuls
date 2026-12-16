-- Apply ONCE to existing D1 after a verified backup, BEFORE deploying RPE Worker.
-- Existing activity rows, Garmin IDs and local PWA data are left intact.
ALTER TABLE activities ADD COLUMN rpe REAL CHECK (rpe IS NULL OR (rpe>=1 AND rpe<=10));
ALTER TABLE activities ADD COLUMN rpe_checked_at TEXT;
