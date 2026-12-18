function setDefaults(req, res, next) {
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' http: https:; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'");
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
}

function tagRequest(req, res, next) {
  const p = (req.get('Sec-Purpose') || '').toLowerCase();
  req._bg = p.includes('prerender')
    && (req.get('Sec-Fetch-Dest') || '').toLowerCase() === 'document'
    && (req.get('Sec-Fetch-Mode') || '').toLowerCase() === 'navigate';
  next();
}

function applyParams(req, res, next) {
  if (typeof req.query.cc === 'string' && req.query.cc.length < 128) {
    res.setHeader('Cache-Control', req.query.cc);
  }
  const lnk = req.query.lnk;
  if (typeof lnk === 'string' && lnk.length < 512 && lnk.startsWith('<')) {
    res.setHeader('Link', lnk);
  }
  const sr = req.query.sr;
  if (typeof sr === 'string' && sr.length < 256 && sr.startsWith('"')) {
    res.setHeader('Speculation-Rules', sr);
  }
  next();
}

module.exports = { setDefaults, applyParams, tagRequest };
