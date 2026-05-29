# crbuddy × pi — Selection & Capability Map

> **Decision:** the agent layer of crbuddy is built on top of
> [`@earendil-works/pi-coding-agent`](https://github.com/earendil-works/pi)
> (MIT, TypeScript). This document records the why, what we use, what we
> don't, and how the pieces fit together.
>
> Last updated: 2026-05-29

---

## 1. The decision in one sentence

> We use pi to handle **everything below the prompt** — session lifecycle,
> tool calling, streaming, model selection, queueing — so crbuddy can focus
> on **everything above the prompt**: the four roles' personalities, the
> Chromium-specific tools, the GUI, and the workflows.

---

## 2. Why pi and not roll-our-own

| Need                              | Roll our own (Anthropic SDK direct) | pi-coding-agent |
|-----------------------------------|-------------------------------------|-----------------|
| Multi-provider LLM (Claude/GPT/…) | Wrap each provider                  | ✅ Built-in via `pi-ai` |
| Define a tool                     | Write JSON schema + runtime         | ✅ `defineTool` + TypeBox |
| Stream tokens to UI               | Manual SSE + delta plumbing         | ✅ `session.subscribe` events |
| Tool execution lifecycle events   | Wire by hand                        | ✅ `tool_execution_start/end` |
| Persist + resume sessions         | Build SQLite tables + serializer    | ✅ `SessionManager` (JSONL files) |
| Interrupt / steer mid-stream      | Manual abort + replay               | ✅ `session.steer()` |
| Queue follow-ups after stream     | Manual queue                        | ✅ `session.followUp()` |
| Thinking-level control            | Provider-specific                   | ✅ `thinkingLevel: "low"…"xhigh"` |
| Supply-chain hygiene              | Manual review                       | ✅ pinned deps, shrinkwrap, audit |

**Net effect:** we save the entire "agent runtime" layer (≈ 1.5 weeks of
careful work) and inherit a tested, security-conscious implementation.

---

## 3. Architecture: where pi sits

```
┌───────────────────────────────────────────────────────────────────┐
│                       Browser  (src/gui/web)                      │
│                                                                   │
│    Sidebar      ▶ Home chat       ▶ My work / Inbox / Sessions    │
│       │              │                       │                    │
└───────┼──────────────┼───────────────────────┼────────────────────┘
        │              │                       │
        │      POST /api/chat (SSE)            │  GET /api/work, /api/cls
        │              │                       │
┌───────▼──────────────▼───────────────────────▼────────────────────┐
│           Express server  (src/server, port 5174)                 │
│                                                                   │
│   ┌────────────────────────┐    ┌────────────────────────────┐    │
│   │  routes/               │    │  clients/                  │    │
│   │   chat.ts (NEW)        │    │   gerrit.ts (exists)       │    │
│   │   work.ts/cls.ts       │    │   codesearch.ts (later)    │    │
│   └──────────┬─────────────┘    │   gitiles.ts (later)       │    │
│              │                  └────────────┬───────────────┘    │
│              ▼                               │                    │
│   ┌────────────────────────────┐             │                    │
│   │  agents/                   │             │                    │
│   │   explorer.ts (NEW)        │◀── exposes ─┘                    │
│   │   reviewer.ts (later)      │     each client                  │
│   │   watcher.ts  (later)      │     as a pi tool                 │
│   │   fixer.ts    (later)      │                                  │
│   └──────────┬─────────────────┘                                  │
│              │ createAgentSession + defineTool                    │
└──────────────┼────────────────────────────────────────────────────┘
               ▼
┌───────────────────────────────────────────────────────────────────┐
│        pi-coding-agent  (npm dep, MIT)                            │
│                                                                   │
│   ┌────────────┐  ┌───────────────┐  ┌──────────────────────┐     │
│   │  pi-ai     │  │ pi-agent-core │  │  SessionManager      │     │
│   │  provider  │──│  tool runtime │──│  JSONL files on disk │     │
│   │  fanout    │  │  + steer/fup  │  │  ~/.crbuddy/sessions │     │
│   └─────┬──────┘  └───────┬───────┘  └──────────────────────┘     │
└─────────┼─────────────────┼───────────────────────────────────────┘
          ▼                 ▼
    Anthropic API     local tool exec
   (Sonnet/Opus 4.x)   (gerrit.read, codesearch, …)
```

---

## 4. Capability map — what we use vs. defer vs. ignore

### 4.1 Use immediately (Explorer milestone)

| pi capability                       | crbuddy use                                                     |
|-------------------------------------|-----------------------------------------------------------------|
| `createAgentSession`                | One session per Home conversation thread                        |
| `ModelRegistry` + `getModel`        | Pick Anthropic Claude (Sonnet first, Opus later)                |
| `session.subscribe` text deltas     | Stream tokens to the chat bubble in real time                   |
| `session.subscribe` tool events     | Render `tool_call` chips in the chat as agents work             |
| `defineTool` + TypeBox schemas      | Wrap our Gerrit / Code Search / Gitiles clients as tools        |
| `tools` allowlist                   | Lock each role to the minimum tools it needs                    |
| `SessionManager.inMemory()`         | For the first vertical slice; swap to disk next                 |

### 4.2 Use soon (Sessions tab + multi-role)

| pi capability                | crbuddy use                                                   |
|------------------------------|---------------------------------------------------------------|
| `SessionManager` to disk     | Persist every conversation under `~/.crbuddy/sessions/*.jsonl`|
| Session resume               | Sessions tab → click row → reopen with full history           |
| `thinkingLevel`              | Reviewer/Fixer = `medium`; Explorer = `low` for speed         |
| `session.steer()`            | "Stop, do this instead" button on a running agent             |
| `session.followUp()`         | Queue a follow-up without aborting the current stream         |

### 4.3 Defer (post-v0.1)

| pi capability                | Why later                                                    |
|------------------------------|--------------------------------------------------------------|
| pi-tui (terminal UI)         | We have our own GUI; CLI surface is a thin shim later        |
| Multi-provider beyond Claude | Stick to Anthropic for v0.1 to keep behavior consistent      |
| pi-coding-agent's CLI app    | We embed the SDK, not its turnkey CLI                        |
| Slack bot (`pi-chat` repo)   | v0.3 notifications scope                                     |

### 4.4 Not for us

| pi capability                | Why not                                                      |
|------------------------------|--------------------------------------------------------------|
| Built-in `bash` / `read` tools enabled by default | We allowlist explicitly per role; never give Watcher arbitrary shell |
| Session sharing to HuggingFace | Privacy: Chromium repos are public but our prompts may leak personal context |

---

## 5. How a request flows end-to-end (Explorer example)

```
You type in Home composer:
  "trace NavigationRequest::OnResponseStarted"
              │
              ▼  fetch('/api/chat', { prompt, sessionId })
┌─────────────────────────────────────────────────────────────┐
│ Express POST /api/chat                                      │
│   1. ensureSession(sessionId)          ← SessionManager     │
│   2. session.prompt(text)              ← pi-agent-core      │
│   3. session.subscribe(ev => res.write(SSE))                │
└─────────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────────────────────┐
│ pi-coding-agent runtime                                     │
│   • routes to Anthropic via pi-ai                           │
│   • Claude requests tool 'codesearch'                       │
│   • pi looks up our defineTool, calls execute(...)          │
│   • execute() → crbuddy CodeSearch client → REST            │
│   • result fed back to Claude                               │
│   • text deltas + tool events emitted as it streams         │
└─────────────────────────────────────────────────────────────┘
              │
              ▼  SSE stream
Browser appends deltas to the Explorer message bubble,
renders tool_call chips, and saves the session row when done.
```

Three things crbuddy owns end-to-end: **the prompt** (Explorer system
message), **the tools** (Chromium-aware REST clients), **the UI** (chat,
status pills, click-throughs). pi owns everything in between.

---

## 6. Mapping crbuddy's four roles onto pi

Each role is the same shape: a system prompt + a tool allowlist + a model
+ a thinking level. They differ only in those config knobs.

| Role     | System prompt focus                       | Tools (read)                      | Tools (write)                    | Thinking | Default autonomy |
|----------|-------------------------------------------|-----------------------------------|----------------------------------|----------|------------------|
| Watcher  | "Surface what matters, never spam"        | `gerrit.read`, `issuetracker.read`*, `luci.read`* | —                                | low      | 🟢 auto |
| Explorer | "Cite file:line; no speculation"          | `codesearch`, `gitiles`, `localgit`* | —                                | low      | 🟢 auto |
| Reviewer | "Blocker vs should-fix vs nit; predict reviewer" | `gerrit.read`, `localgit`*       | `gerrit.draftComment`* (🟡 confirm) | medium   | 🟢 analyze · 🟡 post |
| Fixer    | "Mechanical / low-risk only; never security" | all of the above                 | `localgit.commit`*, `depottools.upload`* (🟡 confirm always) | medium   | 🟡 confirm always |

`*` = client not built yet (planned, see ROADMAP).

---

## 7. Risks & mitigations

| Risk                                          | Mitigation                                                    |
|-----------------------------------------------|---------------------------------------------------------------|
| pi changes API across minor versions          | Pin exact version in `package.json`; upgrade deliberately     |
| pi's default tools enable dangerous commands  | Always pass an explicit `tools: [...]` allowlist per role     |
| Session JSONL on disk grows unbounded         | Add rotation/cleanup in v0.2 (drop sessions older than N days)|
| Anthropic API outage                          | pi-ai gives us provider fanout — fall back to a second model  |
| Sensitive Chromium content leaked to logs     | Audit log is local-only; no telemetry                         |

---

## 8. Open questions to settle as we integrate

- **Session naming**: auto from first user message, or LLM-generated short title?
- **Where do JSONL sessions live**: `~/.crbuddy/sessions/` (cross-checkout) vs. `<checkout>/.crbuddy/sessions/` (per project)?
- **One session = one agent vs. one session = multi-agent thread?**
  Our current GUI assumes the latter (Watcher → Explorer → Reviewer in one
  thread). pi sessions are single-agent. Plan: one pi session per role
  invocation, all stitched under one crbuddy "conversation" object stored
  alongside.

---

## 9. Source pointers

- pi repo: <https://github.com/earendil-works/pi>
- pi docs: <https://pi.dev/docs/latest>
- SDK reference: <https://pi.dev/docs/latest/sdk>
- pi sessions format: <https://pi.dev/docs/latest/session-format>
- Our integration plan: `STATE.md` §2
- Our agent role specs: `CHARTER.md`
