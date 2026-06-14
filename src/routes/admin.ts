import type { FastifyInstance } from 'fastify'
import argon2 from 'argon2'
import type { DbTeam, DbUser } from '../types'
import { adminLayout, esc } from '../templates'
import { requireManager } from '../middleware/auth'
import { newId } from '../db'

// ─── Team list helper ───────────────────────────────────────────────────────

function teamOptions(db: FastifyInstance['db'], selected?: string): string {
  const teams = db.prepare('SELECT id, name FROM teams ORDER BY name').all() as DbTeam[]
  return teams
    .map(t => `<option value="${esc(t.id)}"${t.id === selected ? ' selected' : ''}>${esc(t.name)}</option>`)
    .join('\n')
}

// ─── Register all admin routes ──────────────────────────────────────────────

export function registerAdminRoutes(app: FastifyInstance): void {
  // Admin dashboard
  app.get('/admin', { preHandler: [requireManager] }, async (request, reply) => {
    const users = request.server.db
      .prepare('SELECT u.id, u.email, u.role, u.active, t.name AS team_name FROM users u JOIN teams t ON t.id = u.team_id ORDER BY u.email')
      .all() as (DbUser & { team_name: string })[]
    const teams = request.server.db
      .prepare('SELECT id, name FROM teams ORDER BY name')
      .all() as DbTeam[]

    const userRows = users.map(u => `<tr>
  <td>${esc(u.email)}</td>
  <td>${esc(u.role)}</td>
  <td>${esc(u.team_name)}</td>
  <td>${u.active ? 'Active' : 'Inactive'}</td>
  <td>
    <a href="/admin/users/${esc(u.id)}/assign-team">Move team</a>
    ${u.active ? `<form method="post" action="/admin/users/${esc(u.id)}/deactivate" style="display:inline"><button type="submit">Deactivate</button></form>` : ''}
  </td>
</tr>`).join('\n')

    const teamRows = teams.map(t => `<tr>
  <td>${esc(t.name)}</td>
  <td><a href="/admin/teams/${esc(t.id)}/rename">Rename</a></td>
</tr>`).join('\n')

    const body = `
<section>
  <h2>Users</h2>
  <a class="btn btn--primary" href="/admin/users/new">Create user</a>
  <table>
    <thead><tr><th>Email</th><th>Role</th><th>Team</th><th>Status</th><th>Actions</th></tr></thead>
    <tbody>${userRows}</tbody>
  </table>
</section>
<section>
  <h2>Teams</h2>
  <a class="btn btn--primary" href="/admin/teams/new">Create team</a>
  <table>
    <thead><tr><th>Name</th><th>Actions</th></tr></thead>
    <tbody>${teamRows}</tbody>
  </table>
</section>`
    reply.type('text/html').send(adminLayout({ title: 'Admin', body }))
  })

  // ── Create user ────────────────────────────────────────────────────────────

  app.get('/admin/users/new', { preHandler: [requireManager] }, async (request, reply) => {
    const body = createUserFormHtml({ db: request.server.db })
    reply.type('text/html').send(adminLayout({ title: 'Create user', body }))
  })

  app.post('/admin/users', { preHandler: [requireManager] }, async (request, reply) => {
    const body = request.body as {
      email?: string
      password?: string
      role?: string
      team_id?: string
    }
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''
    const role = body.role === 'manager' ? 'manager' : 'member'
    const team_id = body.team_id ?? ''

    const errors: Record<string, string> = {}
    if (!email) errors.email = 'Email is required.'
    if (!password || password.length < 6) errors.password = 'Password must be at least 6 characters.'
    if (!team_id) errors.team_id = 'Team is required.'

    const teamExists = team_id
      ? (request.server.db.prepare('SELECT id FROM teams WHERE id = ?').get(team_id) as { id: string } | undefined)
      : undefined
    if (team_id && !teamExists) errors.team_id = 'Invalid team.'

    if (Object.keys(errors).length > 0) {
      const formBody = createUserFormHtml({ db: request.server.db, values: { email, role, team_id }, errors })
      return reply.type('text/html').send(adminLayout({ title: 'Create user', body: formBody }))
    }

    const existing = request.server.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined
    if (existing) {
      const formBody = createUserFormHtml({ db: request.server.db, values: { email, role, team_id }, errors: { email: 'A user with that email already exists.' } })
      return reply.type('text/html').send(adminLayout({ title: 'Create user', body: formBody }))
    }

    const hash = await argon2.hash(password)
    request.server.db
      .prepare('INSERT INTO users (id, email, password_hash, role, team_id, active) VALUES (?, ?, ?, ?, ?, 1)')
      .run(newId(), email, hash, role, team_id)

    reply.redirect('/admin?success=user-created')
  })

  // ── Create team ────────────────────────────────────────────────────────────

  app.get('/admin/teams/new', { preHandler: [requireManager] }, async (_request, reply) => {
    reply.type('text/html').send(adminLayout({ title: 'Create team', body: createTeamFormHtml() }))
  })

  app.post('/admin/teams', { preHandler: [requireManager] }, async (request, reply) => {
    const body = request.body as { name?: string }
    const name = (body.name ?? '').trim()

    if (!name) {
      return reply.type('text/html').send(adminLayout({
        title: 'Create team',
        body: createTeamFormHtml({ errors: { name: 'Team name is required.' } }),
      }))
    }

    const existing = request.server.db
      .prepare('SELECT id FROM teams WHERE name = ?')
      .get(name) as { id: string } | undefined
    if (existing) {
      return reply.type('text/html').send(adminLayout({
        title: 'Create team',
        body: createTeamFormHtml({ errors: { name: 'A team with that name already exists.' } }),
      }))
    }

    request.server.db
      .prepare('INSERT INTO teams (id, name) VALUES (?, ?)')
      .run(newId(), name)

    reply.redirect('/admin?success=team-created')
  })

  // ── Rename team ────────────────────────────────────────────────────────────

  app.get<{ Params: { id: string } }>(
    '/admin/teams/:id/rename',
    { preHandler: [requireManager] },
    async (request, reply) => {
      const team = request.server.db
        .prepare('SELECT id, name FROM teams WHERE id = ?')
        .get(request.params.id) as DbTeam | undefined
      if (!team) return reply.code(404).send('Not found')

      reply.type('text/html').send(adminLayout({
        title: `Rename team: ${team.name}`,
        body: renameTeamFormHtml({ team }),
      }))
    }
  )

  app.post<{ Params: { id: string } }>(
    '/admin/teams/:id/rename',
    { preHandler: [requireManager] },
    async (request, reply) => {
      const team = request.server.db
        .prepare('SELECT id, name FROM teams WHERE id = ?')
        .get(request.params.id) as DbTeam | undefined
      if (!team) return reply.code(404).send('Not found')

      const body = request.body as { name?: string }
      const name = (body.name ?? '').trim()

      if (!name) {
        return reply.type('text/html').send(adminLayout({
          title: `Rename team: ${team.name}`,
          body: renameTeamFormHtml({ team, errors: { name: 'Team name is required.' } }),
        }))
      }

      request.server.db
        .prepare('UPDATE teams SET name = ? WHERE id = ?')
        .run(name, team.id)

      reply.redirect('/admin?success=team-renamed')
    }
  )

  // ── Assign / move user to team ─────────────────────────────────────────────

  app.get<{ Params: { id: string } }>(
    '/admin/users/:id/assign-team',
    { preHandler: [requireManager] },
    async (request, reply) => {
      const user = request.server.db
        .prepare('SELECT id, email, team_id FROM users WHERE id = ? AND active = 1')
        .get(request.params.id) as Pick<DbUser, 'id' | 'email' | 'team_id'> | undefined
      if (!user) return reply.code(404).send('Not found')

      reply.type('text/html').send(adminLayout({
        title: `Move ${user.email} to a team`,
        body: assignTeamFormHtml({ db: request.server.db, user }),
      }))
    }
  )

  app.post<{ Params: { id: string } }>(
    '/admin/users/:id/assign-team',
    { preHandler: [requireManager] },
    async (request, reply) => {
      const user = request.server.db
        .prepare('SELECT id, email, team_id FROM users WHERE id = ? AND active = 1')
        .get(request.params.id) as Pick<DbUser, 'id' | 'email' | 'team_id'> | undefined
      if (!user) return reply.code(404).send('Not found')

      const body = request.body as { team_id?: string }
      const team_id = body.team_id ?? ''

      const teamExists = team_id
        ? (request.server.db.prepare('SELECT id FROM teams WHERE id = ?').get(team_id) as { id: string } | undefined)
        : undefined
      if (!teamExists) {
        return reply.type('text/html').send(adminLayout({
          title: `Move ${user.email} to a team`,
          body: assignTeamFormHtml({ db: request.server.db, user, errors: { team_id: 'Invalid team.' } }),
        }))
      }

      request.server.db
        .prepare('UPDATE users SET team_id = ? WHERE id = ?')
        .run(team_id, user.id)

      reply.redirect('/admin?success=user-moved')
    }
  )

  // ── Deactivate user (nice-to-have story 20) ────────────────────────────────

  app.post<{ Params: { id: string } }>(
    '/admin/users/:id/deactivate',
    { preHandler: [requireManager] },
    async (request, reply) => {
      request.server.db
        .prepare('UPDATE users SET active = 0 WHERE id = ?')
        .run(request.params.id)
      reply.redirect('/admin?success=user-deactivated')
    }
  )
}

