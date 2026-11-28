# Tracklist — Technical Documentation

Tracklist is a local-first, single-user personal organizer combining daily tasks, personal finances, a Pomodoro/stopwatch timer, a 14-day habit tracker, and a short-form video planner (TikTok / Instagram Reels). Every record is stored locally in a single SQLite file with zero runtime npm dependencies.

---

## 1. Running & Testing

| Action | How |
| --- | --- |
| Start (Windows) | Double-click `start.bat`. Opens `http://localhost:4321` automatically. |
| Start (macOS / Linux) | Run `npm start` from the project root. |
| Stop | Close the terminal window (or press `Ctrl+C`). |
| Requirements | Node.js `22.13+` (uses native `node:sqlite`). No `npm install` needed to run the app. |
| Run E2E tests | Run `npm install` once (installs `puppeteer-core`), then `npm test`. Automatically detects installed Chrome / Chromium / Edge. |

If Tracklist is already running on port `4321`, launching `start.bat` or `npm start` simply opens the browser tab and exits cleanly.

---

## 2. Architecture

```text
Browser (HTML / CSS / ES Modules — zero build step)
   │  fetch JSON
   ▼
src/server.js  (native Node http server, bound strictly to 127.0.0.1)
   │
   ▼
data/tracklist.db  (SQLite via native node:sqlite, WAL mode)
```

- **Zero runtime dependencies:** Uses only Node built-ins (`http`, `fs`, `path`, `child_process`, `node:sqlite`). Fonts (Plus Jakarta Sans) and icons (Phosphor) are vendored inside `public/vendor/` for full offline support.
- **Client state model:** The client fetches full workspace state once via `GET /api/state` into `S.data`. Every write calls `mutate()`, reloads state, and re-renders the active page while preserving scroll position (and skipping re-renders while the script editor holds focus or unsaved changes).
- **Local security boundaries:**
  - Server binds exclusively to `127.0.0.1`.
  - Requests with a `Host` header other than `localhost:<PORT>` or `127.0.0.1:<PORT>` receive `421` (DNS rebinding guard).
  - Non-`GET` requests with a foreign `Origin` header receive `403`.
  - Static asset resolution enforces `file.startsWith(PUBLIC + path.sep)` to block path traversal.
  - All user-controlled text passes through `esc()` before DOM insertion.

---

## 3. File Map

| File | Responsibility |
| --- | --- |
| `start.bat` | One-click Windows launcher with Node.js presence check. |
| `src/server.js` | HTTP server, API routing, strict schema coercion (`FIELDS` + `coerce`), recurring task spawning, static asset server, security guards. |
| `src/db.js` | SQLite DDL, incremental schema migrations, default category seeding, local-date helpers, recurring transaction generator (`runRecurring`). |
| `src/backup.js` | Daily and safety SQLite backups via `VACUUM INTO` with retention rotation (`7` daily, `10` safety). |
| `src/data.js` | Transactional JSON export/import and per-module wipe helpers. |
| `public/index.html` | Application shell: sidebar, page container, bottom timer bar, modal dialog, toast stack. |
| `public/css/app.css` | Dark theme design tokens, responsive layout, component styles, reduced-motion support. |
| `public/js/app.js` | Hash router (`#/today`, `#/tasks`, `#/finance`, `#/timer`, `#/habits`, `#/content`, `#/report`, `#/settings`) + legacy route aliases + midnight rollover refresh. |
| `public/js/core.js` | Global state `S`, `api`/`mutate`/`refresh`, currency (`USD`/`EUR`/`GBP`/`RON`) & date formatting, modals, confirmations, toasts. |
| `public/js/timer.js` | Pomodoro & stopwatch engine (`localStorage`-backed, cross-tab synced), persistent timer bar, Web Audio chime, desktop notifications. |
| `public/js/focus.js` | Full-screen Focus Mode overlay (`Space` pause/resume, `Esc` exit). |
| `public/js/charts.js` | Offline SVG donut chart and Fritsch-Carlson monotone area chart. |
| `public/js/finance-data.js` | Shared financial aggregations, budget alert rules, transaction modal, inline category creation. |
| `public/js/pages/*.js` | One module per page (`today`, `tasks`, `finance`, `timer`, `habits`, `content`, `content-calendar`, `report`, `settings`), each exporting `render(param)` and `bind(root, param)`. |
| `tests/e2e/*.test.mjs` | Headless Chrome E2E & API security test suites. |
| `tests/run-all.mjs` | Sequential suite runner (`npm test`). |

