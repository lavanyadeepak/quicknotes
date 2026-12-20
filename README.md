# Joplin Browser Notes (EJS version)

A lightweight, **server-rendered** browser version of the Joplin notes concept. Clients need **only a web browser** — no Electron installation on every machine. It runs as a small Node.js/Express app and stores notes in a local SQLite database (via [sql.js](https://github.com/sql-js/sql.js), pure JS — no native compilation).

## Features
- List all notes, ordered by last updated, with tags shown per note
- Search notes by title or body (`?q=`)
- View a note (Markdown rendered server-side via [markdown-it](https://github.com/markdown-it/markdown-it)); Markdown images such as `![](/resources/<id>)` render as regular `<img>` tags
- Create / edit / delete notes
- **Paste-to-upload**: paste an image from the clipboard into the note body — it is uploaded via `fetch()` to `/upload`, stored in `public/uploads/`, tracked in the `resources` table, and inserted as `![](/resources/<id>)` at the cursor
- **Minimal rich-text toolbar**: Bold (`**`), Italic (`*`), Link, Image upload
- **Tags**: comma-separated tags on the edit form, stored in `tags` / `note_tags`, shown on list and view pages
- **Nested folders**: recursively nested notebooks in the sidebar; notes can be assigned to any folder
- **Interactive task lists**: click rendered Markdown checkboxes to save `[ ]` / `[x]` changes to the note
- Responsive, minimal UI
- Persists to `notes.db` in the project folder

## Database schema
Mirrors the core Joplin note model plus your tables:

```sql
CREATE TABLE notebooks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    parent_id INTEGER REFERENCES notebooks(id) ON DELETE RESTRICT
);

CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    parent_id TEXT NOT NULL DEFAULT '',
    user_created_time INTEGER NOT NULL,
    user_updated_time INTEGER NOT NULL,
    notebook_id INTEGER REFERENCES notebooks(id) ON DELETE SET NULL
);

CREATE TABLE resources (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL COLLATE NOCASE
);

CREATE TABLE note_tags (
    note_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (note_id, tag_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);
```

## Tech
- [Express](https://expressjs.com/) — web server
- [EJS](https://ejs.co/) — server-side templates (no build step, no client framework)
- [sql.js](https://github.com/sql-js/sql.js) — SQLite in pure JavaScript/WASM
- [markdown-it](https://github.com/markdown-it/markdown-it) — Markdown rendering

## Run it
```bash
cd browser-version
npm install
npm start          # http://localhost:3000 (browser-version/notes.db)
# or
PORT=31415 npm start
```

From the repository root, `npm start` runs this same server on `http://localhost:3010` using the root `notes.db`. Open the corresponding URL in a browser. A welcome note is created if the selected database is empty.

## Project structure
```
browser-version/
├── server.js      # Express app + routes (list, view, create, edit, delete, /upload, /resources/:id)
├── db.js          # SQLite (sql.js) schema + CRUD for notes, resources, tags, note_tags
├── package.json
├── public/
│   ├── style.css
│   ├── editor.js  # paste-to-upload + toolbar + cursor-aware insert helpers
│   ├── tasks.js   # interactive task checkboxes
│   └── uploads/   # stored uploaded files (created at runtime)
├── views/
│   ├── partials/
│   │   ├── header.ejs, footer.ejs
│   │   └── notebook-tree.ejs
│   ├── index.ejs      # note list + search + tags
│   ├── view.ejs       # single note (Markdown rendered) + tags
│   └── edit.ejs       # create / edit form with toolbar + tags field
└── README.md
```

## How this maps to the original Electron app
The original `packages/app-desktop` is a full Electron + React + Redux app (CodeMirror editor, sync targets, plugins, encryption, etc.). Converting all of that to EJS would be a complete rewrite.

This browser version intentionally keeps only the **core note model** that mirrors Joplin's `notes` table (`id`, `title`, `body`, `parent_id`, `user_created_time`, `user_updated_time`) plus your `resources`, `tags`, and `note_tags` tables, so it can run anywhere a browser can — with zero client-side installation.

If you later need the full Electron feature set (rich editor, sync, E2EE, plugins), keep using `packages/app-desktop`; this EJS version is a lightweight read/write notes frontend for simple use cases.

# LD Quick Notes (EJS version)

A lightweight, **server-rendered** browser version of the Joplin notes concept. Clients need **only a web browser** — no Electron installation on every machine. It runs as a small Node.js/Express app and stores notes in a local SQLite database (via [sql.js](https://github.com/sql-js/sql.js), pure JS — no native compilation).

## Features
- List all notes, ordered by last updated
- Search notes by title or body (`?q=`)
- View a note (Markdown rendered server-side via [markdown-it](https://github.com/markdown-it/markdown-it))
- Create / edit / delete notes
- Responsive, minimal UI
- Persists to `notes.db` in the project folder

## Tech
- [Express](https://expressjs.com/) — web server
- [EJS](https://ejs.co/) — server-side templates (no build step, no client framework)
- [sql.js](https://github.com/sql-js/sql.js) — SQLite in pure JavaScript/WASM
- [markdown-it](https://github.com/markdown-it/markdown-it) — Markdown rendering

## Run it
From the repository root, start the app with the existing root database:

```bash
npm start          # http://localhost:3010
```

To run the standalone browser app with its own `browser-version/notes.db`:

```bash
cd browser-version
npm install
npm start          # http://localhost:3000
# or
PORT=31415 npm start
```

Open the corresponding URL in any browser. A welcome note is created if the selected database is empty.

## Project structure
```
package.json
notes.db                  # Root database used by `npm start`
browser-version/
├── server.js             # Single app server; routes, Markdown, uploads, tasks
├── db.js                 # Notes, notebooks, tags, and resource storage
├── package.json
├── public/               # Shared styles and browser-side editor scripts
└── views/                # EJS pages and recursive notebook partial
```

## How this maps to the original Electron app
The original `packages/app-desktop` is a full Electron + React + Redux app (CodeMirror editor, sync targets, plugins, encryption, etc.). Converting all of that to EJS would be a complete rewrite.

This browser version intentionally keeps only the **core note model** that mirrors Joplin's `notes` table (`id`, `title`, `body`, `parent_id`, `user_created_time`, `user_updated_time`) and SQLite persistence, so it can run anywhere a browser can — with zero client-side installation.

If you later need the full Electron feature set (rich editor, sync, E2EE, plugins), keep using `packages/app-desktop`; this EJS version is a lightweight read/write notes frontend for simple use cases.

# LD Quick Notes (EJS version)

A lightweight, **server-rendered** browser version of the Joplin notes concept. Clients need **only a web browser** — no Electron installation on every machine. It runs as a small Node.js/Express app and stores notes in a local SQLite database (via [sql.js](https://github.com/sql-js/sql.js), pure JS — no native compilation).

## Features
- List all notes, ordered by last updated
- Search notes by title or body (`?q=`)
- View a note (Markdown rendered server-side via [markdown-it](https://github.com/markdown-it/markdown-it))
- Create / edit / delete notes
- Responsive, minimal UI
- Persists to `notes.db` in the project folder

## Tech
- [Express](https://expressjs.com/) — web server
- [EJS](https://ejs.co/) — server-side templates (no build step, no client framework)
- [sql.js](https://github.com/sql-js/sql.js) — SQLite in pure JavaScript/WASM
- [markdown-it](https://github.com/markdown-it/markdown-it) — Markdown rendering

## Run it
From the repository root, start the app with the existing root database:

```bash
npm start          # http://localhost:3010
```

To run the standalone browser app with its own `browser-version/notes.db`:

```bash
cd browser-version
npm install
npm start          # http://localhost:3000
# or
PORT=31415 npm start
```

Open the corresponding URL in any browser. A welcome note is created if the selected database is empty.

## Project structure
```
package.json
notes.db                  # Root database used by `npm start`
browser-version/
├── server.js             # Single app server; routes, Markdown, uploads, tasks
├── db.js                 # Notes, notebooks, tags, and resource storage
├── package.json
├── public/               # Shared styles and browser-side editor scripts
└── views/                # EJS pages and recursive notebook partial
```

## How this maps to the original Electron app
The original `packages/app-desktop` is a full Electron + React + Redux app (CodeMirror editor, sync targets, plugins, encryption, etc.). Converting all of that to EJS would be a complete rewrite.

This browser version intentionally keeps only the **core note model** that mirrors Joplin's `notes` table (`id`, `title`, `body`, `parent_id`, `user_created_time`, `user_updated_time`) and SQLite persistence, so it can run anywhere a browser can — with zero client-side installation.

If you later need the full Electron feature set (rich editor, sync, E2EE, plugins), keep using `packages/app-desktop`; this EJS version is a lightweight read/write notes frontend for simple use cases.