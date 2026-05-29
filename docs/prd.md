# crbuddy — Product Requirements Document (PRD)

> Version: v0.1 · Status: draft for build
>
> Related: `README.md`, `CHARTER.md`, `ROADMAP.md`, `docs/architecture.md`, `docs/ui-spec.md`

---

## 1. One-line pitch

**A virtual Chromium team in your terminal** — four AI agents that work alongside a Chromium developer to triage bugs, review CLs, explain code, and draft fixes, so one person feels like a tech lead with a 24/7 crew.

---

## 2. Problem

Chromium development is uniquely hostile to focus:

- Codebase is ~30M lines, opaque to non-experts; even experts need to context-switch into unfamiliar modules constantly.
- Workflow is split across many tabs: Gerrit, Issue Tracker / crbug, Code Search, LUCI / CQ, local IDE, local terminal. Status of "my work" is never in one place.
- Background noise is constant: CQ failures, flakes, new bugs, reviewer comments, P1s. A developer easily loses an hour a day just *finding out what to do next*.
- Many tasks are mechanical (flake disable, mechanical refactor, doc update) but still take an hour because of build/upload/CQ overhead.

A senior IC ends up doing 30% real engineering and 70% information work and grunt work.

---

## 3. Goal

Compress the 70% so the IC can spend most of their day on the 30% that's actually interesting — without losing visibility, control, or trust.

### 3.1 Success metrics (v0.1, single-user dogfood)

| Metric                                       | Target |
|----------------------------------------------|--------|
| Daily active use                             | crbuddy launched ≥3 sessions/day, 5 days/week |
| "Where do I start?" → first action latency   | < 30s (down from ~5 min of tab switching) |
| Time saved per CL review pass                | ≥ 10 min/CL (pre-flight catches before human reviewer) |
| Mechanical CLs landed without manual drafting| ≥ 1/week (Fixer-drafted, user-confirmed) |
| Trust: % of agent outputs the user keeps as-is | ≥ 70% for Reviewer/Explorer, ≥ 50% for Fixer |

### 3.2 Non-goals (v0.1)

- Multi-user / team-shared workspace.
- Local Chromium build & test (deferred to v0.2+).
- Mobile or web-hosted product.
- Replacing CQ or actual code review by humans.
- Auto-merging anything to main.

---

## 4. Target user

- **Persona:** A working Chromium engineer (Google or external committer) with a local checkout, `depot_tools`, `.gitcookies`, and a daily Gerrit / Issue Tracker workflow.
- **Surface preference:** Lives in terminal + browser; comfortable with a CLI but appreciates a GUI for richer views.
- **Trust model:** Suspicious of AI by default. Will trust agents only after seeing them be useful and never destructive.
- **Constraints:** Cannot leak source / bug data to third parties; tool must be local-first.

Out of scope as primary users: non-Chromium devs, PMs, designers.

---

## 5. The four agents

Names and roles are user-facing. See `CHARTER.md` for full rules of engagement.

| Agent     | One-liner                                             | Trigger              | Default autonomy |
|-----------|-------------------------------------------------------|----------------------|------------------|
| Watcher   | Watches my CLs, bugs, components. Tells me what matters. | Always on / `crbuddy brief` | 🟢 Auto |
| Explorer  | Knows the codebase. Answers questions with sources.   | `ask` / @mention      | 🟢 Auto |
| Reviewer  | Reviews my diff (or any CL) before humans see it.     | `review`              | 🟢 Auto (analyze) · 🟡 Confirm (post) |
| Fixer     | Drafts CLs for mechanical / narrowly-scoped fixes.    | `fix` / handoff       | 🟡 Confirm always |

---

## 6. Core user journeys

### 6.1 First run (onboarding)

1. `npx crbuddy@latest` or `crbuddy ui` opens the GUI on `localhost`.
2. Welcome screen → **Sign in**.
3. User picks **Continue with Browser** → picks the browser they use for Google sign-in (Edge / Chrome / Firefox / Safari) → completes OAuth → returns automatically.
4. (Alternate path) User picks **Use local credentials** → crbuddy detects `.gitcookies` and `gcloud auth`, verifies, done.
5. Sidebar user chip lights up; greeting personalizes to "Hey {name}."

**Success:** time from `npx crbuddy` to first signed-in greeting ≤ 60 seconds.

### 6.2 Daily start

1. Open crbuddy.
2. Home greets by name. User clicks "What's on my plate today?" suggestion.
3. Watcher streams a summary: open CLs with status, assigned bugs with priority, anything urgent.
4. User clicks the most pressing item → continues into a focused session.

**Success:** within 90s of opening crbuddy, the user knows exactly what to do first.

### 6.3 Triaging a bug

