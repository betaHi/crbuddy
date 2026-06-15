# crbuddy — Working State

> **Purpose:** A single source of truth that any machine (or person) can read
> to know exactly where we are, what's been built, what's working, and what
> the next step is. Update this file at the end of every working session.
>
> **Privacy:** never put real user emails, paths, tokens, or any
> personally-identifying data in this file or anywhere in source. Use
> placeholders like `you@example.org` and document via env vars.
>
> **Last updated:** 2026-06-12 (session 8 — chat migrated to createAgentSession)
> **Current branch:** main (pushed to origin)
> **Active session focus:** ✅ Migrated chat from bare pi-agent-core `Agent` to
> `createAgentSession` in 4 stages (plumbing → live cutover → disk persistence →
> custom tools). crbuddy can now review CLs via the `gerrit_get_cl` tool.

---

## 1. Where we are right now

crbuddy is a **local-first personal workspace**. Two halves work today:

**Chat (the core).** `/api/chat` runs on pi's **`createAgentSession`**. Per
conversation we hold one `AgentSession` (multi-turn memory), reached through a
local model bridge registered as a custom provider (`crbuddy-bridge` /
openai-completions → `http://127.0.0.1:4142/v1`, dummy key). Sessions are
**disk-backed** (SessionManager under `.crbuddy/agent/sessions`, gitignored), so
conversations survive a server restart. Built-in file tools are OFF
(`noTools:'builtin'`); only safe read-only custom tools are on — currently
**`gerrit_get_cl`**, which fetches a CL's subject/commit-message/changed-files/
unresolved-comments so the model reviews the real change instead of saying "I
can't open links". Model + effort switch in place via `setModel` /
`setThinkingLevel` without losing memory.

**My work (Chromium data).** The GUI renders real Gerrit CL data for whoever's
email is entered in the work view (or `CRBUDDY_EMAIL`). Groups CLs by status
(review queue → open → reviewed → merged → abandoned), absolute dates, click
through to Gerrit, inline unresolved-comments drawer. Bugs via Issue Tracker
using local browser cookies (no OAuth).

### Completed (highlights)
- GUI at `src/gui/web/` (vanilla TS, Vite); Express API at `src/server/`.
- Gerrit REST client (`clients/gerrit.ts`, unauth; XSSI-stripped; 429 backoff).
  `getChangeForReview()` packages a CL for review.
- Issue Tracker client (`clients/issuetracker.ts`) via `clients/browser-cookies.ts`
  (reads Chrome/Edge cookies, builds SAPISIDHASH — no OAuth).
- **Chat on createAgentSession** (`src/server/chat/`):
  - `runtime.ts` — bridge-as-provider, `createChatSession()`, disk SessionManager,
    `applySessionModelEffort()`, `listModels()`, `listPersistedSessions()`.
  - `session.ts` — registry `Map<conversationId, Entry>`; `reserve()` /
    `getReservedSession()` (synchronous atomic busy lock → 409 before any
    mutation; rejected creation cleared so a transient failure can't brick a
    conversation); `hydrateFromDisk()` lazy-lists persisted conversations.
  - `prompt.ts` — persona + tool-use guidance. `tools.ts` — `gerrit_get_cl`.
  - `events.ts` — AgentSession event → SSE. `sse-fix.ts` — strips bridge empty
    `data:` keepalive frames (gpt-5.5 streaming fix).
- `POST /api/chat` SSE: `{kind:'agent'|'delta'|'tool'|'tool_end'|'done'|'error'}`.
  conversationIds are normalized at the route so the Map key == the on-disk id.
- Vite dev proxy `/api → :5174`; `npm run dev` boots both via `concurrently` + `tsx watch`.

### Verified (session 8)
Streaming (gpt-5.5), multi-turn memory, model switch keeps memory, restart
restores a conversation (recalled "teal"), and the model emits a real
`gerrit_get_cl` tool call when asked to review a CL. A post-migration code
review found 8 concurrency/lifecycle issues; the 5 acted-on (busy-lock
ordering, promise poisoning, async-route hang, id collision, unbounded Map)
are fixed and re-verified.

### Not started / next
- **Skills** (SKILL.md discovery) — loader is wired with `noSkills:true`; flip on
  + point at a skills dir to enable. This is the natural next step toward the
  "workspace that grows skills / agents / memory / self-evolution" goal.
- More Chromium tools (query bugs, gitiles readFile/log, codesearch via Gerrit
  `file:`) — same pattern as `gerrit_get_cl`, add to `tools.ts`.
- Sessions tab UI polish on top of the now-real persisted history.
- Multi-role routing (pick prompt/tools per conversation).

---

## 2. The next step (what to do when you sit down)

