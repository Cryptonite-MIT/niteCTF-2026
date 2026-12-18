const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');
const db = require('../db');

const BOARD_DEFAULTS = {
  columns: 3,
  gap: 16,
  sortBy: 'created',
  sortDir: 'desc',
  showArchived: false,
  compactMode: false,
  colorScheme: 'auto',
};

router.get('/api/board', guard, (req, res) => {
  const prefs = db.getBoardPrefs(req.session.userId);
  const merged = Object.create(null);
  Object.assign(merged, BOARD_DEFAULTS, prefs);
  res.json(merged);
});

router.put('/api/board', guard, (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'invalid' });
  }

  const prefs = {};
  for (const key of Object.keys(BOARD_DEFAULTS)) {
    if (key in body) {
      const val = body[key];
      if (typeof val === typeof BOARD_DEFAULTS[key]) {
        prefs[key] = val;
      }
    }
  }

  db.setBoardPrefs(req.session.userId, prefs);
  res.json(prefs);
});

router.patch('/api/board/reset', guard, (req, res) => {
  db.setBoardPrefs(req.session.userId, {});
  res.json(BOARD_DEFAULTS);
});

module.exports = router;
