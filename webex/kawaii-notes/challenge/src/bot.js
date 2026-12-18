const puppeteer = require('puppeteer-core');
const config = require('./config');

const CHROMIUM_PATH = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable';

let visiting = false;
let cachedSession = null;

async function visit(url) {
  if (visiting) return;
  visiting = true;

  let browser;
  const killTimer = setTimeout(() => {
    if (browser) browser.close().catch(() => {});
  }, 30000);

  try {
    if (!cachedSession) {
      cachedSession = await authenticate();
    }

    browser = await puppeteer.launch({
      executablePath: CHROMIUM_PATH,
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-popup-blocking',
        '--disable-dev-shm-usage',
      ],
    });

    const page = await browser.newPage();

    await page.setCookie({
      name: 'session',
      value: cachedSession,
      domain: config.CHALLENGE_HOST,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 10000 });
    await new Promise(r => setTimeout(r, 25000));

  } catch (err) {
    cachedSession = null;
  } finally {
    clearTimeout(killTimer);
    if (browser) await browser.close().catch(() => {});
    visiting = false;
  }
}

async function authenticate() {
  const browser = await puppeteer.launch({
    executablePath: CHROMIUM_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    const baseUrl = `http://${config.CHALLENGE_HOST}:${config.PORT}`;

    await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle2', timeout: 5000 });
    await page.type('input[name="username"]', 'admin');
    await page.type('input[name="password"]', config.ADMIN_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 5000 });

    const cookies = await page.cookies();
    const sc = cookies.find(c => c.name === 'session');
    if (!sc) throw new Error('session not found');
    return sc.value;
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = { visit };
