const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const RedisStore = require('connect-redis').default;
const { createClient } = require('redis');
const { validate, stats } = require('./markup');
const views = require('./views');

const PORT = Number(process.env.PORT || 3000);
const ESCROW_KEY = process.env.FLAG || 'nite{placeholder}';

const redis = createClient({ url: process.env.REDIS_URL || 'redis://redis:6379' });
redis.on('error', () => {});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const VIEWER = 'render.';
const onViewer = req => req.hostname.startsWith(VIEWER);
const viewerOrigin = req => `${req.protocol}://${VIEWER}${req.get('host')}`;
const siteOrigin = req => `${req.protocol}://${req.get('host').slice(VIEWER.length)}`;

app.use((req, res, next) => {
  res.locals.nonce = crypto.randomBytes(18).toString('base64');
  const viewer = onViewer(req);
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'nonce-${res.locals.nonce}' 'strict-dynamic'`,
      "style-src 'self'",
      "img-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      viewer ? "frame-src 'none'" : `frame-src ${viewerOrigin(req)}`,
      viewer ? `frame-ancestors ${siteOrigin(req)}` : "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  next();
});

app.use('/static', express.static(path.join(__dirname, 'public'), { index: false, cacheControl: false }));

app.use((req, res, next) => {
  if (!onViewer(req)) return next();
  const m = /^\/v\/([a-f0-9]{32})$/.exec(req.path);
  if (req.method !== 'GET' || !m) return res.status(404).type('text/plain').send('Not found');
  (async () => {
    const sub = await redis.hGetAll(`sub:${await redis.get(`viewer:${m[1]}`) || 'none'}`);
    if (!sub.id) return res.status(404).type('text/plain').send('This preview link has expired.');
    const c = { nonce: res.locals.nonce, bare: true };
    res.type('html');
    res.write(views.viewerOpen(c, sub.title));
    const note = await loadNote(sub.note);
    res.write(views.patch('submission', note ? views.paper(note) : views.missingPaper()));
    res.end(views.close(c, ['/static/js/viewer.js'], false));
  })().catch(next);
});

let sessions = null;
app.use((req, res, next) => sessions(req, res, next));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(express.json({ limit: '16kb' }));

const THEMES = ['light', 'dark'];
const FONTS = ['mono', 'sans'];
const NOTE_ID = /^[a-f0-9]{16}$/;
const newId = () => crypto.randomBytes(8).toString('hex');
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function loadUser(name) {
  if (!name) return null;
  const u = await redis.hGetAll(`user:${name}`);
  if (!u.password) return null;
  return {
    name,
    role: u.role,
    display: u.display || name,
    theme: THEMES.includes(u.theme) ? u.theme : 'light',
    font: FONTS.includes(u.font) ? u.font : 'mono',
  };
}

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}
function passwordMatches(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(String(pw), salt, 32), Buffer.from(hash, 'hex'));
}
async function createUser(name, password, role = 'member') {
  if (!await redis.hSetNX(`user:${name}`, 'password', hashPassword(password))) return false;
  await redis.hSet(`user:${name}`, { role, display: name, theme: 'light', font: 'mono', created: Date.now() });
  return true;
}

function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(16).toString('hex');
  return req.session.csrf;
}
function tokensMatch(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a.length > 0 && a.length === b.length &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

async function loadNote(id) {
  if (!NOTE_ID.test(String(id))) return null;
  const n = await redis.hGetAll(`note:${id}`);
  if (!n.id) return null;
  return { ...n, tags: n.tags ? n.tags.split(',') : [], pinned: n.pinned === '1', status: n.status || 'draft' };
}
async function notesOf(name) {
  const ids = await redis.lRange(`notes:${name}`, 0, 199);
  return (await Promise.all(ids.map(loadNote))).filter(Boolean);
}
const parseTags = s => [...new Set(String(s || '').toLowerCase().split(',').map(t => t.trim().replace(/\s+/g, '-'))
  .filter(t => /^[a-z0-9][a-z0-9-]{0,23}$/.test(t)))].slice(0, 8);
const canRead = (user, note) => Boolean(user && note && (note.owner === user.name || user.role === 'archivist'));
const owns = (user, note) => Boolean(user && note && note.owner === user.name);

function library(notes) {
  const tags = new Map();
  for (const n of notes) for (const t of n.tags) tags.set(t, (tags.get(t) || 0) + 1);
  return {
    all: notes.length,
    pinned: notes.filter(n => n.pinned).length,
    submitted: notes.filter(n => n.status !== 'draft').length,
    tags: [...tags].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12),
  };
}

app.use(asyncRoute(async (req, res, next) => {
  req.user = await loadUser(req.session.user);
  next();
}));

app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const api = req.path.startsWith('/api/');
  const sent = api ? req.get('x-csrf-token') : req.body && req.body._csrf;
  if (tokensMatch(sent, req.session.csrf)) return next();
  if (api) return res.status(403).json({ error: 'invalid_csrf' });
  res.status(403).send(views.message(ctx(req, res), 'Session expired', 'Your form was open for too long. Go back, reload the page and try again.'));
});

function ctx(req, res, extra = {}) {
  const c = { user: req.user, csrf: csrfToken(req), nonce: res.locals.nonce, path: req.path, flash: req.session.flash, ...extra };
  delete req.session.flash;
  return c;
}
async function appCtx(req, res, extra = {}) {
  return ctx(req, res, { library: library(await notesOf(req.user.name)), ...extra });
}

const signedIn = (req, res, next) => req.user ? next() : res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
const archivist = (req, res, next) => req.user && req.user.role === 'archivist' ? next()
  : res.status(404).send(views.message(ctx(req, res), 'Page not found', 'We could not find that page.'));
const notFound = (req, res) => res.status(404).send(views.message(ctx(req, res), 'Page not found', 'We could not find that page.'));

async function stream(res, c, title, shell, regions, scripts = []) {
  res.type('html');
  res.write(views.open(c, title) + shell);
  for (const [name, render] of regions) res.write(views.patch(name, await render()));
  res.end(views.close(c, scripts));
}

async function currentShift() {
  const fresh = `${crypto.randomBytes(16).toString('hex')}:${Date.now()}`;
  await redis.set('desk:shift', fresh, { NX: true, EX: 3600 });
  const [code, started] = (await redis.get('desk:shift') || fresh).split(':');
  return { code, started: Number(started) };
}

function safeNext(value) {
  const n = String(value || '');
  return /^\/[a-z0-9/_-]*$/i.test(n) && !n.startsWith('//') ? n : '/notes';
}

app.get('/', (req, res) => res.redirect(req.user ? '/notes' : '/login'));

app.get('/login', (req, res) => {
  if (req.user) return res.redirect('/notes');
  res.send(views.login(ctx(req, res), { next: safeNext(req.query.next) }));
});
app.post('/login', asyncRoute(async (req, res) => {
  const name = String(req.body.username || '').trim().toLowerCase();
  const u = await redis.hGetAll(`user:${name}`);
  if (!u.password || !passwordMatches(req.body.password, u.password)) {
    return res.status(401).send(views.login(ctx(req, res), { error: 'Incorrect username or password.', username: name, next: safeNext(req.body.next) }));
  }
  const next = safeNext(req.body.next);
  req.session.regenerate(err => {
    if (err) return res.status(500).send('Session error');
    req.session.user = name;
    csrfToken(req);
    if (u.role !== 'archivist') return res.redirect(next);
    currentShift().then(shift => {
      req.session.shift = shift.code;
      req.session.shiftStarted = shift.started;
      res.redirect(next === '/notes' ? `/desk?shift=${shift.code}` : next);
    }, () => res.status(500).send('Session error'));
  });
}));

app.get('/register', (req, res) => req.user ? res.redirect('/notes') : res.send(views.register(ctx(req, res), {})));
app.post('/register', asyncRoute(async (req, res) => {
  const name = String(req.body.username || '').trim().toLowerCase();
  const pw = String(req.body.password || '');
  if (!/^[a-z0-9_]{3,24}$/.test(name)) return res.status(400).send(views.register(ctx(req, res), { error: 'Usernames are 3 to 24 characters: letters, numbers and underscores.', username: name }));
  if (pw.length < 8) return res.status(400).send(views.register(ctx(req, res), { error: 'Use at least 8 characters for your password.', username: name }));
  if (!await createUser(name, pw)) return res.status(409).send(views.register(ctx(req, res), { error: 'That username is already taken.', username: name }));
  req.session.regenerate(err => {
    if (err) return res.status(500).send('Session error');
    req.session.user = name;
    csrfToken(req);
    req.session.flash = 'Welcome to Palimpsest. Your first note is one click away.';
    res.redirect('/notes');
  });
}));

app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

app.get('/notes', signedIn, asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const tag = parseTags(req.query.tag)[0] || '';
  const view = ['pinned', 'submitted'].includes(req.query.view) ? req.query.view : 'all';
  const notes = await notesOf(req.user.name);
  const c = ctx(req, res, { library: library(notes), active: tag ? `tag:${tag}` : view, q });
  const filtered = notes
    .filter(n => view !== 'pinned' || n.pinned)
    .filter(n => view !== 'submitted' || n.status !== 'draft')
    .filter(n => !tag || n.tags.includes(tag))
    .map(n => ({ ...n, ...stats(n.body) }))
    .filter(n => !q || `${n.title} ${n.text}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
  await stream(res, c, 'Notes', views.notesShell(c, { q, tag, view, count: filtered.length }), [
    ['note-list', async () => views.noteRows(filtered, { q, tag })],
  ]);
}));

