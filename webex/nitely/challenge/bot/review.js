import { chromium } from "playwright";

const SW_TIMEOUT_MS = 20000;
const NAV_TIMEOUT_MS = 20000;
const REVIEW_TIMEOUT_MS = 45000;
const REQUEST_TIMEOUT_MS = 15000;

function normalizeBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("BASE_URL is not a valid absolute URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("BASE_URL must use http:// or https://");
  }
  if (url.username || url.password) {
    throw new Error("BASE_URL must not contain credentials");
  }
  if (url.search || url.hash) {
    throw new Error("BASE_URL must not contain a query string or fragment");
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("BASE_URL must be an origin, not a path under one");
  }
  return url.origin;
}

let BASE;
try {
  BASE = normalizeBaseUrl((process.env.BASE_URL || "").trim());
} catch (error) {
  console.error(`[bot] ${error.message}`);
  process.exit(2);
}

const MOD_TOKEN = (process.env.MOD_TOKEN || "").trim();
if (!MOD_TOKEN) {
  console.error("[bot] MOD_TOKEN is required");
  process.exit(2);
}

async function openModeration(context) {
  const response = await context.request.get(
    `${BASE}/mod/${encodeURIComponent(MOD_TOKEN)}`,
    { maxRedirects: 0, timeout: REQUEST_TIMEOUT_MS },
  );
  if (response.status() !== 302) {
    throw new Error(`moderation entry HTTP ${response.status()}`);
  }
  const cookies = await context.cookies();
  if (!cookies.some((cookie) => cookie.name === "session")) {
    throw new Error("moderation entry did not set a session cookie");
  }
}

async function nextReviewUrl(context) {
  const endpoint = `${BASE}/admin/next`;
  const response = await context.request.get(endpoint, {
    maxRedirects: 0,
    timeout: REQUEST_TIMEOUT_MS,
  });
  if (response.status() === 204) {
    return null;
  }
  if (response.status() !== 302) {
    throw new Error(`${endpoint} HTTP ${response.status()}`);
  }
  const location = response.headers()["location"];
  if (!location) {
    throw new Error(`${endpoint} returned no Location`);
  }
  const url = new URL(location, BASE);
  if (url.origin !== BASE) {
    throw new Error(`${endpoint} redirected outside the instance origin`);
  }
  return url.toString();
}

async function waitForAttackerRuntime(page, linkId) {
  try {
    await page.waitForFunction(
      () =>
        navigator.serviceWorker &&
        navigator.serviceWorker.controller &&
        navigator.serviceWorker.controller.scriptURL.includes("/proxy?url="),
      null,
      { timeout: SW_TIMEOUT_MS },
    );
    console.log(`[bot] submission ${linkId} runtime active`);
    return true;
  } catch {
    console.log(`[bot] submission ${linkId} has no attacker runtime`);
    return false;
  }
}

async function reviewOne(browser) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  try {
    await context.route("**/*", (route) => {
      const type = route.request().resourceType();
      if (type === "image" || type === "font" || type === "media") {
        return route.abort();
      }
      return route.continue();
    });
    await openModeration(context);

    const url = await nextReviewUrl(context);
    if (!url) {
      return null;
    }

    const page = await context.newPage();
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: REVIEW_TIMEOUT_MS,
    });

    const match = new URL(page.url()).pathname.match(/^\/submitted\/(\d+)$/);
    if (!match) {
      throw new Error(`unexpected review page: ${page.url()}`);
    }
    const linkId = match[1];

    if (await waitForAttackerRuntime(page, linkId)) {
      try {
        await page.click('a[href="/internal/review"]', { timeout: 10000 });
        await page.waitForURL("**/internal/review", { timeout: NAV_TIMEOUT_MS });
        console.log(`[bot] submission ${linkId} opened internal review`);
      } catch (error) {
        console.log(
          `[bot] submission ${linkId} internal review failed: ${error.message}`,
        );
      }
    }

    const approved = await context.request.post(
      `${BASE}/admin/links/${linkId}/approve`,
      { timeout: REQUEST_TIMEOUT_MS },
    );
    if (approved.status() !== 204) {
      throw new Error(`approve HTTP ${approved.status()}`);
    }
    console.log(`[bot] submission ${linkId} approved`);
    return linkId;
  } finally {
    await context.close().catch(() => {});
  }
}

const browser = await chromium.launch({
  headless: process.env.HEADLESS !== "0",
  channel: "chromium-headless-shell",
  executablePath: process.env.CHROME_PATH || undefined,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-software-rasterizer",
    "--disable-accelerated-2d-canvas",
    "--disable-extensions",
    "--disable-background-networking",
    "--mute-audio",
    "--no-first-run",
    "--js-flags=--max-old-space-size=128",
  ],
});

let reviewed = 0;
let failed = false;
try {
  for (;;) {
    let linkId;
    try {
      linkId = await reviewOne(browser);
    } catch (error) {
      console.error(`[bot] review failed: ${error.message}`);
      failed = true;
      break;
    }
    if (linkId === null) {
      break;
    }
    reviewed += 1;
  }
  console.log(
    reviewed === 0
      ? "[bot] no pending submissions"
      : `[bot] reviewed ${reviewed} submission(s)`,
  );
} finally {
  await browser.close();
}

if (failed) {
  process.exitCode = 1;
}
