const http = require('http');
const path = require('path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const { init } = require('./middleware/auth');
const { setDefaults, applyParams, tagRequest } = require('./middleware/headers');
const { features } = require('./middleware/features');

const app = express();
app.disable('x-powered-by');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

init(app);

app.use('/static', express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  etag: false,
}));

app.use(setDefaults);
app.use(tagRequest);
app.use(applyParams);
app.use(features);

app.use(require('./routes/auth'));
app.use(require('./routes/notes'));
app.use(require('./routes/tags'));
app.use(require('./routes/board'));
app.use(require('./routes/share'));
app.use(require('./routes/search'));
app.use(require('./routes/manifest'));
app.use(require('./routes/report'));

app.get('/', (req, res) => {
  if (req.session && req.session.userId) return res.redirect('/notes');
  res.render('landing', { user: null });
});

app.use((req, res) => {
  res.status(404).render('404', { user: req.session || null });
});

const server = http.createServer(app);
server.listen(config.PORT, () => {
  console.log(`Kawaii Notes running on http://localhost:${config.PORT}`);
});
