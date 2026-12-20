const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

const dbPath = path.join(__dirname, 'notes.db');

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
  db.run(`CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    parent_id TEXT NOT NULL DEFAULT '',
    user_created_time INTEGER NOT NULL,
    user_updated_time INTEGER NOT NULL
  )`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(user_updated_time DESC)`);

  // Seed a welcome note so the app isn't blank on first run.
  const count = db.prepare('SELECT COUNT(*) AS c FROM notes').get()[0];
  if (count === 0) {
    const id = crypto.randomUUID();
    const t = Date.now();
    db.run(
      'INSERT INTO notes (id, title, body, parent_id, user_created_time, user_updated_time) VALUES (?,?,?,?,?,?)',
      [id, 'Welcome to Joplin Browser Notes', '# Welcome\n\nThis is a lightweight **EJS + Express** browser version of your notes app.\n\n- No Electron installation needed on any client — just a browser.\n- Notes are stored in a local SQLite database (`notes.db`) via [sql.js](https://github.com/sql-js/sql.js).\n- Markdown is rendered with [markdown-it](https://github.com/markdown-it/markdown-it).\n\nTry creating a note below!', '', t, t]
    );
    persist();
  }
})();

function persist() {
  try {
    const data = db.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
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
    user_updated_time: row[5]
  };
}

// sql.js (v1.x) has no `.all()`; iterate with step()/get().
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

async function listNotes(q) {
  await ready;
  let sql = 'SELECT id, title, body, parent_id, user_created_time, user_updated_time FROM notes';
  const params = [];
  if (q) {
    sql += ' WHERE title LIKE ? OR body LIKE ?';
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY user_updated_time DESC';
  const rows = allRows(db.prepare(sql), params);
  return rows.map(toNote);
}

async function getNote(id) {
  await ready;
  const row = firstRow(db.prepare('SELECT * FROM notes WHERE id = ?'), [id]);
  if (!row) return null;
  return toNote(row);
}

async function createNote({ title, body }) {
  await ready;
  const id = crypto.randomUUID();
  const t = now();
  db.run(
    'INSERT INTO notes (id, title, body, parent_id, user_created_time, user_updated_time) VALUES (?,?,?,?,?,?)',
    [id, title || '', body || '', '', t, t]
  );
  persist();
  return getNote(id);
}

async function updateNote(id, { title, body }) {
  await ready;
  db.run(
    'UPDATE notes SET title = ?, body = ?, user_updated_time = ? WHERE id = ?',
    [title || '', body || '', now(), id]
  );
  persist();
  return getNote(id);
}

async function deleteNote(id) {
  await ready;
  db.run('DELETE FROM notes WHERE id = ?', [id]);
  persist();
}

module.exports = { db, listNotes, getNote, createNote, updateNote, deleteNote };
