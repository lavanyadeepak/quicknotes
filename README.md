# LD Quick Notes (EJS version)

A lightweight, **server-rendered** browser version of the LD quick notes concept. Clients need **only a web browser** — no Electron installation on every machine. It runs as a small Node.js/Express app and stores notes in a local SQLite database (via [sql.js](https://github.com/sql-js/sql.js), pure JS — no native compilation).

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
- Persists to `notes.db`

## Database schema
Mirrors the core LD quick note model plus notebooks, resources, and tags:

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

## HTTP endpoints

### Health

`GET /api/health` returns `200 OK` with:

```json
{ "status": "ok" }
```

### Notes

All note endpoints return JSON except successful deletion, which returns `204 No
Content`. Note objects include `id`, `title`, `body`, `tags` (an array of `{ id,
name }` objects), `notebook_id`, and timestamps.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/notes` | List notes; optional `?q=<text>` and `?folder_id=<id>` filters |
| `POST` | `/api/notes` | Create a note (`201 Created`) |
| `GET` | `/api/notes/:id` | Retrieve a note |
| `PUT` | `/api/notes/:id` | Replace a note's editable fields |
| `DELETE` | `/api/notes/:id` | Delete a note |

Create and update use this JSON shape:

```json
{
  "title": "Meeting notes",
  "body": "Discuss launch dates.",
  "tags": ["work", "planning"],
  "notebook_id": 1
}
```

`title` and `body` must be strings. `tags` defaults to an empty array and
`notebook_id` defaults to `null` (unfiled); a supplied folder ID must exist. `PUT`
replaces all editable fields, so omitting `tags` clears tags and omitting
`notebook_id` unfiles the note.

### Folders (notebooks)

Folder list responses are nested trees; individual folder responses include `id`,
`title`, `parent_id`, and `children`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/folders` | List folders as a nested tree |
| `POST` | `/api/folders` | Create a folder (`201 Created`) |
| `GET` | `/api/folders/:id` | Retrieve a folder |
| `PUT` | `/api/folders/:id` | Update a folder or move it |
| `DELETE` | `/api/folders/:id` | Delete a folder |

Create and update use this JSON shape:

```json
{ "title": "Projects", "parent_id": 1 }
```

`title` is required. `parent_id` is optional or `null` for a root folder; otherwise
it must be an existing folder ID. A folder cannot be moved inside itself or one of
its descendants. Deleting a folder with child folders returns `409 Conflict`;
notes assigned to a deleted folder are left unfiled.
