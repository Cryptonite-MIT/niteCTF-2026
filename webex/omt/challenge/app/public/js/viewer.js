(() => {
  const post = msg => parent.postMessage(msg, '*');
  const report = () => post({ type: 'height', value: Math.ceil(document.body.getBoundingClientRect().height) });

  addEventListener('load', report);
  new ResizeObserver(report).observe(document.body);

  for (const box of document.querySelectorAll('.paper-body input[type=checkbox]')) {
    box.addEventListener('click', e => e.preventDefault());
  }

  document.addEventListener('click', e => {
    const link = e.target.closest('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href');
    if (href.startsWith('#')) {
      const target = document.getElementById(decodeURIComponent(href.slice(1)));
      if (target) target.scrollIntoView();
      return;
    }
    post({ type: 'open', href });
  });
})();
