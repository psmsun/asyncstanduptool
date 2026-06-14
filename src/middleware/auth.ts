import type { FastifyRequest, FastifyReply } from 'fastify'
import type { DbUser } from '../types'

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const userId = request.session.get('userId') as string | undefined
  if (!userId) {
    reply.redirect('/login')
    return
  }
  const user = request.server.db
    .prepare('SELECT id, email, role, team_id, active FROM users WHERE id = ? AND active = 1')
    .get(userId) as DbUser | undefined
  if (!user) {
    request.session.delete()
    reply.redirect('/login')
    return
  }
  request.sessionUser = user
}

// Admin routes: both unauthenticated and non-manager roles get 403 (not redirect)
export async function requireManager(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const userId = request.session.get('userId') as string | undefined
  if (!userId) {
    reply.code(403).send('Forbidden')
    return
  }
  const user = request.server.db
    .prepare('SELECT id, email, role, team_id, active FROM users WHERE id = ? AND active = 1')
    .get(userId) as DbUser | undefined
  if (!user || user.role !== 'manager') {
    reply.code(403).send('Forbidden')
    return
  }
  request.sessionUser = user
}