app.get('/notes/new', signedIn, asyncRoute(async (req, res) => {
  res.send(views.editor(await appCtx(req, res, { active: 'new' }), { title: '', body: '', tags: [] }));
}));
app.post('/notes', signedIn, asyncRoute(async (req, res) => {
  const draft = { title: String(req.body.title || '').trim().slice(0, 120) || 'Untitled', body: String(req.body.body || ''), tags: parseTags(req.body.tags) };
  const check = validate(draft.body);
  if (!check.ok) return res.status(422).send(views.editor(await appCtx(req, res, { active: 'new' }), draft, check.problems));
  const id = newId();
  const now = Date.now();
  await redis.hSet(`note:${id}`, { id, owner: req.user.name, title: draft.title, body: draft.body, tags: draft.tags.join(','), created: now, updated: now, pinned: '0', status: 'draft' });
  await redis.lPush(`notes:${req.user.name}`, id);
  req.session.flash = 'Note created.';
  res.redirect(`/notes/${id}`);
}));

app.get('/notes/:id', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  const c = await appCtx(req, res);
  const revisions = await redis.lLen(`revs:${note.id}`);
  await stream(res, c, note.title, views.noteShell(c, { ...note, ...stats(note.body) }, revisions), [
    ['comments', async () => views.comments((await redis.lRange(`comments:${note.id}`, 0, 99)).map(x => JSON.parse(x)))],
  ], ['/static/js/note.js']);
}));

