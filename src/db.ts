import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'

export type DB = Database.Database

export function initDb(dbPath: string): DB {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'member'
                         CHECK(role IN ('member', 'manager')),
      team_id       TEXT NOT NULL REFERENCES teams(id),
      active        INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS entries (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id),
      team_id    TEXT NOT NULL REFERENCES teams(id),
      date       TEXT NOT NULL,
      yesterday  TEXT,
      today      TEXT,
      blocked    TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, date)
    );
  `)

  return db
}

export function newId(): string {
  return randomUUID()
}

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}
