const DEFAULTS = Object.freeze({
  speculativeNav: true,
  prerenderHints: true,
  compactCards: false,
  richEditor: false,
  tagSupport: true,
  shareEnabled: true,
  activityLog: false,
  cachePartitioning: false,
  crossOriginIsolated: false,
});

function features(req, res, next) {
  const flags = Object.assign({}, DEFAULTS);
  if (req.session && req.session.features) {
    for (const [k, v] of Object.entries(req.session.features)) {
      if (k in DEFAULTS && typeof v === 'boolean') {
        flags[k] = v;
      }
    }
  }
  req.features = flags;
  next();
}

module.exports = { features };
