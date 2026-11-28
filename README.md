# Tracklist: Run Your Tasks, Money, Focus, Habits, and Video Pipeline From One Local File

[![CI](https://github.com/Florincrn/tracklist/actions/workflows/ci.yml/badge.svg)](https://github.com/Florincrn/tracklist/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2f62f5.svg)](./LICENSE)
![Node.js 22.13+](https://img.shields.io/badge/Node.js-22.13%2B-0f1012)
![Zero Runtime Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-16a34a)

**For builders, solo creators, and freelancers tired of paying five cloud subscriptions just to organize their own day.**

Tracklist combines daily tasks, personal finances, a Pomodoro & stopwatch focus timer, a 14-day habit tracker, and a TikTok/Reels video planner in one dark, offline desktop web app. There is no account to create, no cloud sync to trust, no build step to run, and **zero runtime npm dependencies**. Every record lives in a single SQLite file on your machine (`data/tracklist.db`).

![Tracklist Today dashboard](docs/screenshots/today.png)
*Tracklist Today: see today's tasks, one-click overdue rollover, logged focus time, monthly cash left, habits, and scheduled shoots on a single screen.*

---

## Why Tracklist Exists

Most personal productivity setups leak both focus and money across five disconnected SaaS tools: one app for tasks, a spreadsheet for expenses, a separate timer tab, a habit app on your phone, and a slow Kanban board for video scripts.

Tracklist replaces all five with one local tool built on four verifiable facts:

1. **Zero Runtime Dependencies, Zero Install Required:** Runs directly on Node.js 22.13+ using Node's native `http` and `node:sqlite` modules. Double-click `start.bat` on Windows (or run `npm start` on macOS/Linux) — no `npm install`, no bundler, no Docker required.
2. **100% Local & Offline by Design:** Binds strictly to `127.0.0.1` (unreachable from the network). Plus Jakarta Sans fonts and Phosphor icons are bundled inside `public/vendor/`, so the interface works identically on an airplane with Wi-Fi turned off.
3. **Automatic Daily Backups + Portable JSON:** Creates a consistent SQLite snapshot (`VACUUM INTO`) every day automatically (keeps the latest 7), takes a safety backup before any import or wipe, and exports/imports your entire workspace as one JSON file.
4. **Hardened Local Security:** Protects your local data with strict `Host` validation (`421` against DNS rebinding), same-origin checks (`403` on cross-site writes), static path-traversal blocks, and XSS-escaped rendering.

---

## Quick Start (Under 30 Seconds)

### Prerequisites
- **Node.js 22.13 or newer** from [nodejs.org](https://nodejs.org) (LTS recommended).

### Windows
1. Download the repository (**Code → Download ZIP** and unzip) or clone it:
   ```bash
   git clone https://github.com/Florincrn/tracklist.git
   ```
2. Open the folder and **double-click `start.bat`**.
3. Your browser opens automatically to `http://localhost:4321`. Close the console window when you want to stop the server.

### macOS & Linux
```bash
git clone https://github.com/Florincrn/tracklist.git
cd tracklist
npm start
```

> **Note:** You do **not** need to run `npm install` to use Tracklist. `npm install` is only needed if you want to run the headless Chrome E2E test suite (`npm test`).

---

## What You Can Do Inside Tracklist

### Today — Your Daily Command Center
Open Tracklist in the morning and see the five numbers that decide your day:
- Tasks due today plus any carried-over tasks from previous days (with a one-click **Move all to today** rollover button).
- Total focus time logged today and a live link to your running timer.
- Remaining cash for the current month (**Left this month**).
- Videos scheduled for today, quick habit check-offs, budget warnings (triggered at 80%), and savings goal progress.

### Tasks
- Press **Enter** to add a task due today without touching the mouse.
- Set **priority** (High / Medium / Low), **due date**, **labels**, **subtasks**, and **daily/weekly recurrence** — checking off a recurring task automatically creates the next occurrence without duplicating on uncheck/recheck.
- Filter by **Active**, **Today**, **Overdue**, **No date**, **Completed**, or any label.
- Click the **▶ play** button on any task to start a focus session tied directly to that task.

### Finance
![Tracklist Finance view](docs/screenshots/finance.png)
*Tracklist Finance: track monthly net cash flow, category spending breakdown, 12-month balance trend, savings goals, and automatic monthly recurring bills.*

- Log **income** and **expenses** with configurable display currency (**USD, EUR, GBP, or RON** in Settings).
- Inspect spending by category with a zero-dependency SVG donut chart across **This month**, **Last month**, or **All time**, plus a 12-month **Balance history** curve.
- Click any category to set a **monthly budget limit** (warning bar at 80%, red alert at 100%, surfaced automatically on Today).
- Track **savings goals** and schedule **monthly recurring transactions** (rent, subscriptions, retainers) that automatically catch up missed months if you haven't opened the app.

### Focus Timer & Focus Mode
- Switch between configurable **Pomodoro** intervals (focus, short break, long break every N sessions) and a free **Stopwatch**.
- Persistent **bottom timer bar** stays visible across every page, survives browser reloads, and syncs across tabs via `localStorage`.
- Plays a chime and optional desktop notification when a session ends. Sessions under 30 seconds are ignored so accidental clicks never pollute your stats.
- **Focus Mode:** Full-screen distraction-free overlay showing only your active task, large countdown, and interactive subtasks (`Space` to pause/resume, `Esc` to exit).

### Habits
- Clean **14-day check-in grid** with one-click cells, live consecutive-day streak counter, and quick daily check-offs directly on the Today page.

### Content Planner (TikTok & Instagram Reels)
![Tracklist Content Planner board](docs/screenshots/content.png)
*Tracklist Content Planner: move short-form video ideas from Idea to Posted with drag-and-drop, autosaving scripts, read-time estimates, and a monthly publishing calendar.*

- **5-Column Pipeline Board:** `Idea → Scripted → Filmed → Edited → Posted` with HTML5 drag-and-drop.
- **Autosaving Script Editor:** Title, opening hook, script with live **word count & estimated speaking duration**, caption + hashtags, production notes, platform tag, publish date, and a 4-item production checklist. Saves automatically 1.2s after you pause typing (and flushes immediately on `Ctrl+S` or navigation).
- **Monthly Calendar:** Drag unscheduled ideas onto any day, or drag them back to unschedule.

### Weekly Report & Settings
- **Weekly Report:** Review any week's completed tasks, daily focus bars, time per task, net cash flow, category spend, habit consistency %, and posted vs. planned videos.
- **Settings:** Customize Pomodoro lengths, display currency (`USD`, `EUR`, `GBP`, `RON`), desktop notifications, categories & budgets, manual/automatic SQLite backups, full **JSON Export / Import**, per-module wipes, and factory reset.

---

## Backups & Portability

- **Database location:** `data/tracklist.db` (created automatically on first launch).
- **Daily backups:** Saved automatically to `data/backups/tracklist-YYYY-MM-DD.db` (latest 7 kept).
- **Safety snapshots:** Created automatically before every JSON import or module clear (latest 10 kept).
- **Move to another PC:** Open **Settings → Data export & import → Export JSON**, then **Import JSON** on your new machine.

---

## For Developers

- **Stack:** Vanilla ES modules (HTML/CSS/JS, zero build step) + native Node.js HTTP server + built-in `node:sqlite` in WAL mode.
- **Automated E2E & Security Tests:** Run `npm install` once (installs `puppeteer-core` only for tests), then `npm test` to execute all 5 end-to-end suites in headless Chrome (covering Tasks, Timer, Focus Mode, Finance, Budgets, Recurring Rules, Content Board/Calendar/Editor, Habits, Weekly Report, Export/Import, XSS, CSRF Origin, DNS Rebinding, and Path Traversal).
- **Full Technical Reference:** See **[docs/DOCUMENTATION.md](./docs/DOCUMENTATION.md)**.
- **Security Policy:** See **[SECURITY.md](./SECURITY.md)**.

## License

**[MIT](./LICENSE)** © 2026 Florincrn
