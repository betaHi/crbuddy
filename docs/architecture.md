# crbuddy — Architecture

> Status: v0.1 design · last updated 2026-05-29
>
> This document defines how crbuddy is built. UI mirrors `docs/prototype.html`.
> Product scope is in `docs/prd.md`, tasks in `docs/tasks.md`.

---

## 1. Goals & non-goals

**Goals**
- One npm package, `npx crbuddy`, runs on macOS / Linux / Windows.
- Two surfaces from the same core: **CLI** (terminal) and **GUI** (local web app served by the same binary).
- Four agent roles (Watcher / Explorer / Reviewer / Fixer) orchestrated by an LLM router.
- Reuse the developer's existing Chromium credentials (`.gitcookies`, `gcloud`); never re-implement login.
- Local-first: no server-side state, no telemetry by default. Credentials never leave the user's machine.

**Non-goals (v0.1)**
- Local Chromium build / test execution (deferred to v0.2+).
- Cloud-hosted multi-user product. crbuddy is a single-user tool.
- Mobile app. Notifications can be relayed to mobile later via existing channels (Slack, Pushover).

---

## 2. Top-level layout

```
                           ┌──────────────────────────────────────┐
                           │             User                     │
                           │  terminal · browser tab · IDE        │
                           └──────────────┬───────────────────────┘
                                          │
                  ┌───────────────────────┼───────────────────────┐
                  │                       │                       │
            ┌─────▼─────┐          ┌──────▼──────┐         ┌──────▼──────┐
            │   CLI     │          │  GUI (web)  │         │  IDE plugin │
            │ bin/      │          │ localhost   │         │  (v1.0+)    │
            └─────┬─────┘          └──────┬──────┘         └─────────────┘
                  │                       │
                  └──────────┬────────────┘
                             │
                ┌────────────▼─────────────┐
                │   Orchestrator (LLM)     │  routes user intent → agents
                └────────────┬─────────────┘
                             │
        ┌──────────┬─────────┼─────────┬──────────┐
        │          │         │         │          │
   ┌────▼───┐ ┌────▼───┐ ┌───▼────┐ ┌──▼─────┐    │
   │Watcher │ │Explorer│ │Reviewer│ │ Fixer  │    │
   └────┬───┘ └────┬───┘ └────┬───┘ └────┬───┘    │
        └──────────┴─────┬────┴──────────┘        │
                         │                         │
                  ┌──────▼──────┐         ┌────────▼─────────┐
                  │   Tools     │         │  Session/Memory  │
                  │ (read/exec) │         │  (SQLite + vec)  │
                  └──────┬──────┘         └──────────────────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
   ┌────▼────┐    ┌──────▼─────┐   ┌──────▼────────┐
   │ Cloud   │    │ Local      │   │ Credentials   │
   │ APIs    │    │ git/depot  │   │ keychain/file │
   └─────────┘    └────────────┘   └───────────────┘
```

---

## 3. Layered architecture

### 3.1 Distribution layer

- **Package:** `crbuddy` on npm. ES module, Node ≥18.
- **Binary:** `bin/crbuddy.mjs` is the single entry. Dispatches based on subcommand.
- **Install paths:**
  - `npx crbuddy@latest` — ad-hoc, no install
  - `npm i -g crbuddy` — global CLI
  - Future: standalone binaries via `@vercel/ncc` or `pkg` for users without Node.
- **Cross-platform shims:** small `src/platform/` module abstracts paths, browser opening, notifications, clipboard.

### 3.2 Surface layer

Two surfaces, same backend.

**CLI** (`src/cli/`)
- Subcommands: `init`, `ask`, `review`, `triage`, `brief`, `watch`, `work`, `inbox`, `sessions`, `logout`, `ui`.
- Rendering: `chalk` + `cli-table3` + `ora` (spinners). All output respects `--json` for piping.
- TTY detection: rich rendering on interactive shells, plain text on pipes/CI.

**GUI** (`src/gui/`)
- `crbuddy ui` boots an Express server on `localhost:<port>` (default 7173) and opens the user's browser.
- Static assets are the production build of `docs/prototype.html` (after extracting it into a real Vite/React or vanilla TS+lit module — see §10).
- WebSocket channel (`ws://`) for streaming agent output, status updates, inbox events.
- No external CDN. Everything bundled. Works offline (modulo the actual API calls).

### 3.3 Orchestrator layer

`src/orchestrator/`

- Single agent runtime built on **`@earendil-works/pi-coding-agent`**
  (MIT TypeScript SDK). pi gives us: session lifecycle (`createAgentSession`,
  `SessionManager`), tool definition (`defineTool` + TypeBox), token + tool
  event streaming (`session.subscribe`), and mid-stream control
  (`session.steer` / `session.followUp`). Detailed selection rationale and
  capability map: see `docs/pi-integration.md`.
- The orchestrator's system prompt is the team charter (`CHARTER.md`) +
  role registry.
- When the user sends a message:
  1. Classify intent (`ask` / `review` / `triage` / `brief` / generic).
  2. Decide which agent(s) to invoke and in what order.
  3. Stream each agent's reasoning + tool calls back to the surface layer.
  4. Insert inline action buttons when an agent reaches a 🟡 confirm gate.
