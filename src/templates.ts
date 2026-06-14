function esc(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

interface LayoutOpts {
  title: string
  teamName?: string
  banner?: { type: 'success' | 'error'; msg: string }
  isManager?: boolean
  body: string
}

export function layout(opts: LayoutOpts): string {
  const { title, teamName, banner, isManager, body } = opts
  const bannerHtml = banner
    ? `<div class="banner banner--${banner.type}" role="${banner.type === 'success' ? 'status' : 'alert'}">${esc(banner.msg)}</div>`
    : ''
  const adminLink = isManager
    ? `<a href="/admin">Admin</a>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} — Async Standup</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div class="page">
    <header class="site-header">
      <nav>
        <a href="/">Board</a>
        <a href="/entry">Post update</a>
        ${adminLink}
        <form method="post" action="/logout" style="display:inline">
          <button class="btn btn--quiet" type="submit">Log out</button>
        </form>
      </nav>
      <h1>${esc(title)}</h1>
      ${teamName ? `<span class="team-name">${esc(teamName)}</span>` : ''}
    </header>
    ${bannerHtml}
    ${body}
  </div>
</body>
</html>`
}

export function loginPage(opts: { error?: string } = {}): string {
  const errorHtml = opts.error
    ? `<div class="banner banner--error" role="alert">${esc(opts.error)}</div>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Log in — Async Standup</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div class="page">
    <header class="site-header"><h1>Log in</h1></header>
    ${errorHtml}
    <form class="form" method="post" action="/login">
      <div class="form__row">
        <label class="form__label" for="email">Email</label>
        <input class="field" id="email" name="email" type="email" required autocomplete="email">
      </div>
      <div class="form__row">
        <label class="form__label" for="password">Password</label>
        <input class="field" id="password" name="password" type="password" required autocomplete="current-password">
      </div>
      <div class="form__row">
        <button class="btn btn--primary" type="submit">Log in</button>
      </div>
    </form>
  </div>
</body>
</html>`
}

export function adminLayout(opts: {
  title: string
  banner?: { type: 'success' | 'error'; msg: string }
  body: string
}): string {
  const bannerHtml = opts.banner
    ? `<div class="banner banner--${opts.banner.type}" role="${opts.banner.type === 'success' ? 'status' : 'alert'}">${esc(opts.banner.msg)}</div>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(opts.title)} — Admin — Async Standup</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div class="page">
    <header class="site-header">
      <nav>
        <a href="/">Board</a>
        <a href="/admin">Admin</a>
        <form method="post" action="/logout" style="display:inline">
          <button class="btn btn--quiet" type="submit">Log out</button>
        </form>
      </nav>
      <h1>${esc(opts.title)}</h1>
    </header>
    ${bannerHtml}
    ${opts.body}
  </div>
</body>
</html>`
}

export { esc }
