// HTML templates for the workspace shell and views.
// All dynamic data is passed in; nothing here reads from the DOM.
//
// IA: activity rail (domain switch) + contextual panel (per-domain nav) +
// main area (one .screen per domain) + optional inspector. Real screens
// (chat/work/sessions/tools) keep their original ids/classes so main.ts's
// chat, picker, and refresh logic works unchanged; new domains (flow/auto/
// set) are observability shells with placeholder content for now.

import { escapeHtml } from './dom.js';

// ─── shell ──────────────────────────────────────────────────────

export const shellTemplate = (): string => `
  ${railTemplate()}
  ${chatCtxTemplate()}
  ${sessionsCtxTemplate()}
  ${flowCtxTemplate()}
  ${libCtxTemplate()}
  ${autoCtxTemplate()}
  ${setCtxTemplate()}
  <main class="main">
    ${chatScreenTemplate()}
    ${sessionsScreenTemplate()}
    ${flowScreenTemplate()}
    ${libScreenTemplate()}
    ${autoScreenTemplate()}
    ${setScreenTemplate()}
  </main>
  ${cmdkTemplate()}
`;

// ─── activity rail ──────────────────────────────────────────────

const railTemplate = (): string => `
  <nav class="rail">
    <div class="logo" title="crbuddy">
      <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
        <defs><radialGradient id="cg" cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stop-color="#8fa6ff"/><stop offset="0.55" stop-color="#6d7cf0"/><stop offset="1" stop-color="#4fbf8b"/>
        </radialGradient></defs>
        <circle cx="16" cy="16" r="13" fill="url(#cg)"/>
        <ellipse cx="12" cy="11" rx="4.5" ry="3" fill="#fff" opacity="0.35"/>
      </svg>
    </div>

    <button class="rail-btn active" data-dom="chat" title="Chat">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8.38 8.38 0 0 1-8.9 8.4 9 9 0 0 1-4.1-.9L3 21l1.9-5a8.5 8.5 0 0 1-.9-3.9 8.38 8.38 0 0 1 8.4-8.9 8.5 8.5 0 0 1 8.5 8.3z" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span class="rail-tip">Chat</span>
    </button>
    <button class="rail-btn" data-dom="sessions" title="Sessions">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M4 12h16M4 18h10" stroke-linecap="round"/></svg>
      <span class="rail-tip">Sessions</span>
    </button>
    <button class="rail-btn" data-dom="flow" title="Workflows">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="6" height="5" rx="1.5"/><rect x="15" y="4" width="6" height="5" rx="1.5"/><rect x="9" y="15" width="6" height="5" rx="1.5"/><path d="M6 9v3a2 2 0 0 0 2 2h0m10-5v3a2 2 0 0 1-2 2h0" stroke-linecap="round"/></svg>
      <span class="rail-tip">Workflows</span>
    </button>
    <button class="rail-btn" data-dom="lib" title="Library">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
      <span class="rail-tip">Library · Tools / Agents / Skills</span>
    </button>
    <button class="rail-btn" data-dom="auto" title="Automation">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10l2 2M19 5l-2 2M7 17l-2 2" stroke-linecap="round"/></svg>
      <span class="rail-tip">Automation · Schedules</span>
    </button>

    <div class="rail-spacer"></div>

    <button class="rail-btn" id="railSearch" title="Search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>
      <span class="rail-tip">Search ⌘K</span>
    </button>
    <button class="rail-btn" data-dom="set" title="Settings">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 8 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 14a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 8a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 3.6 1.65 1.65 0 0 0 10 2.09V2a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.4 9a1.65 1.65 0 0 0 1.51 1H22a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span class="rail-tip">Settings</span>
    </button>
    <button class="rail-btn rail-avatar-btn" id="profileBtn" title="Account">
      <span class="avatar">Z</span>
      <div class="pop" id="profilePop">
        <div class="pop-user"><span class="avatar">Z</span><div><div class="pu-name">You</div><div class="pu-mail" id="popMail">local workspace</div></div></div>
        <div class="pop-item" data-dom="set"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" stroke-linecap="round"/></svg> Profile</div>
        <div class="pop-item" data-dom="set"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3" stroke-linecap="round"/></svg> Settings</div>
      </div>
    </button>
  </nav>
`;

// ─── contextual panels (one per domain) ─────────────────────────

const searchBox = (ph: string, cls = ''): string => `
  <div class="ctx-search">
    <svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>
    <input class="${cls}" placeholder="${ph}">
  </div>`;

