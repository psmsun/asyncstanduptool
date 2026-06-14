-- Up
-- PSM-18 (T2) Auth: minimal users + teams schema for this slice.
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  team_id INTEGER REFERENCES teams(id),
  active INTEGER NOT NULL DEFAULT 1
);
