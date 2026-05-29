# crbuddy — Task Breakdown (14 days to v0.1)

> Each task has: ID, title, owner, estimate, dependencies, acceptance.
> Day groupings match `ROADMAP.md`. Pick up tasks in order unless `deps` allows parallel.
> "AC" = acceptance criteria.

Legend:

- `S` ≤ 2h · `M` ≤ ½ day · `L` ≤ 1 day · `XL` 1-2 days
- Owner placeholder is `you` — change once collaborators join.

---

## Phase 0 · Prep (Day 0)

### T-001 · Verify repo scaffold is publishable
- Estimate: S · Deps: —
- Steps: `npm install`, `npm run typecheck`, `node bin/crbuddy.mjs help`.
- AC: help text renders, exit code 0; `npm pack --dry-run` shows expected files only.

### T-002 · Set up CI (lint + typecheck + smoke)
- Estimate: S · Deps: T-001
- GitHub Actions: matrix on `ubuntu-latest`, `macos-latest`, `windows-latest`.
- AC: green on push to main; failures block merge.

### T-003 · First commit + GitHub remote push
- Estimate: S · Deps: T-001
- AC: repo visible on GitHub; README renders; CHARTER, ROADMAP, PRD, UI Spec, Architecture all linked from README.

---

## Phase 1 · Foundations (Day 1–3)

### T-101 · `crbuddy init` (CLI) — config file
- Estimate: M · Deps: T-001
- Prompt for: email, checkout path, anthropic API key env var.
- Writes `~/.crbuddy/config.json` (creates dir, sets perms 0700).
- AC: re-running shows current values and lets user re-edit; invalid checkout path rejected.

### T-102 · Logging + error baseline
- Estimate: S · Deps: T-101
- `src/log.ts`: structured JSONL to `~/.crbuddy/logs/<date>.jsonl`; pretty stderr on TTY.
- AC: every command writes at least one start + one end event.

### T-103 · Platform shims (`src/platform/`)
- Estimate: M · Deps: T-101
- `paths.ts` (config dir per OS), `browser.ts` (open URL in chosen browser — mac/linux/win), `clipboard.ts`.
- AC: unit test on each OS confirms `openBrowser("chrome", url)` launches Chrome (mocked spawn).

### T-104 · SQLite store (`src/store/db.ts`)
- Estimate: M · Deps: T-101
- Use `better-sqlite3`. Migrations as plain SQL files.
- Schema from architecture §3.6: sessions, messages, inbox, tasks, memory_*, audit_log.
- AC: `crbuddy doctor` reports DB exists, schema version current.

### T-105 · OAuth loopback flow (`src/auth/oauth.ts`)
- Estimate: L · Deps: T-103, T-104
- Provision a crbuddy GCP OAuth client (record `CLIENT_ID` in a config constants file).
- Loopback server on ephemeral port; success page = "You can close this tab."; refresh token stored in keyring via `keytar`.
- AC: end-to-end with a test account works; failed code exchange surfaces a clear error in CLI and GUI.

### T-106 · Local creds detection (`src/auth/localcreds.ts`)
- Estimate: M · Deps: T-103
- Detect `~/.gitcookies` (parse, find chromium-review entry, HEAD-probe).
- Detect `gcloud auth print-access-token`; HEAD-probe Issue Tracker.
- AC: returns structured result `{ gitcookies: ok|missing|invalid, gcloud: ok|missing|expired, gerrit: ok|fail, issuetracker: ok|fail, details }`.

### T-107 · `crbuddy doctor`
- Estimate: S · Deps: T-104, T-105, T-106
- Runs all health checks (DB, config, creds, API ping); prints a checkmark report.
- AC: in a broken state, exits non-zero and points at remediation command.

### T-108 · Tool layer: read-only cloud APIs
- Estimate: L · Deps: T-105, T-106
- `tools/gerrit.ts` (list my CLs, get CL detail, list comments, CQ status)
- `tools/issuetracker.ts` (my bugs, get bug, comments)
- `tools/codesearch.ts` (search by symbol/file)
- `tools/gitiles.ts` (read file at ref, blame, log)
- Each: contract + Zod schema + small live-API smoke test.
- AC: `crbuddy debug tool gerrit.listMyCLs` returns my real open CLs.

### T-109 · Tool layer: local git
- Estimate: M · Deps: T-101
- `tools/localgit.ts`: log, blame, diff, grep on user's checkout. Sandboxed to checkout root.
- AC: refuses paths outside checkout.

