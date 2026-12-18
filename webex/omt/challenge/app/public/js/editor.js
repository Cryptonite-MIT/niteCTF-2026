(() => {
  const form = document.getElementById('editor');
  const body = document.getElementById('body');
  const counter = document.getElementById('byte-count');
  const encoder = new TextEncoder();
  const LIMIT = 16 * 1024;

  const snippets = {
    list: '<ul>\n  <li></li>\n  <li></li>\n</ul>\n',
    checklist: '<ul>\n  <li><label><input type="checkbox"> First item</label></li>\n  <li><label><input type="checkbox"> Second item</label></li>\n</ul>\n',
    table: '<table>\n  <thead><tr><th>Item</th><th>Notes</th></tr></thead>\n  <tbody>\n    <tr><td></td><td></td></tr>\n  </tbody>\n</table>\n',
    status: '<select>\n  <option>Not started</option>\n  <option>In progress</option>\n  <option>Done</option>\n</select>\n',
  };

  function insert(text, caretOffset = text.length) {
    const start = body.selectionStart;
    body.setRangeText(text, start, body.selectionEnd, 'end');
    body.selectionStart = body.selectionEnd = start + caretOffset;
    body.focus();
    body.dispatchEvent(new Event('input'));
  }

  const placeholders = { strong: 'bold text', em: 'italic text', code: 'code', h2: 'Heading', h3: 'Subheading', blockquote: 'Quote' };

  function wrap(tag) {
    const start = body.selectionStart;
    const selected = body.value.slice(start, body.selectionEnd);
    const open = `<${tag}>`;
    const text = selected || placeholders[tag] || '';
    insert(`${open}${text}</${tag}>`, open.length + text.length);
    if (!selected) {
      body.selectionStart = start + open.length;
      body.selectionEnd = start + open.length + text.length;
    }
  }

  form.querySelector('.toolbar').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.wrap) wrap(button.dataset.wrap);
    if (button.dataset.snippet) insert(snippets[button.dataset.snippet]);
  });

  body.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      insert('  ');
    }
  });

  let dirty = false;
  function update() {
    const size = encoder.encode(body.value).length;
    counter.textContent = `${(size / 1024).toFixed(1)} of 16 KB`;
    counter.classList.toggle('over', size > LIMIT);
  }
  body.addEventListener('input', () => { dirty = true; update(); });
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('submit', () => { dirty = false; });
  window.addEventListener('beforeunload', event => {
    if (dirty) event.preventDefault();
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      dirty = false;
      form.requestSubmit();
    }
  });
  update();
})();
