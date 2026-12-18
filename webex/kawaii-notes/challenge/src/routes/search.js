const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');
const db = require('../db');

function esc(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const DEFAULT_VIEW = {
  theme: 'cork', density: 'cozy', accent: 'pin', sort: 'recent',
  cardSize: 'md', grid: 'masonry', showDates: true, showPreviews: true,
  maxCards: 50, tagFilter: null,
};

router.get('/search', guard, (req, res) => {
  const q = req.query.q || '';
  const results = db.searchNotes(req.session.userId, q);
  const view = Object.assign({}, DEFAULT_VIEW);
  const matched = results.length > 0;
  res.status(matched ? 200 : 404).render('search', {
    user: req.session,
    query: q,
    results,
    escapeHtml: esc,
    view,
    prerendering: !!req._bg,
  });
});

module.exports = router;
