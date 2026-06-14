import { test, describe, expect, beforeAll } from 'vitest'
import { buildApp } from '../../src/app'
import argon2 from 'argon2'
import { randomUUID } from 'node:crypto'

let app: ReturnType<typeof buildApp>
const PASSWORD = 'hunter2hunter2'

let managerCookie: { name: string; value: string }
let memberCookie: { name: string; value: string }
let teamAId: string
let teamBId: string

beforeAll(async () => {
  app = buildApp({ dbPath: ':memory:', skipStatic: true })
  const db = (app as any).db

  teamAId = randomUUID()
  teamBId = randomUUID()
  db.prepare('INSERT INTO teams (id, name) VALUES (?, ?)').run(teamAId, 'Alpha Squad')
  db.prepare('INSERT INTO teams (id, name) VALUES (?, ?)').run(teamBId, 'Beta Squad')

  const hash = await argon2.hash(PASSWORD)
  const managerId = randomUUID()
  const memberId = randomUUID()

  db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(managerId, 'manager@test.com', hash, 'manager', teamAId)

  db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(memberId, 'member@test.com', hash, 'member', teamAId)

  const mgrRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'manager@test.com', password: PASSWORD },
  })
  managerCookie = mgrRes.cookies[0]!

  const memRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'member@test.com', password: PASSWORD },
  })
  memberCookie = memRes.cookies[0]!
})

// Story 1: members get 403 on all manager-only routes
describe('admin route gating — members get 403', () => {
  const routes = [
    ['GET', '/admin'],
    ['GET', '/admin/users/new'],
    ['POST', '/admin/users'],
    ['GET', '/admin/teams/new'],
    ['POST', '/admin/teams'],
    ['GET', `/admin/users/${randomUUID()}/assign-team`],
    ['POST', `/admin/users/${randomUUID()}/assign-team`],
    ['GET', `/admin/teams/${randomUUID()}/rename`],
    ['POST', `/admin/teams/${randomUUID()}/rename`],
    ['POST', `/admin/users/${randomUUID()}/deactivate`],
  ] as const

  test.each(routes)('%s %s → 403 for authenticated member', async (method, url) => {
    const res = await app.inject({
      method,
      url,
      cookies: { [memberCookie.name]: memberCookie.value },
    })
    expect(res.statusCode).toBe(403)
  })

  test.each(routes)('%s %s → 403 when unauthenticated', async (method, url) => {
    const res = await app.inject({ method, url })
    expect(res.statusCode).toBe(403)
  })
})

// Story 18: admin-created user can log in
test('manager creates a user who can then log in and access the board', async () => {
  const createRes = await app.inject({
    method: 'POST',
    url: '/admin/users',
    payload: {
      email: 'newuser@test.com',
      password: 'letmein99',
      role: 'member',
      team_id: teamAId,
    },
    cookies: { [managerCookie.name]: managerCookie.value },
  })
  expect(createRes.statusCode).toBe(302)
  expect(createRes.headers.location).toContain('/admin')

  // Created user can log in
  const loginRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'newuser@test.com', password: 'letmein99' },
  })
  expect(loginRes.cookies.length).toBeGreaterThan(0)

  // Created user can reach the board
  const newCookie = loginRes.cookies[0]!
  const boardRes = await app.inject({
    method: 'GET',
    url: '/',
    cookies: { [newCookie.name]: newCookie.value },
  })
  expect(boardRes.statusCode).toBe(200)
})

// Story 19: moved user sees new team's board, not the old one
test('moved user sees new team board after assign-team', async () => {
  // Insert a user in Team A
  const userId = randomUUID()
  const hash = await argon2.hash(PASSWORD)
  const db = (app as any).db
  db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(userId, 'migrant@test.com', hash, 'member', teamAId)

  // User logs in — sees Team A board
  const loginRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'migrant@test.com', password: PASSWORD },
  })
  const userCookie = loginRes.cookies[0]!

  let boardRes = await app.inject({
    method: 'GET',
    url: '/',
    cookies: { [userCookie.name]: userCookie.value },
  })
  expect(boardRes.statusCode).toBe(200)
  expect(boardRes.body).toContain('Alpha Squad')
  expect(boardRes.body).not.toContain('Beta Squad')

  // Manager moves user to Team B
  const moveRes = await app.inject({
    method: 'POST',
    url: `/admin/users/${userId}/assign-team`,
    payload: { team_id: teamBId },
    cookies: { [managerCookie.name]: managerCookie.value },
  })
  expect(moveRes.statusCode).toBe(302)

  // Same session now sees Team B board (team is read from DB on each request)
  boardRes = await app.inject({
    method: 'GET',
    url: '/',
    cookies: { [userCookie.name]: userCookie.value },
  })
  expect(boardRes.statusCode).toBe(200)
  expect(boardRes.body).toContain('Beta Squad')
  expect(boardRes.body).not.toContain('Alpha Squad')
})

// Story 20 (nice-to-have): deactivate via manager makes user unable to access the board
test('manager deactivates a user; deactivated user loses board access', async () => {
  const userId = randomUUID()
  const hash = await argon2.hash(PASSWORD)
  const db = (app as any).db
  db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(userId, 'soon-inactive@test.com', hash, 'member', teamAId)

  // Log in before deactivation
  const loginRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'soon-inactive@test.com', password: PASSWORD },
  })
  const userCookie = loginRes.cookies[0]!

  // Confirm board access works
  let boardRes = await app.inject({
    method: 'GET',
    url: '/',
    cookies: { [userCookie.name]: userCookie.value },
  })
  expect(boardRes.statusCode).toBe(200)

  // Manager deactivates the user
  const deactivateRes = await app.inject({
    method: 'POST',
    url: `/admin/users/${userId}/deactivate`,
    cookies: { [managerCookie.name]: managerCookie.value },
  })
  expect(deactivateRes.statusCode).toBe(302)

  // Deactivated user is redirected to login (session invalidated by requireAuth)
  boardRes = await app.inject({
    method: 'GET',
    url: '/',
    cookies: { [userCookie.name]: userCookie.value },
  })
  expect(boardRes.statusCode).toBe(302)
  expect(boardRes.headers.location).toContain('/login')
})
