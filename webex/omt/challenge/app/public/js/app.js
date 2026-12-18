(() => {
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month'], [Infinity, 'year']];

  function relative(date) {
    let delta = (date.getTime() - Date.now()) / 1000;
    for (const [size, unit] of steps) {
      if (Math.abs(delta) < size) return rtf.format(Math.round(delta), unit);
      delta /= size;
    }
    return '';
  }

  function refreshTimes(root = document) {
    for (const el of root.querySelectorAll('time[datetime]')) {
      const date = new Date(el.getAttribute('datetime'));
      if (Number.isNaN(date.getTime())) continue;
      const age = Date.now() - date.getTime();
      if (age < 7 * 24 * 3600 * 1000) el.textContent = relative(date);
    }
  }

  document.addEventListener('submit', event => {
    const form = event.target.closest('form[data-confirm]');
    if (form && !window.confirm(form.dataset.confirm)) event.preventDefault();
  });

  document.addEventListener('click', event => {
    for (const open of document.querySelectorAll('details.account[open], details.dropdown[open]')) {
      if (!open.contains(event.target)) open.removeAttribute('open');
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    for (const open of document.querySelectorAll('details.account[open], details.dropdown[open]')) open.removeAttribute('open');
  });

  const flash = document.querySelector('.flash');
  if (flash) setTimeout(() => flash.remove(), 6000);

  refreshTimes();
  window.addEventListener('load', () => refreshTimes());
  setInterval(refreshTimes, 60000);
})();
