const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const config = require('./config');

const users = new Map();
const notes = new Map();
const notesByUser = new Map();
const tags = new Map();
const tagsByUser = new Map();
const shareTokens = new Map();
const shareByNote = new Map();
const boardPrefs = new Map();

function seed() {
  const adminId = uuidv4();
  const hash = bcrypt.hashSync(config.ADMIN_PASSWORD, 10);
  users.set(adminId, { id: adminId, username: 'admin', password: hash, created_at: new Date().toISOString() });
  users.set('admin', adminId);

  const adminNotes = [
    { title: 'Private', content: config.FLAG },
    { title: 'Groceries', content: 'oat milk, eggs, the good coffee, pasta, something green, cat food (the pate one, not the chunky one he refuses).' },
    { title: 'Reminders', content: 'dentist Tuesday 3pm. Return the library books before they fine me again. Water the plants. Call the bank about that charge.' },
    { title: 'Books to read', content: 'the one everyone keeps talking about, the sequel to that sci-fi thing, a cookbook maybe, and finally finish the one on my nightstand.' },
    { title: 'Gift ideas', content: 'mum: that scarf she liked. Sam: headphones. me (why not): a decent desk lamp. Note to self — start earlier this year.' },
    { title: '2am ideas', content: 'an app that reminds you to drink water but is not annoying about it. A playlist called "songs that sound like autumn". Learn to whistle properly.' },
    { title: 'Trip packing', content: 'charger, charger, charger. Rain jacket. The comfy shoes not the cute ones. Snacks for the train. Download maps offline.' },
    { title: 'Movie night list', content: 'the heist one, the slow quiet one Sam recommended, that animated film, and a comfort re-watch for when nothing else fits.' },
    { title: 'Workout', content: 'Mon/Thu: walk + stretch. Tue: that YouTube routine. Just show up. Three times this week counts as a win. Stop doomscrolling first.' },
    { title: 'Quotes I like', content: '"little by little, one travels far." "do the next right thing." The one about gardens and planting trees you will never sit under.' },
    { title: 'Project ideas', content: 'repaint the shelf. Fix the wobbly chair (actually this time). Digitise the old photos. Build a tiny site for the recipe collection.' },
    { title: 'Recipes to try', content: 'the one-pot lemon pasta. Overnight oats that are not sad. That soup from the weekend. Figure out why my bread never rises.' },
    { title: 'Birthdays', content: 'Sam 14th, mum 2nd, Jo sometime in spring (ask!). Set reminders a week early so I actually post the cards on time.' },
    { title: 'Random', content: 'that word I kept forgetting: "petrichor". Umbrella is in the car. Password hint is the street not the city. Be kinder to morning-me.' },
  ];

  notesByUser.set(adminId, []);
  for (const n of adminNotes) {
    const noteId = uuidv4();
    const note = { id: noteId, user_id: adminId, title: n.title, content: n.content, created_at: new Date().toISOString(), settings: { display: { pinColor: '#ffd43b', fontSize: 'md' } } };
    notes.set(noteId, note);
    notesByUser.get(adminId).push(noteId);
  }
}

seed();

function createUser(username, password) {
  if (users.has(username)) return null;
  const id = uuidv4();
  const hash = bcrypt.hashSync(password, 10);
  const user = { id, username, password: hash, created_at: new Date().toISOString() };
  users.set(id, user);
  users.set(username, id);
  notesByUser.set(id, []);
  return { id, username };
}

function verifyUser(username, password) {
  const userId = users.get(username);
  if (!userId) return null;
  const user = users.get(userId);
  if (!user || typeof user === 'string') return null;
  if (!bcrypt.compareSync(password, user.password)) return null;
  return { id: user.id, username: user.username };
}

function getNotesForUser(userId) {
  const ids = notesByUser.get(userId) || [];
  return ids.map(id => notes.get(id)).filter(Boolean).sort((a, b) =>
    new Date(b.created_at) - new Date(a.created_at)
  );
}

function getNoteById(noteId, userId) {
  const note = notes.get(noteId);
  if (!note || note.user_id !== userId) return null;
  return note;
}

function createNote(userId, title, content) {
  const id = uuidv4();
  const note = { id, user_id: userId, title, content, created_at: new Date().toISOString(), settings: { display: { pinColor: '#ffd43b', fontSize: 'md' } } };
  notes.set(id, note);
  if (!notesByUser.has(userId)) notesByUser.set(userId, []);
  notesByUser.get(userId).push(id);
  return note;
}

function deleteNote(noteId, userId) {
  const note = notes.get(noteId);
  if (!note || note.user_id !== userId) return false;
  notes.delete(noteId);
  const userNotes = notesByUser.get(userId);
  if (userNotes) {
    const idx = userNotes.indexOf(noteId);
    if (idx !== -1) userNotes.splice(idx, 1);
  }
  return true;
}

function searchNotes(userId, prefix) {
  if (!prefix) return [];
  const userNotes = getNotesForUser(userId);
  return userNotes.filter(n => n.content.startsWith(prefix));
}

function createTag(userId, name, color) {
  const id = uuidv4();
  const tag = { id, user_id: userId, name, color, created_at: new Date().toISOString() };
  tags.set(id, tag);
  if (!tagsByUser.has(userId)) tagsByUser.set(userId, []);
  tagsByUser.get(userId).push(id);
  return tag;
}

function getTagsForUser(userId) {
  const ids = tagsByUser.get(userId) || [];
  return ids.map(id => tags.get(id)).filter(Boolean);
}

function getTagById(tagId, userId) {
  const tag = tags.get(tagId);
  if (!tag || tag.user_id !== userId) return null;
  return tag;
}

function deleteTag(tagId, userId) {
  const tag = tags.get(tagId);
  if (!tag || tag.user_id !== userId) return false;
  tags.delete(tagId);
  const userTags = tagsByUser.get(userId);
  if (userTags) {
    const idx = userTags.indexOf(tagId);
    if (idx !== -1) userTags.splice(idx, 1);
  }
  return true;
}

function getShareToken(noteId) {
  return shareByNote.get(noteId) || null;
}

function setShareToken(noteId, token) {
  shareByNote.set(noteId, token);
  shareTokens.set(token, noteId);
}

function removeShareToken(noteId) {
  const token = shareByNote.get(noteId);
  if (token) {
    shareTokens.delete(token);
    shareByNote.delete(noteId);
  }
}

function getNoteByShareToken(token) {
  const noteId = shareTokens.get(token);
  if (!noteId) return null;
  return notes.get(noteId) || null;
}

function getBoardPrefs(userId) {
  return boardPrefs.get(userId) || {};
}

function setBoardPrefs(userId, prefs) {
  boardPrefs.set(userId, prefs);
}

module.exports = {
  createUser, verifyUser, getNotesForUser, getNoteById, createNote, deleteNote, searchNotes,
  createTag, getTagsForUser, getTagById, deleteTag,
  getShareToken, setShareToken, removeShareToken, getNoteByShareToken,
  getBoardPrefs, setBoardPrefs,
};
