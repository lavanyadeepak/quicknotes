const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const markdownIt = require('markdown-it');
const sanitizeHtml = require('sanitize-html');
const {
  listNotes,
  getNote,
  createNote,
  updateNote,
  deleteNote,
  listNotebooks,
  getNotebookTree,
  createNotebook,
  updateNotebook,
  deleteNotebook,
  setTaskState,
  getResource,
  createResource,
  parseTags
} = require('./db');

const app = express();
const markdown = new markdownIt({ html: true, linkify: true, typographer: true });
markdown.core.ruler.after('inline', 'task-lists', (state) => {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'list_item_open') continue;
    for (let j = i + 1; j < tokens.length && tokens[j].type !== 'list_item_close'; j++) {
      if (tokens[j].type === 'list_item_open') break;
      if (tokens[j].type !== 'inline') continue;
      const task = /^\[([ xX])\](?:\s+|$)/.exec(tokens[j].content);
      if (!task || !tokens[j].map) break;
      tokens[i].attrJoin('class', 'task-list-item');
      const checked = task[1].toLowerCase() === 'x';
      tokens[j].children[0].content = tokens[j].children[0].content.replace(/^\[([ xX])\](?:\s+|$)/, '');
      tokens[j].content = tokens[j].content.replace(/^\[([ xX])\](?:\s+|$)/, '');
      tokens[j].children.unshift({
        type: 'html_inline',
        content: `<input type="checkbox" class="task-checkbox" data-line="${tokens[j].map[0]}"${checked ? ' checked' : ''}> `,
        level: tokens[j].children[0].level
      });
      break;
    }
  }
});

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
app.use(express.json({ limit: '7mb' }));

async function renderPage(res, template, locals) {
  const [notebooks, notebookOptions] = await Promise.all([getNotebookTree(), listNotebooks()]);
  const optionsById = new Map(notebookOptions.map((notebook) => [notebook.id, notebook]));
  for (const notebook of notebookOptions) {
    const path = [notebook.title];
    let parentId = notebook.parent_id;
    while (parentId != null) {
      const parent = optionsById.get(parentId);
      if (!parent) break;
      path.unshift(parent.title);
      parentId = parent.parent_id;
    }
    notebook.label = path.join(' / ');
  }
  res.render(template, { ...locals, notebooks, notebookOptions });
}

function parseNotebookId(value) {
  if (value == null || value === '') return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : NaN;
}

function parseApiNotePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'A JSON object is required' };
  }
  if (typeof body.title !== 'string' || typeof body.body !== 'string') {
    return { error: 'title and body must be strings' };
  }
  const tags = body.tags === undefined ? [] : body.tags;
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
    return { error: 'tags must be an array of strings' };
  }
  const notebookId = parseNotebookId(body.notebook_id);
  if (Number.isNaN(notebookId)) return { error: 'Invalid notebook_id' };
  return {
    value: {
      title: body.title,
      body: body.body,
      tags: tags.map((tag) => tag.trim()).filter(Boolean),
      notebookId
    }
  };
}

function parseApiFolderPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'A JSON object is required' };
  }
  if (typeof body.title !== 'string' || !body.title.trim()) {
    return { error: 'title is required' };
  }
  const parentId = parseNotebookId(body.parent_id);
  if (Number.isNaN(parentId)) return { error: 'Invalid parent_id' };
  return { value: { title: body.title.trim(), parentId } };
}

const imageTypes = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

// --- Routes ---

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/api/notes', async (req, res) => {
  const query = req.query.q === undefined ? '' : req.query.q;
  if (typeof query !== 'string') return res.status(400).json({ error: 'Invalid q' });
  const folderId = parseNotebookId(req.query.folder_id);
  if (Number.isNaN(folderId)) return res.status(400).json({ error: 'Invalid folder_id' });
  if (folderId != null && !(await listNotebooks()).some((folder) => folder.id === folderId)) {
    return res.status(404).json({ error: 'Folder not found' });
  }
  res.json(await listNotes(query.trim(), folderId));
});

app.post('/api/notes', async (req, res) => {
  const parsed = parseApiNotePayload(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (parsed.value.notebookId != null
      && !(await listNotebooks()).some((folder) => folder.id === parsed.value.notebookId)) {
    return res.status(400).json({ error: 'Folder not found' });
  }
  const note = await createNote(parsed.value);
  res.status(201).json(note);
});

app.get('/api/notes/:id', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found' });
  res.json(note);
});

