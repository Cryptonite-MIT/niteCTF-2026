const { ELEMENTS } = require('./markup');

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const dataBlock = o => JSON.stringify(o)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = n => String(n).padStart(2, '0');
function stamp(ts) {
  const d = new Date(Number(ts));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
const when = ts => `<time datetime="${new Date(Number(ts)).toISOString()}" title="${stamp(ts)}">${stamp(ts)}</time>`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const kb = bytes => bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;

const STATUS = {
  draft: ['Draft', 'neutral'],
  submitted: ['With the desk', 'info'],
  waiting: ['Waiting', 'info'],
  opened: ['Opened', 'neutral'],
  accepted: ['Accepted', 'good'],
  returned: ['Returned', 'warn'],
};
const badge = s => { const [label, tone] = STATUS[s] || STATUS.draft; return `<span class="badge badge-${tone}">${label}</span>`; };
const csrfField = c => `<input type="hidden" name="_csrf" value="${esc(c.csrf)}">`;

const LOGO = `<svg class="logo-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 10h7M9 13.5h7M9 17h4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

function open(c, title) {
  const theme = c.user ? c.user.theme : 'light';
  const head = `<!DOCTYPE html>
<html lang="en" data-theme="${esc(theme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${c.user ? `<meta name="csrf-token" content="${esc(c.csrf)}">` : ''}
<title>${esc(title)} · Palimpsest</title>
<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/static/css/app.css">
</head>
`;
  if (c.bare) return head + '<body class="print">\n';
  if (!c.user) return head + '<body class="auth">\n';
  return head + `<body class="app">
<header class="topbar">
  <a class="brand" href="/notes">${LOGO}<span>Palimpsest</span></a>
  <form class="search" action="/notes" method="GET" role="search">
    <input type="search" name="q" value="${esc(c.q || '')}" placeholder="Search notes" aria-label="Search notes">
  </form>
  <details class="account">
    <summary><span class="avatar">${esc(c.user.display.slice(0, 1).toUpperCase())}</span><span class="account-name">${esc(c.user.display)}</span></summary>
    <div class="menu">
      <div class="menu-head">Signed in as <strong>${esc(c.user.name)}</strong></div>
      <a href="/settings">Settings</a>
      <form method="POST" action="/logout">${csrfField(c)}<button type="submit">Sign out</button></form>
    </div>
  </details>
</header>
<div class="shell">
${sidebar(c)}
<main class="content">
${c.flash ? `<div class="flash" role="status">${esc(c.flash)}</div>` : ''}`;
}

function sidebar(c) {
  const lib = c.library || { tags: [] };
  const item = (key, href, label, count) => `<a class="nav-item${c.active === key ? ' active' : ''}" href="${href}"><span>${label}</span>${count === undefined ? '' : `<span class="count">${count}</span>`}</a>`;
  return `<aside class="sidebar">
  <a class="btn btn-primary btn-block" href="/notes/new">New note</a>
  <nav class="nav-group" aria-label="Library">
    <div class="nav-label">Library</div>
    ${item('all', '/notes', 'All notes', lib.all)}
    ${item('pinned', '/notes?view=pinned', 'Pinned', lib.pinned)}
    ${item('submitted', '/notes?view=submitted', 'Sent to archive', lib.submitted)}
  </nav>
  ${lib.tags.length ? `<nav class="nav-group" aria-label="Tags">
    <div class="nav-label">Tags</div>
    ${lib.tags.map(([t, n]) => item(`tag:${t}`, `/notes?tag=${encodeURIComponent(t)}`, `# ${esc(t)}`, n)).join('\n    ')}
  </nav>` : ''}
  ${c.user.role === 'archivist' ? `<nav class="nav-group" aria-label="Archive">
    <div class="nav-label">Archive</div>
    ${item('desk', '/desk', 'Archive desk')}
  </nav>` : ''}
  <nav class="nav-group nav-bottom" aria-label="Account">
    ${item('settings', '/settings', 'Settings')}
  </nav>
</aside>`;
}

function close(c, scripts = [], shared = true) {
  const all = shared ? ['/static/js/app.js', ...scripts] : scripts;
  const tags = all.map(s => `<script nonce="${c.nonce}" src="${s}"></script>`).join('\n');
  if (c.bare || !c.user) return `\n${tags}\n</body>\n</html>\n`;
  return `
</main>
</div>
<footer class="footer"><span>Palimpsest 4.2.1</span><span>Archive Services</span></footer>
${tags}
</body>
</html>
`;
}

const page = (c, title, body, scripts) => open(c, title) + body + close(c, scripts);
const slot = (name, fallback) => `<?start name="${name}">${fallback}<?end>`;
const patch = (name, html) => `<template for="${name}">${html}</template>\n`;
const errors = list => list && list.length ? `<div class="alert" role="alert"><strong>We could not save this note.</strong><ul>${list.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '';

function authCard(c, { heading, sub, action, button, error, username, next, footer }) {
  return page(c, heading, `
<div class="auth-wrap">
  <a class="brand brand-lg" href="/login">${LOGO}<span>Palimpsest</span></a>
  <div class="card auth-card">
    <h1>${heading}</h1>
    <p class="muted">${sub}</p>
    ${error ? `<div class="alert" role="alert">${esc(error)}</div>` : ''}
    <form method="POST" action="${action}" class="stack">
      ${csrfField(c)}
      ${next ? `<input type="hidden" name="next" value="${esc(next)}">` : ''}
      <label class="field"><span>Username</span><input name="username" value="${esc(username || '')}" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="field"><span>Password</span><input name="password" type="password" autocomplete="${action === '/login' ? 'current-password' : 'new-password'}" required></label>
      <button class="btn btn-primary btn-block" type="submit">${button}</button>
    </form>
  </div>
  <p class="auth-foot">${footer}</p>
</div>`);
}

exports.login = (c, o) => authCard(c, { ...o, heading: 'Sign in', sub: 'Welcome back. Your notes are where you left them.', action: '/login', button: 'Sign in', footer: 'New here? <a href="/register">Create an account</a>' });
exports.register = (c, o) => authCard(c, { ...o, heading: 'Create your account', sub: 'Notes for field teams, written in plain HTML.', action: '/register', button: 'Create account', footer: 'Already have an account? <a href="/login">Sign in</a>' });

exports.notesShell = (c, { q, tag, view, count }) => {
  const heading = q ? `Results for "${esc(q)}"` : tag ? `# ${esc(tag)}` : view === 'pinned' ? 'Pinned' : view === 'submitted' ? 'Sent to archive' : 'All notes';
  return `
<div class="page-head">
  <div><h1>${heading}</h1><p class="muted">${plural(count, 'note')}</p></div>
  ${q || tag ? '<a class="btn" href="/notes">Clear filter</a>' : '<a class="btn btn-primary" href="/notes/new">New note</a>'}
</div>
<section class="card list-card">${slot('note-list', '<div class="placeholder">Loading notes...</div>')}</section>`;
};