**Milestone:** turn on **skills** — the last first-class createAgentSession
feature crbuddy isn't using yet, and the bridge to user-defined agents.

Concrete sequence:
1. In `runtime.ts` `DefaultResourceLoader`, flip `noSkills:false` and pass a
   skills dir (e.g. `additionalSkillPaths: [<AGENT_DIR>/skills]`).
2. Drop a trivial `SKILL.md` in that dir; confirm it's discovered via
   `session.getToolDefinition(...)` / shows up for `/skill:name`.
3. Decide how skills surface in the UI (a "Skills" area, or `/`-commands in the
   composer). Keep file tools OFF; skills should compose safe tools only.
4. Then add the next read-only Chromium tool (gitiles `readFile`) as a second
   `tools.ts` entry to prove the multi-tool path.

Everything below (§3+) is older history kept for reference; trust §1 for the
current state.

---

## 3. Repo map (current)

```
crbuddy/
├── bin/crbuddy.mjs              CLI entry stub (only `help` works)
├── package.json                 vite + express + tsx + concurrently
│                                + @earendil-works/pi-coding-agent + pi-ai + pi-agent-core
├── tsconfig.json                strict TS, includes node types
├── vite.config.ts               serves src/gui/web, proxies /api → :5174
├── README.md  CONTEXT.md  STATE.md (this file)
├── docs/
│   └── chat-architecture.md     ⭐ chat layering + why createAgentSession
└── src/
    ├── gui/web/
    │   ├── index.html  styles.css
    │   ├── main.ts              mount, nav, work + chat hydration, comments drawer
    │   ├── backend.ts           fetch* + streamChat (SSE)
    │   └── templates.ts  types.ts  dom.ts
    └── server/
        ├── index.ts             express bootstrap, /api/* routes, hydrateFromDisk
        ├── chat/
        │   ├── runtime.ts       bridge-as-provider, createChatSession, disk SessionManager
        │   ├── session.ts       conversation registry, busy lock, lazy disk hydrate
        │   ├── prompt.ts        persona + tool-use guidance
        │   ├── tools.ts         custom tools (gerrit_get_cl)
        │   ├── events.ts        AgentSession event → SSE
        │   └── sse-fix.ts       strip bridge empty-data keepalive frames
        └── clients/
            ├── gerrit.ts        Gerrit REST (unauth) + getChangeForReview + 429 backoff
            ├── issuetracker.ts  Issue Tracker via browser cookies
            └── browser-cookies.ts  read Chrome/Edge cookies → SAPISIDHASH
```

---

## 4. Open decisions (need to settle, but not blocking now)

| Decision                       | Default                                    | Defer until |
|--------------------------------|--------------------------------------------|-------------|
| Agent runtime                  | **`pi-coding-agent` SDK** (this session)   | — settled |
| OAuth client registration      | Skip for v0.1; sign-in stays mock          | beta/v0.2 |
| Issue Tracker auth             | Skip in v0.1 (needs OAuth)                 | v0.2 |
| Where user identity lives      | `CRBUDDY_EMAIL` env var → `~/.crbuddy/config.json` later | T-101 |
| Session storage                | pi `SessionManager` JSONL files, not custom SQLite | — settled |

Why skip OAuth now: public Chromium Gerrit data works without auth, and the
real Issue Tracker (which would need OAuth) is a v0.2 target anyway.

Why pi over raw Anthropic SDK: matches our exact needs (sessions, tools,
streaming, steer/followUp) without writing them ourselves; MIT; active;
multi-provider.

---

## 5. Config & secrets policy

- **Never** put real email, paths, tokens, or any personally-identifying
  data in source or in this file. Use placeholders.
- User email lives in `CRBUDDY_EMAIL` env var.
- Local checkout path lives in `CRBUDDY_CHECKOUT` env var (not used yet).
- Anthropic / bridge config lives in env vars (set by your shell rc, the
  bridge process, or `.env.local`):
  - `ANTHROPIC_BASE_URL` — when set, pi-ai's Anthropic provider is
    redirected to this URL. Default: `https://api.anthropic.com`.
  - `ANTHROPIC_AUTH_TOKEN` (or `ANTHROPIC_API_KEY`) — credential. Whatever
    the bridge or real Anthropic requires.
  - `ANTHROPIC_MODEL` — display name from the bridge; `explorer.ts` normalizes
    it down to a pi-known canonical id (opus / sonnet / haiku).
- `.env.local` (git-ignored) is fine for personal overrides. Do not commit it.

### 5.1 New-machine setup (bridge mode — what the project author uses)

We don't have a paid Anthropic key during dev; we route everything through a
local Copilot→Anthropic proxy. To reproduce on a new machine:

