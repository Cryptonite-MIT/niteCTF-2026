const SCHEMA = {
  display: {
    pinColor: { type: 'string', maxLength: 7 },
    fontSize: { type: 'string', values: ['sm', 'md', 'lg'] },
    coverUrl: { type: 'string', maxLength: 256 },
  },
  layout: {
    columns: { type: 'number', min: 1, max: 4 },
    density: { type: 'string', values: ['compact', 'cozy', 'spacious'] },
  },
};

const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty'];

function reconcile(target, source) {
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (val !== null && typeof val === 'object' && !Array.isArray(val) && key in target) {
      reconcile(target[key], val);
    } else {
      target[key] = val;
    }
  }
  return target;
}

function validateSettings(target, updates) {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return target;

  const parsed = {};
  for (const [key, value] of Object.entries(updates)) {
    if (typeof key !== 'string' || key.length > 64) continue;
    const parts = key.split('.');
    if (parts.length < 1 || parts.length > 4) continue;
    if (UNSAFE_KEYS.includes(parts[0])) continue;
    if (parts.some(p => p === '__proto__')) continue;

    let cur = parsed;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  return reconcile(target, parsed);
}

module.exports = { validateSettings };