---

## 4. SQLite Data Model

| Table | Core Columns |
| --- | --- |
| `tasks` | `title`, `done`, `priority` (`0–2`), `due`, `label`, `parent_id` (subtasks), `recurrence` (`none`/`daily`/`weekly`), `completed_at`, `spawned` |
| `time_entries` | `task_id`, `kind` (`focus`/`stopwatch`), `seconds`, `day` |
| `categories` | `name` (unique), `budget` |
| `transactions` | `type` (`income`/`expense`), `amount` (`> 0`), `category_id`, `note`, `date`, `recurring_id` |
| `recurring` | `type`, `amount`, `category_id`, `note`, `day` (`1–31`), `last_month` |
| `goals` | `name`, `target`, `saved` |
| `videos` | `title`, `hook`, `script`, `status`, `platform`, `caption`, `duration`, `notes`, `date`, `ck_film`/`ck_edit`/`ck_thumb`/`ck_caption` |
| `habits` / `habit_logs` | `name` / (`habit_id`, `day`) |
| `settings` | `key`, `value` (`pomo_focus`, `pomo_break`, `pomo_long`, `pomo_every`, `currency`) |

Dates are stored in local calendar format (`YYYY-MM-DD`), and monetary amounts are rounded to 2 decimal places.

---

## 5. JSON API Reference

All routes return JSON. Errors follow `{ "error": "message" }` with HTTP `400`/`403`/`404`/`409`/`413`/`421`.

| Method | Route | Behavior |
| --- | --- | --- |
| `GET` | `/api/state` | Returns full workspace state + `today`. Materializes due recurring transactions first. |
| `POST` | `/api/{table}` | Creates a record in `tasks`, `time_entries`, `categories`, `transactions`, `recurring`, `goals`, `videos`, or `habits`. |
| `PATCH` | `/api/{table}/{id}` | Partial update. Completing a recurring task spawns its next occurrence once (`spawned = 1`). |
| `DELETE` | `/api/{table}/{id}` | Deletes record by ID (cascades subtasks and habit logs). |
| `POST` | `/api/habit_logs/toggle` | `{ habit_id, day }` — toggles completion for a habit on a given date. |
| `PUT` | `/api/settings` | Updates validated Pomodoro limits (`1–180`, `1–60`, `1–90`, `1–12`) or display `currency` (`USD`, `EUR`, `GBP`, `RON`). |
| `GET` / `POST` | `/api/backups` | Lists backup files or creates an immediate SQLite snapshot via `VACUUM INTO`. |
| `GET` | `/api/export` | Returns a complete portable JSON snapshot of all tables. |
| `POST` | `/api/import` | Creates a safety backup, then atomically replaces all tables with validated rows inside a single transaction. |
| `POST` | `/api/wipe` | `{ module }` (`tasks`, `timer`, `finance`, `content`, `habits`, `all`) — creates a safety backup before clearing. |

---

## 6. Backups & Restoration

- **Daily backups:** Created automatically on startup and checked hourly at `data/backups/tracklist-YYYY-MM-DD.db` (keeps latest 7).
- **Safety backups:** Created automatically before every import or wipe at `data/backups/tracklist-YYYY-MM-DD_HHMMSS_before-*.db` (keeps latest 10).
- **Restore from `.db` backup:** Stop Tracklist, copy the chosen `.db` file over `data/tracklist.db` (remove any `tracklist.db-wal` / `-shm` sidecar files), and start Tracklist again.
- **Restore from JSON export:** Open **Settings → Data export & import → Import JSON**.
