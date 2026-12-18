const express = require('express');
const router = express.Router();
const { throttle } = require('../middleware/limiter');
const bot = require('../bot');

router.get('/report', (req, res) => {
  res.render('report', { user: req.session, error: null, success: null });
});

router.post('/report', throttle(5000), (req, res) => {
  const { url } = req.body;

  if (!url || typeof url !== 'string') {
    return res.render('report', { user: req.session, error: 'Please provide a URL.', success: null });
  }

  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return res.render('report', { user: req.session, error: 'URL must start with http:// or https://', success: null });
  }

  if (url.length > 2048) {
    return res.render('report', { user: req.session, error: 'URL is too long.', success: null });
  }

  bot.visit(url).catch(() => {});

  res.render('report', {
    user: req.session,
    error: null,
    success: 'URL submitted. An admin will review it shortly.',
  });
});

module.exports = router;