app.get('/notes/:id/edit', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  res.send(views.editor(await appCtx(req, res), note));
}));
app.post('/notes/:id', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  const draft = { ...note, title: String(req.body.title || '').trim().slice(0, 120) || 'Untitled', body: String(req.body.body || ''), tags: parseTags(req.body.tags) };
  const check = validate(draft.body);
  if (!check.ok) return res.status(422).send(views.editor(await appCtx(req, res), draft, check.problems));
  if (draft.body !== note.body || draft.title !== note.title) {
    await redis.lPush(`revs:${note.id}`, JSON.stringify({ ts: Number(note.updated), title: note.title, body: note.body }));
    await redis.lTrim(`revs:${note.id}`, 0, 19);
  }
  await redis.hSet(`note:${note.id}`, { title: draft.title, body: draft.body, tags: draft.tags.join(','), updated: Date.now() });
  req.session.flash = 'Changes saved.';
  res.redirect(`/notes/${note.id}`);
}));

app.post('/notes/:id/pin', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  await redis.hSet(`note:${note.id}`, 'pinned', note.pinned ? '0' : '1');
  res.redirect(`/notes/${note.id}`);
}));

app.post('/notes/:id/delete', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  await redis.lRem(`notes:${req.user.name}`, 0, note.id);
  await redis.del([`note:${note.id}`, `revs:${note.id}`, `comments:${note.id}`]);
  req.session.flash = `Deleted "${note.title}".`;
  res.redirect('/notes');
}));

app.get('/notes/:id/history', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  const revs = (await redis.lRange(`revs:${note.id}`, 0, 19)).map(x => JSON.parse(x));
  res.send(views.history(await appCtx(req, res), note, revs));
}));
app.get('/notes/:id/history/:n', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  const n = Number(req.params.n);
  if (!owns(req.user, note) || !Number.isInteger(n) || n < 0 || n > 19) return notFound(req, res);
  const raw = await redis.lIndex(`revs:${note.id}`, n);
  if (!raw) return notFound(req, res);
  res.send(views.revision(await appCtx(req, res), note, JSON.parse(raw), n));
}));
app.post('/notes/:id/history/:n/restore', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  const n = Number(req.params.n);
  if (!owns(req.user, note) || !Number.isInteger(n) || n < 0 || n > 19) return notFound(req, res);
  const raw = await redis.lIndex(`revs:${note.id}`, n);
  if (!raw) return notFound(req, res);
  const rev = JSON.parse(raw);
  const check = validate(rev.body);
  if (!check.ok) {
    req.session.flash = 'That version can no longer be restored.';
    return res.redirect(`/notes/${note.id}/history`);
  }
  await redis.lPush(`revs:${note.id}`, JSON.stringify({ ts: Number(note.updated), title: note.title, body: note.body }));
  await redis.lTrim(`revs:${note.id}`, 0, 19);
  await redis.hSet(`note:${note.id}`, { title: rev.title, body: rev.body, updated: Date.now() });
  req.session.flash = 'Earlier version restored.';
  res.redirect(`/notes/${note.id}`);
}));