app.put('/api/notes/:id', async (req, res) => {
  const existing = await getNote(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Note not found' });
  const parsed = parseApiNotePayload(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (parsed.value.notebookId != null
      && !(await listNotebooks()).some((folder) => folder.id === parsed.value.notebookId)) {
    return res.status(400).json({ error: 'Folder not found' });
  }
  res.json(await updateNote(req.params.id, parsed.value));
});

app.delete('/api/notes/:id', async (req, res) => {
  if (!(await deleteNote(req.params.id))) return res.status(404).json({ error: 'Note not found' });
  res.status(204).end();
});

app.get('/api/folders', async (req, res) => {
  res.json(await getNotebookTree());
});

app.post('/api/folders', async (req, res) => {
  const parsed = parseApiFolderPayload(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (parsed.value.parentId != null
      && !(await listNotebooks()).some((folder) => folder.id === parsed.value.parentId)) {
    return res.status(400).json({ error: 'Parent folder not found' });
  }
  const id = await createNotebook(parsed.value.title, parsed.value.parentId);
  const folder = (await listNotebooks()).find((item) => item.id === id);
  res.status(201).json(folder);
});

app.get('/api/folders/:id', async (req, res) => {
  const id = parseNotebookId(req.params.id);
  if (Number.isNaN(id) || id == null) return res.status(400).json({ error: 'Invalid folder ID' });
  const folder = (await listNotebooks()).find((item) => item.id === id);
  if (!folder) return res.status(404).json({ error: 'Folder not found' });
  res.json(folder);
});

app.put('/api/folders/:id', async (req, res) => {
  const id = parseNotebookId(req.params.id);
  if (Number.isNaN(id) || id == null) return res.status(400).json({ error: 'Invalid folder ID' });
  if (!(await listNotebooks()).some((folder) => folder.id === id)) {
    return res.status(404).json({ error: 'Folder not found' });
  }
  const parsed = parseApiFolderPayload(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (parsed.value.parentId != null
      && !(await listNotebooks()).some((folder) => folder.id === parsed.value.parentId)) {
    return res.status(400).json({ error: 'Parent folder not found' });
  }
  const folder = await updateNotebook(id, parsed.value.title, parsed.value.parentId);
  if (folder === null) return res.status(404).json({ error: 'Folder not found' });
  if (folder === false) return res.status(400).json({ error: 'Folder cannot be moved inside itself' });
  res.json(folder);
});

app.delete('/api/folders/:id', async (req, res) => {
  const id = parseNotebookId(req.params.id);
  if (Number.isNaN(id) || id == null) return res.status(400).json({ error: 'Invalid folder ID' });
  const deleted = await deleteNotebook(id);
  if (deleted === null) return res.status(404).json({ error: 'Folder not found' });
  if (!deleted) return res.status(409).json({ error: 'Folder has child folders' });
  res.status(204).end();
});

app.get('/', async (req, res) => {
  const q = (req.query.q || '').trim();
  const notebookId = parseNotebookId(req.query.notebook);
  if (Number.isNaN(notebookId)) return res.status(400).send('Invalid notebook');
  if (notebookId != null && !(await listNotebooks()).some((notebook) => notebook.id === notebookId)) {
    return res.status(404).send('Notebook not found');
  }
  const notes = await listNotes(q, notebookId);
  await renderPage(res, 'index', { title: 'Notes', q, notes, selectedNotebookId: notebookId });
});

app.get('/notes/new', async (req, res) => {
  const notebookId = parseNotebookId(req.query.notebook);
  if (Number.isNaN(notebookId)) return res.status(400).send('Invalid notebook');
  if (notebookId != null && !(await listNotebooks()).some((notebook) => notebook.id === notebookId)) {
    return res.status(404).send('Notebook not found');
  }
  await renderPage(res, 'edit', {
    title: 'New Note',
    isNew: true,
    selectedNotebookId: notebookId,
    note: { id: '', title: '', body: '', tags: [], notebook_id: notebookId }
  });
});

app.post('/notes', async (req, res) => {
  const notebookId = parseNotebookId(req.body.notebook_id);
  if (Number.isNaN(notebookId)) return res.status(400).send('Invalid notebook');
  if (notebookId != null && !(await listNotebooks()).some((notebook) => notebook.id === notebookId)) {
    return res.status(400).send('Notebook not found');
  }
  const note = await createNote({
    title: req.body.title,
    body: req.body.body,
    tags: parseTags(req.body.tags),
    notebookId
  });
  res.redirect('/notes/' + encodeURIComponent(note.id));
});

app.get('/notes/:id', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');
  const html = sanitizeHtml(markdown.render(note.body || ''), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'input', 'u', 'del']),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ['src', 'alt', 'width', 'height'],
      input: ['type', 'checked', 'disabled', 'class', 'data-line'],
      li: ['class']
    }
  });
  await renderPage(res, 'view', {
    title: note.title || 'Untitled',
    note,
    html,
    selectedNotebookId: note.notebook_id
  });
});