1. User types "Investigate crbug/41499821 and propose a fix."
2. Orchestrator dispatches Watcher (fetch) → Explorer (locate + blame + similar bugs) → Reviewer (propose approach).
3. Each agent's output streams into the chat with sources cited.
4. Reviewer ends with an inline `[Hand to Fixer]` button (🟡 confirm).

**Success:** user goes from bug ID to a credible fix proposal in under 5 minutes.

### 6.4 Pre-flight CL review

1. After staging a diff, user runs `crbuddy review` (CLI) or clicks the suggestion (GUI).
2. Reviewer scans the local diff, returns findings grouped: 🔴 blockers / 🟡 should-fix / 🟢 nits, each with file:line.
3. User addresses blockers, re-runs, then uploads.

**Success:** at least 1 issue per CL caught before human review, in ≥ 50% of CLs.

### 6.5 Mechanical fix (Fixer end-to-end)

1. Watcher surfaces a flake from overnight: `BrowserTest.NavigationTimingFlaky`.
2. Orchestrator dispatches Fixer with context.
3. Fixer drafts the disable CL (add `DISABLED_` prefix, link bug, write description), runs Reviewer pre-flight, surfaces the diff with an inline `[Upload to Gerrit]` 🟡 button.
4. User clicks → `git cl upload` runs → CL number appears in chat and in My Work.

**Success:** Fixer ships at least one merged CL per week with zero manual drafting.

### 6.6 Ask anything

1. User types or `⌘K` + "trace NavigationRequest::OnResponseStarted".
2. Explorer reads codesearch + gitiles + local checkout, returns a call chain with file:line citations and related CLs/docs.

**Success:** answers in under 10s, with every claim sourced.

---

## 7. Surfaces

### 7.1 CLI

- `crbuddy init` — onboarding (mirrors GUI sign-in)
- `crbuddy ask "<q>"` — Explorer
- `crbuddy review [<cl>]` — Reviewer
- `crbuddy triage <bug>` — full team
- `crbuddy brief` — Watcher's morning summary
- `crbuddy watch` — long-running Watcher daemon
- `crbuddy work` — My Work table
- `crbuddy inbox` — pending approvals
- `crbuddy sessions` — list / resume
- `crbuddy ui` — open GUI

### 7.2 GUI (local web)

Mirrors `docs/prototype.html`:

- **Home (chat):** the main interaction surface.
- **My work:** all assigned bugs + CLs in one table.
- **Inbox:** all pending approvals.
- **Sessions:** every conversation, resumable.
- **Memory & Settings:** in v0.1, settings only; memory inspector is v0.2.

---

## 8. Authentication & data access

- Credentials are the user's own: `.gitcookies` + Google OAuth (loopback or device-code).
- crbuddy never asks for passwords. OAuth tokens encrypted in OS keyring.
- For the OAuth flow the user is offered a choice of browser (not just system default) — important when the developer's default browser is not the one signed into Google.
- "Local credentials" fallback for users who already have working `.gitcookies` + `gcloud`.
- No telemetry. No outbound calls except: configured cloud APIs + Anthropic API.

---

## 9. Trust & safety (user-visible promises)

- Fixer never uploads without explicit confirmation.
- Every CL drafted by Fixer carries a `crbuddy-generated` trailer so reviewers know.
- No git destructive ops (`reset --hard`, `push --force`) without `--yes`.
- Audit log of every tool call is local and queryable: `crbuddy audit`.
- `crbuddy logout` clears credentials and pauses agents.

---

## 10. Out-of-scope for v0.1 (deferred)

- Building / running Chromium locally.
- Bisecting regressions across builds.
- Trace / profile analysis.
- Slack / mobile push notifications.
- Multi-user shared workspace.
- IDE plugins.
- Dark mode (parity-with-light deferred unless trivial).
- Memory inspector UI (data is collected; UI lands v0.2).
- Self-evolution / weekly self-review reports.

---

## 11. Release plan

- **v0.1 (2 weeks):** four agents, GUI + CLI, OAuth + local creds, sessions, My Work, Inbox, basic Fixer pipeline limited to flake-disable and one mechanical refactor type. Dogfood-only.
- **v0.2 (next month):** memory layers (episodic / semantic / procedural), session resume in GUI, CQ-failure diagnosis, broader Fixer recipes.
- **v0.3:** self-evolution (skill library + weekly review), Slack/mobile notifications, dark mode.
- **v1.0:** public alpha for Chromium contributors at large; opt-in telemetry; plugin API.

---

## 12. Open product questions

- Should "Agent-handled" tasks in My Work auto-disappear from the user's view when resolved, or accumulate as a history?
- Inbox: max age before an item auto-expires?
- When OAuth is offered, do we always offer Local Creds as a sibling, or only on OAuth failure?
- Default Watcher poll interval? Faster is more responsive but eats API quota.
- For Reviewer: do we ever post directly to Gerrit, or always require a copy-paste-by-human step in v0.1?
