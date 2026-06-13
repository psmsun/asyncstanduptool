import { test, expect } from 'vitest'
import buildApp from '../../app'

test('should return 200 for /healthz', async () => {
  const app = buildApp({ db: ':memory:' })
  await app.ready()

  const response = await app.inject({
    method: 'GET',
    url: '/healthz'
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ status: 'ok' })
})
