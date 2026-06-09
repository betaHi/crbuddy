// Entry point: mounts the shell, wires interactivity.
// Interactive behavior is a direct port of docs/prototype.html's <script>
// section, refactored for TypeScript modularity.

import { fetchBugs, fetchComments, fetchHealth, fetchWork } from './backend.js';
import { $, $$, escapeHtml } from './dom.js';
import { CHECK_SEQUENCE, OAUTH_DEMO_URL } from './mock.js';
import { shellTemplate } from './templates.js';
import type { User, ViewKey, WorkRow } from './types.js';

const VIEW_TITLES: Record<ViewKey, string> = {
  home: 'Home',
  work: 'My work',
  inbox: 'Inbox',
  sessions: 'Sessions',
};

function mount(): void {
  const app = $('#app');
  app.innerHTML = shellTemplate();
  wireNav();
  wireSuggestionsAndComposer();
  wireSignIn();
  wireGlobalKeys();
  void hydrateRealData();
}

// ─── real data ──────────────────────────────────────────────────

let _currentEmail: string | null = null;

async function hydrateRealData(): Promise<void> {
  try {
    const health = await fetchHealth();
    if (health.defaultEmail) {
      _currentEmail = health.defaultEmail;
      await refreshWorkView();
    } else {
      markWorkUnconfigured();
    }
  } catch (err) {
    console.warn('crbuddy: backend not reachable; using mock data', err);
  }
}

async function refreshWorkView(): Promise<void> {
  const view = document.querySelector<HTMLElement>('.view[data-view="work"]');
  if (!view) return;
  const meta = view.querySelector<HTMLElement>('.work-meta');

  // Resolve the email lazily — first call, _currentEmail is null until /api/health.
  if (!_currentEmail) {
    try {
      const health = await fetchHealth();
      _currentEmail = health.defaultEmail;
    } catch {
      if (meta) meta.textContent = 'backend not reachable';
      return;
    }
  }
  if (!_currentEmail) { markWorkUnconfigured(); return; }

  if (meta) meta.textContent = `loading from Gerrit for ${_currentEmail}…`;
  try {
    const data = await fetchWork(_currentEmail);
    renderWorkRows(data.rows);
    wireWorkTabs();
    const open = data.rows.filter(r => r.status === 'NEW').length;
    const merged = data.rows.filter(r => r.status === 'MERGED').length;
    const aband = data.rows.filter(r => r.status === 'ABANDONED').length;
    if (meta) {
      meta.textContent =
        `live · ${_currentEmail} · ${open} open · ${merged} merged · ${aband} abandoned · ` +
        `synced ${new Date(data.fetchedAt).toLocaleTimeString()}`;
    }
    updateWorkTabBadge(open);
    console.log(`[crbuddy] rendered ${data.rows.length} CL rows`);
  } catch (err) {
    if (meta) meta.textContent = `failed to load: ${String(err)}`;
    console.error('[crbuddy] refreshWorkView failed:', err);
  }
}

const STATUS_ORDER: Record<string, number> = { NEW: 0, REVIEWING: 1, MERGED: 2, ABANDONED: 3 };
const STATUS_LABEL: Record<string, string> = { NEW: 'open', MERGED: 'merged', ABANDONED: 'abandoned' };

