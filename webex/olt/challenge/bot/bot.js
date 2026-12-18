const http = require('http');
const puppeteer = require('puppeteer-core');
const { createClient } = require('redis');

const HELPDESK = 'http://helpdesk.tessera.test';
const ALLOWED_HOSTS = ['helpdesk.tessera.test', 'files.tessera.test'];
const REVIEW_MS = 75_000;
const POPUP_MS = 3_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const redis = createClient({ url: process.env.REDIS_URL || 'redis://redis:6379' });
redis.on('error', () => {});
redis.connect();

let busy = false;

async function review(url) {
  const password = await redis.get('bootstrap:admin_password');
  if (!password) throw new Error('admin not ready');

  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--js-flags=--noexpose_wasm'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(`${HELPDESK}/login`, { waitUntil: 'load', timeout: 10_000 });
    await page.type('input[name=username]', 'admin');
    await page.type('input[name=password]', password);
    await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 10_000 }), page.click('button[type=submit]')]);
    if (!page.url().startsWith(`${HELPDESK}/`) || page.url().includes('/login')) throw new Error('login failed');
    browser.on('targetcreated', async target => {
      if (target.type() !== 'page') return;
      await sleep(POPUP_MS);
      const p = await target.page().catch(() => null);
      if (p) await p.close().catch(() => {});
    });

    await page.goto(url, { waitUntil: 'load', timeout: 10_000 }).catch(() => {});
    await sleep(REVIEW_MS);
  } finally {
    await browser.close().catch(() => {});
  }
}

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/visit') { res.writeHead(404); return res.end(); }
  let body = '';
  req.on('data', c => { if (body.length < 8192) body += c; });
  req.on('end', () => {
    let url;
    try { url = new URL(JSON.parse(body).url); } catch { res.writeHead(400); return res.end('Invalid link.'); }
    if (!/^https?:$/.test(url.protocol) || !ALLOWED_HOSTS.includes(url.hostname)) { res.writeHead(400); return res.end('Invalid link.'); }
    if (busy) { res.writeHead(429); return res.end('A reviewer is already looking at another escalation. Try again in a minute.'); }
    busy = true;
    res.writeHead(200);
    res.end('Thanks. A Trust & Safety reviewer is looking at your escalation now.');
    review(url.href)
      .catch(() => {})
      .finally(() => { busy = false; });
  });
}).listen(3000);
