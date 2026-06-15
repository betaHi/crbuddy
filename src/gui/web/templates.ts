// HTML templates for the workspace shell and views.
// All dynamic data is passed in; nothing here reads from the DOM.

import { escapeHtml } from './dom.js';

// ─── shell ──────────────────────────────────────────────────────

export const shellTemplate = (): string => `
  ${sidebarTemplate()}
  <main class="main">
    <div class="topbar">
      <div class="crumb"><b>Home</b></div>
      <div class="topbar-spacer"></div>
    </div>
    ${homeViewTemplate()}
    ${workViewTemplate()}
    ${agentsViewTemplate()}
    ${sessionsViewTemplate()}
    ${toolsViewTemplate()}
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

    <button id="newChatBtn" class="sidebar-newchat">＋ New chat</button>

    <div class="nav-group">
      <div class="nav-item active" data-view="home"><span class="nav-icon">◇</span> Home</div>
      <div class="nav-item" data-view="work"><span class="nav-icon">☰</span> My work</div>
      <div class="nav-item" data-view="sessions"><span class="nav-icon">⌗</span> Sessions</div>
    </div>

    <div class="nav-group">
      <div class="nav-label">Workspace</div>
      <div class="nav-item" data-view="tools"><span class="nav-icon">⚒</span> Tools</div>
      <div class="nav-item" data-view="agents"><span class="nav-icon">◆</span> Agents</div>
      <div class="nav-item"><span class="nav-icon">⊙</span> Memory</div>
    </div>

    <div class="sidebar-foot">
      <div class="nav-item"><span class="nav-icon">⚙</span> Settings</div>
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
          <textarea id="composerInput" rows="1" placeholder="Message crbuddy…"></textarea>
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
          <div class="work-emailbar">
            <input id="workEmail" class="work-email-input" type="email" autocomplete="email"
                   placeholder="you@chromium.org — your Gerrit email" />
            <button id="workReload" class="work-reload-btn">Reload</button>
          </div>
          <div class="work-meta">enter your email and hit Reload</div>

          <div class="tabs">
            <div class="tab active" data-tab="cls">CLs</div>
            <div class="tab" data-tab="bugs">Bugs</div>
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

const agentsViewTemplate = (): string => `
  <div class="view" data-view="agents">
    <div class="body-1col">
      <div class="work-wrap">
        <div class="work-head">
          <div class="work-title">Agents</div>
          <div class="work-sub">define your own agents — coming soon</div>
        </div>
        <div class="agent-grid">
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

// ─── tools view ─────────────────────────────────────────────────
// Lists the tools crbuddy can call, fetched live from /api/tools.

const toolsViewTemplate = (): string => `
  <div class="view" data-view="tools">
    <div class="body-1col">
      <div class="work-wrap">
        <div class="work-head">
          <div class="work-title">Tools</div>
          <div class="work-sub">what crbuddy can do · the model calls these on its own</div>
        </div>
        <div class="work-meta tools-meta">loading…</div>
        <div class="tools-list"></div>
      </div>
    </div>
  </div>
`;
