(() => {
  const button = document.getElementById('escrow-reveal');
  const output = document.getElementById('escrow-value');
  if (!button || !output) return;
  const token = document.querySelector('meta[name="csrf-token"]').content;
  const shift = new URLSearchParams(location.search).get('shift') || '';

  button.addEventListener('click', async () => {
    if (!output.hidden) {
      output.hidden = true;
      output.textContent = '';
      button.textContent = 'Reveal key';
      return;
    }
    button.disabled = true;
    try {
      const res = await fetch('/api/desk/escrow', { headers: { 'x-csrf-token': token, 'x-desk-shift': shift } });
      const data = await res.json();
      output.textContent = res.ok ? data.key
        : data.error === 'shift_required' ? 'Open the desk from a fresh sign-in to start a shift, then try again.'
        : 'The escrow service did not answer. Try again.';
      output.hidden = false;
      button.textContent = res.ok ? 'Hide key' : 'Dismiss';
    } finally {
      button.disabled = false;
    }
  });
})();
