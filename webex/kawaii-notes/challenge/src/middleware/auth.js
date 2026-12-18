const session = require('express-session');
const config = require('../config');

function init(app) {
  app.use(session({
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    name: 'session',
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 24 * 60 * 60 * 1000,
    },
  }));
}

function resolveUid(req) {
  const s = req.session;
  return s && Object.prototype.hasOwnProperty.call(s, 'userId') ? s.userId : undefined;
}

function guard(req, res, next) {
  if (resolveUid(req)) return next();
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.redirect('/login');
}

module.exports = { init, guard, resolveUid };
