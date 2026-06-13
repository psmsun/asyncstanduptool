import fastify, { FastifyInstance } from 'fastify'
import Database from 'better-sqlite3'

export function buildApp(opts: { dbPath: string }): FastifyInstance {
  const app = fastify({ logger: true })

  // Initialize DB (simplified for now, schema init on boot hook is separate)
  const db = new Database(opts.dbPath)
  app.decorate('db', db)

  app.get('/healthz', async () => {
    return { status: 'ok' }
  })

  return app
}
