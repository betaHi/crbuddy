# crbuddy — UI Spec

> Source of truth: `docs/prototype.html`. This document freezes the design
> tokens, components, and states extracted from it. Any UI change must be
> made first in the prototype, then synced here.

---

## 1. Principles

- **Conversation first.** The home screen is a chat input. Everything else is reachable from there.
- **Cool, calm palette.** White panels, cool gray text, never pure black on pure white.
- **Color is signal.** Only 4 status colors. Avoid decorative color.
- **Whitespace over density.** Scroll is fine; clutter is not.
- **Roles are visible.** Agent names are first-class — sidebar, message authors, status dots.
- **Action lives next to context.** Buttons embed inside the message that produced them. No separate "approvals page" to hunt through.

---

## 2. Design tokens

All values exactly as defined in `prototype.html`.

### 2.1 Color

```
--bg            #f4f6f8   cool white app background
--panel         #ffffff   cards, sidebar, modal
--panel-2       #eef1f4   hover / muted surfaces
--panel-3       #e6eaef   sunken (reserved)
--border        #e4e8ec
--border-strong #cfd4da

--text          #404750   primary text
--text-dim      #7a838d   secondary text
--text-mute     #a8b0b8   tertiary / meta

--accent        #5b75d6   brand · links · primary action
--accent-soft   rgba(91,117,214,.10)

--red           #b54a4a   blocker · P1
--yellow        #b07a1f   should-fix · waiting on user
--green         #4f8a5e   ok · done · presence
--cyan          #4a7f95   in-progress · agent working
```

Status semantics:

| Color  | Meaning |
|--------|---------|
| red    | Blocker / P1 / failure — needs attention now |
| yellow | Should fix / waiting on user / P2 |
| green  | Done / approved / presence-online |
| cyan   | In progress / live / agent working |
| dim    | Idle / quiet / informational |

### 2.2 Typography

- **Sans:** Inter (400, 500, 600). Fallback: `-apple-system`, `system-ui`.
- **Mono:** JetBrains Mono (400, 500). Fallback: `ui-monospace`, `SFMono-Regular`, `Menlo`.

| Use                 | Size | Weight |
|---------------------|------|--------|
| Page title          | 22px | 600    |
| Greeting (home)     | 28px | 600    |
| Section heading     | 11px / 12px uppercase, letter-spacing .08–.10em | 500 |
| Body                | 14px | 400    |
| Card title          | 13.5px | 500  |
| Card sub / desc     | 12–12.5px | 400 |
| Meta / mute         | 11–11.5px | 400 |
| Mono (refs, code, paths) | 11.5–12.5px | 400/500 |

Line height: 1.55 default, 1.65 in long-form messages.

### 2.3 Radius, spacing, elevation

- Radius: `12px` (cards, modal), `8px` (buttons, small surfaces), `4px` (inline tags / code).
- Spacing scale: 4 / 8 / 10 / 14 / 18 / 22 / 28 / 32 px.
- Shadows: only on floating elements (modal, composer). Use soft cool shadows: `rgba(64,71,80, .06–.18)`.

### 2.4 Motion

- Hover transitions: `120ms` for color / background / border.
- Active press: `transform: translateY(1px)`, `80ms`.
- Spinner: `0.8s` linear infinite.
- Pulse (live indicators): `1.4s` ease-in-out infinite.
- Modal entrance: `fadein 150ms`.

### 2.5 Iconography

ASCII / Unicode glyphs only in v0.1 — no icon font, no SVG sprites.

| Glyph | Meaning |
|-------|---------|
| ◇ ◆   | Group / section / orchestrator |
| ●     | Active state / status dot |
| ○     | Inactive / outline state |
| ⊕     | Action / triage |
| ◐     | Review / partial |
| ⌗     | Sessions / record |
| ⊙     | Memory / settings |
| ↗     | External / open browser |
| ⟶     | Tool call indicator |
| ✓     | Done / success |
| ⌘ K   | Keyboard hint |

---

## 3. Layout

### 3.1 Frame

```
┌────────────┬──────────────────────────────────────┐
│  Sidebar   │  Topbar                              │
│  232 px    ├──────────────────────────────────────┤
│            │                                      │
│            │  View                                │
│            │  (Home / Work / Inbox / Sessions)    │
│            │                                      │
└────────────┴──────────────────────────────────────┘
```

- Sidebar: fixed `232px`, sticky full-height, `--panel` bg, right border.
- Topbar: `52px`, sticky top, `--bg` translucent w/ blur.
- Main: `flex: 1`, scrollable.

### 3.2 Home view (3-column)

```
┌──────────┬───────────────────────────┬────────────┐
│ Sidebar  │ Chat (flex 1)             │ Activity   │
│          │  ┌──── scroll area ────┐  │  320 px    │
│          │  │                     │  │            │
│          │  │  empty / messages   │  │  Now       │
│          │  │                     │  │  Inbox     │
│          │  └─────────────────────┘  │  Sessions  │
│          │  ┌──── composer ──────┐   │            │
│          │  │  textarea + chips  │   │            │
│          │  └────────────────────┘   │            │
└──────────┴───────────────────────────┴────────────┘
```

