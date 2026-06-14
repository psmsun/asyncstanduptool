import type { FastifyInstance } from 'fastify'
import argon2 from 'argon2'
import type { DbUser } from '../types'
import { loginPage } from '../templates'

export function registerAuthRoutes(app: FastifyInstance): void {
  app.get('/login', async (_request, reply) => {
    reply.type('text/html').send(loginPage())
  })

  app.post('/login', async (request, reply) => {
    const body = request.body as { email?: string; password?: string }
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''

    const user = request.server.db
      .prepare('SELECT * FROM users WHERE email = ? AND active = 1')
      .get(email) as DbUser | undefined

    if (!user) {
      return reply.code(401).send({ error: 'Invalid email or password.' })
    }

    const valid = await argon2.verify(user.password_hash, password)
    if (!valid) {
      return reply.code(401).send({ error: 'Invalid email or password.' })
    }

    request.session.set('userId', user.id)
    return reply.code(200).send({ ok: true })
  })

  app.post('/logout', async (request, reply) => {
    request.session.delete()
    return reply.code(200).send({ ok: true })
  })

  app.get('/me', async (request, reply) => {
    const userId = request.session.get('userId') as string | undefined
    if (!userId) {
      return reply.code(401).send({ error: 'Not authenticated.' })
    }
    const user = request.server.db
      .prepare('SELECT id, email, role, team_id FROM users WHERE id = ? AND active = 1')
      .get(userId) as Pick<DbUser, 'id' | 'email' | 'role' | 'team_id'> | undefined
    if (!user) {
      request.session.delete()
      return reply.code(401).send({ error: 'Not authenticated.' })
    }
    return reply.code(200).send(user)
  })
}
