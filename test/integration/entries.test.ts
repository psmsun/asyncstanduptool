import { test, expect, beforeAll } from 'vitest'
import { buildApp } from '../../src/app'
import { newId, todayStr } from '../../src/db'
import argon2 from 'argon2'

let app: ReturnType<typeof buildApp>
let sessionCookie: { name: string; value: string }
let userId: string
let teamId: string

const PASSWORD = 'correct horse battery staple'
const YESTERDAY_STR = new Date(Date.now() - 86400000).toISOString().slice(0, 10)

beforeAll(async () => {
  app = buildApp({ dbPath: ':memory:', skipStatic: true })
  const db = (app as any).db

  teamId = newId()
  db.prepare('INSERT INTO teams (id, name) VALUES (?, ?)').run(teamId, 'Team Beta')

  userId = newId()
  const passwordHash = await argon2.hash(PASSWORD)
  db.prepare(
    'INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, 'member@entries.test', passwordHash, 'member', teamId, 1)

  // Log in and capture the session cookie
  const loginRes = await app.inject({
    method: 'POST',
    url: '/login',
    payload: { email: 'member@entries.test', password: PASSWORD },
  })
  expect(loginRes.statusCode).toBe(200)
  sessionCookie = loginRes.cookies[0]
  expect(sessionCookie).toBeTruthy()
})

test('GET /entries/today returns not-posted when no entry exists', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/entries/today',
    cookies: { [sessionCookie.name]: sessionCookie.value },
  })
  expect(res.statusCode).toBe(200)
  const body = JSON.parse(res.payload)
  expect(body.posted).toBe(false)
  expect(body.entry).toBeNull()
})

test('GET /entries/today returns 401 when unauthenticated', async () => {
  const res = await app.inject({ method: 'GET', url: '/entries/today' })
  expect(res.statusCode).toBe(401)
})

test('posting today creates an entry and GET /entries/today reflects it', async () => {
  const postRes = await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'Wrote tests', today: 'Ship PSM-19', blocked: '' },
  })
  expect(postRes.statusCode).toBe(302)

  const todayRes = await app.inject({
    method: 'GET',
    url: '/entries/today',
    cookies: { [sessionCookie.name]: sessionCookie.value },
  })
  expect(todayRes.statusCode).toBe(200)
  const body = JSON.parse(todayRes.payload)
  expect(body.posted).toBe(true)
  expect(body.entry.yesterday).toBe('Wrote tests')
  expect(body.entry.today).toBe('Ship PSM-19')
})

test('posting twice updates the row — no duplicate entry', async () => {
  const db = (app as any).db

  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'First post', today: 'Doing things', blocked: '' },
  })
  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'Updated yesterday', today: 'Updated today', blocked: '' },
  })

  const rows = db
    .prepare('SELECT * FROM entries WHERE user_id = ? AND date = ?')
    .all(userId, todayStr())
  expect(rows.length).toBe(1)
  expect(rows[0].yesterday).toBe('Updated yesterday')
  expect(rows[0].today).toBe('Updated today')
})

test('edit reflects the latest values', async () => {
  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'Old yesterday', today: 'Old today', blocked: 'Old blocker' },
  })
  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'New yesterday', today: 'New today', blocked: '' },
  })

  const res = await app.inject({
    method: 'GET',
    url: '/entries/today',
    cookies: { [sessionCookie.name]: sessionCookie.value },
  })
  const body = JSON.parse(res.payload)
  expect(body.entry.yesterday).toBe('New yesterday')
  expect(body.entry.today).toBe('New today')
})

test('empty blockers stores null — treated as not blocked', async () => {
  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'Done stuff', today: 'More stuff', blocked: '' },
  })

  const res = await app.inject({
    method: 'GET',
    url: '/entries/today',
    cookies: { [sessionCookie.name]: sessionCookie.value },
  })
  const body = JSON.parse(res.payload)
  expect(body.entry.blocked).toBeNull()
})

test('a past-day entry is not editable — POST /entry only touches today', async () => {
  const db = (app as any).db

  // Insert an entry directly for yesterday
  const pastId = newId()
  db.prepare(
    'INSERT INTO entries (id, user_id, team_id, date, yesterday, today, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(pastId, userId, teamId, YESTERDAY_STR, 'Past yesterday', 'Past today', null)

  // POST /entry (always bound to server today)
  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    payload: { yesterday: 'Today post', today: 'Today work', blocked: '' },
  })

  // Yesterday's entry must be unchanged
  const pastRow = db.prepare('SELECT * FROM entries WHERE id = ?').get(pastId)
  expect(pastRow.yesterday).toBe('Past yesterday')
  expect(pastRow.today).toBe('Past today')
  expect(pastRow.date).toBe(YESTERDAY_STR)
})

test('session user is always the owner — user_id from session, not request body', async () => {
  const db = (app as any).db

  await app.inject({
    method: 'POST',
    url: '/entry',
    cookies: { [sessionCookie.name]: sessionCookie.value },
    // Supply a fake user_id in the body — it must be ignored
    payload: { yesterday: 'Legit', today: 'Work', blocked: '', user_id: 'fake-id' },
  })

  const row = db
    .prepare('SELECT user_id FROM entries WHERE user_id = ? AND date = ?')
    .get(userId, todayStr())
  expect(row).toBeTruthy()
  expect(row.user_id).toBe(userId)

  const fakeRow = db
    .prepare("SELECT * FROM entries WHERE user_id = 'fake-id' AND date = ?")
    .get(todayStr())
  expect(fakeRow).toBeUndefined()
})