function renderWorkRows(rows: WorkRow[]): void {
  const pane = document.querySelector<HTMLElement>('.view[data-view="work"] .work-pane[data-pane="cls"]');
  if (!pane) return;
  // Clear previous rows + group headers.
  pane.innerHTML = '';

  // Group: review queue first (others' CLs waiting on me), then open, merged, abandoned.
  const buckets: Record<string, WorkRow[]> = {
    REVIEW:    rows.filter(r => r.role === 'reviewer'),
    NEW:       rows.filter(r => r.role !== 'reviewer' && r.status === 'NEW'),
    MERGED:    rows.filter(r => r.role !== 'reviewer' && r.status === 'MERGED'),
    ABANDONED: rows.filter(r => r.role !== 'reviewer' && r.status === 'ABANDONED'),
  };
  const order: { key: string; label: string }[] = [
    { key: 'REVIEW',    label: 'awaiting your review' },
    { key: 'NEW',       label: 'open' },
    { key: 'MERGED',    label: 'merged' },
    { key: 'ABANDONED', label: 'abandoned' },
  ];

  let html = '';
  for (const g of order) {
    const list = buckets[g.key];
    if (!list || list.length === 0) continue;
    html += `<div class="work-group">${escapeHtml(g.label)} <span class="work-group-count">${list.length}</span></div>`;
    list.sort((a, b) => (b.ageTooltip ?? '').localeCompare(a.ageTooltip ?? ''));
    html += list.map(workRowHtml).join('');
  }
  pane.innerHTML = html;

  // Wire row interactions.
  pane.querySelectorAll<HTMLElement>('.row-cl').forEach(row => {
    const refEl = row.querySelector<HTMLElement>('.ref');
    refEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = row.dataset.url;
      if (url) window.open(url, '_blank', 'noopener');
    });
    row.addEventListener('click', () => {
      const unresolved = Number(row.dataset.unresolved ?? '0');
      if (!unresolved) {
        const url = row.dataset.url;
        if (url) window.open(url, '_blank', 'noopener');
        return;
      }
      void toggleComments(row);
    });
  });
}

function workRowHtml(r: WorkRow): string {
  const statusKey = r.status ?? '';
  const statusLabel = STATUS_LABEL[statusKey] ?? statusKey.toLowerCase();
  const statusClass = statusKey === 'NEW' ? 'st-new' : statusKey === 'MERGED' ? 'st-merged' : statusKey === 'ABANDONED' ? 'st-aband' : '';
  const tip = r.ageTooltip ? ` title="${escapeHtml(r.ageTooltip)}"` : '';
  const refMatch = /cl\/(\d+)/.exec(r.ref);
  const clNumber = refMatch ? refMatch[1] : '';
  const unresolvedMatch = /^(\d+)\s+unresolved/i.exec(r.who);
  const unresolved = unresolvedMatch ? Number(unresolvedMatch[1]) : 0;
  const dataAttrs = [
    r.url ? `data-url="${escapeHtml(r.url)}"` : '',
    clNumber ? `data-cl="${clNumber}"` : '',
    unresolved ? `data-unresolved="${unresolved}"` : '',
  ].filter(Boolean).join(' ');
  const chevron = unresolved ? '<span class="row-chevron">▸</span>' : '';
  return `
    <div class="row row-cl" ${dataAttrs}>
      <div class="ref">${escapeHtml(r.ref)}</div>
      <div class="cl-status ${statusClass}">${escapeHtml(statusLabel)}</div>
      <div class="title">${chevron}${escapeHtml(r.title)}</div>
      <div class="who">${escapeHtml(r.who)}</div>
      <div class="age"${tip}>${escapeHtml(r.age)}</div>
    </div>`;
}

/** Toggle the inline comments drawer under a CL row. */
async function toggleComments(row: HTMLElement): Promise<void> {
  const existing = row.nextElementSibling;
  if (existing && existing.classList.contains('comments-drawer')) {
    existing.remove();
    row.classList.remove('row-open');
    return;
  }
  const cl = Number(row.dataset.cl);
  if (!cl) return;
  row.classList.add('row-open');
  const drawer = document.createElement('div');
  drawer.className = 'comments-drawer';
  drawer.innerHTML = `<div class="comment-loading">loading comments…</div>`;
  row.after(drawer);
  try {
    const comments = await fetchComments(cl);
    if (!comments.length) {
      drawer.innerHTML = `<div class="comment-empty">No unresolved comments.</div>`;
      return;
    }
    drawer.innerHTML = comments.map(c => `
      <div class="comment">
        <div class="comment-loc">
          <span class="comment-file">${escapeHtml(c.file)}</span>${c.line ? `<span class="comment-line">:${c.line}</span>` : ''}
          ${c.patchSet ? `<span class="comment-ps">PS${c.patchSet}</span>` : ''}
        </div>
        <div class="comment-meta">
          <span class="comment-author">${escapeHtml(c.author)}</span>
          ${c.updated ? `<span class="comment-when">${escapeHtml(c.updated.slice(0, 10))}</span>` : ''}
        </div>
        <div class="comment-msg">${escapeHtml(c.message)}</div>
      </div>
    `).join('');
  } catch (err) {
    drawer.innerHTML = `<div class="comment-error">Failed to load: ${escapeHtml(String(err))}</div>`;
  }
}