exports.noteRows = (notes, { q, tag }) => {
  if (!notes.length) {
    if (q || tag) return '<div class="empty"><h2>Nothing matches</h2><p>Try a different word or clear the filter.</p></div>';
    return '<div class="empty"><h2>No notes yet</h2><p>Notes are written in HTML. Start with a heading and a few lines.</p><a class="btn btn-primary" href="/notes/new">Write your first note</a></div>';
  }
  return `<ul class="note-rows">${notes.map(n => `
  <li class="note-row">
    <a class="note-link" href="/notes/${esc(n.id)}">
      <div class="note-row-top">
        <span class="note-title">${n.pinned ? '<span class="pin" title="Pinned">Pinned</span>' : ''}${esc(n.title)}</span>
        ${n.status !== 'draft' ? badge(n.status) : ''}
      </div>
      <p class="note-excerpt">${esc(n.text.slice(0, 180)) || '<span class="muted">Empty note</span>'}</p>
      <div class="note-meta">${when(n.updated)}<span>${plural(n.words, 'word')}</span>${n.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    </a>
  </li>`).join('')}
</ul>`;
};

exports.noteShell = (c, note, revisions) => {
  const mine = c.user.name === note.owner;
  return `
<div class="page-head">
  <div>
    <div class="crumbs"><a href="/notes">Notes</a><span>/</span><span>${esc(note.title)}</span></div>
    <h1>${esc(note.title)}</h1>
    <p class="muted">Edited ${when(note.updated)} · ${plural(note.words, 'word')} · ${kb(note.bytes)}</p>
  </div>
  <div class="actions">
    ${mine ? `<a class="btn btn-primary" href="/notes/${esc(note.id)}/edit">Edit</a>` : ''}
    <details class="dropdown">
      <summary class="btn">More</summary>
      <div class="menu menu-right">
        ${mine ? `<form method="POST" action="/notes/${esc(note.id)}/pin">${csrfField(c)}<button type="submit">${note.pinned ? 'Unpin' : 'Pin to top'}</button></form>` : ''}
        ${mine ? `<a href="/notes/${esc(note.id)}/history">Version history <span class="count">${revisions}</span></a>` : ''}
        <a href="/notes/${esc(note.id)}/print" target="_blank" rel="noopener">Print view</a>
        <a href="/notes/${esc(note.id)}/export">Download HTML</a>
        ${mine ? `<form method="POST" action="/notes/${esc(note.id)}/delete" data-confirm="Delete this note and its history? This cannot be undone.">${csrfField(c)}<button type="submit" class="danger">Delete note</button></form>` : ''}
      </div>
    </details>
  </div>
</div>
<div class="note-layout">
  <article class="card note-card">
    ${note.tags.length ? `<div class="tag-row">${note.tags.map(t => `<a class="tag" href="/notes?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
    <div id="note-body" class="prose font-${esc(c.user.font)}"></div>
    <noscript><p class="muted">Turn on JavaScript to read this note, or use the print view.</p></noscript>
  </article>
  <aside class="note-side">
    <section class="card side-card">
      <h2>Outline</h2>
      <ol id="outline" class="outline"><li class="muted">No headings</li></ol>
    </section>
    <section class="card side-card">
      <h2>Archive</h2>
      <p class="status-line">${badge(note.status)}</p>
      <p class="muted small">Finished notes can be sent to the archive desk for the permanent collection. An archivist reads every submission.</p>
      ${mine ? `<form method="POST" action="/notes/${esc(note.id)}/submit">${csrfField(c)}<button class="btn btn-block" type="submit">${note.status === 'draft' ? 'Send to archive desk' : 'Send again'}</button></form>` : ''}
    </section>
  </aside>
</div>
<section class="card comments" id="comments">
  <h2>Comments</h2>
  ${slot('comments', '<p class="placeholder">Loading comments...</p>')}
  <form method="POST" action="/notes/${esc(note.id)}/comments" class="comment-form">
    ${csrfField(c)}
    <textarea name="text" rows="3" maxlength="2000" placeholder="Leave a comment" required></textarea>
    <button class="btn" type="submit">Comment</button>
  </form>
</section>
<script type="application/json" id="note-data">${dataBlock({ id: note.id, body: note.body })}</script>`;
};

exports.comments = list => list.length
  ? `<ul class="comment-list">${list.map(m => `<li class="comment"><div class="comment-head"><span class="avatar avatar-sm">${esc((m.display || m.by).slice(0, 1).toUpperCase())}</span><strong>${esc(m.display || m.by)}</strong><span class="muted">${when(m.ts)}</span></div><p>${esc(m.text)}</p></li>`).join('')}</ul>`
  : '<p class="muted">No comments yet.</p>';

exports.editor = (c, note, problems) => {
  const editing = Boolean(note.id);
  const groups = [['Text', 'p h1 h2 h3 h4 b i u s em strong small mark code kbd abbr sub sup br hr'], ['Blocks', 'div span pre blockquote figure figcaption details summary'], ['Lists and tables', 'ul ol li dl dt dd table caption thead tbody tfoot tr td th'], ['Forms', 'label input select option optgroup']];
  const known = new Set(Object.keys(ELEMENTS));
  return page(c, editing ? `Edit ${note.title}` : 'New note', `
<div class="page-head">
  <div>
    <div class="crumbs"><a href="/notes">Notes</a><span>/</span><span>${editing ? esc(note.title) : 'New note'}</span></div>
    <h1>${editing ? 'Edit note' : 'New note'}</h1>
  </div>
</div>
${errors(problems)}
<div class="editor-layout">
  <form method="POST" action="${editing ? `/notes/${esc(note.id)}` : '/notes'}" class="card editor-card" id="editor">
    ${csrfField(c)}
    <input class="title-input" name="title" maxlength="120" value="${esc(note.title)}" placeholder="Title" aria-label="Title" required>
    <input class="tags-input" name="tags" value="${esc(note.tags.join(', '))}" placeholder="Tags, separated by commas" aria-label="Tags">
    <div class="toolbar" role="toolbar" aria-label="Insert">
      <button type="button" data-wrap="strong" title="Bold">B</button>
      <button type="button" data-wrap="em" title="Italic"><i>I</i></button>
      <button type="button" data-wrap="code" title="Inline code">&lt;/&gt;</button>
      <span class="sep"></span>
      <button type="button" data-wrap="h2" title="Heading">H2</button>
      <button type="button" data-wrap="h3" title="Subheading">H3</button>
      <button type="button" data-wrap="blockquote" title="Quote">Quote</button>
      <span class="sep"></span>
      <button type="button" data-snippet="list" title="List">List</button>
      <button type="button" data-snippet="checklist" title="Checklist">Checklist</button>
      <button type="button" data-snippet="table" title="Table">Table</button>
      <button type="button" data-snippet="status" title="Status picker">Status</button>
    </div>
    <textarea class="source font-${esc(c.user.font)}" name="body" id="body" rows="22" spellcheck="false" aria-label="Note body">${esc(note.body)}</textarea>
    <div class="editor-foot">
      <span class="muted small">Ctrl+S to save · <span id="byte-count"></span></span>
      <div class="actions">
        <a class="btn" href="${editing ? `/notes/${esc(note.id)}` : '/notes'}">Cancel</a>
        <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Create note'}</button>
      </div>
    </div>
  </form>
  <aside class="card side-card help">
    <h2>Writing in Palimpsest</h2>
    <p class="small">Notes are written in HTML. Every save is checked against the elements below, and notes that use anything else are not saved.</p>
    ${groups.map(([label, list]) => `<h3>${label}</h3><p class="tag-cloud">${list.split(' ').filter(t => known.has(t)).map(t => `<code>${t}</code>`).join(' ')}</p>`).join('')}
    <p class="small muted">Links must use https, a path on this site or a #fragment. Inputs must be checkboxes.</p>
  </aside>
</div>`, ['/static/js/editor.js']);
};

exports.history = (c, note, revs) => page(c, `History of ${note.title}`, `
<div class="page-head">
  <div>
    <div class="crumbs"><a href="/notes">Notes</a><span>/</span><a href="/notes/${esc(note.id)}">${esc(note.title)}</a><span>/</span><span>History</span></div>
    <h1>Version history</h1>
    <p class="muted">The last 20 versions are kept. Restoring a version saves the current text as a new version first.</p>
  </div>
</div>
<section class="card list-card">
  <ul class="note-rows">
    <li class="note-row"><div class="rev-row"><div><strong>Current version</strong><div class="muted small">${when(note.updated)}</div></div>${badge(note.status)}</div></li>
    ${revs.map((r, i) => `<li class="note-row"><a class="rev-row" href="/notes/${esc(note.id)}/history/${i}"><div><strong>${esc(r.title)}</strong><div class="muted small">${when(r.ts)} · ${kb(Buffer.byteLength(r.body))}</div></div><span class="btn btn-sm">View</span></a></li>`).join('')}
  </ul>
  ${revs.length ? '' : '<div class="empty"><p>No earlier versions yet. They appear here after you edit the note.</p></div>'}
</section>`);

exports.revision = (c, note, rev, n) => page(c, `Version of ${note.title}`, `
<div class="page-head">
  <div>
    <div class="crumbs"><a href="/notes">Notes</a><span>/</span><a href="/notes/${esc(note.id)}">${esc(note.title)}</a><span>/</span><a href="/notes/${esc(note.id)}/history">History</a><span>/</span><span>${stamp(rev.ts)}</span></div>
    <h1>${esc(rev.title)}</h1>
    <p class="muted">Saved ${when(rev.ts)}</p>
  </div>
  <form method="POST" action="/notes/${esc(note.id)}/history/${n}/restore" data-confirm="Restore this version? The current text will be kept in history.">${csrfField(c)}<button class="btn btn-primary" type="submit">Restore this version</button></form>
</div>
<section class="card"><pre class="source-view">${esc(rev.body)}</pre></section>`);

exports.printShell = (c, note) => `
<div class="print-bar"><a href="/notes/${esc(note.id)}">Back to note</a><span class="muted">Print view · ${esc(note.title)}</span></div>
<main class="paper-wrap"><article class="paper">${slot('document', '<p class="placeholder">Preparing document...</p>')}</article></main>`;

exports.paper = note => `<header class="paper-head"><h1>${esc(note.title)}</h1><p class="byline">${esc(note.owner)} · ${stamp(note.updated)}</p></header><div class="prose paper-body">${note.body}</div>`;
exports.missingPaper = () => '<div class="empty"><p>The author deleted this note after sending it.</p></div>';

exports.deskShell = c => `
<div class="page-head"><div><h1>Archive desk</h1><p class="muted">Submissions from the last six hours, newest first.${c.shiftSince ? ` Shift started ${stamp(c.shiftSince)}.` : ''}</p></div></div>
<div class="desk-layout">
  <section class="card list-card">${slot('desk-queue', '<div class="placeholder">Loading queue...</div>')}</section>
  <aside class="card side-card">
    <h2>Escrow key</h2>
    <p class="small muted">Break-glass credential for the permanent collection. Revealing it is logged against your account.</p>
    <button class="btn btn-block" type="button" id="escrow-reveal">Reveal key</button>
    <pre class="escrow" id="escrow-value" hidden></pre>
  </aside>
</div>`;

exports.deskRows = subs => subs.length
  ? `<ul class="note-rows">${subs.map(s => `<li class="note-row"><a class="note-link" href="/desk/${esc(s.id)}"><div class="note-row-top"><span class="note-title">${esc(s.title)}</span>${badge(s.status)}</div><div class="note-meta"><span>${esc(s.owner)}</span>${when(s.ts)}</div></a></li>`).join('')}</ul>`
  : '<div class="empty"><h2>The queue is empty</h2><p>New submissions appear here as they arrive.</p></div>';

exports.viewerOpen = (c, title) => `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/static/css/app.css">
</head>
<body class="viewer">
<article class="paper">${slot('submission', '<p class="placeholder">Loading submission...</p>')}</article>
`;

exports.review = (c, sub, viewer) => page(c, `Review: ${sub.title}`, `
<div class="page-head">
  <div>
    <div class="crumbs"><a href="/desk">Archive desk</a><span>/</span><span>${esc(sub.title)}</span></div>
    <h1>Review submission</h1>
    <p class="muted">Sent by ${esc(sub.owner)} · ${when(sub.ts)}</p>
  </div>
  ${badge(sub.status)}
</div>
<div class="desk-layout">
  <section class="card paper-card"><iframe id="submission" class="paper-frame" src="${esc(viewer)}" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer" title="Submission"></iframe></section>
  <aside class="card side-card">
    <h2>Decision</h2>
    <form method="POST" action="/desk/${esc(sub.id)}/decision" class="stack">
      ${csrfField(c)}
      <label class="field"><span>Note to the author</span><textarea name="remark" rows="4" maxlength="2000" placeholder="Optional"></textarea></label>
      <div class="actions"><button class="btn btn-primary" name="decision" value="accept" type="submit">Accept</button><button class="btn" name="decision" value="return" type="submit">Return</button></div>
    </form>
  </aside>
</div>`, ['/static/js/review.js']);

exports.settings = (c, { error }) => page(c, 'Settings', `
<div class="page-head"><div><h1>Settings</h1><p class="muted">Signed in as ${esc(c.user.name)}</p></div></div>
<div class="settings-grid">
  <section class="card">
    <h2>Preferences</h2>
    <form method="POST" action="/settings" class="stack">
      ${csrfField(c)}
      <label class="field"><span>Display name</span><input name="display" maxlength="40" value="${esc(c.user.display)}"></label>
      <label class="field"><span>Theme</span><select name="theme">${[['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}"${c.user.theme === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Editor font</span><select name="font">${[['mono', 'Monospace'], ['sans', 'Proportional']].map(([v, l]) => `<option value="${v}"${c.user.font === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div><button class="btn btn-primary" type="submit">Save preferences</button></div>
    </form>
  </section>
  <section class="card">
    <h2>Password</h2>
    ${error ? `<div class="alert" role="alert">${esc(error)}</div>` : ''}
    <form method="POST" action="/settings/password" class="stack">
      ${csrfField(c)}
      <label class="field"><span>Current password</span><input name="current_password" type="password" autocomplete="current-password" required></label>
      <label class="field"><span>New password</span><input name="new_password" type="password" autocomplete="new-password" minlength="8" required></label>
      <div><button class="btn" type="submit">Update password</button></div>
    </form>
  </section>
</div>`);

exports.message = (c, title, text) => {
  if (!c.user) return page(c, title, `<div class="auth-wrap"><a class="brand brand-lg" href="/login">${LOGO}<span>Palimpsest</span></a><div class="card auth-card"><h1>${esc(title)}</h1><p class="muted">${esc(text)}</p><a class="btn btn-block" href="/login">Go to sign in</a></div></div>`);
  return page(c, title,`<div class="empty empty-page"><h1>${esc(title)}</h1><p>${esc(text)}</p><a class="btn" href="/notes">Back to notes</a></div>`);
};

Object.assign(exports, { open, close, patch, esc });
