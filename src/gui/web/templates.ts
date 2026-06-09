// HTML templates for the workspace shell, views, and modal.
// All dynamic data is passed in; nothing here reads from the DOM.

import { escapeHtml } from './dom.js';
import {
  AGENTS,
  DEMO_CONVERSATION,
  INBOX_ITEMS,
  NOW_ITEMS,
  OAUTH_DEMO_URL,
  RECENT_SESSIONS,
  SUGGESTIONS,
  WORK_ROWS,
} from './mock.js';
import type { ChatMessage, MessageAction } from './types.js';

// ─── shell ──────────────────────────────────────────────────────

export const shellTemplate = (): string => `
  ${sidebarTemplate()}
  <main class="main">
    <div class="topbar">
      <div class="crumb"><b>Home</b></div>
      <div class="topbar-spacer"></div>
      <span class="pill">~/chromium/src</span>
      <span class="kbd">⌘ K</span>
    </div>
    ${homeViewTemplate()}
    ${workViewTemplate()}
    ${inboxViewTemplate()}
    ${sessionsViewTemplate()}
  </main>
  ${modalTemplate()}
`;

// ─── sidebar ────────────────────────────────────────────────────

const sidebarTemplate = (): string => `
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-dot"></div>
      <div>
        <div class="brand-name">crbuddy</div>
        <div class="brand-tag">your chromium team</div>
      </div>
    </div>

    <div class="nav-group">
      <div class="nav-item active" data-view="home"><span class="nav-icon">◇</span> Home</div>
      <div class="nav-item" data-view="work"><span class="nav-icon">☰</span> My work <span class="count">${WORK_ROWS.length}</span></div>
      <div class="nav-item" data-view="inbox"><span class="nav-icon">●</span> Inbox <span class="count">${INBOX_ITEMS.length}</span></div>
      <div class="nav-item" data-view="sessions"><span class="nav-icon">⌗</span> Sessions <span class="count">${RECENT_SESSIONS.length}</span></div>
    </div>

    <div class="nav-group">
      <div class="nav-label">Agents</div>
      ${AGENTS.map(a => `
        <div class="agent-row">
          <span class="agent-status ${a.status}"></span>
          <span class="agent-name">${escapeHtml(a.name)}</span>
          <span class="agent-role">${escapeHtml(a.role)}</span>
        </div>`).join('')}
    </div>

    <div class="nav-group">
      <div class="nav-label">Workspace</div>
      <div class="nav-item"><span class="nav-icon">⊙</span> Memory</div>
      <div class="nav-item"><span class="nav-icon">⚙</span> Settings</div>
    </div>

    <div class="sidebar-foot">
      <div class="user-chip" id="userChip">
        <div class="user-avatar empty" id="userAvatar">+</div>
        <div class="user-meta">
          <div class="user-name" id="userName">Not signed in</div>
          <div class="user-state off" id="userState">click to sign in</div>
        </div>
      </div>
      <div class="ver-line">
        <span>v0.1.0-alpha</span>
        <span>src/ @ main</span>
      </div>
    </div>
  </aside>
`;

// ─── home ───────────────────────────────────────────────────────

