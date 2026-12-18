const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { EventEmitter } = require('events');
const express = require('express');
const session = require('express-session');
const RedisStore = require('connect-redis').default;
const { createClient } = require('redis');
const helmet = require('helmet');
const cors = require('cors');
const multer = require('multer');
const views = require('./views');

const PORT = 3000;
const FLAG = process.env.FLAG || 'nite{fake_flag}';
const UPLOAD_DIR = process.env.UPLOAD_DIR || '/srv/files';
const BOT_URL = process.env.BOT_URL || 'http://bot:3000';
const FILES = 'http://files.tessera.test';
const FILES_PUBLIC_URL = (process.env.FILES_PUBLIC_URL || '').replace(/\/+$/, '');
const REPORT_HOSTS = ['helpdesk.tessera.test', 'files.tessera.test'];

const DEFAULT_THEME = {
  primary: '#1f3b57',
  onPrimary: '#ffffff',
  accent: '#2a7ab0',
  surface: '#ffffff',
  border: '#d5dde6',
  heading: '#14212e',
};

const redis = createClient({ url: process.env.REDIS_URL || 'redis://redis:6379' });
redis.on('error', () => {});

const live = new EventEmitter();
live.setMaxListeners(0);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'"],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
}));

app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.use('/static', express.static(path.join(__dirname, 'public'), { cacheControl: false }));

const api = express.Router();
api.use(cors());
api.use(express.json({ limit: '32kb' }));
api.use(async (req, res, next) => {
  const m = /^Bearer (tsk_[a-f0-9]{40})$/.exec(req.get('authorization') || '');
  const username = m && await redis.get(`apitoken:${m[1]}`);
  if (!username) return res.status(401).json({ error: 'invalid token' });
  req.apiUser = username;
  next();
});
api.get('/me', async (req, res) => {
  const u = await getUser(req.apiUser);
  res.json({ username: req.apiUser, role: u.role, theme: themeOf(u) });
});
api.put('/theme', async (req, res) => {
  const theme = cleanTheme(req.body);
  if (!theme) return res.status(400).json({ error: 'invalid colour value' });
  await redis.hSet(`user:${req.apiUser}`, 'theme', JSON.stringify(theme));
  res.json({ ok: true, theme });
});
app.use('/api/v1', api);

app.use(session({
  name: 'tessera_sid',
  store: new RedisStore({ client: redis, prefix: 'sess:' }),
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 8 * 3600 * 1000 },
}));

app.use(express.urlencoded({ extended: false, limit: '32kb' }));

app.use(async (req, res, next) => {
  res.locals.user = req.session.username ? await getUser(req.session.username) : null;
  if (res.locals.user) res.locals.user.username = req.session.username;
  next();
});

function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(16).toString('hex');
  return req.session.csrf;
}

function checkCsrf(req, res, next) {
  const sent = req.body?._csrf || req.get('x-csrf-token') || '';
  const expected = req.session.csrf || '';
  if (!expected || typeof sent !== 'string' || sent.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
    return res.status(403).send(views.message(res.locals.user, csrfToken(req), 'Forbidden', 'Your form expired. Go back and try again.'));
  }
  next();
}

app.use((req, res, next) => {
  if (req.method !== 'POST' || req.path === '/tickets') return next();
  checkCsrf(req, res, next);
});

const requireLogin = (req, res, next) => res.locals.user ? next() : res.redirect('/login');
const requireRole = (...roles) => (req, res, next) =>
  res.locals.user && roles.includes(res.locals.user.role) ? next() : res.status(404).send(views.message(res.locals.user, csrfToken(req), 'Not found', 'There is nothing here.'));

async function getUser(name) {
  const u = await redis.hGetAll(`user:${name}`);
  return u && u.password ? u : null;
}

function themeOf(u) {
  try { return { ...DEFAULT_THEME, ...JSON.parse(u.theme || '{}') }; } catch { return { ...DEFAULT_THEME }; }
}

function cleanTheme(input) {
  if (!input || typeof input !== 'object') return null;
  const out = {};
  for (const key of Object.keys(DEFAULT_THEME)) {
    const v = input[key] === undefined ? DEFAULT_THEME[key] : input[key];
    if (typeof v !== 'string' || !v.trim() || v.length > 2048 || /[}<\\]/.test(v)) return null;
    out[key] = v.trim();
  }
  return out;
}

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}

function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const got = crypto.scryptSync(pw, salt, 32);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

function sniffImage(buf) {
  if (buf.length < 12) return false;
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return true;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  const head = buf.subarray(0, 6).toString('latin1');
  if (head === 'GIF87a' || head === 'GIF89a') return true;
  return buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
}

