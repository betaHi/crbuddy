# crbuddy — 2-Week Roadmap to MVP

**Goal:** in 14 days, ship a usable `npx crbuddy` that delivers real daily value across all four roles, even if some are shallow. Quality bar per role: "I actually used it this week and it helped."

**Stack:** Node.js (≥18) + TypeScript + Claude Agent SDK. Cross-platform (macOS / Linux / Windows). Distributed via npm / `npx`.

---

## Week 1 — Foundations + 守夜人 + 教授

The two read-only roles. No editing, no uploading. Highest value-per-line-of-code.

### Day 1 — Scaffold
- `package.json`, TypeScript config, `bin/crbuddy` entry
- `crbuddy init` writes `~/.crbuddy/config.json` (API key, checkout path, Gerrit/IssueTracker creds, email)
- Logging + error handling baseline
- CI: lint + typecheck on push

### Day 2 — Tool layer (read-only)
- `gerrit` client: list my CLs, get CL details, list comments, CQ status
- `issuetracker` client: list my bugs, get bug details, get comments
- `codesearch` client: search by symbol / regex / file
- `gitiles` client: read file at ref, blame, log
- `localgit` client: log / blame / grep on local checkout

### Day 3 — Agent SDK skeleton
- Wire Claude Agent SDK with the tools above
- Define four sub-agents (小 J / 老 S / 教授 / 守夜人) — stubs return "not implemented yet"
- Orchestrator dispatches `crbuddy <role-verb>` to the right sub-agent

### Day 4 — 教授 v1
- `crbuddy ask "<question>"` — Q&A over the codebase
- Tool use: codesearch + gitiles + localgit
- Output convention: always cite paths/lines/CLs
- Manual eval: 10 real questions from your recent work

### Day 5 — 守夜人 v1 (briefing)
- `crbuddy brief` — generates morning briefing:
  - My open CLs (status, blockers, fresh comments)
  - My open bugs (P1 first, then by recency)
  - Subscribed components: new P1/Security
- Markdown output to terminal + optional file

### Day 6 — 守夜人 v1 (watch)
- `crbuddy watch` — long-running process
- Polls Gerrit/IssueTracker every N minutes
- Notifies via terminal-notifier / `node-notifier` per §5 of CHARTER
- Cross-platform notification adapter

### Day 7 — Polish + dogfood
- Use it for one full work day
- Fix the top 3 papercuts
- Tag `v0.1.0-alpha`, publish to npm

**End of Week 1 deliverable:** `npx crbuddy@alpha` gives you a working 教授 + 守夜人.

---

## Week 2 — 老 S + 小 J + autonomous loop

The two write-capable roles. Always 🟡 Confirm before anything touches Gerrit.

### Day 8 — 老 S v1 (local pre-review)
- `crbuddy review` — runs against `git diff` or a specified CL
- Checks: style, OWNERS coverage, missing tests, lifetime/threading red flags, BUILD.gn/DEPS consistency
- Output classified into 🔴 blocker / 🟡 should-fix / 🟢 nit

### Day 9 — 老 S v2 (review someone else's CL)
- `crbuddy review <gerrit-url>` — pull CL, produce a review draft
- Output is local markdown — **never auto-posts**

### Day 10 — 小 J v1 (flake target)
- Pick one narrow workflow: **disable a flaky test**
- Input: a flake bug or test name
- Steps: locate test → add `DISABLED_` prefix or expectation entry → write CL description with bug link → run 老 S → 🟡 confirm → `git cl upload`
- Must call 教授 for context as needed

### Day 11 — 小 J v2 (mechanical refactor)
- Second workflow: simple mechanical rewrite (e.g. one deprecated API → new API across N files)
- Same pipeline: draft → 老 S → confirm → upload

### Day 12 — Orchestrator + memory
- Shared long-term memory store (SQLite under `~/.crbuddy/`)
- 守夜人 can dispatch a detected flake directly to 小 J → drafts CL → notifies you for confirm
- Audit log of every action

### Day 13 — Cross-platform hardening
- Test on macOS / Linux / Windows
- Fix path / shell / notification quirks
- Document install + first-run on each OS

### Day 14 — Release
- README polish, screencast / asciinema demo
- Publish `crbuddy@0.1.0` to npm
- Open issues for v0.2 roadmap (CQ-failure diagnosis, trace analysis, performance regression hunting, etc.)

**End of Week 2 deliverable:** `npx crbuddy@latest` ships all four roles, end-to-end flake-disable loop works, daily dogfoodable.

---

## Out of scope for v0.1

These are deliberately deferred:
- Bisecting regressions
- Trace / profile analysis
- Performance regression hunting
- Build-machine pool for parallel CL drafting
- Slack / mobile push notifications
- Web dashboard

---

## v0.2+ — Advanced capabilities

Once v0.1 is dogfooded daily, these are the next tier. They're what turns
crbuddy from a "useful tool" into an actual teammate that gets smarter the
more you use it.

### 🧵 Session management
Long-running work isn't one shot — it spans hours, days, multiple commands.
- `crbuddy sessions`         list active and recent sessions
- `crbuddy resume <id>`      pick up where a session left off
- `crbuddy fork <id>`        branch a session to explore an alternative
- `crbuddy session show`     full transcript + tool calls + artifacts
- Each session has: a topic (bug / CL / question), a working context, a
  trimmed message history, and links to any CLs / files it touched
- Auto-checkpoint on every tool call; survives crashes and restarts

### 🧠 Memory (three layers)
Inspired by how a real teammate accumulates knowledge:

1. **Episodic** — "what happened"
   Every session is recorded. Searchable. The bot can recall
   "last time you hit this kind of crash, you ended up fixing it by …"

2. **Semantic** — "what's true about this codebase"
   Facts the team learns: module ownership, who's the real expert on X,
   which directories are landmines, the actual (vs documented) build
   incantation that works on your machine. Stored as a structured store
   + vector index.

3. **Procedural** — "how we do things here"
   Your style preferences, your CL description format, your reviewer
   pet peeves, the shortcuts you actually use. Inferred from your edits
   and confirmations over time.

All three layers live in `~/.crbuddy/memory/` (SQLite + a small vector
store). Fully local, exportable, inspectable, deletable.

### 🌱 Self-evolution
The team should get measurably better week over week.
- **Outcome tracking**: did 老 s's blocker actually block? did 小 j's CL
  pass CQ first try? did reviewers raise things 老 s missed?
- **Auto-refinement of prompts**: each role has a "lessons learned" file
  appended to its system prompt, updated from outcomes. Versioned.
- **Skill library**: when 小 j successfully completes a new kind of task,
  the recipe is distilled and saved as a reusable skill (e.g.
  "disable-flaky-browsertest", "rename-mojo-method"). Future runs match
  against the library before going to the LLM cold.
- **Weekly self-review**: every Sunday, the team produces a short report —
  what it did, where it failed, what it learned, what prompt/skill changes
  it proposes. You approve or reject.

### 🔌 Other v0.2+ candidates
- CQ-failure diagnosis (parse LUCI logs, classify real-fail vs flake)
- Trace / profile analysis
- Performance regression hunting
- Slack + mobile push (守夜人 reaches you outside the terminal)
- Multi-checkout pool (小 j drafts N CLs in parallel)
- Bisection
- Plugin API so others can add roles / tools

---

## Daily ritual

Each day:
1. Morning: write down what you'll ship today (1 line in this file's "Log" section, if you want)
2. Build it
3. Use it on real Chromium work
4. End-of-day: note 1 papercut to fix tomorrow

The bot has to survive contact with your real workflow every single day. If a day's deliverable doesn't get used, it doesn't count.
