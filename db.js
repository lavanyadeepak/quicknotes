const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

const dbPath = process.env.NOTES_DB_PATH
  ? path.resolve(process.env.NOTES_DB_PATH)
  : path.join(process.cwd(), 'data', 'notes.db');
const uploadsDir = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

let db;
const ready = (async () => {
  const SQL = await initSqlJs();
  let existing;
  try {
    existing = fs.readFileSync(dbPath);
  } catch (e) {
    existing = null;
  }
  db = new SQL.Database(existing);
  db.run('PRAGMA foreign_keys = ON');

  let schemaChanged = false;
  const notebooksTable = firstRow(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'notebooks'"), []);
  if (!notebooksTable) schemaChanged = true;
  db.run(`CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    parent_id TEXT NOT NULL DEFAULT '',
    user_created_time INTEGER NOT NULL,
    user_updated_time INTEGER NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS notebooks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    parent_id INTEGER REFERENCES notebooks(id) ON DELETE RESTRICT
  )`);
  const noteColumns = allRows(db.prepare('PRAGMA table_info(notes)'), []);
  if (!noteColumns.some((column) => column[1] === 'notebook_id')) {
    db.run('ALTER TABLE notes ADD COLUMN notebook_id INTEGER REFERENCES notebooks(id) ON DELETE SET NULL');
    schemaChanged = true;
  }
  db.run(`CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(user_updated_time DESC)`);
  db.run('CREATE INDEX IF NOT EXISTS idx_notes_notebook ON notes(notebook_id)');

  db.run(`CREATE TABLE IF NOT EXISTS resources (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL COLLATE NOCASE
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS note_tags (
    note_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (note_id, tag_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
  )`);

  // Remove tag links left behind by notes deleted before foreign keys were enforced.
  db.run('DELETE FROM note_tags WHERE note_id NOT IN (SELECT id FROM notes)');
  if (db.getRowsModified() > 0) schemaChanged = true;

  if (schemaChanged) persist();
  const count = db.prepare('SELECT COUNT(*) AS c FROM notes').get()[0];
  if (count === 0) {
    const id = crypto.randomUUID();
    const t = Date.now();
    db.run(
      'INSERT INTO notes (id, title, body, parent_id, user_created_time, user_updated_time) VALUES (?,?,?,?,?,?)',
      [id, 'Welcome to LD Quick Notes', '# Welcome\n\nThis is a lightweight **EJS + Express** browser version of your notes app.\n\n- No Electron installation needed on any client — just a browser.\n- Paste images into the note body to upload them (`/upload`).\n- Tags are comma-separated on the edit form.\n\nTry creating a note below!', '', t, t]
    );
    persist();
  }
})();

function persist() {
  try {
    // Export() resets PRAGMAs in sql.js, so restore foreign keys afterwards.
    const data = Buffer.from(db.export());
    db.run('PRAGMA foreign_keys = ON');
    // Atomic write: temp file + rename, so a crash never leaves a half-written DB.
    const tmpPath = dbPath + '.tmp';
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, dbPath);
  } catch (e) {
    console.error('Failed to persist notes database:', e);
  }
}

function now() {
  return Date.now();
}

function toNote(row) {
  return {
    id: row[0],
    title: row[1],
    body: row[2],
    parent_id: row[3],
    user_created_time: row[4],
    user_updated_time: row[5],
    notebook_id: row[6] == null ? null : row[6]
  };
}

function allRows(stmt, params) {
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.get());
  stmt.reset();
  return rows;
}

function firstRow(stmt, params) {
  stmt.bind(params);
  let row = null;
  if (stmt.step()) row = stmt.get();
  stmt.reset();
  return row;
}

// ---------- Notes ----------

