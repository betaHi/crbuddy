# crbuddy

> **Your personal AI workspace — chat first, with your dev world wired in.**

`crbuddy` is a local, single-user workspace that runs in your browser. At its
heart is a fast, general-purpose chat assistant with real multi-turn memory.
Around it, your developer world is plugged in — today that's your Chromium
CLs, bugs, and review comments; the workspace is built to grow into custom
agents and skills you define yourself.

It runs entirely on your machine. No SaaS, no account, your data stays local.

---

## What it does today

- **Chat** — a general assistant (weather, code, brainstorming, anything),
  streaming, with memory across turns. Starts centered on a clean Welcome and
  docks to the bottom once you start; "New chat" resets it. Built on
  [`pi-agent-core`](https://github.com/earendil-works/pi).
- **My work** — your Chromium CLs from Gerrit, grouped by status, with inline
  unresolved review comments. No auth needed for public data.
- **Bugs** — issues referenced by your CLs, enriched from the Issue Tracker
  using your already-signed-in browser session.
- **Sessions** — every conversation, click one to jump back in and replay its
  full transcript; the model still remembers the thread.
- **Agents** — a card page of the built-in agents, the future home for
  choosing and adding your own.

## Where it's going

A workspace you shape: **add your own agents, add skills**, wire in whatever
tools your work needs. The four Chromium roles below are the first built-in
agents; the architecture treats them as the first of many.

| Agent | Role |
|-------|------|
| Watcher | Watches your CLs, bugs, components; surfaces what matters. |
| Explorer | Knows the codebase. Answers questions with sources. |
| Reviewer | Reviews a CL before humans do. |
| Fixer | Drafts CLs for mechanical, low-risk fixes. |

---

## Run it

Requirements:
- Node.js ≥ 18
- An Anthropic-compatible endpoint (real `api.anthropic.com`, or a local
  bridge) via env vars — see below.

```bash
git clone https://github.com/betaHi/crbuddy.git
cd crbuddy
npm install

# point chat at a model
export ANTHROPIC_BASE_URL=...      # optional: a local proxy/bridge
export ANTHROPIC_AUTH_TOKEN=...    # or ANTHROPIC_API_KEY for real Anthropic
export ANTHROPIC_MODEL=claude-opus-4-7

# (optional) your Chromium identity, to load My work / Bugs
export CRBUDDY_EMAIL=you@example.org

npm run dev          # opens http://localhost:5173
```

`npm run dev` starts the GUI (Vite, :5173) and the API (Express, :5174)
together; `/api/*` is proxied to the API.

---

## How it's built

```
Browser (chat + workspace UI)         src/gui/web
        │  /api/* (SSE for chat)
Express API                           src/server
        │
chat/ (pi-agent-core)  ·  clients/ (Gerrit, Issue Tracker)
        │
Anthropic-compatible model            via ANTHROPIC_BASE_URL
```

- Chat runs on pi's true core layer — a clean general agent with memory, no
  coding/CLI baggage. See **[docs/chat-architecture.md](./docs/chat-architecture.md)**
  (and the diagram `docs/chat-architecture.html`).
- Public Chromium data (Gerrit CLs, comments) needs no auth. The Issue
  Tracker reuses your local browser cookies — no OAuth, no API key.

---

## Privacy

Local-first. Credentials and identity live only in env vars / your machine —
never in source. Browser cookies, when used, never leave your computer.

---

## Project docs

| File | Purpose |
|------|---------|
| [CONTEXT.md](./CONTEXT.md) | 30-second handoff — what this is, where to look |
| [STATE.md](./STATE.md) | Live status — done / in progress / next |
| [docs/chat-architecture.md](./docs/chat-architecture.md) | Chat design on pi-agent-core |
| [docs/architecture.md](./docs/architecture.md) | Full system architecture |
| [ROADMAP.md](./ROADMAP.md) · [CHARTER.md](./CHARTER.md) | Plan + agent rules of engagement |

---

## Status

🚧 Early development. Working today: general chat with memory, My work,
Bugs, Sessions. Next: custom agents/skills, session persistence, giving the
chat optional Chromium tools.

## License

MIT
