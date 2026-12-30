# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Koa web server for https://www.pastafariancalendar.com/: ES modules, EJS views, no build step, no linter configured.

## Commands

```sh
npm ci
npm start                    # listens on NODE_PORT, default 8080
npm test
node --test --test-name-pattern='llms.txt' test/agents.test.js   # tests whose name matches
```

- Run from the repo root: `events.js` reads `./data/*.yaml` relative to the working directory.
- `package.json` asks for Node 26.x.
- "Today" is the server's local date. Production sets `TZ=America/New_York`; do the same locally when dates matter.
- Page views are reported to a live Matomo server (`analytics.js`), even from a local server. When making requests by hand, use a User-Agent in its `knownRobots` list, such as curl's default. The tests do this.
- Pushing to `main` deploys to production on DigitalOcean (`.do/app.yaml`).

## Architecture

`app.js` holds the middleware chain and one hand-written router that dispatches on path to a handler per file. Any path ending in `YYYY-MM-DD` is an event page; the slug before the date is ignored. Unmatched paths fall through to `koa-static` on `static/`. `app` is exported so tests can import it without starting the server.

`events.js` loads the data once at startup, and everything else gets events from its `makeEvent(d)` / `makeEvents(start, end)` (end inclusive):

- `data/pastafarian.yaml` maps each date to `Subject emoji`. Trailing emoji are split off the subject; a subject without one borrows it from the closest-spelled subject that has one (Levenshtein distance < 3).
- `data/more.yaml` maps a subject (with plain `'` apostrophes, though displayed subjects use `’`) to `[description, source URL]`, or to another subject as an alias.

`markdown.js` handles `Accept: text/markdown` for the homepage, event pages and errors. Its templates are separate from the EJS views, so content changes usually need making in both.

`tools/` holds standalone one-off data scripts, not part of the server: `tools/parser/` (iCalendar to YAML; has its own dependencies, run from its own directory with a `basic.ics` there) and `tools/similar/` (fills in missing emoji; run from the repo root).

## Caching

- Handlers set an ETag with `makeETag()` and return 304 before rendering. The ETag includes the `package.json` version, and event, about and privacy pages have nothing else in it that tracks content. **Bump the version (in `package-lock.json` too) when output changes**, or clients keep getting 304s. Commit subjects follow the form `...; bump version to 1.7.2`.
- Anything that varies by `Accept` needs a distinct ETag per format. Cloudflare ignores `Vary: Accept`, so event pages and errors are `Cache-Control: private`.
- Files under `/i/` and root icons are cached for a year with unversioned URLs. Change one by giving it a new filename (hence `sprite2.svg`, `fsm_calendar2.svg`).
- `/holidays*.json` all return the same thing. The homepage fetches `/holidays4.json`, cached for 7 days; increase the number there if the format changes.
- `koa-static` serves the `.br` and `.gz` files beside each SVG in preference to it, so regenerate them with the SVG.
- `static/i/simple*.css` are copies from the `simpledotcss` package; copy them again after upgrading it.

## Changing the holiday data

After editing `data/pastafarian.yaml`, update `holidaysLastmod` and `holidaysLastmodHash` in `sitemap.js`; the failing test prints the new hash. When adding a year, also update the coverage years in `static/llms.txt`.

The homepage needs at least one holiday after today, so it will throw once the data runs out (currently after 2027-12-30).
