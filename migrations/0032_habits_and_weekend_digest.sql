-- Abitudini settimanali personali per attivita' e riepilogo unico di inizio weekend nel gruppo.
CREATE TABLE IF NOT EXISTS task_habits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  house_id INTEGER NOT NULL REFERENCES houses(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  band TEXT NOT NULL CHECK (band IN ('morning', 'afternoon', 'evening')),
  last_reminded_date TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, task_id, weekday, band)
);

CREATE INDEX IF NOT EXISTS idx_task_habits_house_user ON task_habits(house_id, user_id);
CREATE INDEX IF NOT EXISTS idx_task_habits_task ON task_habits(task_id);

CREATE TABLE IF NOT EXISTS house_weekend_digest (
  house_id INTEGER PRIMARY KEY REFERENCES houses(id),
  enabled INTEGER NOT NULL DEFAULT 1,
  weekday INTEGER NOT NULL DEFAULT 6 CHECK (weekday BETWEEN 0 AND 6),
  send_time TEXT NOT NULL DEFAULT '09:30',
  intro TEXT,
  skip_if_empty INTEGER NOT NULL DEFAULT 1,
  last_sent_date TEXT,
  updated_at TEXT NOT NULL
);

ALTER TABLE house_log ADD COLUMN on_habit INTEGER NOT NULL DEFAULT 0;
