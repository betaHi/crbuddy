# crbuddy — Working State

> **Purpose:** A single source of truth that any machine (or person) can read
> to know exactly where we are, what's been built, what's working, and what
> the next step is. Update this file at the end of every working session.
>
> **Privacy:** never put real user emails, paths, tokens, or any
> personally-identifying data in this file or anywhere in source. Use
> placeholders like `you@example.org` and document via env vars.
>
> **Last updated:** 2026-05-31 (session 7)
> **Current branch:** main (pushed to origin)
> **Active session focus:** ✅ Inline unresolved-comments drawer on CL rows.
> Goal in progress: give Explorer real Chromium-aware tools (codesearch / gitiles / gerrit_read).

---

## 1. Where we are right now

The GUI is rendering **real Gerrit CL data** for whoever's email is in
`CRBUDDY_EMAIL`. The My work view groups CLs by status (review queue → open
→ merged → abandoned), shows absolute dates, opens the CL on Gerrit when
clicked, and survives page reloads via hash routing. The next milestone is
the **first real LLM agent** (Explorer), planned on top of the
[`pi-coding-agent`](https://github.com/earendil-works/pi) SDK.

### Completed (across sessions 1–7)
- Repo scaffold, four product docs (`docs/prd.md`, `docs/architecture.md`,
  `docs/ui-spec.md`, `docs/tasks.md`), and the visual reference
  `docs/prototype.html` (frozen).
- pi adoption: `docs/pi-integration.md` (English: rationale + capability map
  + flow diagram + role-to-config mapping); `docs/pi-是什么.md` (Chinese
  5-minute version).
- GUI framework at `src/gui/web/` — matches prototype 1:1, vanilla TS modules
  (no SPA framework), served by Vite.
- Sign-in modal (still mock — see §4 for the OAuth decision).
- Express API at `src/server/` with `/api/health`, `/api/work`, `/api/cls`,
  `/api/cl/:n/comments`, `/api/chat` (SSE).
- Gerrit REST client at `src/server/clients/gerrit.ts` (unauthenticated;
  strips XSSI prefix). Covers: list owned CLs by status, review queue,
  per-CL comments.
- Vite dev proxy `/api → :5174`; `npm run dev` boots both servers via
  `concurrently` + `tsx watch`.
- Real Gerrit data verified end-to-end against a Chromium contributor
  identity (set via `CRBUDDY_EMAIL`).
- My work view: status pills, click-through to Gerrit, absolute dates with
  full ISO tooltip on hover, age column pinned no-wrap.
- **Inline unresolved-comments drawer**: rows with `N unresolved` get a ▸
  chevron; clicking the row expands to show every unresolved comment
  (file:line, PS#, author, date, full message) pulled live from Gerrit.
  Re-click collapses; chevron rotates 90° when open.
- Tab routing: each view writes `#home|#work|#inbox|#sessions` so refresh
  keeps you where you were.
- Per-view refresh hook: clicking "My work" always re-fetches.
- Renamed `src/gui/web/api.ts` → `backend.ts` (was colliding with `/api` proxy).
- Tab cleanup: removed redundant "All", marked "Bugs" and "Agent-handled"
  as `soon` (disabled).
- Explorer agent end-to-end via pi + Copilot/Anthropic bridge:
  - `src/server/agents/explorer.ts` builds a pi `createAgentSession` with an
    Anthropic model whose `baseUrl` is overridden from `ANTHROPIC_BASE_URL`.
  - System prompt focuses on Chromium Q&A with file:line citations.
  - `AuthStorage.inMemory()` + runtime API key — no keychain, no disk writes.
  - Currently `noTools: 'all'` — answers from training memory only.
- `POST /api/chat` streams SSE: `{kind: 'agent'|'delta'|'tool'|'tool_end'|'done'|'error'}`.
  Falls back to one `delta` of final text when provider returned non-streaming.
- Home composer:
  - Clears demo conversation on first send.
  - Appends user bubble + Explorer bubble.
  - Streams deltas in real time, disables input mid-turn.
  - Suggestion cards send their prompt instead of revealing the mock convo.

### In progress
- **Goal**: give Explorer real Chromium-aware tools so its answers cite
  actual files/CLs instead of guessing. Probed public endpoints; settled on:
  - `gitiles raw` (`?format=TEXT` + base64 decode) for `readFile` — works.
  - `gitiles log` without a path filter for `log(ref)` — works.
    (Per-path log requires auth; skip.)
  - cs.chromium.org has no clean public REST → approximate "codesearch" via
    Gerrit `file:` query (Gerrit REST is already unauth-friendly).
  - Reuse existing `gerrit.ts` for `gerrit_read` tool.

### Not started
- Tool wiring itself (codesearch / gitiles / gerrit_read as pi `defineTool`s
  + Explorer allowlist + chip args in SSE/UI). See §2.
- Sessions tab → real conversation history (depends on pi SessionManager,
  flip from in-memory to disk).
- Inbox → real data beyond CL comments.
- Activity panel "Now" — depends on real agents.
- Real OAuth for sign-in.
- Local checkout integration (git blame, codesearch).
- CLI commands beyond `crbuddy help`.

---

## 2. The next step (what to do when you sit down)

**Milestone:** finish the in-progress goal — give Explorer real
Chromium-aware tools so its answers cite actual code, not training memory.

Concrete sequence (the in-progress `/goal` for this milestone is recorded
in the conversation history; restate it on the new machine):

1. Add `src/server/clients/codesearch.ts`. cs.chromium.org has no clean
   public REST, so approximate "codesearch" via Gerrit's `file:` query
   (Gerrit REST already unauth-friendly). Return up to N
   `{path, line?, snippet}` hits.
2. Add `src/server/clients/gitiles.ts`:
   - `readFile(path, ref='refs/heads/main')` →
     `GET /chromium/src/+/<ref>/<path>?format=TEXT` then base64-decode.
   - `log(ref='refs/heads/main', n=5)` →
     `GET /chromium/src/+log/<ref>?format=JSON&n=N` (strip XSSI prefix).
     **Per-path log requires auth — skip it.**
3. Add `src/server/agents/tools/{codesearch,gitiles,gerrit-read}.ts`
   wrapping each client as a pi `defineTool({name, label, description,
   parameters (TypeBox), execute})`. Reuse `gerrit.ts#getChangeComments`
   and a new `getCL(number)` for `gerrit_read`.
4. Update `src/server/agents/explorer.ts`:
   - Drop `noTools: 'all'`.
   - Pass `customTools: [codesearch, gitiles, gerritRead]` and
     `tools: ['codesearch', 'gitiles', 'gerrit_read']`.
   - Update the system prompt: must use tools to ground answers; cite
     paths/lines/CL numbers actually observed.
5. Show tool args in the chip:
   - `src/server/index.ts` `/api/chat`: include `args` (truncated) in the
     `tool` SSE payload.
   - `src/gui/web/main.ts` `addTool(...)`: render `<name>(<short args>)`.
6. Verify: see §6 below for the new curl test.
7. Update STATE.md (bump "Last updated", §1 / §2 / §6) and commit.

After tools land, the next big block is **session persistence**:

- Swap `SessionManager.inMemory()` → `SessionManager.create(cwd)` so every
  conversation lands in `~/.pi/agent/sessions/*.jsonl`.
- The Sessions tab lists those files and resumes one on click.

Then we can make Watcher / Reviewer / Fixer real (each is the same shape
as Explorer with a different prompt + tool set).

---

## 3. Repo map (current)

```
crbuddy/
├── bin/crbuddy.mjs              CLI entry stub (only `help` works)
├── package.json                 vite + express + tsx + concurrently
│                                + @earendil-works/pi-coding-agent + pi-ai
├── tsconfig.json                strict TS, includes node types
├── vite.config.ts               serves src/gui/web, proxies /api → :5174
├── README.md  CONTEXT.md  CHARTER.md  ROADMAP.md  STATE.md (this file)
├── docs/
│   ├── prototype.html           visual source of truth (frozen)
│   ├── prd.md  architecture.md  ui-spec.md  tasks.md
│   ├── pi-integration.md        ⭐ pi selection + capability map (EN)
│   └── pi-是什么.md              ⭐ 5-min Chinese version
└── src/
    ├── gui/web/
    │   ├── index.html  styles.css
    │   ├── main.ts              mount, nav, signin, work + chat hydration,
    │   │                        comments drawer
    │   ├── backend.ts           fetchHealth/Work/Comments + streamChat (SSE)
    │   ├── templates.ts  mock.ts  types.ts  dom.ts
    └── server/
        ├── index.ts             express bootstrap, /api/* routes
        ├── agents/
        │   └── explorer.ts      pi createAgentSession + Explorer prompt
        └── clients/
            └── gerrit.ts        Gerrit REST wrapper (unauth) — list CLs,
                                 review queue, per-CL comments
```

Coming next (per §2):

```
└── src/
    └── server/
        ├── agents/
        │   └── tools/
        │       ├── codesearch.ts
        │       ├── gitiles.ts
        │       └── gerrit-read.ts
        └── clients/
            ├── codesearch.ts    Gerrit file: query
            └── gitiles.ts       raw + log (no path)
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