// Chat ctx — Project → session tree (rows filled by main.ts; static placeholder here)
const chatCtxTemplate = (): string => `
  <aside class="ctx" data-ctx="chat">
    <div class="ctx-head"><span class="ctx-title">Chat</span></div>
    <button id="newChatBtn" class="primary-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> New chat</button>
    ${searchBox('Search sessions…', 'sess-search')}
    <div class="ctx-scroll proj-tree">
      <div class="proj-loading work-meta" style="padding:12px 10px">loading projects…</div>
    </div>
    <button id="newProjectBtn" class="ctx-newproj"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> New project</button>
  </aside>
`;

// Sessions ctx — quick filters
const sessionsCtxTemplate = (): string => `
  <aside class="ctx hidden" data-ctx="sessions">
    <div class="ctx-head"><span class="ctx-title">Sessions</span></div>
    ${searchBox('Search all sessions…', 'all-sess-search')}
    <div class="ctx-scroll">
      <div class="ctx-item active"><span class="ci-dot">≡</span><div class="ci-body"><div class="ci-title">All conversations</div><div class="ci-sub all-sess-count"></div></div></div>
    </div>
  </aside>
`;

// Workflows ctx — placeholder list
const flowCtxTemplate = (): string => `
  <aside class="ctx hidden" data-ctx="flow">
    <div class="ctx-head"><span class="ctx-title">Workflows</span></div>
    <button class="primary-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> New workflow</button>
    ${searchBox('Search workflows…')}
    <div class="ctx-scroll">
      <div class="ctx-group-label">Running</div>
      <div class="ctx-item active"><span class="mini-dot run" style="margin:0 2px"></span><div class="ci-body"><div class="ci-title">CL review + autofix</div><div class="ci-sub">5 nodes · 2 running</div></div></div>
      <div class="ctx-group-label">Saved</div>
      <div class="ctx-item"><span class="ci-dot">▦</span><div class="ci-body"><div class="ci-title">Triage incoming bug</div><div class="ci-sub">4 nodes</div></div></div>
      <div class="ctx-item"><span class="ci-dot">▦</span><div class="ci-body"><div class="ci-title">Weekly dep audit</div><div class="ci-sub">6 nodes</div></div></div>
      <div class="ctx-group-label">Recent runs</div>
      <div class="ctx-item"><span class="mini-dot done" style="margin:0 2px"></span><div class="ci-body"><div class="ci-title">CL review + autofix</div><div class="ci-sub">done · 2h ago</div></div></div>
    </div>
  </aside>
`;

// Library ctx — Tools / Agents / Skills sub-tabs + Memory
const libCtxTemplate = (): string => `
  <aside class="ctx hidden" data-ctx="lib">
    <div class="ctx-head"><span class="ctx-title">Library</span></div>
    ${searchBox('Search library…')}
    <div class="ctx-scroll">
      <div class="ctx-item lib-tab active" data-lib="tools"><span class="ci-dot t">⚒</span><div class="ci-body"><div class="ci-title">Tools</div></div><span class="ci-sub lib-count-tools"></span></div>
      <div class="ctx-item lib-tab" data-lib="agents"><span class="ci-dot a">◆</span><div class="ci-body"><div class="ci-title">Agents</div></div><span class="ci-sub">soon</span></div>
      <div class="ctx-item lib-tab" data-lib="skills"><span class="ci-dot s">✦</span><div class="ci-body"><div class="ci-title">Skills</div></div><span class="ci-sub">soon</span></div>
      <div class="ctx-group-label">Memory</div>
      <div class="ctx-item lib-tab" data-lib="memory"><span class="ci-dot">⊙</span><div class="ci-body"><div class="ci-title">Saved memory</div><div class="ci-sub">facts crbuddy remembers</div></div></div>
    </div>
  </aside>
`;

// Automation ctx
const autoCtxTemplate = (): string => `
  <aside class="ctx hidden" data-ctx="auto">
    <div class="ctx-head"><span class="ctx-title">Automation</span></div>
    <button class="primary-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> New schedule</button>
    <div class="ctx-scroll">
      <div class="ctx-item active"><span class="ci-dot">⏱</span><div class="ci-body"><div class="ci-title">Scheduled tasks</div><div class="ci-sub">3 active</div></div></div>
      <div class="ctx-item"><span class="ci-dot">⚡</span><div class="ci-body"><div class="ci-title">Triggers</div><div class="ci-sub">event-driven</div></div></div>
      <div class="ctx-item"><span class="ci-dot">▤</span><div class="ci-body"><div class="ci-title">Run history</div><div class="ci-sub">past runs</div></div></div>
    </div>
  </aside>
`;