/** unused placeholder kept for potential future date-string parsing */
function _unused() {}

function updateWorkTabBadge(count: number): void {
  const nav = document.querySelector('.nav-item[data-view="work"] .count');
  if (nav) nav.textContent = String(count);
}

function markWorkUnconfigured(): void {
  const meta = document.querySelector<HTMLElement>('.view[data-view="work"] .work-meta');
  if (meta) meta.textContent = 'set CRBUDDY_EMAIL to load real data · showing mock';
}

// ─── Work view: tab switching (CLs / Bugs) ─────────────────────

let _workTabsWired = false;
let _bugsLoaded = false;

function wireWorkTabs(): void {
  if (_workTabsWired) return;
  _workTabsWired = true;
  const tabs = document.querySelectorAll<HTMLElement>('.view[data-view="work"] .tab[data-tab]');
  const panes = document.querySelectorAll<HTMLElement>('.view[data-view="work"] .work-pane[data-pane]');
  tabs.forEach(t => {
    if (t.classList.contains('disabled')) return;
    t.addEventListener('click', () => {
      const key = t.dataset.tab;
      tabs.forEach(x => x.classList.toggle('active', x === t));
      panes.forEach(p => p.style.display = p.dataset.pane === key ? '' : 'none');
      if (key === 'bugs' && !_bugsLoaded) void refreshBugsView();
    });
  });
}

async function refreshBugsView(): Promise<void> {
  const pane = document.querySelector<HTMLElement>('.view[data-view="work"] .work-pane[data-pane="bugs"]');
  if (!pane) return;
  const meta = pane.querySelector<HTMLElement>('.bugs-meta');
  if (meta) meta.textContent = 'loading bugs from your CLs…';
  try {
    const data = await fetchBugs(_currentEmail ?? undefined);
    _bugsLoaded = true;
    renderBugRows(pane, data);
  } catch (err) {
    if (meta) meta.textContent = `failed: ${String(err)}`;
  }
}

function renderBugRows(pane: HTMLElement, data: { rows: any[]; authMode: string; count: number }): void {
  pane.innerHTML = '';
  const metaLine = document.createElement('div');
  metaLine.className = 'bugs-meta';
  if (data.authMode === 'unauth') {
    metaLine.innerHTML =
      `<b>${data.count}</b> bug${data.count === 1 ? '' : 's'} mentioned in your CLs ` +
      `· no browser cookies found, titles hidden. Sign in to issues.chromium.org in Chrome to enrich.`;
  } else {
    const accessible = data.rows.filter(r => r.accessible).length;
    metaLine.innerHTML =
      `<b>${accessible}/${data.count}</b> bugs readable · auth: browser-cookie ` +
      `(${data.count - accessible} private or unaccessible)`;
  }
  pane.appendChild(metaLine);

  for (const b of data.rows) {
    const row = document.createElement('div');
    row.className = 'row row-bug';
    row.dataset.url = b.url;
    const pri = b.priority ? `<div class="bug-pri pri-${b.priority.toLowerCase()}">${escapeHtml(b.priority)}</div>` : `<div class="bug-pri"></div>`;
    const stat = b.status ? `<div class="bug-stat">${escapeHtml(b.status)}</div>` : `<div class="bug-stat"></div>`;
    const comp = b.component ? `<div class="bug-comp">${escapeHtml(b.component)}</div>` : `<div class="bug-comp"></div>`;
    const titleHtml = b.accessible
      ? escapeHtml(b.title)
      : `<span class="bug-private">${escapeHtml(b.title)}</span>`;
    const cls = b.mentionedInCLs.slice(0, 3).map((n: number) => `cl/${n}`).join(' · ');
    row.innerHTML = `
      <div class="ref">${escapeHtml(b.ref)}</div>
      ${pri}
      ${stat}
      <div class="title">${titleHtml}</div>
      ${comp}
      <div class="bug-cls">${escapeHtml(cls)}</div>
    `;
    row.addEventListener('click', () => window.open(b.url, '_blank', 'noopener'));
    pane.appendChild(row);
  }
  if (data.rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'bugs-meta';
    empty.textContent = 'No bug references found in your CL commit messages.';
    pane.appendChild(empty);
  }
}

