import type { FastifyInstance } from 'fastify'
import type { DbEntry, DbTeam, DbUser } from '../types'
import { layout, esc } from '../templates'
import { requireAuth } from '../middleware/auth'
import { newId, todayStr } from '../db'

export function registerEntriesRoutes(app: FastifyInstance): void {
  // JSON API: current user's entry for today + "have you posted" state
  app.get('/entries/today', async (request, reply) => {
    const userId = request.session.get('userId') as string | undefined
    if (!userId) {
      return reply.code(401).send({ error: 'Not authenticated.' })
    }
    const user = request.server.db
      .prepare('SELECT id, email, role, team_id, active FROM users WHERE id = ? AND active = 1')
      .get(userId) as DbUser | undefined
    if (!user) {
      request.session.delete()
      return reply.code(401).send({ error: 'Not authenticated.' })
    }

    const entry = request.server.db
      .prepare('SELECT * FROM entries WHERE user_id = ? AND date = ?')
      .get(user.id, todayStr()) as DbEntry | undefined

    return reply.send({ posted: !!entry, entry: entry ?? null })
  })

  // Show entry form (or edit today's existing entry)
  app.get('/entry', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.sessionUser!
    const team = request.server.db
      .prepare('SELECT name FROM teams WHERE id = ?')
      .get(user.team_id) as Pick<DbTeam, 'name'> | undefined

    const today = todayStr()
    const existing = request.server.db
      .prepare('SELECT * FROM entries WHERE user_id = ? AND date = ?')
      .get(user.id, today) as DbEntry | undefined

    const query = request.query as { success?: string }
    const banner = query.success === '1'
      ? { type: 'success' as const, msg: 'Update posted for today.' }
      : undefined

    const body = entryFormHtml({ existing, teamDate: `${team?.name ?? ''} · ${today}` })
    reply.type('text/html').send(layout({
      title: 'Post your standup',
      teamName: team?.name,
      isManager: user.role === 'manager',
      banner,
      body,
    }))
  })

  // Create or update today's entry (one-per-day)
  app.post('/entry', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.sessionUser!
    const body = request.body as { yesterday?: string; today?: string; blocked?: string }

    const yesterday = (body.yesterday ?? '').trim()
    const today = (body.today ?? '').trim()
    const blocked = (body.blocked ?? '').trim() || null
    const dateStr = todayStr()

    const errors: Record<string, string> = {}
    if (!yesterday) errors.yesterday = 'What did you do yesterday? is required.'
    if (!today) errors.today = 'What are you doing today? is required.'

    const team = request.server.db
      .prepare('SELECT name FROM teams WHERE id = ?')
      .get(user.team_id) as Pick<DbTeam, 'name'> | undefined

    if (Object.keys(errors).length > 0) {
      const formBody = entryFormHtml({
        existing: { id: '', user_id: user.id, team_id: user.team_id, date: dateStr, yesterday, today, blocked, created_at: '' },
        teamDate: `${team?.name ?? ''} · ${dateStr}`,
        errors,
      })
      return reply.type('text/html').send(layout({
        title: 'Post your standup',
        teamName: team?.name,
        isManager: user.role === 'manager',
        body: formBody,
      }))
    }

    const existing = request.server.db
      .prepare('SELECT id FROM entries WHERE user_id = ? AND date = ?')
      .get(user.id, dateStr) as { id: string } | undefined

    if (existing) {
      request.server.db
        .prepare('UPDATE entries SET yesterday = ?, today = ?, blocked = ? WHERE id = ?')
        .run(yesterday, today, blocked, existing.id)
    } else {
      request.server.db
        .prepare('INSERT INTO entries (id, user_id, team_id, date, yesterday, today, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), user.id, user.team_id, dateStr, yesterday, today, blocked)
    }

    reply.redirect('/entry?success=1')
  })
}

function entryFormHtml(opts: {
  existing?: Partial<DbEntry>
  teamDate?: string
  errors?: Record<string, string>
}): string {
  const { existing, errors = {} } = opts
  const field = (name: keyof DbEntry, label: string, hint?: string) => {
    const value = (existing?.[name] as string | null | undefined) ?? ''
    const err = errors[name]
    const invalidAttrs = err ? ` class="field field--invalid" aria-invalid="true" aria-describedby="${name}-err"` : ` class="field"`
    const errHtml = err ? `<p class="field-error" id="${name}-err">${esc(err)}</p>` : ''
    const hintHtml = hint ? `<p class="form__hint">${esc(hint)}</p>` : ''
    return `<div class="form__row">
  <label class="form__label" for="${name}">${esc(label)}</label>
  <textarea${invalidAttrs} id="${name}" name="${name}">${esc(value)}</textarea>
  ${errHtml}
  ${hintHtml}
</div>`
  }

  return `<form class="form" method="post" action="/entry">
  ${field('yesterday', 'What did you do yesterday?')}
  ${field('today', 'What are you doing today?')}
  ${field('blocked', 'Anything blocking you?', 'Leave focused on your blocker if you have one — it gets flagged on the board.')}
  <div class="form__row">
    <button class="btn btn--primary" type="submit">Post update</button>
    <a class="btn btn--quiet" href="/">Cancel</a>
  </div>
</form>`
}
