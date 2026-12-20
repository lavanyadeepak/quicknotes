const express = require('express');
const path = require('path');
const markdownIt = require('markdown-it');
const sanitizeHtml = require('sanitize-html');

const { listNotes, getNote, createNote, updateNote, deleteNote } = require('./db');

const app = express();
const markdown = new markdownIt({ html: true, linkify: true, typographer: true });

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
app.locals.escapeHtml = escapeHtml;

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// --- Routes ---

// List notes (with optional ?q= search)
app.get('/', async (req, res) => {
  const q = (req.query.q || '').trim();
  const notes = q ? await listNotes(q) : await listNotes();
  res.render('index', { title: 'Notes', q, notes });
});

// New note form
app.get('/notes/new', (req, res) => {
  res.render('edit', { title: 'New Note', isNew: true, note: { id: '', title: '', body: '' } });
});

// Create note
app.post('/notes', async (req, res) => {
  const note = await createNote({ title: req.body.title, body: req.body.body });
  res.redirect('/notes/' + encodeURIComponent(note.id));
});

// View a single note (markdown rendered server-side)
app.get('/notes/:id', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');

  // 1. Convert Markdown -> HTML
  const rawHtml = markdown.render(note.body || '');

  // 2. Sanitize HTML (strips <script>, onclick, etc., while keeping images & formatting)
  const cleanHtml = sanitizeHtml(rawHtml, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'input', 'u', 'del']),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ['src', 'alt', 'width', 'height'],
      input: ['type', 'checked', 'disabled'] // Needed if you add task checkboxes
    }
  });

// Replace line 65 in server.js with:
res.render('view', { 
  title: note.title || 'Untitled', 
  note, 
  html: cleanHtml 
});
});

// Edit note form
app.get('/notes/:id/edit', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');
  res.render('edit', { title: 'Edit Note', isNew: false, note });
});

// Update note
app.post('/notes/:id', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');
  await updateNote(req.params.id, { title: req.body.title, body: req.body.body });
  res.redirect('/notes/' + encodeURIComponent(req.params.id));
});

// Delete note
app.post('/notes/:id/delete', async (req, res) => {
  await deleteNote(req.params.id);
  res.redirect('/');
});

const PORT = process.env.PORT || 3010;
app.listen(PORT, () => {
  console.log(`Joplin Browser Notes running at http://localhost:${PORT}`);
});