app.get('/notes/:id/print', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  const c = ctx(req, res, { bare: true });
  await stream(res, c, note.title, views.printShell(c, note), [
    ['document', async () => views.paper(note)],
  ]);
}));

app.get('/notes/:id/export', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  const file = (note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note') + '.html';
  res.set('Content-Disposition', `attachment; filename="${file}"`);
  res.type('text/plain; charset=utf-8').send(note.body);
}));

app.post('/notes/:id/submit', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!owns(req.user, note)) return notFound(req, res);
  if (!await redis.set(`cooldown:${req.user.name}`, '1', { NX: true, EX: 30 })) {
    req.session.flash = 'You sent something to the archive desk a moment ago. Try again in 30 seconds.';
    return res.redirect(`/notes/${note.id}`);
  }
  if (await redis.exists(`pending:${req.user.name}`)) {
    await redis.del(`cooldown:${req.user.name}`);
    req.session.flash = 'Your last submission is still waiting at the archive desk.';
    return res.redirect(`/notes/${note.id}`);
  }
  if (await redis.lLen('desk:queue') >= 20) {
    req.session.flash = 'The archive desk queue is full right now. Try again in a minute.';
    return res.redirect(`/notes/${note.id}`);
  }
  const sid = newId();
  await redis.hSet(`sub:${sid}`, { id: sid, note: note.id, owner: note.owner, title: note.title, ts: Date.now(), status: 'waiting' });
  await redis.expire(`sub:${sid}`, 6 * 3600);
  await redis.lPush('desk:recent', sid);
  await redis.lTrim('desk:recent', 0, 49);
  await redis.set(`pending:${req.user.name}`, sid, { EX: 300 });
  await redis.rPush('desk:queue', sid);
  await redis.hSet(`note:${note.id}`, 'status', 'submitted');
  req.session.flash = 'Sent to the archive desk. An archivist will look at it shortly.';
  res.redirect(`/notes/${note.id}`);
}));

app.post('/notes/:id/comments', signedIn, asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!canRead(req.user, note)) return notFound(req, res);
  const text = String(req.body.text || '').trim().slice(0, 2000);
  if (text) await redis.rPush(`comments:${note.id}`, JSON.stringify({ by: req.user.name, display: req.user.display, text, ts: Date.now() }));
  res.redirect(`/notes/${note.id}#comments`);
}));