Activity panel collapses below `1100px` width.

### 3.3 Single-column views (Work / Inbox / Sessions)

Constrained content column at `max-width: 1000px`, padded `24px 32px 60px`.

---

## 4. Components

### 4.1 Sidebar

- **Brand row** — gradient dot + product name + tagline.
- **Nav group "Today"** — Home / My work (count) / Inbox (count) / Sessions (count).
- **Nav group "Agents"** — one row per agent with status dot (idle / working / wait) + role label.
- **Nav group "Workspace"** — Memory / Settings.
- **Footer: user chip** — avatar + name + state + auth method, clickable to open sign-in.
- **Footer: version line** — `v0.1.0-alpha · src/ @ main`.

States:

| Element | Default | Hover | Active |
|---------|---------|-------|--------|
| Nav item | text-dim | bg `--panel-2`, text default | bg `--accent-soft`, text accent, font 500 |
| Agent row | text-dim | bg `--panel-2`, text default | — |
| Status dot | `--text-mute` 7px | — | `idle` gray, `working` cyan pulsing, `wait` yellow |

### 4.2 Topbar

- Breadcrumb: `<View name>` in bold.
- Right side: pill showing checkout path (`~/chromium/src`), `⌘ K` kbd hint.

### 4.3 User chip (sidebar footer)

| State | Avatar | Name | State line |
|-------|--------|------|-----------|
| Signed-out | dashed empty circle `+` | "Not signed in" | "click to sign in" (mute) |
| Signed-in  | initials, gradient bg, green presence dot | First name | `email · Google` or `email · local` (green) |

### 4.4 Empty state — signed-out (Home)

- Greeting: **"Welcome to crbuddy."** (28px / 600)
- Sub: **"Your Chromium team is ready — let's sign you in first."**
- Primary CTA: **Sign in** (large pill, accent fill, soft shadow)
- Fineprint: mono refs to `.gitcookies` + `gcloud`, mute color.

### 4.5 Empty state — signed-in (Home)

- Greeting: **"Hey {firstName}. What are we doing?"**
- Sub: **"Tell me in plain words. I'll route it to the right agent."**
- 2×2 grid of **suggestion cards** (max-width 580px):
  - Review my diff — Reviewer scans local changes
  - What's on my plate today? — Watcher summarizes CLs + bugs
  - Trace a function — Explorer follows the call chain
  - Investigate a bug — Team triages end-to-end
- Card: padding `14px 16px`, border `--border`, hover → border `--border-strong`.

### 4.6 Chat — message

```
[avatar] [name] [time]
        body...
        ⟶ tool_call
        body...
        [ inline action buttons ]
```

- Avatar: 22px rounded square, role-tinted background.
  - user: dark slate bg, white text, initial "Y"
  - orch: gradient bg (accent → green), white "◆"
  - watch: yellow tint, "W"
  - expl: cyan tint, "E"
  - rev: accent tint, "R"
  - fix: green tint, "F"
- Body: left-indent `30px` to align under name. Inline `code` in mono with accent.
- Tool call chip: panel-2 bg, mono, prefixed `⟶`, bold tool name.
- Inline actions: 8px gap row, primary button leftmost.

### 4.7 Composer

- Card surface, `--border-strong`, soft shadow.
- Textarea auto-grows up to `160px`.
- Foot row: `@ mention an agent` chip · `/ commands` chip · spacer · `↵ send` · `⇧↵ newline`.
- Focus state: border → `--accent`.

### 4.8 Activity panel (right column)

Three sections, each separated by hairline border.

- **Now** — single card per working agent, with status dot, name, current activity, mono detail line.
- **Inbox** — small cards with colored dot (red / yellow / accent / default), title, sub. Clickable.
- **Recent sessions** — same card pattern, title + meta.

### 4.9 My work view

- Title `My work` · sub `things assigned to you · across bugs and CLs`.
- Tab row: `All / Bugs / CLs / Agent-handled` with mono count badge.
- Row layout: grid `90px 70px 1fr 110px 80px`
  - ref (mono accent) · priority chip · title · who (agent state) · age (mono right)
- Priority chips:
  - `P1` red tint, `P2` yellow tint, `P3` neutral, `cl` yellow tint.
- Row hover: border → `--border-strong`.

### 4.10 Inbox view

Single list, each row:

- Status dot (color matches kind) · kind label (mono: `approve` / `confirm` / `review`) · title · who/time · chevron.

### 4.11 Sessions view

- Status badge (`live` cyan / `done` green) · title · agents · last activity · chevron.

### 4.12 Modal (sign-in)

- Overlay: `rgba(64,71,80,.28)` + 4px blur. Click outside closes.
- Card: 440px, padding `22 24`, radius 14, soft shadow.
- Multi-step (1 → 2 → 3 or 1 → 4) with each step swapping body, header & buttons.

