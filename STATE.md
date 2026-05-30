# crbuddy — Working State

> **Purpose:** A single source of truth that any machine (or person) can read
> to know exactly where we are, what's been built, what's working, and what
> the next step is. Update this file at the end of every working session.
>
> **Privacy:** never put real user emails, paths, tokens, or any
> personally-identifying data in this file or anywhere in source. Use
> placeholders like `you@example.org` and document via env vars.
>
> **Last updated:** 2026-05-29 (session 6)
> **Current branch:** main (pushed to origin)
> **Active session focus:** ✅ Explorer agent wired through pi to the Copilot bridge — Home composer now streams real LLM answers. Next: bridge config doc + Chromium tools for Explorer.

---

## 1. Where we are right now

The GUI is rendering **real Gerrit CL data** for whoever's email is in
`CRBUDDY_EMAIL`. The My work view groups CLs by status (review queue → open
→ merged → abandoned), shows absolute dates, opens the CL on Gerrit when
clicked, and survives page reloads via hash routing. The next milestone is
the **first real LLM agent** (Explorer), planned on top of the
[`pi-coding-agent`](https://github.com/earendil-works/pi) SDK.

### Completed (across sessions 1–4)
- Repo scaffold, four product docs (`docs/prd.md`, `docs/architecture.md`,
  `docs/ui-spec.md`, `docs/tasks.md`), and the visual reference
  `docs/prototype.html` (frozen).
- GUI framework at `src/gui/web/` — matches prototype 1:1, vanilla TS modules
  (no SPA framework), served by Vite.
- Sign-in modal (still mock — see §4 for the OAuth decision).
- Express API at `src/server/` with `/api/health`, `/api/work`, `/api/cls`.
- Gerrit REST client at `src/server/clients/gerrit.ts` (unauthenticated for
  public Chromium data; strips the XSSI `)]}'` prefix).
- Vite dev proxy `/api → :5174` and `npm run dev` boots both servers via
  `concurrently` + `tsx watch`.
- Real Gerrit data verified end-to-end against a Chromium contributor
  identity (set via `CRBUDDY_EMAIL`): returns the full CL set across
  NEW / MERGED / ABANDONED.
- My work view: status pills, click-through to Gerrit (`window.open` to the
  CL URL), absolute dates with full ISO tooltip on hover, age column wide
  enough for `YYYY-MM-DD` and pinned to no-wrap.
- Tab routing: each view writes `#home|#work|#inbox|#sessions` so refresh
  keeps you where you were.
- Per-view refresh hook: clicking "My work" always re-fetches, so timing
  bugs around hydrate-on-load can't strand the view empty.
- Renamed `src/gui/web/api.ts` → `backend.ts` to dodge the `/api`
  Vite proxy collision that was causing a blank page on first load.
- Tab cleanup: removed redundant "All", marked "Bugs" and "Agent-handled"
  as `soon` (disabled) so the path forward is obvious.

### In progress
- The Explorer agent is alive end-to-end:
  - `src/server/agents/explorer.ts` builds a pi `createAgentSession` with an
    Anthropic model whose `baseUrl` is overridden from `ANTHROPIC_BASE_URL`
    (so it talks to a local Copilot-style bridge when set, or directly to
    Anthropic otherwise).
  - System prompt focuses on Chromium Q&A with cited file:line.
  - Tools are intentionally off (`noTools: 'all'`). Next milestone: add real
    Chromium-aware tools (codesearch / gitiles / gerrit.read).
  - `AuthStorage.inMemory()` + runtime API key — nothing touches `~/.pi/agent`.
- `POST /api/chat` on the Express server streams Server-Sent Events:
  `{kind: 'agent'|'delta'|'tool'|'tool_end'|'done'|'error'}`.
  Falls back to a single `delta` of the final message when the provider
  returned in one shot instead of streaming.
- Home composer in the GUI now:
  - Drops the demo conversation on first send.
  - Appends a user bubble + an Explorer bubble.
  - Streams deltas into the bubble in real time.
  - Disables the input while a turn is in flight; re-enables on done.
  - Suggestion cards send their prompt instead of revealing the mock convo.

### Not started
- LLM agent integration (next milestone — see §2).
- Sessions tab → real conversation history (depends on pi SessionManager).
- Inbox → real data (unresolved Gerrit comments as a proxy until we have
  the Issue Tracker, which needs OAuth — deferred).
- Activity panel "Now" — depends on real agents.
- Real OAuth for sign-in.
- Local checkout integration (git blame, codesearch).
- CLI commands beyond `crbuddy help`.

---

## 2. The next step (what to do when you sit down)

**Milestone:** give Explorer real Chromium-aware tools so its answers cite
actual code (not training-memory file paths).

Concrete sequence:

1. Add `src/server/clients/codesearch.ts` (cs.chromium.org REST or scrape)
   and `src/server/clients/gitiles.ts` (gitiles.chromium.org raw + log).
2. Wrap each as a pi `defineTool({ name, parameters, execute })` in
   `src/server/agents/tools/`.
3. In `explorer.ts`, drop `noTools: 'all'` and instead pass
   `customTools: [codesearch, gitiles]` plus an explicit
   `tools: ['codesearch', 'gitiles']` allowlist.
4. Surface tool events in the GUI more visibly (the chip already exists; add
   a tiny status word like "✓ done").
5. Update STATE.md and commit.

After tools land, the next big block is **session persistence**:

- Swap `SessionManager.inMemory()` → `SessionManager.create(cwd)` so every
  conversation lands in `~/.pi/agent/sessions/*.jsonl`.
- The Sessions tab lists those files and resumes one on click.

Then we can finally make Watcher / Reviewer / Fixer real (each is the same
shape as Explorer with a different prompt + tool set).

---

## 3. Repo map (current)

```
crbuddy/
├── bin/crbuddy.mjs              CLI entry stub (only `help` works)
├── package.json                 vite + express + tsx + concurrently
├── tsconfig.json                strict TS, includes node types
├── vite.config.ts               serves src/gui/web, proxies /api → :5174
├── README.md  CHARTER.md  ROADMAP.md  STATE.md (this file)
├── docs/
│   ├── prototype.html           visual source of truth (frozen)
│   ├── prd.md  architecture.md  ui-spec.md  tasks.md
└── src/
    ├── gui/web/
    │   ├── index.html  styles.css
    │   ├── main.ts              mount + nav + signin + work view hydration
    │   ├── backend.ts           thin fetch wrappers (fetchWork / fetchHealth)
    │   ├── templates.ts  mock.ts  types.ts  dom.ts
    └── server/
        ├── index.ts             express bootstrap, /api/* routes
        └── clients/
            └── gerrit.ts        Gerrit REST wrapper (unauth)
```

Coming next (per §2):

```
└── src/
    └── server/
        ├── agents/
        │   └── explorer.ts      pi createAgentSession + Explorer prompt
        └── routes/
            └── chat.ts          POST /api/chat — SSE stream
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