const homeViewTemplate = (): string => `
  <div class="view active" data-view="home">
    <div class="body-3col">
      <div class="chat-wrap">
        <div class="chat-scroll">
          <div class="chat-empty" id="signedOut">
            <div class="signin-greet">Welcome to crbuddy.</div>
            <div class="signin-sub">Your Chromium team is ready — let's sign you in first.</div>
            <button class="signin-btn" id="signinBtn">Sign in</button>
            <div class="signin-fine">
              Uses your existing <code class="inline-code">.gitcookies</code> and
              <code class="inline-code">gcloud</code> credentials · stays on your machine
            </div>
          </div>

          <div class="chat-empty" id="emptyState" style="display:none">
            <div class="chat-greet" id="greetText">Hey. What are we doing?</div>
            <div class="chat-greet-sub">Tell me in plain words. I'll route it to the right agent.</div>
            <div class="suggest-grid">
              ${SUGGESTIONS.map(s => `
                <div class="suggest" data-prompt="${escapeHtml(s.prompt)}">
                  <div class="suggest-title">${escapeHtml(s.title)}</div>
                  <div class="suggest-sub">${escapeHtml(s.sub)}</div>
                </div>`).join('')}
            </div>
          </div>

          <div class="msg-list" id="msgList" style="display:none">
            ${DEMO_CONVERSATION.map(messageTemplate).join('')}
          </div>
        </div>

        <div class="composer-wrap">
          <div class="composer">
            <textarea id="composerInput" rows="1" placeholder="Say what you need — review, fix, explain, watch…"></textarea>
            <div class="composer-foot">
              <span class="composer-chip">@ mention an agent</span>
              <span class="composer-chip">/ commands</span>
              <span class="spacer"></span>
              <span><span class="kbd">↵</span> send</span>
              <span><span class="kbd">⇧↵</span> newline</span>
            </div>
          </div>
        </div>
      </div>

      <aside class="activity">
        <div class="act-section">
          <div class="act-title">Now <span class="count">${NOW_ITEMS.length} working</span></div>
          ${NOW_ITEMS.map(n => `
            <div class="now-card">
              <span class="agent-status ${n.status}"></span>
              <div>
                <div class="who">${escapeHtml(n.agent)}</div>
                <div class="what">${escapeHtml(n.what)}</div>
                <div class="det">${escapeHtml(n.detail)}</div>
              </div>
            </div>`).join('')}
        </div>

        <div class="act-section">
          <div class="act-title">Inbox <span class="count">${INBOX_ITEMS.length}</span></div>
          ${INBOX_ITEMS.map(i => `
            <div class="inbox-card">
              <span class="inbox-dot ${i.severity === 'red' ? 'red' : i.severity === 'yellow' ? 'yellow' : ''}"></span>
              <div>
                <div class="inbox-title">${escapeHtml(i.title)}</div>
                <div class="inbox-sub">${escapeHtml(i.sub)}</div>
              </div>
            </div>`).join('')}
        </div>

        <div class="act-section">
          <div class="act-title">Recent sessions</div>
          ${RECENT_SESSIONS.slice(0, 2).map(s => `
            <div class="inbox-card">
              <div>
                <div class="inbox-title">${escapeHtml(s.title)}</div>
                <div class="inbox-sub">${escapeHtml(s.age + ' · ' + s.agents)}</div>
              </div>
            </div>`).join('')}
        </div>
      </aside>
    </div>
  </div>
`;

const messageTemplate = (m: ChatMessage): string => {
  const avatarClass: Record<string, string> = {
    user: 'user', orch: 'orch',
    watcher: 'watch', explorer: 'expl', reviewer: 'rev', fixer: 'fix',
  };
  const avatarText: Record<string, string> = {
    user: 'Y', orch: '◆',
    watcher: 'W', explorer: 'E', reviewer: 'R', fixer: 'F',
  };
  const blocks = m.blocks.map(b =>
    b.kind === 'tool' ? `<div class="tool-call">${b.html}</div>` : `<p>${b.html}</p>`
  ).join('');
  const actions = m.actions ? `
    <div class="inline-actions">
      ${m.actions.map(actionBtn).join('')}
    </div>` : '';
  return `
    <div class="msg">
      <div class="msg-head">
        <div class="msg-avatar ${avatarClass[m.author]}">${avatarText[m.author]}</div>
        <span class="msg-name">${escapeHtml(m.name)}</span>
        <span class="msg-time">${escapeHtml(m.time)}</span>
      </div>
      <div class="msg-body">${blocks}${actions}</div>
    </div>`;
};

const actionBtn = (a: MessageAction): string => {
  const cls = a.primary ? 'btn primary' : 'btn';
  const kbd = a.kbd ? ` <span class="kbd">${a.kbd}</span>` : '';
  return `<button class="${cls}">${escapeHtml(a.label)}${kbd}</button>`;
};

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

const inboxViewTemplate = (): string => `
  <div class="view" data-view="inbox">
    <div class="body-1col">
      <div class="work-wrap">
        <div class="work-head">
          <div class="work-title">Inbox</div>
          <div class="work-sub">things the team needs you to approve or decide</div>
        </div>
        <div class="work-meta">${INBOX_ITEMS.length} pending</div>

        ${INBOX_ITEMS.map(i => {
          const dotColor =
            i.severity === 'red' ? 'var(--red)' :
            i.severity === 'yellow' ? 'var(--yellow)' :
            'var(--accent)';
          return `
            <div class="row inbox-row">
              <span class="agent-status" style="background:${dotColor};"></span>
              <div class="ref">${escapeHtml(i.kind)}</div>
              <div class="title">${escapeHtml(i.title)}</div>
              <div class="who">${escapeHtml(i.sub.split('·')[0]?.trim() ?? '')} · ${escapeHtml(i.age)}</div>
              <div class="age">→</div>
            </div>`;
        }).join('')}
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
          <div class="work-sub">every conversation, every workflow — searchable, resumable</div>
        </div>
        <div class="work-meta">${RECENT_SESSIONS.length} recent · ${RECENT_SESSIONS.filter(s => s.status === 'live').length} still active</div>

        ${RECENT_SESSIONS.map(s => `
          <div class="row session-row">
            <div class="stat ${s.status}">${escapeHtml(s.status)}</div>
            <div class="title">${escapeHtml(s.title)}</div>
            <div class="who">${escapeHtml(s.agents)}</div>
            <div class="age">${escapeHtml(s.age)}</div>
            <div class="age">→</div>
          </div>`).join('')}
      </div>
    </div>
  </div>
`;