// Settings ctx
const setCtxTemplate = (): string => `
  <aside class="ctx hidden" data-ctx="set">
    <div class="ctx-head"><span class="ctx-title">Settings</span></div>
    <div class="ctx-scroll">
      <div class="ctx-item active"><span class="ci-dot">◔</span><div class="ci-body"><div class="ci-title">Account</div></div></div>
      <div class="ctx-item"><span class="ci-dot">▥</span><div class="ci-body"><div class="ci-title">Models &amp; bridge</div></div></div>
      <div class="ctx-item"><span class="ci-dot">⛉</span><div class="ci-body"><div class="ci-title">Privacy &amp; data</div></div></div>
      <div class="ctx-item"><span class="ci-dot">ⓘ</span><div class="ci-body"><div class="ci-title">About</div></div></div>
    </div>
  </aside>
`;

// ─── main screens (one per domain) ──────────────────────────────

// CHAT screen — keeps every id main.ts binds (#emptyState #msgList #composerInput #modelChip #sendBtn)
const chatScreenTemplate = (): string => `
  <section class="screen show" data-screen="chat">
    <div class="chat-wrap">
      <div class="chat-scroll">
        <div class="chat-empty" id="emptyState">
          <div class="chat-greet">Welcome to crbuddy.</div>
        </div>
        <div class="msg-list" id="msgList" style="display:none"></div>
      </div>
      <div class="composer-wrap">
        <div class="composer">
          <textarea id="composerInput" rows="1" placeholder="Message crbuddy…  (⌘K to search)"></textarea>
          <div class="composer-bar">
            <div class="composer-bar-left"></div>
            <div class="composer-bar-right">
              <div class="model-chip" id="modelChip">
                <button class="chip-btn" id="modelBtn" type="button">
                  <span id="chipLabel">model</span>
                  <span class="picker-caret">▾</span>
                </button>
                <div class="chip-menu" id="modelMenu" hidden></div>
              </div>
              <button id="sendBtn" class="send-btn" disabled aria-label="Send">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M12 20 L12 5 M6 11 L12 5 L18 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
`;

// WORK screen lives inside the chat domain's project context (Stage 3). Kept here
// (hidden) so its container + ids survive for renderWorkRows/renderBugRows reuse.
const workScreenScaffold = (): string => `
  <div class="view" data-view="work" hidden>
    <div class="work-wrap">
      <div class="work-emailbar">
        <input id="workEmail" class="work-email-input" type="email" autocomplete="email" placeholder="you@chromium.org — your Gerrit email" />
        <button id="workReload" class="work-reload-btn">Reload</button>
      </div>
      <div class="work-meta">enter your email and hit Reload</div>
      <div class="tabs"><div class="tab active" data-tab="cls">CLs</div><div class="tab" data-tab="bugs">Bugs</div></div>
      <div class="work-pane" data-pane="cls"></div>
      <div class="work-pane" data-pane="bugs" style="display:none"><div class="bugs-meta">loading…</div></div>
    </div>
  </div>
`;

// SESSIONS screen — flat list of all conversations (click -> chat)
const sessionsScreenTemplate = (): string => `
  <section class="screen" data-screen="sessions">
    <div class="grid-wrap">
      <div class="grid-head"><div><h2>Sessions</h2><p>Every conversation · click to resume in chat</p></div></div>
      <div class="work-meta sessions-meta">loading…</div>
      <div class="sessions-list"></div>
    </div>
  </section>
`;

