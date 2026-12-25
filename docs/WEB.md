# How Markino is made

A single-page app (SvelteKit with `adapter-static`, no server rendering): the build is static files that any server can
serve, with `index.html` for every route. It works offline, and sends nothing anywhere. The desktop app is this build in a
window.

## The parts

| Where | What |
|---|---|
| `src/lib/data` | The notes, projects, space, settings, trash and pictures: an interface each, with its SQLite class in `local/` |
| `src/lib/logic` | What needs neither the database nor the page: Markdown, lists, tables, filters, search |
| `src/lib/ui` | The screens, each with its view model (`uiState`), and the editor (CodeMirror 6) in `ui/notes` |
| `src/lib/app/AppContainer.ts` | Makes the repositories, once for the app |
| `src/routes` | A route for each page; `+layout.svelte` has the frame, the shortcuts, *New note* and *New project* |
| `src/service-worker` | The app in the cache; a new version waits for *Reload* |

## The data

- SQLite (WebAssembly) in a worker, on the browser's private storage (OPFS). One tab opens it, the leader (Web Locks);
  the others ask it through a `BroadcastChannel`.
- The tables are in `data/local/schema.ts` (`SCHEMA_VERSION`): a change is a new version, with a step in `prepare`.
  `webSchema.ts` has the indices, the start of each text for the lists, and the search index (FTS5, trigrams).
- There is one row in `spaces`. Several spaces would need no change to the notes and projects, which already say theirs.
- Pictures are in a cache of the browser (`PictureCache.ts`), by the hash of what they hold.
- A text not yet saved when the page goes is kept in `localStorage` (`draftJournal.ts`) and joined to its note next time.

## The desktop app

The same build in an Electron window (`desktop/`), served from `app://markino`, with no service worker. The notes are
files: the folder is the space, a folder in it a project, `Title.md` a note, its pictures in `img/` beside it. What a name
and a text can't say (a template, the archive) is between two `---` at the top; what another app wrote there stays.
`.markino/vault.json` marks the folder, and keeps the space's name and the projects' icons.

- The files are what counts. The database (one for each folder) is what the screens read, and can be made again from them.
- `data/vault/VaultSync.ts` keeps them the same: for each note it remembers what both had the last time, so it knows which
  changed. Both: the texts are joined, as two tabs' are.
- Nothing is written over unread (a write says what it expects to find), a file untouched in Markino is never rewritten,
  what is deleted goes to the computer's trash, and without `.markino/vault.json` nothing in the folder is touched.
- `desktop/disk.mjs` does the work on the disk; the page asks for it through `desktop/preload.cjs`.

## The hierarchy

`~` is the root, and the space is all there is in it; in the space are *Loose* (the notes in no project) and the projects.
Settings, the trash, the templates and the archive are places beside it (`ui/shell/places.ts`). An address says the
folder: `/notes`, `/notes?project=…`, `/notes?loose=1`; a note is `/note/<id>`.

## What was left out

There is no layout for phones for now: the one there was is at the commit `4bca065`.

The tasks, Pallino Cloud and the functions with AI are not in the code any more. They are in the history, at the commit
Markino starts from (`14012d2`, Pallino's tag `markino-base`).
