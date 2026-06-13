'use strict'

const fastify = require('fastify')

function buildApp ({ db }) {
  const app = fastify()

  // Schema-init-on-boot hook
  app.addHook('onReady', async () => {
    // Schema initialization logic using db
  })

  app.get('/', async function (request, reply) {
    return { hello: 'world' }
  })

  app.get('/healthz', async function (request, reply) {
    return { status: 'ok' }
  })

  return app
}

module.exports = buildApp
