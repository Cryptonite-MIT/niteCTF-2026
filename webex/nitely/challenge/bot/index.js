import { spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BOT_SCRIPT = path.join(ROOT, "review.js");
const HOST = process.env.BOT_HOST || "0.0.0.0";
const PORT = Number(process.env.BOT_PORT || 4000);
const API_TOKEN = (process.env.BOT_API_TOKEN || "").trim();
const DEFAULT_MOD_TOKEN = (process.env.DEFAULT_MOD_TOKEN || "").trim();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);
const MAX_QUEUE = 100;
const MAX_BODY_BYTES = 16 * 1024;
const JOB_TIMEOUT_MS = 180000;

if (!API_TOKEN || API_TOKEN.length < 16) {
  console.error("[server] BOT_API_TOKEN must be set to at least 16 characters");
  process.exit(2);
}
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("[server] BOT_PORT must be between 1 and 65535");
  process.exit(2);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isLoopbackHost(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

function originAllowed(origin) {
  return ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin);
}

function validateJob(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new HttpError(400, "body must be a JSON object");
  }

  const rawBase = payload.base_url;
  if (typeof rawBase !== "string" || !rawBase.trim()) {
    throw new HttpError(400, "base_url is required");
  }

  let url;
  try {
    url = new URL(rawBase.trim());
  } catch {
    throw new HttpError(400, "base_url is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HttpError(400, "base_url must use http:// or https://");
  }
  if (url.username || url.password) {
    throw new HttpError(400, "base_url must not contain credentials");
  }
  if (url.search || url.hash) {
    throw new HttpError(400, "base_url must not contain a query or fragment");
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new HttpError(400, "base_url must be an origin, not a path under one");
  }
  if (url.protocol === "http:" && !isLoopbackHost(url.hostname)) {
    throw new HttpError(400, "base_url must use https for a non-local instance");
  }
  if (!originAllowed(url.origin)) {
    throw new HttpError(403, `origin is not allowed: ${url.origin}`);
  }

  const rawToken = payload.mod_token ?? DEFAULT_MOD_TOKEN;
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    throw new HttpError(400, "mod_token is required");
  }
  const modToken = rawToken.trim();
  if (modToken.length > 512 || /[\u0000-\u001f\u007f]/.test(modToken)) {
    throw new HttpError(400, "mod_token contains invalid characters");
  }

  return { base_url: url.origin, mod_token: modToken };
}

function jobEnv(job) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }
    if (/(BOT_API_TOKEN|DEFAULT_MOD_TOKEN|SECRET|PASSWORD|PRIVATE_KEY)/i.test(key)) {
      continue;
    }
    env[key] = value;
  }
  env.BASE_URL = job.request.base_url;
  env.MOD_TOKEN = job.request.mod_token;
  return env;
}

const queue = [];
let running = null;
let shuttingDown = false;

function enqueue(validated) {
  const job = { id: randomUUID(), request: validated };
  queue.push(job);
  setImmediate(runNext);
  return job;
}

function runNext() {
  if (running || shuttingDown || queue.length === 0) {
    return;
  }

  const job = queue.shift();
  running = job;

  const child = spawn(process.execPath, [BOT_SCRIPT], {
    cwd: ROOT,
    env: jobEnv(job),
    stdio: ["ignore", "inherit", "inherit"],
  });
  job.child = child;

  const timer = setTimeout(() => {
    console.error(`[server] job ${job.id} timed out after ${JOB_TIMEOUT_MS}ms`);
    child.kill("SIGKILL");
  }, JOB_TIMEOUT_MS);
  timer.unref();

  const finish = () => {
    if (running !== job) {
      return;
    }
    clearTimeout(timer);
    delete job.child;
    running = null;
    if (!shuttingDown) {
      setImmediate(runNext);
    }
  };

  child.on("error", (error) => {
    console.error(`[server] spawn failed: ${error.message}`);
    finish();
  });
  child.on("close", finish);
}

function authorized(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!match) {
    return false;
  }
  const provided = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(API_TOKEN, "utf8");
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

function sendJson(res, status, payload) {
  if (res.headersSent) {
    return;
  }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      if (settled) {
        return;
      }
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        reject(new HttpError(413, "request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new HttpError(400, "invalid JSON"));
      }
    });

    req.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    });
  });
}

async function handle(req, res) {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;

  if (req.method === "GET" && pathname === "/healthz") {
    return sendJson(res, 200, {
      ok: true,
      queued: queue.length,
      running: running ? running.id : null,
    });
  }

  if (!authorized(req)) {
    res.setHeader("WWW-Authenticate", "Bearer");
    return sendJson(res, 401, { error: "unauthorized" });
  }

  if (req.method === "POST" && pathname === "/jobs") {
    if (queue.length >= MAX_QUEUE) {
      throw new HttpError(429, "job queue is full");
    }
    const job = enqueue(validateJob(await readJson(req)));
    return sendJson(res, 202, { job_id: job.id, status: "queued" });
  }

  throw new HttpError(404, "not found");
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) {
      console.error(`[server] ${error.stack || error.message}`);
    }
    sendJson(res, status, {
      error: status === 500 ? "internal error" : error.message,
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[server] listening on http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`[server] ${signal}; draining`);
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  if (running?.child) {
    running.child.kill("SIGTERM");
    setTimeout(() => running?.child?.kill("SIGKILL"), 5000).unref();
  }
  setTimeout(() => process.exit(0), 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