async function createUser(username, password, role = 'customer') {
  const token = 'tsk_' + crypto.randomBytes(20).toString('hex');
  const created = await redis.hSetNX(`user:${username}`, 'password', hashPassword(password));
  if (!created) return false;
  await redis.hSet(`user:${username}`, { role, apiToken: token, theme: JSON.stringify(DEFAULT_THEME), createdAt: Date.now() });
  await redis.set(`apitoken:${token}`, username);
  return true;
}

function attachmentHref(req, link) {
  if (!link || !link.startsWith(`${FILES}/`)) return link;
  const host = req.hostname || '';
  if (host.endsWith('.tessera.test')) return link;
  const base = FILES_PUBLIC_URL || (/^[a-z0-9.-]+$/i.test(host) ? `${req.protocol}://${host}:8081` : '');
  return base ? base + link.slice(FILES.length) : link;
}

function notify(username, event) {
  live.emit(`u:${username}`, { ...event, ts: Date.now() });
}

app.get('/login', (req, res) => {
  if (res.locals.user) return res.redirect('/');
  res.send(views.login(csrfToken(req)));
});

app.post('/login', async (req, res) => {
  const username = String(req.body.username || '');
  const user = await getUser(username);
  if (!user || !checkPassword(String(req.body.password || ''), user.password)) {
    return res.status(401).send(views.login(csrfToken(req), 'Incorrect username or password.'));
  }
  req.session.regenerate(err => {
    if (err) return res.status(500).send('session error');
    req.session.username = username;
    csrfToken(req);
    res.redirect('/');
  });
});

app.get('/register', (req, res) => res.send(views.register(csrfToken(req))));

app.post('/register', async (req, res) => {
  const username = String(req.body.username || '');
  const password = String(req.body.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length < 8) {
    return res.status(400).send(views.register(csrfToken(req), 'Usernames are 3-20 characters of a-z, 0-9 and _. Passwords need 8+ characters.'));
  }
  if (!await createUser(username, password)) {
    return res.status(409).send(views.register(csrfToken(req), 'That username is taken.'));
  }
  res.redirect('/login');
});

app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

app.get('/', requireLogin, async (req, res) => {
  const u = res.locals.user;
  const staff = u.role === 'admin' || u.role === 'agent';
  const ids = await redis.lRange(staff ? 'tickets:all' : `inbox:${u.username}`, 0, 24);
  const tickets = [];
  for (const id of ids) {
    const t = await redis.hGetAll(`ticket:${id}`);
    if (t.id) tickets.push(t);
  }
  const escalations = staff ? (await redis.lRange('escalations', 0, 9)).map(e => JSON.parse(e)) : [];
  res.send(views.dashboard(u, csrfToken(req), tickets, escalations));
});

app.get('/tickets/new', requireLogin, (req, res) => res.send(views.newTicket(res.locals.user, csrfToken(req))));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 256 * 1024, files: 1 } });

app.post('/tickets', requireLogin, upload.single('attachment'), checkCsrf, async (req, res) => {
  const u = res.locals.user;
  const subject = String(req.body.subject || '').trim().slice(0, 120);
  const body = String(req.body.body || '').trim().slice(0, 4000);
  if (!subject || !body) return res.status(400).send(views.newTicket(u, csrfToken(req), 'Subject and description are required.'));

  let attachment = '';
  if (req.file) {
    if (!sniffImage(req.file.buffer)) return res.status(400).send(views.newTicket(u, csrfToken(req), 'Attachments must be PNG, JPEG, GIF or WebP screenshots.'));
    const fid = crypto.randomBytes(16).toString('hex');
    await fs.writeFile(path.join(UPLOAD_DIR, fid), req.file.buffer);
    attachment = `${FILES}/${fid}/${encodeURIComponent(path.basename(req.file.originalname || 'screenshot.png'))}`;
  }

  const id = crypto.randomBytes(6).toString('hex');
  await redis.hSet(`ticket:${id}`, { id, owner: u.username, subject, body, attachment, status: 'open', createdAt: Date.now() });
  await redis.lPush(`inbox:${u.username}`, id);
  await redis.lPush('tickets:all', id);
  await redis.lTrim('tickets:all', 0, 199);
  res.redirect(`/tickets/${id}`);
});

app.get('/tickets/:id', requireLogin, async (req, res) => {
  const u = res.locals.user;
  const t = await redis.hGetAll(`ticket:${req.params.id}`);
  const staff = u.role === 'admin' || u.role === 'agent';
  if (!t.id || (t.owner !== u.username && !staff)) return res.status(404).send(views.message(u, csrfToken(req), 'Not found', 'That ticket does not exist.'));
  const replies = (await redis.lRange(`replies:${t.id}`, 0, -1)).map(r => JSON.parse(r));
  res.send(views.ticket(u, csrfToken(req), t, replies, attachmentHref(req, t.attachment)));
});

