const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/notes');
  res.render('login', { user: null, error: null });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.render('login', { user: null, error: 'Username and password are required.' });
  }

  const user = db.verifyUser(username, password);
  if (!user) {
    return res.render('login', { user: null, error: 'Invalid username or password.' });
  }

  req.session.userId = user.id;
  req.session.username = user.username;
  res.redirect('/notes');
});

router.get('/register', (req, res) => {
  if (req.session.userId) return res.redirect('/notes');
  res.render('register', { user: null, error: null });
});

router.post('/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.render('register', { user: null, error: 'Username and password are required.' });
  }
  if (username.length < 3 || username.length > 32) {
    return res.render('register', { user: null, error: 'Username must be 3-32 characters.' });
  }
  if (password.length < 6) {
    return res.render('register', { user: null, error: 'Password must be at least 6 characters.' });
  }

  const user = db.createUser(username, password);
  if (!user) {
    return res.render('register', { user: null, error: 'Username already taken.' });
  }

  req.session.userId = user.id;
  req.session.username = user.username;
  res.redirect('/notes');
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

module.exports = router;
