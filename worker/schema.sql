-- Vinterpuls personliga Garmin-historik (ingen rå-FIT, GPS eller användarprofil).
CREATE TABLE IF NOT EXISTS activities (
  garmin_id TEXT PRIMARY KEY NOT NULL,
  activity_date TEXT NOT NULL,
  activity_type TEXT NOT NULL CHECK(activity_type IN ('running','spinning')),
  title TEXT NOT NULL,
  distance_km REAL,
  duration_minutes REAL NOT NULL,
  average_hr INTEGER,
  rpe REAL CHECK (rpe IS NULL OR (rpe>=1 AND rpe<=10)),
  rpe_checked_at TEXT,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS activities_date_idx ON activities(activity_date DESC);
CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checked_at TEXT NOT NULL,
  from_date TEXT NOT NULL,
  until_date TEXT NOT NULL,
  processed INTEGER NOT NULL,
  new_activities INTEGER NOT NULL,
  was_truncated INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS analysis_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  latest_activity_id TEXT NOT NULL UNIQUE,
  activity_count INTEGER NOT NULL,
  analysis_text TEXT NOT NULL
);