// ─── sign-in modal ──────────────────────────────────────────────

const modalTemplate = (): string => `
  <div class="modal-overlay" id="signinModal">
    <div class="modal" id="modalBox">

      <div id="step1">
        <div class="modal-title">Sign in to crbuddy</div>
        <div class="modal-sub">Use your Google account, or fall back to local credentials.</div>

        <div class="oauth-card primary" id="oauthCard">
          <div class="gicon">↗</div>
          <div>
            <div class="oauth-title">Continue with Browser</div>
            <div class="oauth-sub">Opens your browser · you stay in control</div>
          </div>
        </div>

        <div class="or-divider">or</div>

        <div class="oauth-card" id="localCard">
          <div class="gicon" style="color:var(--text-dim)">⊙</div>
          <div>
            <div class="oauth-title">Use local credentials</div>
            <div class="oauth-sub">Detect <code class="inline-code">.gitcookies</code> + <code class="inline-code">gcloud</code></div>
          </div>
        </div>

        <div class="modal-foot">
          <button class="link-quiet" id="cancelBtn1">Cancel</button>
        </div>
      </div>

      <div id="step2" style="display:none">
        <div class="modal-title">Open in which browser?</div>
        <div class="modal-sub">Pick the one you sign into Chromium with — your Google session is there.</div>

        <div class="browser-list">
          <div class="browser-row" data-browser="edge"><span class="browser-icon edge"></span><span>Microsoft Edge</span></div>
          <div class="browser-row" data-browser="chrome"><span class="browser-icon chrome"></span><span>Google Chrome</span></div>
          <div class="browser-row" data-browser="firefox"><span class="browser-icon firefox"></span><span>Firefox</span></div>
          <div class="browser-row" data-browser="safari"><span class="browser-icon safari"></span><span>Safari</span></div>
        </div>

        <div class="or-divider">or copy the link</div>
        <div class="copy-row">
          <div class="copy-url" id="copyUrl">${escapeHtml(OAUTH_DEMO_URL)}</div>
          <button class="copy-btn" id="copyBtn">Copy</button>
        </div>

        <div class="modal-foot">
          <button class="link-quiet" id="backBtn">← back</button>
        </div>
      </div>

      <div id="step3" style="display:none">
        <div class="modal-title">Waiting for browser…</div>
        <div class="modal-sub">Finish sign-in in <span id="waitBrowser">Chrome</span>. We'll pick it up automatically.</div>

        <div class="waiting-box">
          <span class="spinner"></span>
          <span class="waiting-text">Listening on <code class="inline-code">localhost:8976</code></span>
          <div class="waiting-sub">Browser tab will auto-close when done</div>
        </div>

        <div class="modal-foot">
          <button class="link-quiet" id="reopenBtn">Open browser again</button>
          <button class="link-quiet" id="cancelBtn3">Cancel</button>
        </div>
      </div>

      <div id="step4" style="display:none">
        <div class="modal-title">Detecting local credentials</div>
        <div class="modal-sub">Scanning your machine for existing Chromium dev creds.</div>

        <label class="input-label" style="margin-top:6px">Email (used to identify your CLs and bugs)</label>
        <input class="input" id="emailInput" type="email" placeholder="you@chromium.org" autocomplete="email" />

        <div class="check-list" id="checkList" style="display:none">
          <div class="check-row pending" data-check="git">
            <span class="check-icon">·</span>
            <span class="check-name">~/.gitcookies (Gerrit)</span>
            <span class="check-detail" data-detail></span>
          </div>
          <div class="check-row pending" data-check="gcloud">
            <span class="check-icon">·</span>
            <span class="check-name">gcloud auth (Issue Tracker)</span>
            <span class="check-detail" data-detail></span>
          </div>
          <div class="check-row pending" data-check="gerrit">
            <span class="check-icon">·</span>
            <span class="check-name">Gerrit API ping</span>
            <span class="check-detail" data-detail></span>
          </div>
          <div class="check-row pending" data-check="issue">
            <span class="check-icon">·</span>
            <span class="check-name">Issue Tracker API ping</span>
            <span class="check-detail" data-detail></span>
          </div>
        </div>

        <div class="modal-foot">
          <button class="link-quiet" id="backBtn2">← back</button>
          <button class="btn primary" id="continueBtn">Continue <span class="kbd">↵</span></button>
        </div>
      </div>

    </div>
  </div>
`;
