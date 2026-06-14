import Database from 'better-sqlite3'
import argon2 from 'argon2'
import fs from 'fs'
import path from 'path'

const db = new Database('db.sqlite')

// Run migrations
const migration = fs.readFileSync(path.join(__dirname, '../migrations/001-create-users-table.sql'), 'utf8')
db.exec(migration)

const demoTeam = 'Team Alpha'
const demoUsers = [
  { email: 'manager@example.com', role: 'manager' },
  { email: 'member@example.com', role: 'member' },
]

async function seed() {
  // Idempotent: upsert team, then users.
  db.prepare('INSERT OR IGNORE INTO teams (name) VALUES (?)').run(demoTeam)
  const team = db.prepare('SELECT id FROM teams WHERE name = ?').get(demoTeam) as { id: number }

  const passwordHash = await argon2.hash('password')
  const insert = db.prepare(
    `INSERT INTO users (email, password_hash, role, team_id, active)
     VALUES (@email, @password_hash, @role, @team_id, 1)
     ON CONFLICT(email) DO UPDATE SET
       password_hash = excluded.password_hash,
       role = excluded.role,
       team_id = excluded.team_id,
       active = 1`
  )

  for (const user of demoUsers) {
    insert.run({ email: user.email, password_hash: passwordHash, role: user.role, team_id: team.id })
  }

  console.log('Database seeded with demo team and users.')
}

seed()