### T-110 · Agent SDK skeleton + 4 stub agents
- Estimate: M · Deps: T-104
- `src/agents/{watcher,explorer,reviewer,fixer}.ts` each return `"not implemented yet"`.
- `src/orchestrator/router.ts`: maps user intent → agent.
- AC: `crbuddy ask "hi"` reaches Explorer stub; transcript persisted to a session.

---

## Phase 2 · Read-only roles deliver value (Day 4–6)

### T-201 · Explorer v1
- Estimate: L · Deps: T-108, T-109, T-110
- System prompt in `prompts/explorer.md`. Tool budget: 6 calls. Output: answer + sources block with file:line + related CLs.
- AC: 10 hand-picked questions from recent work return correct file:line at least 8/10.

### T-202 · `crbuddy ask` CLI rendering
- Estimate: S · Deps: T-201
- TTY-aware: rich on terminal, JSON on `--json`.
- AC: piped output is valid JSON.

### T-203 · Watcher v1 — briefing (`crbuddy brief`)
- Estimate: L · Deps: T-108, T-110
- Pulls my CLs, my bugs, subscribed components (config-driven). Groups into Needs you / In flight / Quiet (PRD §6.2).
- AC: morning brief on real account renders in < 6s; no false "needs you" items.

### T-204 · Watcher v1 — daemon (`crbuddy watch`)
- Estimate: M · Deps: T-203, T-103
- Long-running process; polls every N min (default 5); fires desktop notifications per `CHARTER §5`.
- Optional system-service install snippet in docs.
- AC: triggers a notification for at least one of: new reviewer comment, new P1, CQ red >30m.

### T-205 · Sessions + audit log wiring
- Estimate: M · Deps: T-104, T-110
- Every agent call creates/extends a session, every tool call appends to audit_log.
- CLI `crbuddy sessions` lists, `crbuddy sessions show <id>` prints transcript.
- AC: `crbuddy audit --since 1h` shows every tool call from the last hour.

### T-206 · Publish alpha to npm
- Estimate: S · Deps: T-201, T-203, T-204
- `npm publish --tag alpha`. README updated with `npx crbuddy@alpha`.
- AC: `npx crbuddy@alpha brief` works from a fresh dir on a clean machine.

---

## Phase 3 · GUI parity with prototype (Day 7–9)

### T-301 · Extract prototype to production frontend
- Estimate: L · Deps: T-001
- Move HTML/CSS/JS from `docs/prototype.html` into `src/gui/web/` per UI Spec §8.
- Build with `esbuild`. Hot reload during dev.
- AC: `npm run dev:gui` opens browser to the same layout as the prototype.

### T-302 · GUI server (`crbuddy ui`)
- Estimate: M · Deps: T-301, T-104, T-110
- Express + ws on `localhost:7173`. Auto-open browser.
- AC: `crbuddy ui` opens a tab showing the same UI as the static prototype, served from the binary.

### T-303 · WebSocket protocol
- Estimate: M · Deps: T-302
- Events: `message`, `tool_call`, `agent_status`, `inbox_item`, `session_update`.
- Client subscribes per session; server streams.
- AC: typing in composer triggers a real orchestrator call; agent output streams in real time.

### T-304 · Sign-in modal wiring (real OAuth)
- Estimate: L · Deps: T-105, T-303
- 4-step modal from UI Spec §4.12. Step 2 calls `openBrowser(choice, url)`. Step 3 listens to server-pushed `auth_state`.
- AC: full flow ends with sidebar user chip lighting up and greeting personalizing.

### T-305 · My Work view
- Estimate: M · Deps: T-108, T-301
- Pulls bugs + CLs; tabs (All / Bugs / CLs / Agent-handled).
- AC: matches prototype layout and live data.

### T-306 · Inbox view + action wiring
- Estimate: M · Deps: T-104, T-303
- Lists pending approvals; approve / dismiss / open in chat.
- AC: a Fixer-generated inbox item can be approved here and upload triggers.

### T-307 · Sessions view
- Estimate: S · Deps: T-205, T-301
- Live / done badges, resume on click.
- AC: clicking a session opens it in the chat view with full history.

---

## Phase 4 · Write-capable roles (Day 10–12)

