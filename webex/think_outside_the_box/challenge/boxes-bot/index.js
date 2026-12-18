const express = require('express');
const bot = require('./bot');

const PORT = Number(process.env.BOT_PORT || 4000);
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,32}$/;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('BOT_PORT must be an integer between 1 and 65535');
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8kb' }));


app.get('/health', (_req, res) => res.status(200).send('ok'));

app.post('/', async (req, res) => {
    const { userId, username, url } = req.body || {};
    if (!Number.isSafeInteger(userId) || userId < 2 ||
        typeof username !== 'string' || !USERNAME_RE.test(username) ||
        typeof url !== 'string' || url.length === 0 || url.length > 2048 ||
        !bot.isAllowedUrl(url)) {
        return res.status(400).json({ error: 'Invalid visit request.' });
    }

    try {
        const completed = await bot.visit(username, url);
        if (!completed) {
            return res.status(500).json({ error: 'Admin failed to visit the URL.' });
        }
        return res.status(200).json({ success: 'Admin successfully visited the URL.' });
    } catch (error) {
        console.error('[bot] request failed:', error);
        return res.status(500).json({ error: 'Admin visit failed.' });
    }
});

let server;
const HOST = process.env.BOT_HOST || '0.0.0.0';

async function start() {
    await bot.start();
    server = app.listen(PORT, HOST, () => {
        console.log(`[bot] internal service listening on ${HOST}:${PORT}`);
    });
}

async function shutdown(signal) {
    console.log(`[bot] received ${signal}; shutting down`);
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    await bot.closeBrowser();
    process.exit(0);
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

start().catch((error) => {
    console.error('[bot] startup failed:', error);
    process.exit(1);
});
