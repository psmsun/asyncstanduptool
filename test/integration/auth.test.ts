import { test, expect, beforeAll } from 'vitest'
import { buildApp } from '../../src/app'
import { newId } from '../../src/db'
import argon2 from 'argon2'

let app: ReturnType<typeof buildApp>
const PASSWORD = 'correct horse battery staple'

beforeAll(async () => {
  app = buildApp({ dbPath: ':memory:', skipStatic: true })
  const db = (app as any).db

  const teamId = newId()
  db.prepare('INSERT INTO teams (id, name) VALUES (?, ?)').run(teamId, 'Team Alpha')
  const passwordHash = await argon2.hash(PASSWORD)
  const insert = db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, ?)'
  )
  insert.run(newId(), 'manager@example.com', passwordHash, 'manager', teamId, 1)
  insert.run(newId(), 'member@example.com', passwordHash, 'member', teamId, 1)
  insert.run(newId(), 'inactive@example.com', passwordHash, 'member', teamId, 0)
})

test('GET /login serves a login form', async () => {
  const response = await app.inject({ method: 'GET', url: '/login' })
  expect(response.statusCode).toBe(200)
  expect(response.body).toContain('<form')
  expect(response.body).toContain('name="email"')
  expect(response.body).toContain('name="password"')
})

test('bad credentials are rejected and set no session', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'manager@example.com', password: 'wrongpassword' },
  })
  expect(response.statusCode).toBe(401)
  expect(JSON.parse(response.payload).error).toBeTruthy()
  // No session cookie issued on failure.
  expect(response.cookies.length).toBe(0)
})

test('inactive users cannot log in', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'inactive@example.com', password: PASSWORD },
  })
  expect(response.statusCode).toBe(401)
})

test('unauthenticated access to a protected route is rejected', async () => {
  const response = await app.inject({ method: 'GET', url: '/me' })
  expect(response.statusCode).toBe(401)
})

test('full login → session → logout flow', async () => {
  // Good credentials → session cookie set.
  let response = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'manager@example.com', password: PASSWORD },
  })
  expect(response.statusCode).toBe(200)
  const cookie = response.cookies[0]
  expect(cookie).toBeTruthy()

  // Session allows reading back the current user.
  response = await app.inject({
    method: 'GET',
    url: '/me',
    cookies: { [cookie.name]: cookie.value },
  })
  expect(response.statusCode).toBe(200)
  const me = JSON.parse(response.payload)
  expect(me.email).toBe('manager@example.com')
  expect(me.role).toBe('manager')
  // Session must never carry the password hash.
  expect(me.password_hash).toBeUndefined()

  // Logout clears the session.
  response = await app.inject({
    method: 'POST',
    url: '/logout',
    cookies: { [cookie.name]: cookie.value },
  })
  expect(response.statusCode).toBe(200)
  const expiredCookie = response.cookies[0]

  response = await app.inject({
    method: 'GET',
    url: '/me',
    cookies: { [expiredCookie.name]: expiredCookie.value },
  })
  expect(response.statusCode).toBe(401)
})

test('stored password is a hash, not plaintext', async () => {
  const db = (app as any).db
  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('manager@example.com')
  expect(row.password_hash).not.toBe(PASSWORD)
  expect(row.password_hash).not.toContain(PASSWORD)
  expect(row.password_hash.startsWith('$argon2')).toBe(true)
  expect(await argon2.verify(row.password_hash, PASSWORD)).toBe(true)
})
