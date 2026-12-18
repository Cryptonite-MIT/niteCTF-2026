const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');
const db = require('../db');
const crypto = require('crypto');

router.post('/note/:id/share', guard, (req, res) => {
  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).json({ error: 'not found' });

  let token = db.getShareToken(note.id);
  if (!token) {
    token = crypto.randomBytes(16).toString('hex');
    db.setShareToken(note.id, token);
  }
  res.json({ token, url: `/shared/${token}` });
});

router.get('/shared/:token', (req, res) => {
  const note = db.getNoteByShareToken(req.params.token);
  if (!note) return res.status(404).render('404', { user: null });
  res.render('shared', { note, user: null });
});

router.delete('/note/:id/share', guard, (req, res) => {
  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).json({ error: 'not found' });

  db.removeShareToken(note.id);
  res.json({ ok: true });
});

module.exports = router;
