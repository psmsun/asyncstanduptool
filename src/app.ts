import fastify, { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import Database from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import secureSession from '@fastify/secure-session'
import argon2 from 'argon2'
import formbody from '@fastify/formbody'
import crypto from 'crypto'

// Load the session secret, generating and persisting one on first boot so the
// secret is never committed to the repo but the app still starts from a clean
// checkout. secure-session needs >= 32 bytes.
function loadSessionSecret(): Buffer {
  const keyPath = path.join(__dirname, '../session-secret.key')
  if (!fs.existsSync(keyPath)) {
    fs.writeFileSync(keyPath, crypto.randomBytes(32), { mode: 0o600 })
  }
  return fs.readFileSync(keyPath)
}

// Reusable session shape. Never store the password hash in the session.
interface SessionUser {
  id: number
  email: string
  role: string
  team_id: number | null
}

// preHandler protecting authenticated routes. Reusable by later slices.
export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  const user = request.session.get('user')
  if (!user) {
    return reply.status(401).send({ error: 'Unauthorized' })
  }
}

const LOGIN_FORM = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Log in</title></head>
<body>
  <h1>Async Standup — Log in</h1>
  <form method="POST" action="/login">
    <label>Email <input type="email" name="email" required></label>
    <label>Password <input type="password" name="password" required></label>
    <button type="submit">Log in</button>
  </form>
</body>
</html>`

export function buildApp(opts: { dbPath: string }): FastifyInstance {
  const app = fastify({ logger: true })

  // Initialize DB
  const db = new Database(opts.dbPath)
  app.decorate('db', db)

  // Run migrations
  const migration = fs.readFileSync(path.join(__dirname, '../migrations/001-create-users-table.sql'), 'utf8')
  db.exec(migration)

  app.register(secureSession, {
    secret: loadSessionSecret(),
    salt: 'mq9hDxBVDbspDR6n',
  })

  app.register(formbody)

  app.get('/healthz', async () => {
    return { status: 'ok' }
  })

  app.get('/login', async (_request, reply) => {
    return reply.type('text/html').send(LOGIN_FORM)
  })

  app.post('/login', async (request, reply) => {
    const { email, password } = (request.body ?? {}) as { email?: string; password?: string }

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' })
    }

    const user = db
      .prepare('SELECT id, email, password_hash, role, team_id, active FROM users WHERE email = ?')
      .get(email) as
      | { id: number; email: string; password_hash: string; role: string; team_id: number | null; active: number }
      | undefined

    // Verify against the stored hash. Do not log credentials or the hash.
    if (!user || user.active !== 1 || !(await argon2.verify(user.password_hash, password))) {
      return reply.status(401).send({ error: 'Invalid email or password' })
    }

    const sessionUser: SessionUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      team_id: user.team_id,
    }
    request.session.set('user', sessionUser)
    return { status: 'ok' }
  })

  app.post('/logout', async (request, reply) => {
    request.session.delete()
    return { status: 'ok' }
  })

  app.get('/me', { preHandler: requireAuth }, async (request) => {
    return request.session.get('user')
  })

  return app
}