- Sessions are first-class: pi's `SessionManager` persists them as JSONL
  files under `~/.crbuddy/sessions/`. The Sessions tab lists and resumes them.
- Routing is **deterministic for slash commands** (`/review` → Reviewer directly)
  but **LLM-mediated for natural language**.

### 3.4 Agent layer

`src/agents/`

Each of the four roles (Watcher / Explorer / Reviewer / Fixer) is a thin
config wrapper over `pi.createAgentSession`:
- **System prompt** loaded from `prompts/<name>.md` (versioned, hot-reloadable in dev).
- **Tool allowlist** passed via pi's `tools: [...]` option. Watcher only gets read tools, Fixer adds write tools, etc.
- **Model + thinking level** chosen per role.
- **Memory hooks** read/write the shared SQLite layer alongside pi's session JSONL.

| Agent     | Status         | Tools allowed                                  | Default autonomy |
|-----------|----------------|------------------------------------------------|------------------|
| Watcher   | poll loop      | gerrit.read, issuetracker.read, luci.read      | 🟢 Auto |
| Explorer  | on demand      | codesearch, gitiles, localgit, file read       | 🟢 Auto |
| Reviewer  | on demand      | localgit, gerrit.read, presubmit (local)       | 🟢 Auto for analysis · 🟡 Confirm for posting |
| Fixer     | on demand      | all of Explorer + localgit.write, gerrit.upload| 🟡 Confirm always |

### 3.5 Tool layer

`src/tools/`

Tools are thin TypeScript wrappers exposed to agents via the Agent SDK's tool-definition format.

**Cloud APIs**
- `gerrit` — `chromium-review.googlesource.com/changes/...`
- `issuetracker` — issuetracker.google.com REST API (auth via OAuth)
- `codesearch` — `cs.chromium.org` (anonymous + REST)
- `gitiles` — `chromium.googlesource.com` (anonymous + REST)
- `luci` — buildbucket / resultdb REST APIs

**Local**
- `localgit` — `git log/diff/blame/grep` on user's checkout
- `depottools` — wrappers for `git cl upload`, `git cl format`, `git cl presubmit`
- `fs` — sandboxed file read/write under the configured checkout root

