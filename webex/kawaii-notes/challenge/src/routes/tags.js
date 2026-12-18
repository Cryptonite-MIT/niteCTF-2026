const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');
const db = require('../db');

router.get('/api/tags', guard, (req, res) => {
  res.json(db.getTagsForUser(req.session.userId));
});

router.post('/api/tags', guard, (req, res) => {
  const { name, color } = req.body;
  if (!name || typeof name !== 'string' || name.length > 32) {
    return res.status(400).json({ error: 'invalid name' });
  }

  const tags = db.getTagsForUser(req.session.userId);
  if (tags.length >= 24) {
    return res.status(400).json({ error: 'tag limit reached' });
  }

  const tag = db.createTag(req.session.userId, name.trim(), color || '#94a3b8');
  res.status(201).json(tag);
});

router.put('/api/tags/:id', guard, (req, res) => {
  const tag = db.getTagById(req.params.id, req.session.userId);
  if (!tag) return res.status(404).json({ error: 'not found' });

  const updates = req.body;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return res.status(400).json({ error: 'invalid' });
  }

  const allowed = ['name', 'color', 'icon', 'position'];
  for (const [k, v] of Object.entries(updates)) {
    if (allowed.includes(k) && typeof v === 'string' && v.length <= 64) {
      tag[k] = v;
    }
  }

  res.json(tag);
});

router.delete('/api/tags/:id', guard, (req, res) => {
  if (!db.deleteTag(req.params.id, req.session.userId)) {
    return res.status(404).json({ error: 'not found' });
  }
  res.json({ ok: true });
});

router.post('/note/:id/tag', guard, (req, res) => {
  const { tagId } = req.body;
  if (!tagId || typeof tagId !== 'string') {
    return res.status(400).json({ error: 'invalid' });
  }

  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).json({ error: 'not found' });

  note.tags = note.tags || [];
  if (!note.tags.includes(tagId) && note.tags.length < 8) {
    note.tags.push(tagId);
  }
  res.json({ ok: true, tags: note.tags });
});

router.delete('/note/:id/tag/:tagId', guard, (req, res) => {
  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).json({ error: 'not found' });

  note.tags = (note.tags || []).filter(t => t !== req.params.tagId);
  res.json({ ok: true, tags: note.tags });
});

module.exports = router;