// ─── Form helpers ────────────────────────────────────────────────────────────

function fieldErr(errors: Record<string, string>, name: string): string {
  const msg = errors[name]
  return msg ? `<p class="field-error" id="${name}-err">${esc(msg)}</p>` : ''
}

function fieldClass(errors: Record<string, string>, name: string): string {
  return errors[name] ? 'field field--invalid' : 'field'
}

function createUserFormHtml(opts: {
  db: FastifyInstance['db']
  values?: { email?: string; role?: string; team_id?: string }
  errors?: Record<string, string>
}): string {
  const { db, values = {}, errors = {} } = opts
  return `<form class="form" method="post" action="/admin/users">
  <div class="form__row">
    <label class="form__label" for="email">Email</label>
    <input class="${fieldClass(errors, 'email')}" id="email" name="email" type="email"
           value="${esc(values.email)}"
           ${errors.email ? 'aria-invalid="true" aria-describedby="email-err"' : ''}>
    ${fieldErr(errors, 'email')}
  </div>
  <div class="form__row">
    <label class="form__label" for="password">Initial password</label>
    <input class="${fieldClass(errors, 'password')}" id="password" name="password" type="password"
           ${errors.password ? 'aria-invalid="true" aria-describedby="password-err"' : ''}>
    ${fieldErr(errors, 'password')}
  </div>
  <div class="form__row">
    <label class="form__label" for="role">Role</label>
    <select class="field" id="role" name="role">
      <option value="member"${values.role !== 'manager' ? ' selected' : ''}>Member</option>
      <option value="manager"${values.role === 'manager' ? ' selected' : ''}>Manager</option>
    </select>
  </div>
  <div class="form__row">
    <label class="form__label" for="team_id">Team</label>
    <select class="${fieldClass(errors, 'team_id')}" id="team_id" name="team_id"
            ${errors.team_id ? 'aria-invalid="true" aria-describedby="team_id-err"' : ''}>
      <option value="">— select —</option>
      ${teamOptions(db, values.team_id)}
    </select>
    ${fieldErr(errors, 'team_id')}
  </div>
  <div class="form__row">
    <button class="btn btn--primary" type="submit">Create user</button>
    <a class="btn btn--quiet" href="/admin">Cancel</a>
  </div>
</form>`
}