// FLOW screen — DAG canvas + inspector (placeholder run; Stage 4)
const flowScreenTemplate = (): string => `
  <section class="screen" data-screen="flow">
    <div class="topbar">
      <span class="tb-title">CL review + autofix</span>
      <span class="badge run" style="margin-left:4px"><span class="st-dot" style="background:var(--cyan)"></span> Running</span>
      <span class="preview-tag">preview · orchestration engine WIP</span>
      <span class="tb-spacer"></span>
      <div class="seg"><button class="on">Graph</button><button>Timeline</button></div>
    </div>
    <div class="flow-wrap">
      <div class="canvas"><div class="canvas-inner">
        <svg class="edges">
          <path class="edge" d="M192 110 C 250 110, 250 70, 308 70"/>
          <path class="edge" d="M192 110 C 250 110, 250 200, 308 200"/>
          <path class="edge active" d="M500 70 C 558 70, 558 135, 616 135"/>
          <path class="edge active" d="M500 200 C 558 200, 558 135, 616 135"/>
          <path class="edge" d="M800 135 C 858 135, 858 135, 916 135"/>
        </svg>
        <div class="node done" style="left:8px; top:78px" data-node="planner"><div class="node-top"></div><div class="node-body"><div class="node-row1"><div class="node-ic">◇</div><div><div class="node-name">Planner</div><div class="node-role">decompose task</div></div></div><div class="node-status"><span class="st-dot"></span> Done · 0.8s</div></div></div>
        <div class="node run sel" style="left:308px; top:38px" data-node="reviewer"><div class="node-top"></div><div class="node-body"><div class="node-row1"><div class="node-ic">◆</div><div><div class="node-name">Reviewer</div><div class="node-role">read diff · find issues</div></div></div><div class="node-status"><span class="st-dot"></span> Reading task_runner.cc…</div><div class="node-progress"><i style="width:62%"></i></div></div></div>
        <div class="node run" style="left:308px; top:168px" data-node="linter"><div class="node-top"></div><div class="node-body"><div class="node-row1"><div class="node-ic">◆</div><div><div class="node-name">Linter</div><div class="node-role">run cpplint</div></div></div><div class="node-status"><span class="st-dot"></span> 4 / 6 files checked…</div><div class="node-progress"><i style="width:67%"></i></div></div></div>
        <div class="node wait" style="left:616px; top:103px" data-node="fixer"><div class="node-top"></div><div class="node-body"><div class="node-row1"><div class="node-ic">◆</div><div><div class="node-name">Fixer</div><div class="node-role">apply fixes</div></div></div><div class="node-status"><span class="st-dot"></span> Waiting on Reviewer + Linter</div></div></div>
        <div class="node wait" style="left:916px; top:103px" data-node="sum"><div class="node-top"></div><div class="node-body"><div class="node-row1"><div class="node-ic">◇</div><div><div class="node-name">Summarizer</div><div class="node-role">write report</div></div></div><div class="node-status"><span class="st-dot"></span> Waiting</div></div></div>
      </div></div>
      <aside class="inspector">
        <div class="insp-head"><div class="insp-ic" id="ispIc">◆</div><div><div class="insp-name" id="ispName">Reviewer</div><div class="insp-sub" id="ispRole">read diff · find issues</div></div></div>
        <div class="insp-scroll">
          <div class="insp-section"><div class="insp-label">Status</div><span class="badge run" id="ispBadge"><span class="st-dot" style="background:var(--cyan)"></span> Running</span></div>
          <div class="insp-section"><div class="insp-label">Details</div>
            <div class="kv"><span class="k">Agent</span><span class="v">Reviewer</span></div>
            <div class="kv"><span class="k">Model</span><span class="v">Opus 4.7</span></div>
            <div class="kv"><span class="k">Elapsed</span><span class="v mono">38s</span></div>
            <div class="kv"><span class="k">Tokens</span><span class="v mono">12.4k</span></div>
          </div>
          <div class="insp-section"><div class="insp-label">Live log</div>
            <div class="log"><span class="t">10:02:14</span> <span class="c">▸</span> started, reading 6 files<br><span class="t">10:02:31</span> fetched diff via gerrit_get_cl<br><span class="t">10:02:38</span> flagged: <span class="g">unchecked return</span> @ L142<br></div>
          </div>
        </div>
      </aside>
    </div>
  </section>
`;

// LIBRARY screen — Tools real (filled by main.ts), Agents/Skills/Memory placeholder
const libScreenTemplate = (): string => `
  <section class="screen" data-screen="lib">
    <div class="grid-wrap">
      <div data-lib-pane="tools">
        <div class="grid-head"><div><h2>Tools</h2><p>What crbuddy can call · the model invokes these on its own</p></div>
          <button class="add-btn" data-soon><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> Add tool</button></div>
        <div class="work-meta tools-meta">loading…</div>
        <div class="cards tools-list"></div>
      </div>
      <div data-lib-pane="agents" class="hidden">
        <div class="grid-head"><div><h2>Agents</h2><p>Named roles with their own prompt + tool set</p></div>
          <button class="add-btn" data-soon><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> Add agent</button></div>
        <div class="cards">
          <div class="card placeholder"><div class="card-top"><div class="card-ic a">◆</div><div><div class="card-name">Reviewer</div><div class="card-tag">agent · example</div></div></div><div class="card-desc">Reads a CL's diff, flags issues, cites file:line.</div></div>
          <div class="card placeholder"><div class="card-top"><div class="card-ic a">◆</div><div><div class="card-name">Fixer</div><div class="card-tag">agent · example</div></div></div><div class="card-desc">Applies straightforward fixes from review findings.</div></div>
          <div class="card add" data-soon>＋ Add an agent — soon</div>
        </div>
      </div>
      <div data-lib-pane="skills" class="hidden">
        <div class="grid-head"><div><h2>Skills</h2><p>Reusable playbooks crbuddy can follow (SKILL.md)</p></div>
          <button class="add-btn" data-soon><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> Add skill</button></div>
        <div class="cards">
          <div class="card placeholder"><div class="card-top"><div class="card-ic s">✦</div><div><div class="card-name">cl-review</div><div class="card-tag">skill · example</div></div></div><div class="card-desc">A structured CL-review playbook: correctness → tests → style.</div></div>
          <div class="card add" data-soon>＋ Add a skill — soon</div>
        </div>
      </div>
      <div data-lib-pane="memory" class="hidden">
        <div class="grid-head"><div><h2>Memory</h2><p>Facts crbuddy remembers across sessions — coming soon</p></div></div>
        <div class="empty-note">No saved memory yet.</div>
      </div>
    </div>
  </section>
`;

