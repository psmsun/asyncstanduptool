const fastify = require('fastify')({ logger: true })
const path = require('path')

// Serve static files from the 'dist' directory
fastify.register(require('@fastify/static'), {
  root: path.join(__dirname, 'dist'),
})

fastify.get('/api', async (request, reply) => {
  return { hello: 'world' }
})

const start = async () => {
  try {
    await fastify.listen({ port: 3000 })
  } catch (err) {
    fastify.log.error(err)
    process.exit(1)
  }
}
start()
