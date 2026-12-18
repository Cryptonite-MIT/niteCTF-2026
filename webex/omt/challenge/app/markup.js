const { JSDOM } = require('jsdom');

const MAX_BYTES = 16 * 1024;
const SHARED = ['class', 'title', 'lang', 'dir'];

const ELEMENTS = {
  p: [], br: [], hr: [], span: [], div: [],
  h1: [], h2: [], h3: [], h4: [],
  b: [], i: [], u: [], s: [], em: [], strong: [], small: [], sub: [], sup: [], mark: [], code: [], kbd: [], abbr: [],
  pre: [], blockquote: ['cite'],
  ul: [], ol: ['start', 'reversed'], li: ['value'],
  dl: [], dt: [], dd: [],
  a: ['href'],
  table: [], caption: [], thead: [], tbody: [], tfoot: [], tr: [], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'],
  details: ['open'], summary: [],
  figure: [], figcaption: [],
  label: [], input: ['type', 'checked', 'disabled'],
  select: ['name', 'disabled', 'multiple'], option: ['value', 'selected', 'disabled', 'label'], optgroup: ['label', 'disabled'],
};

const HREF = /^(https:\/\/|\/(?![\/\\])|#)/i;

function attributeProblem(el, name, value) {
  const tag = el.localName;
  if (!SHARED.includes(name) && !ELEMENTS[tag].includes(name)) return `<${tag}> does not support the ${name} attribute`;
  if (name === 'href' && !HREF.test(value.trim())) return 'links must use https, a site path or a #fragment';
  if (tag === 'input' && name === 'type' && value.toLowerCase() !== 'checkbox') return 'only checkbox inputs are supported';
  return null;
}

function inspect(root, problems) {
  for (const el of root.querySelectorAll('*')) {
    const tag = el.localName;
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !Object.hasOwn(ELEMENTS, tag)) {
      problems.push(`<${tag}> is not supported`);
      continue;
    }
    if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() !== 'checkbox') problems.push('only checkbox inputs are supported');
    for (const { name, value } of el.attributes) {
      const problem = attributeProblem(el, name, value);
      if (problem) problems.push(problem);
    }
  }
}

function validate(html) {
  if (typeof html !== 'string') return { ok: false, problems: ['The note body must be text.'] };
  if (Buffer.byteLength(html) > MAX_BYTES) return { ok: false, problems: [`Notes are limited to ${MAX_BYTES / 1024} KB.`] };
  const root = JSDOM.fragment(`${html}<hr data-end>`);
  const end = root.querySelector('hr[data-end]');
  if (!end) return { ok: false, problems: ['The note ends inside an unfinished tag, attribute or comment.'] };
  end.remove();
  const problems = [];
  inspect(root, problems);
  const unique = [...new Set(problems)];
  return { ok: unique.length === 0, problems: unique.slice(0, 6).map(p => p[0].toUpperCase() + p.slice(1) + '.') };
}

const BREAKS = 'p, div, li, dt, dd, td, th, tr, h1, h2, h3, h4, pre, blockquote, caption, figcaption, summary, option, br, hr';

function textOf(html) {
  const frag = JSDOM.fragment(String(html || ''));
  for (const el of frag.querySelectorAll(BREAKS)) el.append(' ');
  return frag.textContent.replace(/\s+/g, ' ').trim();
}

function stats(html) {
  const text = textOf(html);
  return { text, words: text ? text.split(' ').length : 0, bytes: Buffer.byteLength(String(html || '')) };
}

module.exports = { validate, textOf, stats, ELEMENTS };
