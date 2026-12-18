const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { createClient } = require('redis');

const APP = process.env.APP_URL || 'http://palimpsest.test:3000';
const CHROME = process.env.CHROME_PATH || '/opt/chrome/chrome';
const READ_MS = Number(process.env.READ_MS || 10000);
const SID = /^[a-f0-9]{16}$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function review(redis, sid) {
  const password = await redis.get('desk:archivist');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-'));
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    ignoreDefaultArgs: ['--disable-popup-blocking'],
    userDataDir: profile,
    args: [
      '--no-sandbox',
      '--js-flags=--jitless,--noexpose_wasm',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--password-store=basic',
      '--use-mock-keychain',
      '--disable-background-networking',
      '--disable-features=HttpsUpgrades,LocalNetworkAccessChecks',
      `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${new URL(APP).hostname}, EXCLUDE render.${new URL(APP).hostname}`,
    ],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(`${APP}/login`, { waitUntil: 'load' });
    await page.type('input[name=username]', 'archivist');
    await page.type('input[name=password]', password);
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('form[action="/login"] button[type=submit]')]);
    if (new URL(page.url()).pathname === '/login') return;
    await page.goto(`${APP}/desk/${sid}`, { waitUntil: 'load' }).catch(() => {});
    await sleep(READ_MS);
  } finally {
    await browser.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

(async () => {
  const redis = createClient({ url: process.env.REDIS_URL || 'redis://redis:6379' });
  redis.on('error', () => {});
  await redis.connect();
  const queue = redis.duplicate();
  queue.on('error', () => {});
  await queue.connect();
  for (;;) {
    const item = await queue.blPop('desk:queue', 0).catch(() => null);
    if (!item) { await sleep(1000); continue; }
    if (!SID.test(item.element)) continue;
    await review(redis, item.element).catch(() => {});
    const owner = await redis.hGet(`sub:${item.element}`, 'owner').catch(() => null);
    if (owner) await redis.del(`pending:${owner}`).catch(() => {});
  }
})();
