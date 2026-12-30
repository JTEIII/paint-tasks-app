# Paint Tasks

Phone-first task board for a paint crew. The live data stays in one Google Sheet. This repo holds the static page, the Apps Script adapter, and tests with fictional sample houses.

Version: 0.1.1

## For the crew

Open the phone page, sign in with your name and PIN, tap a house, tap a task, set the percent. Add a note if something changed.

## For the owner

Follow [docs/setup.md](docs/setup.md). Setup does not require writing code.

### Sign someone out of every phone

1. Open the Paint Tasks sheet, then **Extensions** → **Apps Script**.
2. At the bottom of the script, add a short function and put that person's name in the quotes. Use the same name they type when they sign in:

```
function revokeNow() {
  revokeSessionsFor("Painter A");
}
```

3. In the function menu, choose `revokeNow` and click **Run**.
4. Delete `revokeNow` after it runs, or change the name before the next run.

That person has to sign in again on every phone. Other people stay signed in. Sessions also expire after 30 days without use.

## For a helper building the page

```
npm install
npm test
npm run build:apps-script
```

Local page:

```
npm run dev
```

The Apps Script URL is supplied at build time as `VITE_API_URL`. The site folder is `VITE_BASE` (for example `/paint-tasks-app/`). Neither value belongs in git.

Browser tests use a separate build folder (`dist-e2e`) so they never overwrite `dist`.

## Layout

- `src/` phone page
- `shared/` sheet rules used by tests and Apps Script
- `apps-script/` clasp-ready web app
- `fixtures/sheet.json` fictional sheet
- `docs/setup.md` owner steps
