(() => {
  const frame = document.getElementById('submission');
  if (!frame) return;
  const viewer = new URL(frame.src).origin;
  const NOTE = /^\/notes\/[a-f0-9]{16}$/;

  addEventListener('message', e => {
    if (e.origin !== viewer || e.source !== frame.contentWindow) return;
    const msg = e.data || {};
    if (msg.type === 'height' && Number.isFinite(msg.value)) {
      frame.style.height = `${Math.min(Math.max(msg.value, 320), 6000)}px`;
    } else if (msg.type === 'open' && typeof msg.href === 'string') {
      const url = new URL(msg.href, location.href);
      if (url.origin === location.origin) {
        if (NOTE.test(url.pathname)) location.assign(url.pathname);
      } else if (url.protocol === 'https:') {
        window.open(url.href, '_blank', 'noopener');
      }
    }
  });
})();
