const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');

router.get('/api/view-hints', guard, (req, res) => {
  const q = (req.query.q || '').replace(/[<>"'\\]/g, '');
  res.setHeader('Content-Type', 'application/speculationrules+json');
  res.json({ prerender: [{ urls: [`/search?q=${encodeURIComponent(q)}`], eagerness: 'immediate' }] });
});

module.exports = router;
