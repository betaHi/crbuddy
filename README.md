# crbuddy

> **A virtual Chromium team in your terminal.**

`crbuddy` is your AI teammate for Chromium development — not a single bot, but a small **virtual team** that lives in your terminal and works alongside you 24/7.

You stop being "one person hacking on Chromium" and start being a **tech lead** with a crew that never sleeps.

---

## The Team

| Role | Name | What they do |
|------|------|--------------|
| 👶 Junior Dev | **小 J** | Handles the grind — flake triage, mechanical refactors, doc fixes, feature-flag cleanups, simple null checks. Drafts CLs end-to-end. |
| 🧐 Senior Reviewer | **老 S** | First eyes on every CL. Style, lifetimes, threading, security, Mojo, OWNERS/DEPS/BUILD.gn. Predicts what human reviewers will ask. |
| 📚 Codebase Expert | **教授** | A living map of Chromium. Answers any code question, traces call chains, digs up history and design docs, does impact analysis. |
| 🚨 Oncall | **守夜人** | Watches your CLs, your bugs, your components 24/7. Sends a morning briefing. Pings you when something actually matters. |

They share tools, share memory, and collaborate — 守夜人 finds a flake, hands it to 小 J, who asks 教授 about the code, then has 老 S review the patch before it ever reaches Gerrit.

---

## Install

Cross-platform (macOS / Linux / Windows). No global install needed:

```bash
npx crbuddy@latest init
```

Or install globally:

```bash
npm install -g crbuddy
crbuddy init
```

Requirements:
- Node.js ≥ 18
- A local Chromium checkout (for 教授 / 老 S / 小 J)
- `depot_tools` on `PATH` (for 小 J's CL workflow)
- An Anthropic API key (`ANTHROPIC_API_KEY`)

---

## Quick start

```bash
# One-time setup: point crbuddy at your checkout and creds
crbuddy init

# Ask 教授 anything
crbuddy ask "trace the call chain from NavigationRequest::OnResponseStarted"

# Have 老 S review your local diff before you upload
crbuddy review

# Triage a bug
crbuddy triage crbug.com/123456

# Morning briefing from 守夜人
crbuddy brief

# Start the background oncall watcher
crbuddy watch
```

---

## Status

🚧 Early development — building the MVP in 2 weeks. See [ROADMAP.md](./ROADMAP.md).

**Resuming work?** Start at [CONTEXT.md](./CONTEXT.md) (30-second handoff)
then [STATE.md](./STATE.md) (what's done, what's next).

For the team's rules of engagement (autonomy levels, when each role acts, notification policy), see [CHARTER.md](./CHARTER.md).

---

## License

MIT
