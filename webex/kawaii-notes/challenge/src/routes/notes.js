const express = require('express');
const router = express.Router();
const { guard } = require('../middleware/auth');
const db = require('../db');
const { validateSettings } = require('../utils/merge');

router.get('/notes', guard, (req, res) => {
  const notes = db.getNotesForUser(req.session.userId);
  res.render('notes', { user: req.session, notes });
});

router.get('/notes/new', guard, (req, res) => {
  res.render('new-note', { user: req.session, error: null });
});

router.post('/notes/new', guard, (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.render('new-note', { user: req.session, error: 'Title and content are required.' });
  }
  if (title.length > 200) {
    return res.render('new-note', { user: req.session, error: 'Title must be under 200 characters.' });
  }

  const note = db.createNote(req.session.userId, title, content);
  res.redirect(`/note/${note.id}`);
});

router.get('/note/:id', guard, (req, res) => {
  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).render('404', { user: req.session });
  res.render('note', { user: req.session, note });
});

router.post('/note/:id/delete', guard, (req, res) => {
  db.deleteNote(req.params.id, req.session.userId);
  res.redirect('/notes');
});

router.patch('/note/:id/settings', guard, (req, res) => {
  const note = db.getNoteById(req.params.id, req.session.userId);
  if (!note) return res.status(404).json({ error: 'not found' });
  note.settings = note.settings || {};
  validateSettings(note.settings, req.body);
  res.json({ ok: true });
});

module.exports = router;
