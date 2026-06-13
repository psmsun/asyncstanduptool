import { buildApp } from './src/app'

const app = buildApp({ dbPath: 'db.sqlite' })

app.listen({ port: 3000 }, (err, address) => {
  if (err) {
    app.log.error(err)
    process.exit(1)
  }
  console.log(`Server listening at ${address}`)
})