// ─── tab navigation ─────────────────────────────────────────────

function wireNav(): void {
  const items = $$('.nav-item[data-view]');
  const views = $$<HTMLElement>('.view[data-view]');
  const crumb = $('.crumb');

  const activate = (v: ViewKey) => {
    items.forEach((x) => x.classList.toggle('active', (x as HTMLElement).dataset.view === v));
    views.forEach((x) => x.classList.toggle('active', (x as HTMLElement).dataset.view === v));
    crumb.innerHTML = `<b>${VIEW_TITLES[v]}</b>`;
    if (location.hash !== `#${v}`) history.replaceState(null, '', `#${v}`);
    // Per-view hooks: re-fetch when the view becomes active.
    if (v === 'work') void refreshWorkView();
  };

  items.forEach((it) => {
    it.addEventListener('click', () => {
      const v = (it as HTMLElement).dataset.view as ViewKey | undefined;
      if (v) activate(v);
    });
  });

  const fromHash = (): ViewKey => {
    const h = location.hash.replace('#', '') as ViewKey;
    return (['home', 'work', 'inbox', 'sessions'] as ViewKey[]).includes(h) ? h : 'home';
  };
  activate(fromHash());
  window.addEventListener('hashchange', () => activate(fromHash()));
}

// ─── suggestions + composer ─────────────────────────────────────

let _emptyState!: HTMLElement;
let _msgList!: HTMLElement;
let _composer!: HTMLTextAreaElement;
let _streaming = false;

/**
 * One stable conversation id per browser-tab session, so multi-turn memory
 * survives navigation between views (and page reloads within the tab).
 * "New chat" can clear it later to start fresh.
 */
function conversationId(): string {
  let id = sessionStorage.getItem('crbuddy.conversationId');
  if (!id) {
    id = 'c-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
    sessionStorage.setItem('crbuddy.conversationId', id);
  }
  return id;
}

function ensureChatVisible(): void {
  _emptyState.style.display = 'none';
  if (_msgList.dataset.cleared !== 'true') {
    // Drop the demo conversation that the template ships with.
    _msgList.innerHTML = '';
    _msgList.dataset.cleared = 'true';
  }
  _msgList.style.display = 'block';
}

function appendUserMessage(text: string): void {
  const div = document.createElement('div');
  div.className = 'msg';
  div.innerHTML = `
    <div class="msg-head">
      <div class="msg-avatar user">Y</div>
      <span class="msg-name">You</span>
      <span class="msg-time">just now</span>
    </div>
    <div class="msg-body"><p></p></div>`;
  div.querySelector('p')!.textContent = text;
  _msgList.appendChild(div);
  scrollChatToBottom();
}

function appendAgentMessage(name: string): { body: HTMLElement; addTool(name: string): HTMLElement } {
  const div = document.createElement('div');
  div.className = 'msg';
  const cls =
    name.toLowerCase().includes('explorer') ? 'expl'
    : name.toLowerCase().includes('watcher') ? 'watch'
    : name.toLowerCase().includes('reviewer') ? 'rev'
    : name.toLowerCase().includes('fixer') ? 'fix'
    : 'orch';
  const initial = name.charAt(0).toUpperCase();
  div.innerHTML = `
    <div class="msg-head">
      <div class="msg-avatar ${cls}">${initial}</div>
      <span class="msg-name"></span>
      <span class="msg-time">just now</span>
    </div>
    <div class="msg-body"></div>`;
  div.querySelector('.msg-name')!.textContent = name;
  const body = div.querySelector('.msg-body') as HTMLElement;
  _msgList.appendChild(div);
  scrollChatToBottom();
  return {
    body,
    addTool(toolName: string) {
      const t = document.createElement('div');
      t.className = 'tool-call';
      const b = document.createElement('b');
      b.textContent = toolName;
      t.appendChild(b);
      body.appendChild(t);
      scrollChatToBottom();
      return t;
    },
  };
}

function scrollChatToBottom(): void {
  const scroll = document.querySelector<HTMLElement>('.chat-scroll');
  if (scroll) scroll.scrollTop = scroll.scrollHeight;
}