// AUTOMATION screen — placeholder schedule rows (Stage 4)
const autoScreenTemplate = (): string => `
  <section class="screen" data-screen="auto">
    <div class="grid-wrap">
      <div class="grid-head"><div><h2>Scheduled tasks <span class="preview-tag">preview</span></h2><p>Recurring prompts &amp; workflows crbuddy runs on its own</p></div>
        <button class="add-btn" data-soon><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg> New schedule</button></div>
      <div class="auto-row"><div class="auto-name"><div class="a-ic">⟳</div><div><div>Morning CL review queue</div><div class="auto-sub">runs "review my open CLs" workflow</div></div></div><div><div class="auto-cron">0 9 * * 1-5</div><div class="auto-sub">weekdays 9:00</div></div><div class="auto-when">next in 14h</div><div class="switch"></div></div>
      <div class="auto-row"><div class="auto-name"><div class="a-ic">⟳</div><div><div>Flaky-test digest</div><div class="auto-sub">summarize overnight CI flakes</div></div></div><div><div class="auto-cron">0 7 * * *</div><div class="auto-sub">daily 7:00</div></div><div class="auto-when">next in 12h</div><div class="switch"></div></div>
      <div class="auto-row"><div class="auto-name"><div class="a-ic">⟳</div><div><div>Weekly dependency audit</div><div class="auto-sub">runs "dep audit" workflow</div></div></div><div><div class="auto-cron">0 10 * * 1</div><div class="auto-sub">Mondays 10:00</div></div><div class="auto-when">next Mon</div><div class="switch off"></div></div>
    </div>
  </section>
`;

// SETTINGS screen — reads real bridge/model info via main.ts (Stage 5)
const setScreenTemplate = (): string => `
  <section class="screen" data-screen="set">
    <div class="grid-wrap" style="max-width:680px">
      <div class="grid-head"><div><h2>Account</h2><p>Your profile and workspace preferences</p></div></div>
      <div class="card flat"><div class="card-top"><span class="avatar" style="width:44px;height:44px;font-size:16px">Z</span><div><div class="card-name">You</div><div class="card-tag" id="setMail">local workspace</div></div></div></div>
      <div class="grid-head" style="margin-top:8px"><div><h2 style="font-size:15px">Models &amp; bridge</h2></div></div>
      <div class="card flat"><div class="kv"><span class="k">Default model</span><span class="v set-default-model">—</span></div><div class="kv"><span class="k">Bridge URL</span><span class="v mono set-bridge">—</span></div><div class="kv" style="border:none"><span class="k">Default effort</span><span class="v">medium</span></div></div>
      <div class="grid-head" style="margin-top:8px"><div><h2 style="font-size:15px">Privacy &amp; data</h2></div></div>
      <div class="card flat"><div class="kv"><span class="k">Session storage</span><span class="v">Local disk</span></div><div class="kv" style="border:none"><span class="k">Telemetry</span><span class="v">Off</span></div></div>
    </div>
  </section>
`;

// ─── command palette ────────────────────────────────────────────

const cmdkTemplate = (): string => `
  <div class="overlay" id="cmdkOverlay">
    <div class="cmdk">
      <div class="cmdk-input">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>
        <input placeholder="Search sessions, workflows, tools…" id="cmdkInput">
        <kbd>esc</kbd>
      </div>
      <div class="cmdk-list" id="cmdkList"></div>
    </div>
  </div>
`;

// Exported so main.ts can append the work scaffold into the chat screen (Stage 3).
export const workScaffoldTemplate = workScreenScaffold;