**Cross-cutting**
- All tools log every call to the session's audit log.
- All tools have a `dryRun` mode (used by Reviewer's pre-flight + tests).

### 3.6 Storage layer

`src/store/`

Single SQLite file at `~/.crbuddy/state.db`. Schema:

| Table        | Purpose |
|--------------|---------|
| `sessions`   | Conversations: id, topic, status, started_at, last_msg_at |
| `messages`   | One row per turn: session_id, role, agent, content, tool_calls (JSON) |
| `inbox`      | Items needing user approval: kind, payload (JSON), created_at, resolved_at |
| `tasks`      | The "My work" page: ref, kind (bug/cl), priority, title, agent_state |
| `memory_episodic` | Distilled past sessions (title, summary, embedding, timestamp) |
| `memory_semantic` | Facts about the codebase: subject, predicate, object, source, confidence |
| `memory_procedural` | User preferences: key, value, learned_from_session_id |
| `audit_log`  | Every tool call: session_id, tool, args, result_hash, duration_ms |

Vector store: `sqlite-vec` extension or `vectra` as a fallback. Embeddings via Claude / Voyage API; cached.

### 3.7 Credentials layer

`src/auth/`

Two parallel flows, both supported:

**OAuth (preferred)**
- `OAuthClient` opens a loopback listener (`http.createServer().listen(0)` for free port).
- Builds Google OAuth URL with `client_id` (a crbuddy-owned GCP project) and `state` nonce.
- Opens the chosen browser using `src/platform/browser.ts` (per OS, per app).
- On callback, exchanges code for tokens, encrypts with OS keyring (`keytar`), writes pointer to `~/.crbuddy/credentials.json`.
- Refresh on 401 automatically.

**Local creds**
- Detect `~/.gitcookies` for Gerrit (parse and validate against a HEAD request).
- Detect `gcloud auth print-access-token` for Issue Tracker.
- No tokens are copied — we just confirm they work and record paths.

User can mix: OAuth for Issue Tracker reads, `.gitcookies` for `git cl upload`. Both are needed for the full Fixer workflow.

### 3.8 Notification layer

`src/notify/`

- Per-OS desktop notifications via `node-notifier`.
- Optional: webhook to Slack / Pushover for off-machine alerts.
- All notifications obey `CHARTER.md §5 Notification Policy` — silence is a feature.

---

## 4. Process model

- **Foreground CLI** — short-lived, exits when command completes.
- **Watcher daemon** — `crbuddy watch` runs a long-lived Node process; on macOS/Linux it can be installed as a launchd/systemd user service; on Windows as a startup task. Optional — Watcher also runs in-process when GUI is open.
- **GUI server** — `crbuddy ui` runs Express + WebSocket; lives as long as the browser tab is open (idle-shutdown after N minutes of no client).

Single SQLite DB is the IPC mechanism — daemon writes, CLI / GUI read.

---

## 5. Data flow: a representative request

User in GUI types: *"Investigate crbug/41499821 and propose a fix."*

```
1. Browser → WebSocket → GUI server (Express)
2. GUI server → Orchestrator.handle(message, sessionId)
3. Orchestrator (Claude) decides:
     → call Watcher.fetchBug("41499821")
     → then Explorer.locateAndBlame(stack)
     → then Reviewer.suggestFix(context)
4. Each agent streams (text + tool_call) → WebSocket → browser renders
5. Reviewer's final message embeds an inline action:
     { kind: "handoff", target: "fixer", payload: {...} }
6. UI renders the [Hand to Fixer] button
7. User clicks → POST /inbox/<id>/approve → triggers Fixer
8. Every step persisted to sessions + messages + audit_log
```

---

## 6. Security & trust

- Credentials encrypted at rest via OS keyring.
- All Fixer writes go through a confirmation gate; default config makes this non-bypassable.
- Audit log of every tool call is queryable (`crbuddy audit --since 1h`).
- No outbound calls except: configured cloud APIs + Anthropic API. No telemetry.
- `--offline` mode disables all network calls (useful for plane / sensitive contexts).

---

## 7. Configuration

Single file: `~/.crbuddy/config.json`

```json
{
  "user": { "email": "alice@chromium.org" },
  "checkout": "/Users/alice/chromium/src",
  "anthropic": { "model": "claude-sonnet-4-5", "apiKeyEnv": "ANTHROPIC_API_KEY" },
  "agents": {
    "watcher":  { "enabled": true, "pollIntervalSec": 300 },
    "explorer": { "enabled": true },
    "reviewer": { "enabled": true },
    "fixer":    { "enabled": true, "autonomy": "confirm" }
  },
  "notify": { "desktop": true, "rules": ["cq-red-30m", "p1-assigned", "reviewer-comment"] },
  "ui":     { "port": 7173, "autoOpen": true }
}
```

Per-project overrides via `.crbuddy.json` at the checkout root.

---

## 8. Observability

- Structured JSON logs at `~/.crbuddy/logs/<date>.jsonl`.
- `crbuddy doctor` runs: checkout reachable? creds valid? APIs responding? DB healthy?
- Audit log doubles as a "what did the bot do for me this week" report.

---

## 9. Extensibility

- Tools are registered through a plugin manifest. Third parties can add tools without forking.
- Agents themselves are plugin-style — drop a `prompts/foo.md` + register, get a fifth agent.
- The orchestrator's routing rules are data, not code.

---

## 10. Frontend build pipeline

`docs/prototype.html` is the source of truth for layout & style. For production:

- Extract CSS into `src/gui/web/styles.css` (verbatim, unchanged variables).
- Extract HTML structure into Lit components or plain TS templates (`src/gui/web/components/`).
- One-page app, no SPA framework. Bundled with `esbuild`.
- WebSocket client (`src/gui/web/ws.ts`) replaces the current `setTimeout` mocks with real events.
- Hot-reload during development via `esbuild --watch` + a tiny SSE pipe.

UI spec (`docs/ui-spec.md`) freezes tokens, components, and states.

---

## 11. Testing strategy

- **Unit**: every tool, every storage method, the OAuth flow (mock loopback).
- **Integration**: orchestrator-level tests with a recorded LLM (replays). One real-LLM smoke test in nightly CI.
- **E2E**: Playwright drives the GUI through the full sign-in → ask → review flow against mocked APIs.
- **Manual dogfood**: every day of the 14-day plan ends with "did I use it on real work?"

---

## 12. Repo layout (target)

```
crbuddy/
├── bin/
│   └── crbuddy.mjs              # entry, dispatches to src/cli or src/gui
├── src/
│   ├── cli/
│   │   ├── commands/            # init, ask, review, ...
│   │   └── render.ts            # TTY-aware output
│   ├── gui/
│   │   ├── server.ts            # Express + WebSocket
│   │   └── web/                 # client code (from prototype.html)
│   ├── orchestrator/
│   │   ├── router.ts
│   │   └── prompts/
│   ├── agents/
│   │   ├── watcher.ts
│   │   ├── explorer.ts
│   │   ├── reviewer.ts
│   │   └── fixer.ts
│   ├── tools/
│   │   ├── gerrit.ts
│   │   ├── issuetracker.ts
│   │   ├── codesearch.ts
│   │   ├── gitiles.ts
│   │   ├── luci.ts
│   │   ├── localgit.ts
│   │   └── depottools.ts
│   ├── store/
│   │   ├── db.ts
│   │   ├── sessions.ts
│   │   ├── memory.ts
│   │   └── audit.ts
│   ├── auth/
│   │   ├── oauth.ts
│   │   ├── localcreds.ts
│   │   └── keyring.ts
│   ├── notify/
│   │   └── desktop.ts
│   ├── platform/
│   │   ├── browser.ts           # open URL in chosen browser, per OS
│   │   ├── paths.ts
│   │   └── clipboard.ts
│   └── config.ts
├── prompts/                     # agent system prompts (markdown)
├── docs/                        # this folder
├── test/
├── package.json
└── tsconfig.json
```
