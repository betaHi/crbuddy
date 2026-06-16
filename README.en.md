<div align="center">

# crbuddy

**Your personal AI workspace — chat at the core, orchestrates, and grows.**

Runs locally · single user · your data never leaves your machine

[中文](./README.md) · English

</div>

![crbuddy workspace](./docs/assets/workspace.png)

---

## What it is

A personal AI workspace that runs in your browser. At its core is a
general-purpose chat assistant with multi-turn memory (built on
[`pi`](https://github.com/earendil-works/pi)'s `createAgentSession`), and around
it grow tools, multi-agent orchestration, and automation — all running locally,
with your data staying on your own machine.

The UI is a three-pane workspace — **activity rail + contextual panel + main
area** — with a narrow icon rail on the left for switching domains.

## What it does

| Domain | What's there |
|---|---|
| **Chat** | General assistant: streaming replies, multi-turn memory, switchable model + reasoning effort. Conversations group under **Projects**, searchable and click-to-resume |
| **Sessions** | A standalone list of every conversation (with timestamps); click to jump back into chat |
| **Workflows** | A DAG board for multi-agent orchestration: per-node status / progress / live log *(preview)* |
| **Library** | **Tools** (real, the model calls them on its own) / Agents / Skills *(planned)* |
| **Automation** | Scheduled tasks (cron + toggle) *(preview)* |
| **Settings** | Account, models & bridge, privacy |

Plus **⌘K** global search (sessions / tools).

> Chats persist to disk and **survive a restart**. Only safe, read-only tools
> are enabled by default; the model decides when to call them.

## Run it

```bash
git clone https://github.com/betaHi/crbuddy.git
cd crbuddy && npm install

# Point at an Anthropic-compatible endpoint (a local bridge or real api.anthropic.com)
export ANTHROPIC_BASE_URL=...        # optional: local proxy / bridge
export ANTHROPIC_AUTH_TOKEN=...      # or use ANTHROPIC_API_KEY for real Anthropic
export ANTHROPIC_MODEL=...           # default model id

npm run dev                          # open http://localhost:5173
```

`npm run dev` starts both the GUI (Vite :5173) and the API (Express :5174);
`/api/*` is proxied through Vite.

Requires: Node ≥ 18.

## Architecture at a glance

```
Browser (three-pane workspace UI)    src/gui/web
      │  /api/* (chat over SSE)
Express API                          src/server
      │
chat/ (pi createAgentSession)        clients/ (external data sources)
      │
Anthropic-compatible model           via ANTHROPIC_BASE_URL
```

Chat runs on pi's `createAgentSession` — which makes skills, custom tools, and
on-disk session persistence first-class. File tools are off by default; only
safe read-only tools are mounted, keeping the web surface safe.
See [docs/chat-architecture.md](./docs/chat-architecture.md).

## Docs

| File | Contents |
|---|---|
| [CONTEXT.md](./CONTEXT.md) | 30-second handoff |
| [STATE.md](./STATE.md) | Current state / next steps |
| [docs/chat-architecture.md](./docs/chat-architecture.md) | Chat architecture |

## Privacy

Local-first. Emails / tokens / paths live only in env vars and on your machine,
never in source. Conversation content persists locally (`.crbuddy/`, gitignored)
and is never uploaded anywhere.

## License

MIT