### T-401 · Reviewer v1 — pre-upload local review
- Estimate: L · Deps: T-109, T-110
- `prompts/reviewer.md` with Chromium-specific checks (style, lifetimes, threading, Mojo, OWNERS/DEPS/BUILD.gn, test coverage).
- Output: structured findings JSON → rendered grouped by severity.
- AC: on 5 historical CLs, surfaces ≥ 1 finding that matched what humans flagged.

### T-402 · Reviewer v2 — review a remote CL
- Estimate: M · Deps: T-401, T-108
- `crbuddy review <cl-url>` pulls patch from Gerrit, runs same analysis.
- AC: produces a local markdown review draft; never auto-posts.

### T-403 · Fixer v1 — flake disable workflow
- Estimate: XL · Deps: T-401, T-109
- Input: a flake bug / test name.
- Steps: locate test → patch source / expectations file → write CL description (Bug: link, crbuddy-generated trailer) → call Reviewer → present diff → on 🟡 confirm, run `git cl upload`.
- AC: lands at least one disable CL on a real flake during dogfood.

### T-404 · Fixer v2 — one mechanical refactor recipe
- Estimate: L · Deps: T-403
- Pick a narrow recipe (e.g. `base::Bind` → `base::BindOnce` in a chosen directory).
- AC: produces a clean, formatted CL that passes presubmit and CQ on a small directory.

### T-405 · Orchestrator handoffs
- Estimate: M · Deps: T-403
- Watcher → Fixer dispatch on flake detection. Reviewer → Fixer dispatch on inline `[Hand to Fixer]` action.
- AC: handoff creates a child session linked to the originating one.

### T-406 · Notification policy enforcement
- Estimate: S · Deps: T-204
- Translate `CHARTER §5` into a config-driven rule engine.
- AC: silencing all rules disables desktop notifications; default rules match CHARTER.

---

## Phase 5 · Cross-platform & release (Day 13–14)

### T-501 · macOS pass
- Estimate: M · Deps: all phase-3 + phase-4
- Verify: install, sign-in OAuth (all 4 browsers), CLI, GUI, Watcher daemon (launchd snippet), notifications.
- AC: clean run on a fresh user account.

### T-502 · Linux pass
- Estimate: M · Deps: T-501
- Verify same as above. `xdg-open` for default; explicit binaries for chrome/firefox/edge.
- AC: clean run on Ubuntu 22.04.

### T-503 · Windows pass
- Estimate: M · Deps: T-501
- Verify same as above. `start <browser>` invocation. Path separators. PowerShell vs cmd.
- AC: clean run on Windows 11 with WSL2-hosted checkout.

### T-504 · `crbuddy doctor` polish
- Estimate: S · Deps: T-501, T-502, T-503
- Adds OS-specific checks (e.g. depot_tools on PATH on Windows).
- AC: provides a single-screen fix-it report.

### T-505 · README + demo
- Estimate: M · Deps: T-501
- Short asciinema or screencast of the four agents flow.
- Update README with install + screenshots.
- AC: README on GitHub front page is enough to make an informed user try it.

### T-506 · v0.1.0 release
- Estimate: S · Deps: T-505
- `npm publish` (drop alpha tag). Tag in git. Open milestone for v0.2.
- AC: `npx crbuddy@latest` from any clean machine completes onboarding.

---

## Cross-cutting backlog (anytime / fill gaps)

- BT-01 — Telemetry: explicit opt-in only, never default on. Spec what is collected.
- BT-02 — `--offline` flag everywhere.
- BT-03 — `crbuddy logout` clears credentials and stops daemon.
- BT-04 — JSON output for all CLI commands (`--json`).
- BT-05 — Recorded LLM fixtures for fast tests.
- BT-06 — Performance: brief should render in ≤ 6s, ask in ≤ 10s.
- BT-07 — Accessibility audit (keyboard nav, contrast).
- BT-08 — i18n hooks (en only for v0.1, but no hard-coded English strings outside UI templates).
- BT-09 — Onboarding: detect first-run and route into `init`.
- BT-10 — Crash reporting: structured panic log w/ session ID for repro.

---

## Definition of done for v0.1

- All Phase 1–5 tasks completed.
- `npx crbuddy@latest` works on macOS, Linux, Windows end-to-end.
- User can: sign in (OAuth or local), get a brief, ask a question, run a review, triage a bug, approve a Fixer-drafted CL.
- Dogfood log shows ≥ 5 days of real use by author.
- README, CHARTER, PRD, Architecture, UI Spec, Tasks all current and linked.
