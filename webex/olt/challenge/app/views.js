const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const when = ts => new Date(Number(ts)).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

function layout(user, csrf, title, body, { scripts = [] } = {}) {
  const nav = user
    ? `<nav class="links">
        <a href="/">Tickets</a>
        <a href="/tickets/new">New ticket</a>
        <a href="/settings">Settings</a>
        <form method="POST" action="/logout"><input type="hidden" name="_csrf" value="${esc(csrf)}"><button class="linkish">Sign out</button></form>
      </nav>`
    : `<nav class="links"><a href="/login">Sign in</a><a href="/register">Create account</a></nav>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${csrf ? `<meta name="csrf-token" content="${esc(csrf)}">` : ''}
<title>${esc(title)} · Tessera</title>
<link rel="icon" href="/static/favicon.svg">
<link rel="stylesheet" href="/static/style.css">
${user ? '<link rel="stylesheet" href="/theme.css">' : ''}
</head>
<body>
<header class="topbar">
  <a class="brand" href="/">tessera<span>helpdesk</span></a>
  ${nav}
</header>
<main class="content">
${body}
</main>
<footer class="foot">Tessera Helpdesk · <a href="/settings">${user ? '@' + esc(user.username) : 'guest'}</a></footer>
${scripts.map(s => `<script src="${s}" defer></script>`).join('\n')}
</body>
</html>`;
}

const hidden = csrf => `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;
const alert = msg => msg ? `<p class="alert">${esc(msg)}</p>` : '';

exports.login = (csrf, error) => layout(null, csrf, 'Sign in', `
<section class="panel narrow">
  <h1>Sign in</h1>
  ${alert(error)}
  <form method="POST" action="/login">
    ${hidden(csrf)}
    <label>Username <input name="username" autocomplete="username" required></label>
    <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
    <button type="submit">Sign in</button>
  </form>
  <p class="muted">No account? <a href="/register">Create one</a>.</p>
</section>`);

exports.register = (csrf, error) => layout(null, csrf, 'Create account', `
<section class="panel narrow">
  <h1>Create account</h1>
  ${alert(error)}
  <form method="POST" action="/register">
    ${hidden(csrf)}
    <label>Username <input name="username" required></label>
    <label>Password <input name="password" type="password" required></label>
    <button type="submit">Create account</button>
  </form>
</section>`);

exports.dashboard = (user, csrf, tickets, escalations) => {
  const staff = user.role === 'admin' || user.role === 'agent';
  const rows = tickets.map(t => `
    <li>
      <a href="/tickets/${esc(t.id)}">${esc(t.subject)}</a>
      <span class="muted">${staff ? '@' + esc(t.owner) + ' · ' : ''}${esc(t.status)} · ${when(t.createdAt)}</span>
    </li>`).join('');
  const esc_ = escalations.map(e => `<li><code>${esc(e.url)}</code> <span class="muted">by @${esc(e.by)} · ${when(e.ts)}</span></li>`).join('');
  return layout(user, csrf, 'Tickets', `
<h1>${staff ? 'Support queue' : 'Your tickets'}</h1>
<section class="panel">
  <h2>${staff ? 'Open tickets' : 'Recent'}</h2>
  ${rows ? `<ul class="list">${rows}</ul>` : '<p class="muted">Nothing here yet. <a href="/tickets/new">Open a ticket</a>.</p>'}
</section>
${staff ? `<section class="panel"><h2>Trust &amp; Safety escalations</h2>${esc_ ? `<ul class="list">${esc_}</ul>` : '<p class="muted">No escalations.</p>'}</section>` : ''}`);
};

exports.newTicket = (user, csrf, error) => layout(user, csrf, 'New ticket', `
<section class="panel">
  <h1>Open a ticket</h1>
  ${alert(error)}
  <form method="POST" action="/tickets" enctype="multipart/form-data">
    ${hidden(csrf)}
    <label>Subject <input name="subject" maxlength="120" required></label>
    <label>What happened? <textarea name="body" rows="6" required></textarea></label>
    <label>Screenshot <input type="file" name="attachment" accept="image/png,image/jpeg,image/gif,image/webp"></label>
    <button type="submit">Submit ticket</button>
  </form>
</section>`);

exports.ticket = (user, csrf, t, replies, href) => layout(user, csrf, t.subject, `
<p class="crumbs"><a href="/">Tickets</a> / #${esc(t.id)}</p>
<h1>${esc(t.subject)}</h1>
<section class="panel">
  <p class="muted">Opened by @${esc(t.owner)} · ${when(t.createdAt)} · <span class="status">${esc(t.status)}</span></p>
  <div class="body">${esc(t.body)}</div>
  ${t.attachment ? `<p class="attachment">Attachment: <a href="${esc(href || t.attachment)}" rel="noopener" target="_blank">${esc(decodeURIComponent(t.attachment.split('/').pop()))}</a></p>` : ''}
</section>
<section class="panel" id="replies">
  <h2>Conversation</h2>
  ${replies.map(r => `<div class="reply"><strong>@${esc(r.author)}</strong> <span class="muted">${when(r.ts)}</span><p>${esc(r.body)}</p></div>`).join('') || '<p class="muted">No replies yet.</p>'}
  <p id="live" class="muted" hidden>New activity on this ticket. <a href="">Refresh</a></p>
  <form method="POST" action="/tickets/${esc(t.id)}/replies">
    ${hidden(csrf)}
    <label>Reply <textarea name="body" rows="3" required></textarea></label>
    <button type="submit">Send</button>
  </form>
</section>
<section class="panel">
  <h2>Escalate</h2>
  <p class="muted">Something abusive in this ticket or its attachment? Send the link to Trust &amp; Safety.</p>
  <form method="POST" action="/escalate">
    ${hidden(csrf)}
    <label>Link <input name="url" value="${esc(t.attachment || '')}" placeholder="http://files.tessera.test/..."></label>
    <button type="submit">Escalate</button>
  </form>
</section>`, { scripts: ['/static/live.js'] });

exports.settings = (user, csrf, theme, error) => layout(user, csrf, 'Settings', `
<h1>Settings</h1>
<section class="panel">
  <h2>Appearance</h2>
  ${alert(error)}
  <form method="POST" action="/settings/theme" class="grid">
    ${hidden(csrf)}
    ${Object.entries({ primary: 'Top bar', onPrimary: 'Top bar text', accent: 'Links', surface: 'Panels', border: 'Borders', heading: 'Headings' })
      .map(([k, label]) => `<label>${label} <input name="${k}" value="${esc(theme[k])}"></label>`).join('')}
    <button type="submit">Save theme</button>
  </form>
</section>
<section class="panel">
  <h2>API access</h2>
  <p class="muted">Use this token with the <code>/api/v1</code> endpoints (<code>Authorization: Bearer …</code>).</p>
  <p><code class="token">${esc(user.apiToken)}</code></p>
  <form method="POST" action="/settings/token">${hidden(csrf)}<button type="submit" class="secondary">Regenerate token</button></form>
</section>`);

exports.message = (user, csrf, title, text) => layout(user, csrf, title, `
<section class="panel narrow"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Back to tickets</a></p></section>`);

exports.themeCss = t => `.topbar { background-color: ${t.primary} }
.topbar a, .topbar .linkish { color: ${t.onPrimary} }
.content a, .foot a { color: ${t.accent} }
.panel { background-color: ${t.surface} }
.panel, .topbar, .foot { border-color: ${t.border} }
h1, h2 { color: ${t.heading} }
`;
