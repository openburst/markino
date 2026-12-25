<img src="static/icons/logo.svg" alt="" width="96" />

# Markino

A Markdown editor that keeps your notes in folders, offline: as `.md` files on your computer (the desktop app), or in your
browser.

Markino comes from the notes of [Pallino](https://github.com/openburst), an app of tasks and notes: this is the part you
write in, on its own.

## What it does

- **Live Markdown**: headings, lists, tables, callouts, code in its colours, formulas (KaTeX) and diagrams (Mermaid) are
  drawn as you write; the marks come back on the line you are on. Or plain Markdown, or locked to be read.
- **One space, your projects, your notes**: `~/space/project/note`. The path is always at the top, and can be typed
  (`Alt L`).
- **A new note is a page**: `N` opens it whole, in the folder you are in. Left empty, it was never there.
- Search in every text, tags, filters, templates, an archive and a trash of 30 days.
- Pictures pasted, dropped or chosen, with a caption and a width.
- Notes in and out as `.md` files with their pictures (a folder, or a zip); one in a project says so at its top
  (`project: Recipes` between two `---`). A backup of everything as JSON. Backups and notes of
  Pallino can be imported.
- **On the desktop** (Linux, AppImage): the space is a folder you choose, a project a folder in it, a note a `.md` file.
  What you change there with another app comes into Markino, and nothing you delete is gone for good.
- No account and no server: everything stays on your computer.

## Running it

```sh
npm ci
npm run dev        # http://localhost:5173
npm run build      # static files, in build/
npm run serve      # serves build/ on http://localhost:4173
```

The desktop app:

```sh
npm run desktop    # builds and opens it
npm run appimage   # dist/Markino-<version>-x86_64.AppImage
```

`npm run check` checks the types, `npm test` runs the unit tests. The end-to-end tests are being rewritten:
see [tests/README.md](tests/README.md). How the app is made is in [docs/WEB.md](docs/WEB.md).

## License

[AGPL-3.0-or-later](LICENSE). What Markino takes from others is in [static/licenses](static/licenses/README.txt).
