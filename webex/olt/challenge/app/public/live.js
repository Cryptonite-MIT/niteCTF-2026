(() => {
  const banner = document.getElementById('live');
  if (!banner) return;
  let backoff = 1000;
  async function poll() {
    try {
      const r = await fetch('/api/live/poll?timeout=25000', { credentials: 'same-origin' });
      if (r.status === 401) return;
      const { event } = await r.json();
      if (event && event.type === 'reply') banner.hidden = false;
      backoff = 1000;
    } catch {
      await new Promise(res => setTimeout(res, backoff));
      backoff = Math.min(backoff * 2, 30000);
    }
    poll();
  }
  poll();
})();
