import { test, expect } from 'vitest'
import { buildApp } from '../../src/app'

test('requests the "/healthz" route', async () => {
  const app = buildApp({ dbPath: ':memory:' })
  
  const response = await app.inject({
    method: 'GET',
    url: '/healthz'
  })

  expect(response.statusCode).toBe(200)
  expect(JSON.parse(response.payload)).toEqual({ status: 'ok' })
})
