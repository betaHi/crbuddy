# crbuddy — Context (30-second handoff)

> Read this first, then `STATE.md` for current status and next steps.

## What is this

A local, single-user **AI workspace in the browser**. Its core is a
general-purpose chat assistant with multi-turn memory (built on pi's
`createAgentSession`). Around it, Chromium dev context is wired in: it can
fetch and review Gerrit CLs, and surface your CLs, bugs, and review comments.
It's built to grow into user-defined agents and skills.

One developer, local-first, no SaaS.

## Surfaces

- **GUI** — local web app at `http://localhost:5173`, started by `npm run dev`.
- **Backend** — Express on `:5174`, exposes `/api/*`; the GUI proxies through Vite.

## Stack

- Node ≥18, TypeScript strict, vanilla TS in the browser (no framework).
- Vite (build/dev) + Express (API), run together via `tsx watch` + `concurrently`.
- Chat: pi's `createAgentSession` (in `pi-coding-agent`), reached through a local
  bridge registered as a custom `openai-completions` provider pointed at
  `ANTHROPIC_BASE_URL`. Conversations are disk-backed (SessionManager), so chat
  survives a restart. Built-in file tools are OFF; only safe read-only custom
  tools are on (e.g. `gerrit_get_cl`).
- Gerrit REST (unauthenticated) for CLs/comments. Issue Tracker via the
  signed-in browser's cookies (no OAuth).

## Config (env vars only — never in source)

- `ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN` (or `ANTHROPIC_API_KEY`) / `ANTHROPIC_MODEL`
- `CRBUDDY_EMAIL` — your Chromium identity, to load My work / Bugs

## Layout

```
src/server/         Express API
  index.ts          all /api/* routes
  chat/             runtime.ts · session.ts · prompt.ts · tools.ts · events.ts · sse-fix.ts
  clients/          gerrit.ts · issuetracker.ts · browser-cookies.ts
src/gui/web/        browser app
  main.ts  backend.ts  templates.ts  styles.css  dom.ts  types.ts  index.html
```

## Docs

| File | Purpose |
|---|---|
| `README.md` | One-page pitch + run |
| `STATE.md` | Working state — done / in progress / next |
| `docs/chat-architecture.md` | Chat design on pi's createAgentSession |

## Resume

1. `git pull`
2. Read `STATE.md`.
3. `npm install`; set the env vars above; `npm run dev`.

## Privacy

No real emails / tokens / paths in source or markdown — placeholders only.
Before commit: `grep -rIn 'your-real-email' .` should be empty.