function createTeamFormHtml(opts: { errors?: Record<string, string> } = {}): string {
  const { errors = {} } = opts
  return `<form class="form" method="post" action="/admin/teams">
  <div class="form__row">
    <label class="form__label" for="name">Team name</label>
    <input class="${fieldClass(errors, 'name')}" id="name" name="name" type="text"
           ${errors.name ? 'aria-invalid="true" aria-describedby="name-err"' : ''}>
    ${fieldErr(errors, 'name')}
  </div>
  <div class="form__row">
    <button class="btn btn--primary" type="submit">Create team</button>
    <a class="btn btn--quiet" href="/admin">Cancel</a>
  </div>
</form>`
}

function renameTeamFormHtml(opts: { team: DbTeam; errors?: Record<string, string> }): string {
  const { team, errors = {} } = opts
  return `<form class="form" method="post" action="/admin/teams/${esc(team.id)}/rename">
  <div class="form__row">
    <label class="form__label" for="name">New name</label>
    <input class="${fieldClass(errors, 'name')}" id="name" name="name" type="text"
           value="${esc(team.name)}"
           ${errors.name ? 'aria-invalid="true" aria-describedby="name-err"' : ''}>
    ${fieldErr(errors, 'name')}
  </div>
  <div class="form__row">
    <button class="btn btn--primary" type="submit">Rename team</button>
    <a class="btn btn--quiet" href="/admin">Cancel</a>
  </div>
</form>`
}

function assignTeamFormHtml(opts: {
  db: FastifyInstance['db']
  user: Pick<DbUser, 'id' | 'email' | 'team_id'>
  errors?: Record<string, string>
}): string {
  const { db, user, errors = {} } = opts
  return `<form class="form" method="post" action="/admin/users/${esc(user.id)}/assign-team">
  <p>Moving <strong>${esc(user.email)}</strong> to a new team.</p>
  <div class="form__row">
    <label class="form__label" for="team_id">Team</label>
    <select class="${fieldClass(errors, 'team_id')}" id="team_id" name="team_id"
            ${errors.team_id ? 'aria-invalid="true" aria-describedby="team_id-err"' : ''}>
      ${teamOptions(db, user.team_id)}
    </select>
    ${fieldErr(errors, 'team_id')}
  </div>
  <div class="form__row">
    <button class="btn btn--primary" type="submit">Move to team</button>
    <a class="btn btn--quiet" href="/admin">Cancel</a>
  </div>
</form>`
}