app.get('/notes/:id/edit', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');
  await renderPage(res, 'edit', {
    title: 'Edit Note',
    isNew: false,
    note,
    selectedNotebookId: note.notebook_id
  });
});

app.post('/notes/:id', async (req, res) => {
  const note = await getNote(req.params.id);
  if (!note) return res.status(404).send('Note not found');
  const notebookId = parseNotebookId(req.body.notebook_id);
  if (Number.isNaN(notebookId)) return res.status(400).send('Invalid notebook');
  if (notebookId != null && !(await listNotebooks()).some((notebook) => notebook.id === notebookId)) {
    return res.status(400).send('Notebook not found');
  }
  await updateNote(req.params.id, {
    title: req.body.title,
    body: req.body.body,
    tags: parseTags(req.body.tags),
    notebookId
  });
  res.redirect('/notes/' + encodeURIComponent(req.params.id));
});

app.post('/notes/:id/delete', async (req, res) => {
  await deleteNote(req.params.id);
  res.redirect('/');
});

app.post('/notebooks', async (req, res) => {
  const title = String(req.body.title || '').trim();
  const parentId = parseNotebookId(req.body.parent_id);
  if (!title) return res.status(400).send('Notebook title is required');
  if (Number.isNaN(parentId)) return res.status(400).send('Invalid parent notebook');
  if (parentId != null && !(await listNotebooks()).some((notebook) => notebook.id === parentId)) {
    return res.status(400).send('Parent notebook not found');
  }
  const newId = await createNotebook(title, parentId);
  res.redirect('/?notebook=' + encodeURIComponent(newId));
});

app.post('/notes/:id/tasks', async (req, res) => {
  const { line, checked } = req.body || {};
  if (!Number.isSafeInteger(line) || typeof checked !== 'boolean') {
    return res.status(400).json({ error: 'Invalid task update' });
  }
  const result = await setTaskState(req.params.id, line, checked);
  if (result === null) return res.status(404).json({ error: 'Note not found' });
  if (result === false) return res.status(400).json({ error: 'Task not found' });
  res.json({ ok: true, updated_at: result.user_updated_time });
});

// --- Paste-to-upload ---
app.post('/upload', async (req, res) => {
  try {
    const { filename, mime_type, data } = req.body || {};
    const extension = typeof mime_type === 'string' && Object.hasOwn(imageTypes, mime_type)
      ? imageTypes[mime_type]
      : null;
    if (!filename || typeof data !== 'string' || !extension) {
      return res.status(400).json({ error: 'A filename and supported image are required' });
    }
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
      return res.status(400).json({ error: 'Invalid image data' });
    }
    const buffer = Buffer.from(data, 'base64');
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image must be 5 MB or smaller' });
    }
    const resource = await createResource({ filename: 'upload' + extension, mime_type, buffer });
    res.json({ id: resource.id, filename: resource.filename, url: resource.url });
  } catch (e) {
    console.error('upload error:', e);
    res.status(500).json({ error: 'upload failed' });
  }
});

app.get('/resources/:id', async (req, res) => {
  const resource = await getResource(req.params.id);
  if (!resource) return res.status(404).send('Resource not found');
  const ext = Object.hasOwn(imageTypes, resource.mime_type) ? imageTypes[resource.mime_type] : null;
  if (!ext) return res.status(415).send('Unsupported resource type');
  const filePath = path.join(__dirname, 'public', 'uploads', resource.id + ext);
  if (!fs.existsSync(filePath)) return res.status(404).send('File not found on disk');
  res.set('Content-Type', resource.mime_type || 'application/octet-stream');
  res.sendFile(filePath);
});

const rootLaunch = path.resolve(process.cwd()) === path.resolve(__dirname, '..');
const PORT = process.env.PORT || (rootLaunch ? 3010 : 3010);
app.listen(PORT, () => {
  console.log(`LD Quick Notes running at http://localhost:${PORT}`);
});