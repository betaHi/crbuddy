# crbuddy — Context (30-second handoff)

> If you only read one file, read this.
> Then jump to `STATE.md` for current status and what to do next.

---

## What is this

**crbuddy** is a virtual Chromium dev team that lives in your terminal /
local browser. Four AI roles work alongside one engineer:

| Role     | Job                                                  |
|----------|------------------------------------------------------|
| Watcher  | Monitors your CLs, bugs, components; daily briefing. |
| Explorer | Knows the codebase. Answers questions with sources.  |
| Reviewer | Reviews your CL before humans see it.                |
| Fixer    | Drafts CLs for mechanical / low-risk fixes.          |

You stop being "one person hacking on Chromium" and start being a tech lead
with a 24/7 crew. The product target is **one developer, local-first, no
SaaS**.

## Surfaces

- **GUI** — local web app at `http://localhost:5173`, started by `npm run dev`.
  Layout matches `docs/prototype.html` 1:1.
- **CLI** — `crbuddy <subcommand>` (only `help` works today; subcommands land
  per `ROADMAP.md`).
- **Backend** — Express on `:5174`, exposes `/api/*`; the GUI proxies through Vite.

## Stack

- Node ≥18, TypeScript strict, vanilla TS in the browser (no React).
- Vite for dev/build, Express for API, `tsx watch` + `concurrently` for dev.
- Gerrit REST (unauthenticated) for CL data.
- LLM agents will run on `@earendil-works/pi-coding-agent` (next milestone).
- Single SQLite at `~/.crbuddy/state.db` is the planned long-term store
  (sessions / memory / audit log) — not yet built; pi's SessionManager will
  cover sessions short-term.

## Auth model

- **Public Chromium data** (Gerrit CLs, Code Search, Gitiles): no auth, just
  hit the REST APIs.
- **Personal Issue Tracker / write APIs**: require Google OAuth — deferred
  to v0.2. Sign-in modal in the GUI is mocked.
- User identity passed as `CRBUDDY_EMAIL` env var. **Never commit it.**

## Document map

| File                    | Purpose                                                          |
|-------------------------|------------------------------------------------------------------|
| `README.md`             | One-page pitch + install + quickstart                            |
| `CONTEXT.md`            | (this file) 30-second handoff                                    |
| `STATE.md`              | Working state — completed / in-progress / next step + checklists |
| `CHARTER.md`            | Team charter (autonomy levels, notification policy, safety)      |
| `ROADMAP.md`            | 14-day plan to v0.1 + v0.2+ deferred features                    |
| `docs/prd.md`           | Product requirements: users, journeys, metrics                   |
| `docs/architecture.md`  | System architecture: layers, agents, tools, storage              |
| `docs/pi-integration.md`| Why we chose pi + capability map + flow diagram                  |
| `docs/pi-是什么.md`     | 5-分钟中文版"pi 在 crbuddy 里干什么"                              |
| `docs/ui-spec.md`       | UI spec mirroring the prototype (tokens, components, states)     |
| `docs/tasks.md`         | ~35 numbered tasks with acceptance criteria                      |
| `docs/prototype.html`   | Frozen visual reference                                          |

## How to resume

1. `git pull`
2. Read `STATE.md` — **§2 tells you exactly what to do next**.
3. `npm install`, `export CRBUDDY_EMAIL=<your-chromium-email>`, `npm run dev`.
4. Verify §6 of `STATE.md` (smoke commands all pass).
5. Start on §2.

## Privacy

- No real emails / tokens / paths in source or markdown — placeholders only.
- Personal config lives in env vars and (later) `~/.crbuddy/config.json`.
- Before commit: `grep -rIn 'your-real-email\|your-username' .` should be empty.