async function sendPrompt(text: string): Promise<void> {
  if (_streaming) return;
  _streaming = true;
  _composer.disabled = true;
  ensureChatVisible();
  appendUserMessage(text);
  const agent = appendAgentMessage('crbuddy');
  // The streamed text accumulates into a single <p>.
  const textParagraph = document.createElement('p');
  textParagraph.textContent = '';
  agent.body.appendChild(textParagraph);

  try {
    const { streamChat } = await import('./backend.js');
    // pi's message_end re-emits the user's own prompt as the first delta;
    // skip exactly one delta if it matches what we just sent.
    let pendingEcho = text.trim();
    for await (const ev of streamChat(text, conversationId())) {
      switch (ev.kind) {
        case 'agent':
          break;
        case 'tool':
          agent.addTool(ev.args ? `${ev.name}(${ev.args})` : ev.name);
          break;
        case 'tool_end':
          break;
        case 'delta':
          if (pendingEcho && ev.text.trim() === pendingEcho) {
            pendingEcho = '';
            break;
          }
          pendingEcho = '';
          textParagraph.textContent = (textParagraph.textContent ?? '') + ev.text;
          scrollChatToBottom();
          break;
        case 'error':
          textParagraph.textContent =
            (textParagraph.textContent ?? '') +
            (textParagraph.textContent ? '\n\n' : '') +
            `⚠ ${ev.message}`;
          break;
        case 'done':
          break;
      }
    }
  } catch (err) {
    textParagraph.textContent += `\n⚠ ${String(err instanceof Error ? err.message : err)}`;
  } finally {
    _streaming = false;
    _composer.disabled = false;
    _composer.focus();
  }
}

function wireSuggestionsAndComposer(): void {
  _emptyState = $('#emptyState');
  _msgList    = $('#msgList');
  _composer   = $<HTMLTextAreaElement>('#composerInput');

  $$('.suggest').forEach((s) => {
    s.addEventListener('click', () => {
      const text = (s as HTMLElement).dataset.prompt ?? '';
      _composer.value = '';
      void sendPrompt(text);
    });
  });

  _composer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = _composer.value.trim();
      if (!text) return;
      _composer.value = '';
      _composer.style.height = 'auto';
      void sendPrompt(text);
    }
  });

  _composer.addEventListener('input', () => {
    _composer.style.height = 'auto';
    _composer.style.height = Math.min(_composer.scrollHeight, 160) + 'px';
  });
}

// ─── sign-in flow ───────────────────────────────────────────────