app.post('/tickets/:id/replies', requireLogin, async (req, res) => {
  const u = res.locals.user;
  const t = await redis.hGetAll(`ticket:${req.params.id}`);
  const staff = u.role === 'admin' || u.role === 'agent';
  if (!t.id || (t.owner !== u.username && !staff)) return res.status(404).send('not found');
  const body = String(req.body.body || '').trim().slice(0, 2000);
  if (body) {
    await redis.rPush(`replies:${t.id}`, JSON.stringify({ author: u.username, body, ts: Date.now() }));
    notify(t.owner, { type: 'reply', ticket: t.id });
  }
  res.redirect(`/tickets/${t.id}`);
});

app.get('/api/live/poll', async (req, res) => {
  if (!res.locals.user) return res.status(401).json({ error: 'login required' });
  const timeout = Math.min(Math.max(parseInt(req.query.timeout, 10) || 0, 0), 30000);
  const channel = `u:${req.session.username}`;
  const event = await new Promise(resolve => {
    const done = ev => { clearTimeout(timer); live.off(channel, done); resolve(ev); };
    const timer = setTimeout(() => done(null), timeout);
    live.on(channel, done);
    req.on('close', () => done(null));
  });
  if (res.writableEnded || res.destroyed) return;
  res.set('Cache-Control', 'no-store').json({ event });
});

app.post('/escalate', requireLogin, async (req, res) => {
  const u = res.locals.user;
  const url = String(req.body.url || '');
  let parsed;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || !/^https?:$/.test(parsed.protocol) || !REPORT_HOSTS.includes(parsed.hostname)) {
    return res.status(400).send(views.message(u, csrfToken(req), 'Escalation rejected', 'Only links to Tessera tickets or attachments can be escalated.'));
  }
  let reply;
  try {
    const r = await fetch(`${BOT_URL}/visit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
    reply = await r.text();
  } catch {
    reply = 'Trust & Safety is unavailable right now.';
  }
  await redis.lPush('escalations', JSON.stringify({ by: u.username, url, ts: Date.now() }));
  await redis.lTrim('escalations', 0, 49);
  res.send(views.message(u, csrfToken(req), 'Escalated', reply));
});

app.get('/settings', requireLogin, (req, res) => {
  const u = res.locals.user;
  res.send(views.settings(u, csrfToken(req), themeOf(u)));
});

app.post('/settings/theme', requireLogin, async (req, res) => {
  const u = res.locals.user;
  if (u.role === 'admin') return res.status(403).send(views.message(u, csrfToken(req), 'Locked', 'Staff accounts use the default theme.'));
  const theme = cleanTheme(req.body);
  if (!theme) return res.status(400).send(views.settings(u, csrfToken(req), themeOf(u), 'One of those colours is not valid.'));
  await redis.hSet(`user:${u.username}`, 'theme', JSON.stringify(theme));
  res.redirect('/settings');
});

app.post('/settings/token', requireLogin, async (req, res) => {
  const u = res.locals.user;
  const token = 'tsk_' + crypto.randomBytes(20).toString('hex');
  await redis.del(`apitoken:${u.apiToken}`);
  await redis.set(`apitoken:${token}`, u.username);
  await redis.hSet(`user:${u.username}`, 'apiToken', token);
  res.redirect('/settings');
});

app.get('/theme.css', (req, res) => {
  const t = res.locals.user ? themeOf(res.locals.user) : DEFAULT_THEME;
  res.type('text/css').set('Cache-Control', 'no-store').send(views.themeCss(t));
});

app.post('/staff/members', requireRole('admin'), async (req, res) => {
  const target = String(req.body.username || '');
  const role = String(req.body.role || '');
  if (!['agent', 'customer'].includes(role) || target === 'admin' || !await getUser(target)) {
    return res.status(400).send(views.message(res.locals.user, csrfToken(req), 'Not changed', 'Unknown user or role.'));
  }
  await redis.hSet(`user:${target}`, 'role', role);
  res.redirect('/');
});

app.get('/staff/vault', requireRole('admin', 'agent'), (req, res) => {
  res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.type('text/plain').send(`Tessera break-glass credential\n\n${FLAG}\n`);
});

app.use((req, res) => res.status(404).send(views.message(res.locals.user, res.locals.user ? csrfToken(req) : '', 'Not found', 'There is nothing here.')));

(async () => {
  await redis.connect();
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  let adminPassword = await redis.get('bootstrap:admin_password');
  if (!adminPassword) {
    adminPassword = crypto.randomBytes(18).toString('base64url');
    if (await createUser('admin', adminPassword, 'admin')) await redis.set('bootstrap:admin_password', adminPassword);
  }
  app.listen(PORT);
})();
