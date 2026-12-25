# End-to-end tests: to be fixed

These tests come from Pallino's web app. They were partly adapted to Markino (the space named at the start, one space with
its projects, a new note on a page of its own) and **have not been run since**: expect some to fail for the test's fault,
not the app's. The unit tests (`npm test`) are up to date.

To do:

- [ ] Run them all (`npm run build && npm run test:e2e`), in Chromium and Firefox, and fix what fails
- [ ] `import.spec.ts`: still speaks of several spaces ("Rotaract", "University")
- [ ] `saved-filters.spec.ts`: the filter of a tag that no note has any more
- [ ] The tests that make the page as small as a phone's (`app`, `lists`, `import`, `editor-stability`, `note-stress`,
      `format`, `note-quotes`, `note-perf`): there is no phone layout any more
- [ ] `perf.spec.ts`: still watches for a task (`__firstTask`)
- [ ] `scripts/gen-dataset.mjs`: still multiplies Pallino's demo, with its tasks; the `@perf` tests need it

`notes.json` is what the tests start with: seven notes in four projects.