app.get('/settings', signedIn, asyncRoute(async (req, res) => {
  res.send(views.settings(await appCtx(req, res, { active: 'settings' }), {}));
}));
app.post('/settings', signedIn, asyncRoute(async (req, res) => {
  const display = String(req.body.display || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || req.user.name;
  const theme = THEMES.includes(req.body.theme) ? req.body.theme : 'light';
  const font = FONTS.includes(req.body.font) ? req.body.font : 'mono';
  await redis.hSet(`user:${req.user.name}`, { display, theme, font });
  req.session.flash = 'Preferences saved.';
  res.redirect('/settings');
}));
app.post('/settings/password', signedIn, asyncRoute(async (req, res) => {
  const u = await redis.hGetAll(`user:${req.user.name}`);
  const next = String(req.body.new_password || '');
  if (!passwordMatches(req.body.current_password, u.password)) {
    return res.status(400).send(views.settings(await appCtx(req, res, { active: 'settings' }), { error: 'Your current password was not correct.' }));
  }
  if (next.length < 8) {
    return res.status(400).send(views.settings(await appCtx(req, res, { active: 'settings' }), { error: 'Use at least 8 characters for your new password.' }));
  }
  await redis.hSet(`user:${req.user.name}`, 'password', hashPassword(next));
  req.session.flash = 'Password updated.';
  res.redirect('/settings');
}));

app.get('/desk', signedIn, archivist, asyncRoute(async (req, res) => {
  const c = await appCtx(req, res, { active: 'desk', shiftSince: req.session.shiftStarted });
  await stream(res, c, 'Archive desk', views.deskShell(c), [
    ['desk-queue', async () => {
      const ids = await redis.lRange('desk:recent', 0, 49);
      const subs = (await Promise.all(ids.map(id => redis.hGetAll(`sub:${id}`)))).filter(s => s.id);
      return views.deskRows(subs);
    }],
  ], ['/static/js/desk.js']);
}));

app.get('/desk/:sid', signedIn, archivist, asyncRoute(async (req, res) => {
  const sub = await redis.hGetAll(`sub:${String(req.params.sid)}`);
  if (!sub.id) return notFound(req, res);
  if (sub.status === 'waiting') {
    sub.status = 'opened';
    await redis.hSet(`sub:${sub.id}`, 'status', 'opened');
  }
  const token = crypto.randomBytes(16).toString('hex');
  await redis.set(`viewer:${token}`, sub.id, { EX: 600 });
  const c = await appCtx(req, res, { active: 'desk' });
  res.send(views.review(c, sub, `${viewerOrigin(req)}/v/${token}`));
}));
app.post('/desk/:sid/decision', signedIn, archivist, asyncRoute(async (req, res) => {
  const sub = await redis.hGetAll(`sub:${String(req.params.sid)}`);
  if (!sub.id) return notFound(req, res);
  const decision = req.body.decision === 'accept' ? 'accepted' : 'returned';
  await redis.hSet(`sub:${sub.id}`, 'status', decision);
  if (await redis.exists(`note:${sub.note}`)) {
    await redis.hSet(`note:${sub.note}`, 'status', decision);
    const remark = String(req.body.remark || '').trim().slice(0, 2000);
    if (remark) await redis.rPush(`comments:${sub.note}`, JSON.stringify({ by: req.user.name, display: req.user.display, text: remark, ts: Date.now() }));
  }
  req.session.flash = `Submission ${decision}.`;
  res.redirect('/desk');
}));

app.get('/api/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'unauthenticated' });
  res.json({ name: req.user.name, display: req.user.display, role: req.user.role });
});
app.get('/api/notes', asyncRoute(async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'unauthenticated' });
  res.json((await notesOf(req.user.name)).map(n => ({ id: n.id, title: n.title, tags: n.tags, status: n.status, updated: Number(n.updated) })));
}));
app.get('/api/notes/:id/comments', asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!canRead(req.user, note)) return res.status(404).json({ error: 'not_found' });
  res.json((await redis.lRange(`comments:${note.id}`, 0, 99)).map(x => JSON.parse(x)));
}));
app.post('/api/notes/:id/comments', asyncRoute(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (!canRead(req.user, note)) return res.status(404).json({ error: 'not_found' });
  const text = String((req.body && req.body.text) || '').trim().slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'empty_comment' });
  await redis.rPush(`comments:${note.id}`, JSON.stringify({ by: req.user.name, display: req.user.display, text, ts: Date.now() }));
  res.status(201).json({ ok: true });
}));
app.get('/api/desk/escrow', asyncRoute(async (req, res) => {
  if (!req.user || req.user.role !== 'archivist') return res.status(404).json({ error: 'not_found' });
  if (!tokensMatch(req.get('x-csrf-token'), req.session.csrf)) return res.status(403).json({ error: 'invalid_csrf' });
  if (!tokensMatch(req.get('x-desk-shift'), req.session.shift)) return res.status(403).json({ error: 'shift_required' });
  await redis.lPush('audit:escrow', JSON.stringify({ by: req.user.name, shift: req.session.shift, ts: Date.now() }));
  await redis.lTrim('audit:escrow', 0, 199);
  res.json({ key: ESCROW_KEY, holder: req.user.name });
}));

app.use(notFound);
app.use((err, req, res, next) => res.status(500).send(views.message(ctx(req, res), 'Something went wrong', 'The server hit an unexpected error. Try again in a moment.')));

(async () => {
  await redis.connect();
  await redis.set('app:secret', crypto.randomBytes(32).toString('hex'), { NX: true });
  sessions = session({
    name: 'psid',
    store: new RedisStore({ client: redis, prefix: 'sess:' }),
    secret: process.env.SESSION_SECRET || await redis.get('app:secret'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' },
  });
  if (!await redis.get('desk:archivist')) {
    const pw = crypto.randomBytes(18).toString('base64url');
    if (await createUser('archivist', pw, 'archivist')) {
      await redis.hSet('user:archivist', 'display', 'Archive desk');
      await redis.set('desk:archivist', pw);
    }
  }
  app.listen(PORT);
})();