async function listNotes(q, notebookId) {
  await ready;
  let sql = 'SELECT id, title, body, parent_id, user_created_time, user_updated_time, notebook_id FROM notes';
  const conditions = [];
  const params = [];
  if (notebookId != null) {
    conditions.push('notebook_id = ?');
    params.push(notebookId);
  }
  if (q) {
    conditions.push('(title LIKE ? OR body LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
  sql += ' ORDER BY user_updated_time DESC';
  const rows = allRows(db.prepare(sql), params);
  const notes = await Promise.all(rows.map(async (row) => {
    const note = toNote(row);
    note.tags = await getTagsForNote(note.id);
    return note;
  }));
  return notes;
}

async function getNote(id) {
  await ready;
  const row = firstRow(db.prepare('SELECT * FROM notes WHERE id = ?'), [id]);
  if (!row) return null;
  const note = toNote(row);
  note.tags = await getTagsForNote(id);
  return note;
}

async function createNote({ title, body, tags = [], notebookId = null }) {
  await ready;
  const id = crypto.randomUUID();
  const t = now();
  db.run(
    'INSERT INTO notes (id, title, body, parent_id, user_created_time, user_updated_time, notebook_id) VALUES (?,?,?,?,?,?,?)',
    [id, title || '', body || '', '', t, t, notebookId]
  );
  await applyTags(id, tags);
  persist();
  return getNote(id);
}

async function updateNote(id, { title, body, tags = [], notebookId = null }) {
  await ready;
  db.run(
    'UPDATE notes SET title = ?, body = ?, user_updated_time = ?, notebook_id = ? WHERE id = ?',
    [title || '', body || '', now(), notebookId, id]
  );
  await applyTags(id, tags);
  persist();
  return getNote(id);
}

async function deleteNote(id) {
  await ready;
  const row = firstRow(db.prepare('SELECT body FROM notes WHERE id = ?'), [id]);
  if (!row) return false;
  db.run('DELETE FROM note_tags WHERE note_id = ?', [id]);
  db.run('DELETE FROM notes WHERE id = ?', [id]);
  removeUnreferencedResources(row[0] || '');
  persist();
  return true;
}

// Delete uploaded images that were referenced by a removed note and are used by no other note.
function removeUnreferencedResources(body) {
  const ids = new Set(Array.from(body.matchAll(/\/resources\/([0-9a-fA-F-]{36})/g), (m) => m[1]));
  for (const rid of ids) {
    const used = firstRow(db.prepare("SELECT 1 FROM notes WHERE body LIKE ? LIMIT 1"), [`%/resources/${rid}%`]);
    if (used) continue;
    db.run('DELETE FROM resources WHERE id = ?', [rid]);
    try {
      for (const f of fs.readdirSync(uploadsDir)) {
        if (f.startsWith(rid + '.')) fs.unlinkSync(path.join(uploadsDir, f));
      }
    } catch (e) {
      console.error('Failed to remove resource file:', e);
    }
  }
}

async function listNotebooks() {
  await ready;
  return allRows(db.prepare('SELECT id, title, parent_id FROM notebooks ORDER BY title COLLATE NOCASE, id'), [])
    .map((row) => ({ id: row[0], title: row[1], parent_id: row[2], children: [] }));
}

async function getNotebookTree() {
  const notebooks = await listNotebooks();
  const byId = new Map(notebooks.map((notebook) => [notebook.id, notebook]));
  const roots = [];
  for (const notebook of notebooks) {
    const parent = notebook.parent_id == null ? null : byId.get(notebook.parent_id);
    if (parent) parent.children.push(notebook);
    else roots.push(notebook);
  }
  return roots;
}

async function createNotebook(title, parentId = null) {
  await ready;
  const normalizedTitle = String(title || '').trim();
  if (!normalizedTitle) throw new Error('Notebook title is required');
  if (parentId != null && !firstRow(db.prepare('SELECT id FROM notebooks WHERE id = ?'), [parentId])) {
    throw new Error('Parent notebook not found');
  }
  db.run('INSERT INTO notebooks (title, parent_id) VALUES (?, ?)', [normalizedTitle, parentId]);
  const row = firstRow(db.prepare('SELECT last_insert_rowid()'), []);
  persist();
  return row[0];
}

async function updateNotebook(id, title, parentId = null) {
  await ready;
  const normalizedTitle = String(title || '').trim();
  if (!normalizedTitle) throw new Error('Notebook title is required');
  if (!firstRow(db.prepare('SELECT id FROM notebooks WHERE id = ?'), [id])) return null;
  if (parentId != null && !firstRow(db.prepare('SELECT id FROM notebooks WHERE id = ?'), [parentId])) {
    throw new Error('Parent notebook not found');
  }

  let ancestorId = parentId;
  while (ancestorId != null) {
    if (ancestorId === id) return false;
    const ancestor = firstRow(db.prepare('SELECT parent_id FROM notebooks WHERE id = ?'), [ancestorId]);
    ancestorId = ancestor ? ancestor[0] : null;
  }

  db.run('UPDATE notebooks SET title = ?, parent_id = ? WHERE id = ?', [normalizedTitle, parentId, id]);
  persist();
  return { id, title: normalizedTitle, parent_id: parentId, children: [] };
}

async function deleteNotebook(id) {
  await ready;
  if (!firstRow(db.prepare('SELECT id FROM notebooks WHERE id = ?'), [id])) return null;
  if (firstRow(db.prepare('SELECT id FROM notebooks WHERE parent_id = ? LIMIT 1'), [id])) return false;
  db.run('DELETE FROM notebooks WHERE id = ?', [id]);
  persist();
  return true;
}

async function setTaskState(noteId, lineNumber, checked) {
  await ready;
  const note = await getNote(noteId);
  if (!note) return null;
  const newline = note.body.includes('\r\n') ? '\r\n' : '\n';
  const lines = note.body.split(/\r?\n/);
  if (!Number.isSafeInteger(lineNumber) || lineNumber < 0 || lineNumber >= lines.length) return false;
  const taskLine = /^(\s*(?:[-+*]|\d+[.)])\s+\[)( |x|X)(\])/.exec(lines[lineNumber]);
  if (!taskLine) return false;
  lines[lineNumber] = taskLine[1] + (checked ? 'x' : ' ') + taskLine[3] + lines[lineNumber].slice(taskLine[0].length);
  const body = lines.join(newline);
  const updatedTime = now();
  db.run('UPDATE notes SET body = ?, user_updated_time = ? WHERE id = ?', [body, updatedTime, noteId]);
  persist();
  return { ...note, body, user_updated_time: updatedTime };
}
// ---------- Resources ----------

async function getResource(id) {
  await ready;
  const row = firstRow(db.prepare('SELECT id, filename, mime_type, created_at FROM resources WHERE id = ?'), [id]);
  if (!row) return null;
  return { id: row[0], filename: row[1], mime_type: row[2], created_at: row[3] };
}

async function createResource({ filename, mime_type, buffer }) {
  await ready;
  const id = crypto.randomUUID();
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '';
  const filePath = path.join(uploadsDir, id + ext);
  fs.writeFileSync(filePath, buffer);
  db.run(
    'INSERT INTO resources (id, filename, mime_type, created_at) VALUES (?,?,?,?)',
    [id, filename, mime_type || 'application/octet-stream', now()]
  );
  persist();
  return { id, filename, mime_type, url: '/resources/' + id };
}

// ---------- Tags ----------

function parseTags(input) {
  return String(input || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

async function ensureTag(name) {
  await ready;
  const row = firstRow(db.prepare('SELECT id FROM tags WHERE name = ?'), [name]);
  if (row) return row[0];
  db.run('INSERT INTO tags (name) VALUES (?)', [name]);
  const newId = firstRow(db.prepare('SELECT last_insert_rowid() AS id'), []);
  return newId[0];
}

async function getTagsForNote(noteId) {
  await ready;
  const rows = allRows(db.prepare(`
    SELECT t.id, t.name
    FROM tags t
    JOIN note_tags nt ON nt.tag_id = t.id
    WHERE nt.note_id = ?
  `), [noteId]);
  return rows.map(r => ({ id: r[0], name: r[1] }));
}

async function applyTags(noteId, tagNames) {
  await ready;
  db.run('DELETE FROM note_tags WHERE note_id = ?', [noteId]);
  for (const name of tagNames) {
    const tagId = await ensureTag(name);
    db.run('INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)', [noteId, tagId]);
  }
}

async function setTagsForNote(noteId, tagNames) {
  await applyTags(noteId, tagNames);
  persist();
}

module.exports = {
  db,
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
  parseTags,
  getTagsForNote,
  setTagsForNote
};

