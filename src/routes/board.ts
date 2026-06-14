import type { FastifyInstance } from 'fastify'
import type { DbEntry, DbTeam, DbUser } from '../types'
import { layout, esc } from '../templates'
import { requireAuth } from '../middleware/auth'

function fmtDate(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00Z')
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

function fmtTime(isoStr: string): string {
  return new Date(isoStr).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function entryHtml(entry: DbEntry & { email: string }): string {
  const blockedClass = entry.blocked ? ' entry--blocked' : ''
  const badgeHtml = entry.blocked ? '<span class="badge--blocked">Blocked</span>' : ''
  return `<article class="entry${blockedClass}">
  <div class="entry__head">
    <span class="entry__author">${esc(entry.email)}</span>
    ${badgeHtml}
    <span class="entry__meta entry__meta--time">${esc(fmtTime(entry.created_at))}</span>
  </div>
  <div class="entry__fields">
    <div class="entry__field entry__field--yesterday">
      <div class="entry__field-label">Yesterday</div>
      <div class="entry__field-body">${esc(entry.yesterday ?? '')}</div>
    </div>
    <div class="entry__field entry__field--today">
      <div class="entry__field-label">Today</div>
      <div class="entry__field-body">${esc(entry.today ?? '')}</div>
    </div>
    <div class="entry__field entry__field--blockers">
      <div class="entry__field-label">Blockers</div>
      <div class="entry__field-body">${esc(entry.blocked ?? 'None.')}</div>
    </div>
  </div>
</article>`
}

export function registerBoardRoutes(app: FastifyInstance): void {
  app.get('/', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.sessionUser!
    const team = request.server.db
      .prepare('SELECT id, name FROM teams WHERE id = ?')
      .get(user.team_id) as DbTeam | undefined

    if (!team) {
      const body = `<div class="banner banner--error" role="alert">Couldn't load the board. Please refresh.</div>`
      return reply.type('text/html').send(layout({ title: 'Standup board', body }))
    }

    // All entries for the user's team, ordered by date desc then created_at desc
    const rows = request.server.db
      .prepare(`
        SELECT e.*, u.email
        FROM entries e
        JOIN users u ON u.id = e.user_id
        WHERE e.team_id = ?
        ORDER BY e.date DESC, e.created_at DESC
      `)
      .all(user.team_id) as (DbEntry & { email: string })[]

    const today = new Date().toISOString().slice(0, 10)

    // Roster for "no update yet" rows in today section
    const roster = request.server.db
      .prepare('SELECT id, email FROM users WHERE team_id = ? AND active = 1')
      .all(user.team_id) as Pick<DbUser, 'id' | 'email'>[]

    const postedTodayIds = new Set(rows.filter(e => e.date === today).map(e => e.user_id))
    const missingToday = roster.filter(u => !postedTodayIds.has(u.id))

    if (rows.length === 0 && missingToday.length === 0) {
      const body = `<div class="empty"><p>No standups yet. Be the first to post today's update.</p></div>`
      return reply.type('text/html').send(layout({ title: 'Standup board', teamName: team.name, isManager: user.role === 'manager', body }))
    }

    // Group by date
    const byDate = new Map<string, (DbEntry & { email: string })[]>()
    for (const entry of rows) {
      const arr = byDate.get(entry.date) ?? []
      arr.push(entry)
      byDate.set(entry.date, arr)
    }

    const sections: string[] = []
    let first = true
    for (const [date, entries] of byDate) {
      const isToday = date === today
      const cls = isToday ? 'board__section board__section--today' : 'board__section'
      const headerId = first ? 'today-h' : `day-${date}-h`
      const label = isToday ? `Today · ${fmtDate(date)}` : fmtDate(date)

      const noUpdateRows = isToday
        ? missingToday.map(u => `<div class="no-update"><span class="no-update__author">${esc(u.email)}</span><span class="no-update__label">No update yet</span></div>`).join('')
        : ''

      sections.push(`<section class="${cls}" aria-labelledby="${headerId}">
  <h2 class="board__section-title" id="${headerId}">${esc(label)}</h2>
  ${entries.map(entryHtml).join('\n')}
  ${noUpdateRows}
</section>`)
      first = false
    }

    // If no rows at all but there are roster members without entries today
    if (sections.length === 0 && missingToday.length > 0) {
      const noUpdateRows = missingToday.map(u => `<div class="no-update"><span class="no-update__author">${esc(u.email)}</span><span class="no-update__label">No update yet</span></div>`).join('')
      sections.push(`<section class="board__section board__section--today" aria-labelledby="today-h">
  <h2 class="board__section-title" id="today-h">Today · ${esc(fmtDate(today))}</h2>
  ${noUpdateRows}
</section>`)
    }

    const body = sections.join('\n')
    reply.type('text/html').send(layout({ title: 'Standup board', teamName: team.name, isManager: user.role === 'manager', body }))
  })
}