function wireSignIn(): void {
  const modal      = $('#signinModal');
  const signedOut  = $('#signedOut');
  const greetText  = $('#greetText');
  const userAvatar = $('#userAvatar');
  const userName   = $('#userName');
  const userState  = $('#userState');
  const signinBtn  = $('#signinBtn');

  const steps = [1, 2, 3, 4].map((n) => $('#step' + n));
  const showStep = (n: number) => {
    steps.forEach((el, i) => (el.style.display = i === n - 1 ? 'block' : 'none'));
  };

  const openModal = () => { modal.classList.add('show'); showStep(1); };
  const closeModal = () => {
    modal.classList.remove('show');
    showStep(1);
    const cl = document.getElementById('checkList');
    if (cl) {
      cl.style.display = 'none';
      cl.querySelectorAll<HTMLElement>('.check-row').forEach((r) => {
        r.classList.remove('run', 'ok');
        r.classList.add('pending');
        const icon = r.querySelector('.check-icon');
        const det = r.querySelector('[data-detail]');
        if (icon) icon.textContent = '·';
        if (det) det.textContent = '';
      });
    }
    const cb = document.getElementById('continueBtn') as HTMLButtonElement | null;
    if (cb) {
      cb.innerHTML = 'Continue <span class="kbd">↵</span>';
      cb.disabled = false;
      delete cb.dataset.phase;
    }
  };

  signinBtn.addEventListener('click', openModal);
  $('#cancelBtn1').addEventListener('click', closeModal);
  $('#cancelBtn3').addEventListener('click', closeModal);
  $('#backBtn').addEventListener('click', () => showStep(1));
  $('#backBtn2').addEventListener('click', () => showStep(1));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // step 1 routes
  $('#oauthCard').addEventListener('click', () => showStep(2));
  $('#localCard').addEventListener('click', () => showStep(4));

  // step 2 → 3 (browser pick + mock callback)
  $$('.browser-row').forEach((row) => {
    row.addEventListener('click', () => {
      const label = row.querySelector('span:nth-child(2)')?.textContent ?? 'browser';
      $('#waitBrowser').textContent = label;
      showStep(3);
      window.setTimeout(finishOAuth, 3200);
    });
  });

  // copy URL
  const copyBtn = $('#copyBtn');
  copyBtn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(OAUTH_DEMO_URL); } catch { /* clipboard blocked */ }
    copyBtn.textContent = 'Copied ✓';
    copyBtn.classList.add('ok');
    window.setTimeout(() => {
      copyBtn.textContent = 'Copy';
      copyBtn.classList.remove('ok');
    }, 1800);
  });

  $('#reopenBtn').addEventListener('click', () => {
    window.setTimeout(finishOAuth, 2000);
  });

  function finishOAuth() {
    if (!modal.classList.contains('show')) return;
    finishSignin({ email: 'alice@chromium.org', method: 'oauth' });
  }

  // step 4: local creds detection
  const runChecks = async () => {
    const checkList = $('#checkList');
    const continueBtn = $<HTMLButtonElement>('#continueBtn');
    checkList.style.display = 'block';
    continueBtn.disabled = true;
    continueBtn.innerHTML = '<span class="spinner"></span> Verifying…';
    for (const step of CHECK_SEQUENCE) {
      const row = checkList.querySelector<HTMLElement>(`[data-check="${step.key}"]`);
      if (!row) continue;
      row.classList.remove('pending');
      row.classList.add('run');
      const icon = row.querySelector('.check-icon')!;
      icon.innerHTML = '<span class="spinner"></span>';
      await new Promise((r) => window.setTimeout(r, step.delayMs));
      row.classList.remove('run');
      row.classList.add('ok');
      icon.textContent = '✓';
      const det = row.querySelector('[data-detail]')!;
      det.textContent = step.label;
    }
    continueBtn.innerHTML = 'Get started <span class="kbd">↵</span>';
    continueBtn.disabled = false;
    continueBtn.dataset.phase = 'done';
  };

  $<HTMLButtonElement>('#continueBtn').addEventListener('click', async () => {
    const continueBtn = $<HTMLButtonElement>('#continueBtn');
    if (continueBtn.dataset.phase === 'done') {
      const email = ($<HTMLInputElement>('#emailInput').value || 'alice@chromium.org').trim();
      finishSignin({ email, method: 'local' });
      return;
    }
    const emailEl = $<HTMLInputElement>('#emailInput');
    if (!emailEl.value.trim()) { emailEl.focus(); return; }
    await runChecks();
  });

  $<HTMLInputElement>('#emailInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') ($('#continueBtn') as HTMLButtonElement).click();
  });

  $('#userChip').addEventListener('click', () => {
    if (userAvatar.classList.contains('empty')) openModal();
  });

  function finishSignin(args: { email: string; method: 'oauth' | 'local' }): void {
    const user = deriveUser(args.email, args.method);
    applyUser(user);
    closeModal();
  }

  function deriveUser(email: string, method: 'oauth' | 'local'): User {
    const local = email.split('@')[0] || 'you';
    const first = local.split(/[._-]/)[0] ?? 'you';
    const displayName = first.charAt(0).toUpperCase() + first.slice(1);
    const initials = (local.match(/[a-zA-Z]/g) || ['?']).slice(0, 2).join('').toUpperCase();
    return { email, displayName, initials, method };
  }

  function applyUser(user: User): void {
    userAvatar.classList.remove('empty');
    userAvatar.textContent = user.initials;
    const presence = document.createElement('span');
    presence.className = 'presence';
    userAvatar.appendChild(presence);
    userName.textContent = user.displayName;
    userState.textContent = user.email + (user.method === 'oauth' ? ' · Google' : ' · local');
    userState.classList.remove('off');
    userState.classList.add('live');
    signedOut.style.display = 'none';
    _emptyState.style.display = 'block';
    greetText.textContent = `Hey ${user.displayName}. What are we doing?`;
  }
}

// ─── global keybindings ─────────────────────────────────────────

function wireGlobalKeys(): void {
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      _composer.focus();
    }
  });
}

mount();
