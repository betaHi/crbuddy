// HTML templates for the workspace shell and views.
// All dynamic data is passed in; nothing here reads from the DOM.

import { escapeHtml } from './dom.js';
import { AGENTS } from './mock.js';

// ─── shell ──────────────────────────────────────────────────────

export const shellTemplate = (): string => `
  ${sidebarTemplate()}
  <main class="main">
    <div class="topbar">
      <div class="crumb"><b>Home</b></div>
      <div class="topbar-spacer"></div>
      <button id="newChatBtn" class="newchat-btn">＋ New chat</button>
    </div>
    ${homeViewTemplate()}
    ${workViewTemplate()}
    ${agentsViewTemplate()}
    ${sessionsViewTemplate()}
  </main>
`;

// ─── sidebar ────────────────────────────────────────────────────

const sidebarTemplate = (): string => `
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-mark">
        <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
          <defs>
            <linearGradient id="cg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#6d8bff"/>
              <stop offset="0.5" stop-color="#7b6cf0"/>
              <stop offset="1" stop-color="#4fbf8b"/>
            </linearGradient>
          </defs>
          <path d="M24.5 9.2 A 10 10 0 1 0 24.5 22.8"
                fill="none" stroke="url(#cg)" stroke-width="5"
                stroke-linecap="round"/>
        </svg>
      </div>
      <div>
        <div class="brand-name">crbuddy</div>
      </div>
    </div>

    <div class="nav-group">
      <div class="nav-item active" data-view="home"><span class="nav-icon">◇</span> Home</div>
      <div class="nav-item" data-view="work"><span class="nav-icon">☰</span> My work</div>
      <div class="nav-item" data-view="sessions"><span class="nav-icon">⌗</span> Sessions</div>
    </div>

    <div class="nav-group">
      <div class="nav-label">Workspace</div>
      <div class="nav-item" data-view="agents"><span class="nav-icon">◆</span> Agents</div>
      <div class="nav-item"><span class="nav-icon">⊙</span> Memory</div>
      <div class="nav-item"><span class="nav-icon">⚙</span> Settings</div>
    </div>

    <div class="sidebar-foot">
      <div class="ver-line"><span>v0.1.0-alpha</span></div>
    </div>
  </aside>
`;

// ─── home ───────────────────────────────────────────────────────

const homeViewTemplate = (): string => `
  <div class="view active" data-view="home">
    <div class="chat-wrap">
      <div class="chat-scroll">
        <div class="chat-empty" id="emptyState">
          <div class="chat-greet">Welcome to crbuddy.</div>
        </div>

        <div class="msg-list" id="msgList" style="display:none"></div>
      </div>

      <div class="composer-wrap">
        <div class="composer">
          <div class="composer-row">
            <textarea id="composerInput" rows="1" placeholder="Message crbuddy…"></textarea>
            <button id="sendBtn" class="send-btn" disabled aria-label="Send">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M4 12 L20 4 L13 20 L11 13 Z" fill="currentColor"/>
              </svg>
            </button>
          </div>
          <div class="composer-tools">
            <div class="picker" id="modelPicker">
              <button class="picker-btn" id="modelBtn" type="button"><span id="modelLabel">model</span> <span class="picker-caret">▾</span></button>
              <div class="picker-menu" id="modelMenu" hidden></div>
            </div>
            <div class="picker" id="effortPicker" hidden>
              <button class="picker-btn" id="effortBtn" type="button"><span id="effortLabel">effort</span> <span class="picker-caret">▾</span></button>
              <div class="picker-menu" id="effortMenu" hidden></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
`;

// ─── work view ──────────────────────────────────────────────────
// Rows are filled in by main.ts after fetching /api/work, so the
// template just renders the header + tabs scaffold.

const workViewTemplate = (): string => {
  return `
    <div class="view" data-view="work">
      <div class="body-1col">
        <div class="work-wrap">
          <div class="work-head">
            <div class="work-title">My work</div>
            <div class="work-sub">things assigned to you · across CLs and bugs</div>
          </div>
          <div class="work-meta">loading…</div>

          <div class="tabs">
            <div class="tab active" data-tab="cls">CLs</div>
            <div class="tab" data-tab="bugs">Bugs</div>
            <div class="tab disabled" data-tab="agent" title="Lights up when agents start handling things for you">Agent-handled <span class="badge">soon</span></div>
          </div>

          <div class="work-pane" data-pane="cls"></div>
          <div class="work-pane" data-pane="bugs" style="display:none">
            <div class="bugs-meta">loading…</div>
          </div>

        </div>
      </div>
    </div>`;
};

// ─── inbox view ─────────────────────────────────────────────────

const AGENT_BLURB: Record<string, string> = {
  watcher:  'Watches your CLs, bugs, and components — surfaces what matters.',
  explorer: 'Knows the codebase. Answers questions with sources.',
  reviewer: 'Reviews a CL before humans do.',
  fixer:    'Drafts CLs for mechanical, low-risk fixes.',
};

const agentsViewTemplate = (): string => `
  <div class="view" data-view="agents">
    <div class="body-1col">
      <div class="work-wrap">
        <div class="work-head">
          <div class="work-title">Agents</div>
          <div class="work-sub">built-in agents · custom ones coming soon</div>
        </div>
        <div class="agent-grid">
          ${AGENTS.map(a => `
            <div class="agent-card" data-agent="${escapeHtml(a.key)}">
              <div class="agent-card-head">
                <span class="agent-card-dot ${a.key}"></span>
                <span class="agent-card-name">${escapeHtml(a.name)}</span>
                <span class="agent-card-role">${escapeHtml(a.role)}</span>
              </div>
              <div class="agent-card-blurb">${escapeHtml(AGENT_BLURB[a.key] ?? '')}</div>
            </div>`).join('')}
          <div class="agent-card agent-card-new">
            <div class="agent-card-plus">＋</div>
            <div class="agent-card-blurb">Add your own agent — soon</div>
          </div>
        </div>
      </div>
    </div>
  </div>
`;

// ─── sessions view ──────────────────────────────────────────────

const sessionsViewTemplate = (): string => `
  <div class="view" data-view="sessions">
    <div class="body-1col">
      <div class="work-wrap">
        <div class="work-head">
          <div class="work-title">Sessions</div>
          <div class="work-sub">your chat conversations · resume any of them</div>
        </div>
        <div class="work-meta sessions-meta">loading…</div>
        <div class="sessions-list"></div>
      </div>
    </div>
  </div>
`;
