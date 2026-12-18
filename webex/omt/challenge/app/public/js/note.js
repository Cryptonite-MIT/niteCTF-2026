(() => {
  const data = JSON.parse(document.getElementById('note-data').textContent);
  const target = document.getElementById('note-body');
  target.innerHTML = data.body;

  for (const box of target.querySelectorAll('input[type="checkbox"]')) {
    box.addEventListener('click', event => event.preventDefault());
  }
  for (const link of target.querySelectorAll('a[href^="https://"]')) {
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
  }

  const outline = document.getElementById('outline');
  const headings = [...target.querySelectorAll('h1, h2, h3, h4')].filter(h => h.textContent.trim());
  if (!headings.length) return;
  outline.replaceChildren(...headings.map((h, i) => {
    const anchor = `section-${i + 1}`;
    h.id = anchor;
    const li = document.createElement('li');
    li.className = `depth-${h.localName.slice(1)}`;
    const a = document.createElement('a');
    a.href = `#${anchor}`;
    a.textContent = h.textContent.trim().slice(0, 80);
    li.append(a);
    return li;
  }));
})();
