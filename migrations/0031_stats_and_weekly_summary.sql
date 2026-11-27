-- Metadati nei completamenti per le statistiche (in ritardo / a chi toccava) e riepilogo settimanale in chat.
ALTER TABLE house_log ADD COLUMN due_at TEXT;
ALTER TABLE house_log ADD COLUMN assignee_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_house_log_house_kind_created ON house_log(house_id, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS house_weekly_summary (
  house_id INTEGER PRIMARY KEY REFERENCES houses(id),
  enabled INTEGER NOT NULL DEFAULT 1,
  weekday INTEGER NOT NULL DEFAULT 0 CHECK (weekday BETWEEN 0 AND 6),
  send_time TEXT NOT NULL DEFAULT '20:00',
  last_sent_date TEXT,
  updated_at TEXT NOT NULL
);