```bash
# 1. Start the bridge in a separate terminal. Keep it running.
npx betahi-copilot-bridge@latest start
#    Default listen: http://127.0.0.1:4142
#    It also exports ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN / ANTHROPIC_MODEL
#    for any shell that inherits its env.

# 2. In your shell rc (~/.zshrc / ~/.bashrc), keep crbuddy's identity:
export CRBUDDY_EMAIL=you@example.org

# 3. Sanity-check the bridge before launching crbuddy:
curl -s -X POST "$ANTHROPIC_BASE_URL/v1/messages" \
  -H "x-api-key: $ANTHROPIC_AUTH_TOKEN" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model":"'"$ANTHROPIC_MODEL"'","max_tokens":20,
       "messages":[{"role":"user","content":"hi"}]}' | head -c 200
# expect: {"id":...,"content":[{"type":"text","text":"Hi..."}],...}

# 4. Boot crbuddy. Both vite and express read env automatically.
cd /path/to/crbuddy && npm install && npm run dev
```

If `ANTHROPIC_BASE_URL` is unset, `explorer.ts` will try real `api.anthropic.com`
and need a real `ANTHROPIC_API_KEY`. The bridge path is the default dev mode.

Notes:
- The bridge accepts `x-api-key`, `Authorization: Bearer`, and even no auth
  header at all — any string in `ANTHROPIC_AUTH_TOKEN` works (`dummy` is fine).
- pi's `getModel('anthropic', ...)` only knows canonical IDs
  (e.g. `claude-opus-4-7`, `claude-opus-4-6`, `claude-opus-4-5`,
  `claude-sonnet-4-5`, `claude-haiku-4-5`). The bridge's `ANTHROPIC_MODEL`
  (e.g. `claude-opus-4.7-[1m]`) is normalized down to one of those by
  `pickModelId()` in `explorer.ts`. **Current default for opus matches:
  `claude-opus-4-7` (1M context window).**
- We override `model.baseUrl` in `explorer.ts` whenever `ANTHROPIC_BASE_URL`
  is set, so the same code path also works when you switch to a real key
  later — just unset `ANTHROPIC_BASE_URL` and set `ANTHROPIC_API_KEY`.

---

## 6. What works right now (verified commands)

```bash
# Both servers (vite + express) with HMR.
# If a Copilot/Anthropic-compatible bridge is running locally, set ANTHROPIC_BASE_URL
# (e.g. http://127.0.0.1:4142) so pi-ai routes through it. The bridge also
# ships ANTHROPIC_AUTH_TOKEN and ANTHROPIC_MODEL; those are read automatically.
export CRBUDDY_EMAIL=you@example.org
npm run dev
# → http://localhost:5173  (GUI)
# → http://localhost:5174  (API, also proxied at /api on 5173)

# Production build (frontend only for now)
npx vite build                       # outputs dist/web/

# Typecheck (covers GUI + server + Explorer)
npx tsc --noEmit

# API smoke tests (with the dev server running)
curl -s http://localhost:5173/api/health
curl -s http://localhost:5173/api/work | head -c 200

# Real Explorer round-trip via the bridge
curl -sN -X POST http://localhost:5173/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"In one sentence, what does NavigationRequest::OnResponseStarted do?"}'
```

When `ANTHROPIC_BASE_URL` is set to a working bridge, `/api/chat` returns
a stream of SSE frames that the GUI Home composer renders token by token.

---

## 7. Cross-machine handoff checklist

When switching machines, before you start:

- [ ] `git pull` (note: pushes are off until we explicitly want to).
- [ ] Read this file top to bottom.
- [ ] `npm install` (in case deps changed).
- [ ] `export CRBUDDY_EMAIL=<your-chromium-email>` in your shell rc, or pass per-command.
- [ ] `export ANTHROPIC_API_KEY=...` once we start §2.
- [ ] Run §6 verification commands; everything listed should still pass.
- [ ] Look at §2 — that is your starting point.

When stopping work, before you commit:

- [ ] Update §1 "Completed" / "In progress" / "Not started".
- [ ] Update §2 with the next concrete step.
- [ ] Update §6 if you added new verified commands.
- [ ] Bump the "Last updated" line at the top.
- [ ] Scrub any accidental personal data (`grep -r 'your-real-email' .`).
- [ ] Commit; include "STATE.md" in the message so reviewers know it changed.

---

## 8. Useful links

- pi agent toolkit: <https://github.com/earendil-works/pi> · docs <https://pi.dev/docs/latest>
- Chromium Gerrit: <https://chromium-review.googlesource.com>
- Gerrit REST docs: <https://gerrit-review.googlesource.com/Documentation/rest-api.html>
- Chromium Code Search: <https://source.chromium.org>
- Chromium Issue Tracker: <https://issues.chromium.org>
- depot_tools: <https://www.chromium.org/developers/how-tos/install-depot-tools/>
