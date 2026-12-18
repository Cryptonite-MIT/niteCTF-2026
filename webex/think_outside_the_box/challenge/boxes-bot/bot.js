const { chromium } = require('playwright');

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const VISIT_TIMEOUT_MS = Number(process.env.BOT_VISIT_TIMEOUT_MS || 30000);
const PUBLIC_ORIGIN_INPUT = process.env.PUBLIC_ORIGIN;
if (!PUBLIC_ORIGIN_INPUT) {
    throw new Error('PUBLIC_ORIGIN must be set to the exact player-facing origin');
}
const PUBLIC_ORIGIN_URL = new URL(PUBLIC_ORIGIN_INPUT);
const PUBLIC_ORIGIN = PUBLIC_ORIGIN_URL.origin;

if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
    throw new Error('Admin credentials were not provided to the bot process');
}
if (!['http:', 'https:'].includes(PUBLIC_ORIGIN_URL.protocol) ||
    PUBLIC_ORIGIN_URL.username || PUBLIC_ORIGIN_URL.password ||
    PUBLIC_ORIGIN_URL.pathname !== '/' || PUBLIC_ORIGIN_URL.search || PUBLIC_ORIGIN_URL.hash) {
    throw new Error('PUBLIC_ORIGIN must be an HTTP(S) origin without a path, query or fragment');
}
if (!Number.isFinite(VISIT_TIMEOUT_MS) || VISIT_TIMEOUT_MS < 1000) {
    throw new Error('BOT_VISIT_TIMEOUT_MS must be at least 1000');
}

const browserOptions = {
    headless: true,
    args: [
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-default-browser-check',
        '--disable-translate',
        '--disable-device-discovery-notifications',
    ],
};

let browserPromise;

async function getBrowser() {
    if (!browserPromise) {
        browserPromise = chromium.launch(browserOptions).catch((error) => {
            browserPromise = undefined;
            throw error;
        });
    }
    return browserPromise;
}

async function start() {
    await getBrowser();
}

function isAllowedUrl(value) {
    try {
        const parsed = new URL(value);
        return parsed.origin === PUBLIC_ORIGIN && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

async function restrictToAppOrigin(context) {
    await context.route('**/*', (route) => {
        try {
            const requested = new URL(route.request().url());
            if (requested.origin === PUBLIC_ORIGIN || requested.protocol === 'data:') {
                return route.continue();
            }
            return route.abort('blockedbyclient');
        } catch {
            return route.abort('blockedbyclient');
        }
    });
}

async function closeBrowser() {
    if (!browserPromise) return;
    const pending = browserPromise;
    browserPromise = undefined;
    try {
        const browser = await pending;
        await browser.close();
    } catch (error) {
        console.error('[bot] browser shutdown failed:', error);
    }
}

async function visit(playerUsername, urlToVisit) {
    if (!isAllowedUrl(urlToVisit)) {
        throw new Error('Submitted URL does not match PUBLIC_ORIGIN');
    }

    let context;
    try {
        const browser = await getBrowser();
        context = await browser.newContext({ ignoreHTTPSErrors: true });
        await restrictToAppOrigin(context);

        const page = await context.newPage();
        page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));

        console.log(`[bot] visiting URL on behalf of ${playerUsername}`);
        await page.goto(urlToVisit, {
            waitUntil: 'domcontentloaded',
            timeout: VISIT_TIMEOUT_MS,
        });

        const loginFormAvailable = await page.locator('#username').count() > 0 &&
            await page.locator('#password').count() > 0 &&
            await page.locator('#login').count() > 0;

        if (loginFormAvailable) {
            await page.fill('#username', ADMIN_USERNAME, { timeout: VISIT_TIMEOUT_MS });
            await page.fill('#password', ADMIN_PASSWORD, { timeout: VISIT_TIMEOUT_MS });
            await page.click('#login', { timeout: VISIT_TIMEOUT_MS });

        const loginResponsePromise = page.waitForResponse(
            (response) => {
                const request = response.request();
                const responseUrl = new URL(response.url());

                return request.method() === 'POST' &&
                    responseUrl.origin === PUBLIC_ORIGIN &&
                    responseUrl.pathname === '/login';
            },
            { timeout: VISIT_TIMEOUT_MS }
        );

        await page.click('#login', {
            timeout: VISIT_TIMEOUT_MS,
        });

        const loginResponse = await loginResponsePromise;

        if (!loginResponse.ok()) {
            throw new Error(
                `Admin login failed: HTTP ${loginResponse.status()}`
            );
        }

        await page.waitForFunction(() => {
            return Boolean(
                document.querySelector('#out')
                    ?.nextElementSibling
                    ?.querySelector('a')
            );
        }, undefined, {
            timeout: VISIT_TIMEOUT_MS
        });

            await page.waitForFunction(() => {
                const reports = [...document.images].filter((image) => {
                    try {
                        return new URL(image.src, location.href).pathname === '/csp-report';
                    } catch {
                        return false;
                    }
                });
                return reports.length === 0 || reports.every((image) => image.complete);
            }, undefined, { timeout: VISIT_TIMEOUT_MS });
        }

        await page.goto(`${PUBLIC_ORIGIN}/boxes.html`, {
            waitUntil: 'load',
            timeout: VISIT_TIMEOUT_MS,
        });
        await page.click('#integrity', { timeout: VISIT_TIMEOUT_MS });
        await page.waitForFunction(() => {
            const output = document.querySelector('#flow_out')?.textContent || '';
            return output.includes('done.') ||
                output.includes('Identity check failed') ||
                output.includes('All boxes intact.') ||
                output.includes('Could not load defaults.');
        }, undefined, { timeout: VISIT_TIMEOUT_MS });

        console.log('[bot] visit flow completed');
        return true;
    } catch (error) {
        console.error('[bot] visit failed:', error);
        return false;
    } finally {
        if (context) {
            await context.close().catch((error) => {
                console.error('[bot] context shutdown failed:', error);
            });
        }
    }
}

module.exports = {
    publicOrigin: PUBLIC_ORIGIN,
    start,
    isAllowedUrl,
    visit,
    closeBrowser,
};
