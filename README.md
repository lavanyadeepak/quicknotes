# Joplin Browser Notes (EJS version)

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
```bash
cd browser-version
npm install
npm start          # http://localhost:3000
# or
PORT=31415 npm start
```

Open `http://localhost:3000` in any browser. A welcome note is created on first run.

## Project structure
```
browser-version/
├── server.js      # Express app + routes (list, view, create, edit, delete)
├── db.js          # SQLite (sql.js) schema + CRUD for notes
├── package.json
├── public/style.css
└── views/
    ├── layout partials/header.ejs, footer.ejs
    ├── index.ejs      # note list + search
    ├── view.ejs       # single note (Markdown rendered)
    └── edit.ejs       # create / edit form
```

## How this maps to the original Electron app
The original `packages/app-desktop` is a full Electron + React + Redux app (CodeMirror editor, sync targets, plugins, encryption, etc.). Converting all of that to EJS would be a complete rewrite.

This browser version intentionally keeps only the **core note model** that mirrors Joplin's `notes` table (`id`, `title`, `body`, `parent_id`, `user_created_time`, `user_updated_time`) and SQLite persistence, so it can run anywhere a browser can — with zero client-side installation.

If you later need the full Electron feature set (rich editor, sync, E2EE, plugins), keep using `packages/app-desktop`; this EJS version is a lightweight read/write notes frontend for simple use cases.