#### Step 1: choose method
- Title `Sign in to crbuddy` · sub line.
- Two cards stacked: **Continue with Browser** (primary, accent border + soft bg), **Use local credentials** (plain).
- Foot: `Cancel` quiet link.

#### Step 2: choose browser
- Title `Open in which browser?` · sub explaining why it matters.
- Browser list in panel-2 surface, rows with mini icon + name. Order: **Edge / Chrome / Firefox / Safari**. No tags.
- "or copy the link" divider → mono URL bubble + Copy button (turns green `Copied ✓` for 1.8s).
- Foot: `← back`.

#### Step 3: waiting for browser
- Title `Waiting for browser…` · sub `Finish sign-in in {browser}. We'll pick it up automatically.`
- Centered dashed box with spinner + `Listening on localhost:8976` + sub `Browser tab will auto-close when done`.
- Foot: `Open browser again` quiet, `Cancel` quiet.

#### Step 4: local creds (fallback)
- Title `Detecting local credentials`.
- Email input.
- 4-row check list (`.gitcookies`, `gcloud`, Gerrit ping, Issue Tracker ping), each row: icon (dot → spinner → ✓), name, mono detail.
- Foot: `← back`, primary `Continue` → after checks `Get started`.

### 4.13 Buttons

| Variant   | Use               | Style |
|-----------|-------------------|-------|
| Primary   | Main action       | accent bg, white text, font 500 |
| Default   | Secondary action  | panel bg, border-strong, text default |
| Link-quiet| Cancel / back     | transparent, text-dim, hover text default |

All buttons can show a trailing `<span class="kbd">` for keyboard hint.

### 4.14 Keyboard

| Key      | Action |
|----------|--------|
| ⌘ / Ctrl K | Focus composer |
| ↵         | Send message / submit primary action |
| ⇧ ↵       | Newline in composer |
| Esc       | Close modal / cancel current run |

---

## 5. Screen states & transitions

### 5.1 First-run

1. Launch GUI → Home in signed-out empty state.
2. Click **Sign in** → Modal step 1.
3. Choose **Continue with Browser** → step 2 → choose browser → step 3 waiting.
4. (Real impl) browser callback succeeds → modal closes → home enters signed-in empty state, greeting updates, user chip lights up.
5. Click a suggestion card → composer fills, message stream begins.

### 5.2 Agent run

1. User sends message; orchestrator message appears immediately with routing summary.
2. Each agent appears in order as a new message. Avatars show role tint.
3. Tool calls render as inline chips streamed before the agent's text result.
4. When an agent reaches a 🟡 confirm gate, inline action buttons appear in its message; an entry is also added to Inbox in the right panel.
5. Activity panel "Now" updates in real-time with the currently working agent.

### 5.3 Inbox interaction

- Click an inbox card → opens a detail drawer (v0.2) or scrolls chat to the relevant message (v0.1).
- Resolution (approve / discuss / dismiss) updates the inbox and posts back into the chat.

---

## 6. Accessibility

- Color contrast: body text ≥ 7:1, secondary text ≥ 4.5:1 against `--bg`.
- All interactive elements have a hover and a focus-visible style (`0 0 0 3px var(--accent-soft)`).
- Keyboard reachable: every action in a modal can be reached with Tab.
- Screen reader: each agent message announces "{Agent} {time}: {body}".

---

## 7. Responsive

| Width range  | Behavior |
|--------------|----------|
| ≥ 1100px     | Full 3-column home; sidebar + chat + activity panel. |
| 820–1099px   | Sidebar + chat only; activity panel collapses. |
| < 820px      | Sidebar collapses to a top hamburger (v0.2). Single-column. |

Composer always pinned to bottom of the chat scroll area.

---

## 8. Component → file mapping (target)

| Component          | File |
|--------------------|------|
| Tokens / globals   | `src/gui/web/styles/tokens.css` |
| Sidebar            | `src/gui/web/components/Sidebar.ts` |
| Topbar             | `src/gui/web/components/Topbar.ts` |
| Chat list + msg    | `src/gui/web/components/Chat.ts` |
| Composer           | `src/gui/web/components/Composer.ts` |
| Activity panel     | `src/gui/web/components/Activity.ts` |
| Work / Inbox / Sessions tables | `src/gui/web/components/Tables.ts` |
| Sign-in modal      | `src/gui/web/components/SigninModal.ts` |
| WebSocket client   | `src/gui/web/ws.ts` |
| App shell          | `src/gui/web/app.ts` |

---

## 9. Open UI questions (to resolve before v0.1 cut)

- Inbox detail: drawer vs. dedicated view?
- Dark mode parity in v0.1 or defer?
- Session resume entry point — sidebar list, or in-chat "load earlier"?
- Agent status drill-down — clicking "Explorer · working" in sidebar should show its current tool calls (v0.2 candidate).
