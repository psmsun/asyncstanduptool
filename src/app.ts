import fastify from 'fastify'
import type { FastifyInstance } from 'fastify'
import secureSession from '@fastify/secure-session'
import formbody from '@fastify/formbody'
import staticFiles from '@fastify/static'
import path from 'node:path'
import { initDb } from './db'
import { registerAuthRoutes } from './routes/auth'
import { registerBoardRoutes } from './routes/board'
import { registerEntriesRoutes } from './routes/entries'
import { registerAdminRoutes } from './routes/admin'

// Apply type augmentation
import './types'

export interface BuildOptions {
  dbPath: string
  /** Session signing secret — must be ≥ 32 chars. Dev default used when absent. */
  sessionSecret?: string
  /** Session key derivation salt — exactly 16 chars. */
  sessionSalt?: string
  /** Skip @fastify/static registration (tests with :memory: DB don't need it). */
  skipStatic?: boolean
}

export function buildApp(opts: BuildOptions): FastifyInstance {
  const db = initDb(opts.dbPath)

  const app = fastify({ logger: false })

  app.decorate('db', db)
  app.decorateRequest('sessionUser', null)

  app.register(formbody)

  app.register(secureSession, {
    sessionName: 'session',
    secret: opts.sessionSecret ?? 'standup-dev-secret-please-change-me!',
    salt: opts.sessionSalt ?? 'mq9hDxBVDbspDR6n',
    cookie: {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
    },
  })

  if (!opts.skipStatic) {
    app.register(staticFiles, {
      root: path.join(__dirname, '..', 'public'),
      prefix: '/',
    })
  }

  app.get('/healthz', async () => ({ status: 'ok' }))

  registerAuthRoutes(app)
  registerBoardRoutes(app)
  registerEntriesRoutes(app)
  registerAdminRoutes(app)

  return app
}
