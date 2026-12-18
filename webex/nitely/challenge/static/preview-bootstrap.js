(() => {
  const runtimes = document.querySelectorAll(".preview-runtime");
  const config = runtimes[runtimes.length - 1];
  if (!config || !("serviceWorker" in navigator)) return;

  const script = config.getAttribute("href");
  if (!script) return;

  navigator.serviceWorker.register(script, { scope: "/" }).catch(() => {
    
  });
})();
