(() => {
  const card = document.querySelector("[data-link-id]");
  const badge = document.getElementById("status-badge");
  const note = document.getElementById("status-note");
  if (!card || !badge || badge.dataset.status !== "pending") return;

  const linkId = card.dataset.linkId;
  const key = new URLSearchParams(window.location.search).get("k") || "";
  const endpoint = `/submitted/${encodeURIComponent(linkId)}/status?k=${encodeURIComponent(key)}`;
  const POLL_MS = 2500;
  let timer = 0;
  let stopped = false;

  const stop = () => {
    stopped = true;
    window.clearTimeout(timer);
  };

  const settle = (status) => {
    stop();
    badge.textContent = status;
    badge.className = `badge badge-${status}`;
    badge.dataset.status = status;
    if (status === "approved") {
      card.classList.add("is-approved");
      if (note) note.textContent = "Approved. Refreshing\u2026";
      window.setTimeout(() => window.location.reload(), 900);
      return;
    }
    if (note) note.textContent = "This link was not approved.";
  };

  const poll = async () => {
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (response.ok) {
        const data = await response.json();
        if (data.status === "approved" || data.status === "rejected") {
          settle(data.status);
          return;
        }
      }
    } catch {
      
    }
    if (!stopped) timer = window.setTimeout(poll, POLL_MS);
  };

  window.addEventListener("pagehide", stop, { once: true });
  timer = window.setTimeout(poll, 800);
})();
