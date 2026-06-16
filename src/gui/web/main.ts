// Entry point: mounts the shell and wires all interactivity.

import { createProject, fetchBugs, fetchComments, fetchHealth, fetchProjects, fetchSessions, fetchTools, fetchWork } from './backend.js';
import type { Project } from './backend.js';
import { $, $$, escapeHtml } from './dom.js';
import { shellTemplate, workScaffoldTemplate } from './templates.js';
import type { DomainKey, WorkRow } from './types.js';

function mount(): void {
  const app = $('#app');
  app.innerHTML = shellTemplate();
  // Work (CLs/bugs) lives inside the chat domain; scaffold injected hidden so
  // renderWorkRows/renderBugRows selectors keep working.
  document.querySelector('.screen[data-screen="chat"] .chat-wrap')?.insertAdjacentHTML('afterbegin', workScaffoldTemplate());
  wireNav();
  wireSoonButtons();
  wireSuggestionsAndComposer();
  wireNewChat();
  wireGlobalKeys();
  setIdle(true);
  void wirePickers();
  void hydrateRealData();
}

// ─── model + effort picker (combined chip) ─────────────────────

interface PickerModel { id: string; label: string; efforts: string[]; }
let _models: PickerModel[] = [];
let _selModel = '';
let _selEffort: string | undefined;

const MODEL_CACHE_KEY = 'crbuddy.models.v1';

function readModelCache(): { models: PickerModel[]; default: string } | null {
  try {
    const raw = localStorage.getItem(MODEL_CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return Array.isArray(v?.models) ? v : null;
  } catch { return null; }
}

function writeModelCache(data: { models: PickerModel[]; default: string }): void {
  try { localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify(data)); } catch { /* quota */ }
}

function chatOpts(): { model?: string; effort?: string } {
  return { model: _selModel || undefined, effort: _selEffort };
}

/** Short label for the chip: drop the "Claude " vendor prefix, keep it tidy. */
function shortModelLabel(label: string): string {
  return label.replace(/^Claude\s+/i, '').replace(/\s*\(.*$/, '').trim();
}

const EFFORT_LABEL: Record<string, string> = {
  minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max',
};

async function wirePickers(): Promise<void> {
  const chip = document.getElementById('modelChip');
  const btn = document.getElementById('modelBtn');
  const menu = document.getElementById('modelMenu');
  const label = document.getElementById('chipLabel');
  if (!chip || !btn || !menu || !label) return;

  document.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('#modelChip')) menu.hidden = true;
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.hidden) { renderMenu(); menu.hidden = false; } else { menu.hidden = true; }
  });

  // Hydrate instantly from the cached model list (if any), then refresh in
  // the background so the chip is interactive immediately — no waiting on
  // /api/models / the bridge on every page load.
  const cached = readModelCache();
  if (cached && cached.models.length) {
    _models = cached.models;
    _selModel = localStorage.getItem('crbuddy.model') || cached.default || _models[0].id;
    if (!_models.some(m => m.id === _selModel)) _selModel = _models[0].id;
    applyModel(_selModel, /*persist*/ false);
  }

  void (async () => {
    try {
      const { fetchModels } = await import('./backend.js');
      const data = await fetchModels();
      if (!data.models.length) {
        if (!_models.length) chip.style.display = 'none';
        return;
      }
      writeModelCache(data);
      const changed = JSON.stringify(data.models) !== JSON.stringify(_models);
      _models = data.models;
      // Keep the user's pick if still valid; else fall back to default.
      const want = localStorage.getItem('crbuddy.model') || data.default || _models[0].id;
      _selModel = _models.some(m => m.id === want) ? want : _models[0].id;
      applyModel(_selModel, /*persist*/ false);
      if (changed && !menu.hidden) renderMenu();
    } catch {
      if (!_models.length) chip.style.display = 'none';
    }
  })();

  function applyModel(id: string, persist = true): void {
    _selModel = id;
    if (persist) localStorage.setItem('crbuddy.model', id);
    const m = _models.find(x => x.id === id);
    const efforts = m?.efforts ?? [];
    if (efforts.length === 0) {
      _selEffort = undefined;
    } else {
      const saved = localStorage.getItem('crbuddy.effort') || '';
      _selEffort = efforts.includes(saved) ? saved
        : (efforts.includes('medium') ? 'medium' : efforts[Math.floor(efforts.length / 2)]);
    }
    syncChipLabel();
  }

  function applyEffort(e: string): void {
    _selEffort = e;
    localStorage.setItem('crbuddy.effort', e);
    syncChipLabel();
  }

  function syncChipLabel(): void {
    const m = _models.find(x => x.id === _selModel);
    const name = shortModelLabel(m?.label ?? _selModel);
    label!.textContent = _selEffort ? `${name} · ${EFFORT_LABEL[_selEffort] ?? _selEffort}` : name;
  }

  function renderMenu(): void {
    // Flat model list. Models that accept reasoning show a ›  and reveal an
    // effort flyout on hover; clicking the model name selects it directly.
    let html = '';
    for (const x of _models) {
      const isSel = x.id === _selModel;
      const hasEff = x.efforts.length > 0;
      const effFlyout = hasEff
        ? `<div class="submenu">
             <div class="menu-label">reasoning</div>
             ${x.efforts.map(e => `
               <div class="menu-item sub-item" data-id="${escapeHtml(x.id)}" data-eff="${escapeHtml(e)}">
                 <span>${escapeHtml(EFFORT_LABEL[e] ?? e)}</span>
                 ${isSel && e === _selEffort ? '<span class="chk">✓</span>' : ''}
               </div>`).join('')}
           </div>`
        : '';
      html += `
        <div class="menu-item model-row${hasEff ? ' has-sub' : ''}${isSel ? ' sel' : ''}" data-id="${escapeHtml(x.id)}">
          <span class="model-row-name">${escapeHtml(shortModelLabel(x.label))}</span>
          ${isSel ? '<span class="chk">✓</span>' : ''}
          ${hasEff ? '<span class="sub-caret">›</span>' : ''}
          ${effFlyout}
        </div>`;
    }
    menu!.innerHTML = html;

    // Click a model name → select that model, keep its default/last effort, close.
    menu!.querySelectorAll<HTMLElement>('.model-row').forEach(row => {
      row.querySelector<HTMLElement>('.model-row-name')?.addEventListener('click', (e) => {
        e.stopPropagation();
        applyModel(row.dataset.id!);
        menu!.hidden = true;
      });
    });
    // Click an effort in a flyout → select that model + effort, close.
    menu!.querySelectorAll<HTMLElement>('.sub-item').forEach(it => {
      it.addEventListener('click', (e) => {
        e.stopPropagation();
        applyModel(it.dataset.id!);
        applyEffort(it.dataset.eff!);
        menu!.hidden = true;
      });
    });

    // Hover a model row → position its flyout (fixed) so it escapes the
    // scrollable menu and never gets clipped. A short close delay bridges the
    // gap between the row and the flyout so the cursor can travel across it.
    let openSub: HTMLElement | null = null;
    let closeTimer: number | undefined;
    const closeNow = () => { if (openSub) { openSub.classList.remove('open'); openSub = null; } };
    const scheduleClose = () => { window.clearTimeout(closeTimer); closeTimer = window.setTimeout(closeNow, 160); };
    const cancelClose = () => window.clearTimeout(closeTimer);

    menu!.querySelectorAll<HTMLElement>('.model-row.has-sub').forEach(row => {
      const sub = row.querySelector<HTMLElement>('.submenu');
      if (!sub) return;
      const open = () => {
        cancelClose();
        if (openSub && openSub !== sub) openSub.classList.remove('open');
        const r = row.getBoundingClientRect();
        sub.style.left = `${r.right + 4}px`;
        sub.style.top = `${r.top - 6}px`;
        sub.classList.add('open');
        const h = sub.offsetHeight || 180;
        if (r.top - 6 + h > window.innerHeight - 8) {
          sub.style.top = `${Math.max(8, window.innerHeight - 8 - h)}px`;
        }
        openSub = sub;
      };
      row.addEventListener('mouseenter', open);
      row.addEventListener('mouseleave', scheduleClose);
      sub.addEventListener('mouseenter', cancelClose);
      sub.addEventListener('mouseleave', scheduleClose);
    });
  }
}

function wireNewChat(): void {
  const btn = document.getElementById('newChatBtn');
  btn?.addEventListener('click', () => newChat());
}

/** Start a brand-new conversation: fresh id, cleared thread, back to Home. */
function newChat(): void {
  const fresh = 'c-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
  setConversationId(fresh);
  if (_msgList) { _msgList.innerHTML = ''; delete _msgList.dataset.cleared; _msgList.style.display = 'none'; }
  if (_emptyState) _emptyState.style.display = '';
  setIdle(true);
  goToDomain('chat');
  _composer?.focus();
}

// ─── real data ──────────────────────────────────────────────────

let _currentEmail: string | null = null;
const EMAIL_KEY = 'crbuddy.email';

async function hydrateRealData(): Promise<void> {
  // Email priority: saved value → backend default (CRBUDDY_EMAIL). The user
  // can override it any time via the My work email box.
  let email = localStorage.getItem(EMAIL_KEY);
  if (!email) {
    try {
      const health = await fetchHealth();
      email = health.defaultEmail ?? null;
    } catch (err) {
      console.warn('crbuddy: backend not reachable', err);
    }
  }
  wireWorkEmail(email ?? '');
  if (email) {
    _currentEmail = email;
    await refreshWorkView();
  }
}

/** Wire the My work email input + Reload button. */
function wireWorkEmail(initial: string): void {
  const input = document.getElementById('workEmail') as HTMLInputElement | null;
  const btn = document.getElementById('workReload');
  if (!input || !btn) return;
  input.value = initial;

  const go = () => {
    const email = input.value.trim();
    if (!email) return;
    localStorage.setItem(EMAIL_KEY, email);
    _currentEmail = email;
    void refreshWorkView();
  };
  btn.addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}

let _workReqSeq = 0;

async function refreshWorkView(): Promise<void> {
  const view = document.querySelector<HTMLElement>('.view[data-view="work"]');
  if (!view) return;
  const meta = view.querySelector<HTMLElement>('.work-meta');

  if (!_currentEmail) {
    if (meta) meta.textContent = 'enter your email and hit Reload';
    return;
  }

  // Only the latest call may write the result — refreshWorkView fires from
  // hydrate, the Reload button, and every tab activation, so stale/aborted
  // overlapping requests must not clobber a successful one.
  const seq = ++_workReqSeq;
  if (meta) meta.textContent = `loading from Gerrit for ${_currentEmail}…`;
  try {
    const data = await fetchWork(_currentEmail);
    if (seq !== _workReqSeq) return; // superseded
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
    if (seq !== _workReqSeq) return; // a newer request is in flight; ignore this error
    if (meta) meta.textContent = `failed to load: ${String(err)}`;
    console.error('[crbuddy] refreshWorkView failed:', err);
  }
}

const STATUS_LABEL: Record<string, string> = { NEW: 'open', MERGED: 'merged', ABANDONED: 'abandoned' };

function renderWorkRows(rows: WorkRow[]): void {
  const pane = document.querySelector<HTMLElement>('.view[data-view="work"] .work-pane[data-pane="cls"]');
  if (!pane) return;
  // Clear previous rows + group headers.
  pane.innerHTML = '';

  // Groups: review queue (others' CLs waiting on me) → my open → reviewed
  // (CLs I voted on) → my merged → my abandoned.
  const owned = (r: WorkRow) => r.role !== 'reviewer' && r.role !== 'reviewed';
  const buckets: Record<string, WorkRow[]> = {
    REVIEW:    rows.filter(r => r.role === 'reviewer'),
    NEW:       rows.filter(r => owned(r) && r.status === 'NEW'),
    REVIEWED:  rows.filter(r => r.role === 'reviewed'),
    MERGED:    rows.filter(r => owned(r) && r.status === 'MERGED'),
    ABANDONED: rows.filter(r => owned(r) && r.status === 'ABANDONED'),
  };
  const order: { key: string; label: string }[] = [
    { key: 'REVIEW',    label: 'awaiting your review' },
    { key: 'NEW',       label: 'open' },
    { key: 'REVIEWED',  label: 'reviewed' },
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
function updateWorkTabBadge(count: number): void {
  const nav = document.querySelector('.nav-item[data-view="work"] .count');
  if (nav) nav.textContent = String(count);
}

// ─── sessions view ──────────────────────────────────────────────

function relativeTime(ms: number): string {
  const d = Date.now() - ms;
  const m = Math.round(d / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

async function refreshSessionsView(): Promise<void> {
  const screen = document.querySelector<HTMLElement>('.screen[data-screen="sessions"]');
  const meta = screen?.querySelector<HTMLElement>('.sessions-meta');
  const list = screen?.querySelector<HTMLElement>('.sessions-list');
  if (!list) return;
  if (meta) meta.textContent = 'loading…';
  try {
    const { sessions } = await fetchSessions();
    const count = document.querySelector<HTMLElement>('.ctx[data-ctx="sessions"] .all-sess-count');
    if (count) count.textContent = `${sessions.length} total`;
    if (meta) {
      meta.textContent = sessions.length
        ? `${sessions.length} conversation${sessions.length === 1 ? '' : 's'}`
        : 'no conversations yet — start one in chat';
    }
    list.innerHTML = sessions.map(s => `
      <div class="sess-card" data-cid="${escapeHtml(s.id)}">
        <span class="sess-dot"></span>
        <div class="sess-card-body"><div class="sess-card-title">${escapeHtml(s.title)}</div><div class="sess-card-sub">${s.turns} turn${s.turns === 1 ? '' : 's'} · ${escapeHtml(relativeTime(s.lastUsedAt))}</div></div>
        <span class="sess-card-go">→</span>
      </div>`).join('');
    list.querySelectorAll<HTMLElement>('.sess-card').forEach(row => {
      row.addEventListener('click', () => {
        const cid = row.dataset.cid;
        if (cid) { goToDomain('chat'); void resumeSession(cid); }
      });
    });
  } catch (err) {
    if (meta) meta.textContent = `failed to load: ${String(err)}`;
  }
}

async function refreshToolsView(): Promise<void> {
  const pane = document.querySelector<HTMLElement>('.screen[data-screen="lib"] [data-lib-pane="tools"]');
  const meta = pane?.querySelector<HTMLElement>('.tools-meta');
  const list = pane?.querySelector<HTMLElement>('.tools-list');
  if (!list) return;
  if (meta) meta.textContent = 'loading…';
  try {
    const tools = await fetchTools();
    if (meta) {
      meta.textContent = tools.length
        ? `${tools.length} tool${tools.length === 1 ? '' : 's'} the model can call on its own`
        : 'no tools enabled yet';
    }
    list.innerHTML = tools.map(t => `
      <div class="card">
        <div class="card-top">
          <div class="card-ic t">⚒</div>
          <div><div class="card-name">${escapeHtml(t.name)}</div><div class="card-tag">${escapeHtml(t.label)}</div></div>
        </div>
        <div class="card-desc">${escapeHtml(t.description)}</div>
        ${t.params.length ? `<div class="card-foot">${t.params.map(pp => `<span class="chip-s">${escapeHtml(pp)}</span>`).join('')}</div>` : ''}
      </div>`).join('');
  } catch (err) {
    if (meta) meta.textContent = `failed to load: ${String(err)}`;
  }
}

// "Add tool/agent/skill" buttons are placeholders until their backends exist.
function wireSoonButtons(): void {
  document.querySelectorAll<HTMLElement>('[data-soon]').forEach((el) => {
    el.addEventListener('click', () => window.alert('Coming soon — custom tools / agents / skills are on the roadmap.'));
  });
}

// Settings: fill bridge/model/account from /api/health (read-only).
async function refreshSettings(): Promise<void> {
  try {
    const h = await fetchHealth();
    const setText = (sel: string, v: string) => { const el = document.querySelector<HTMLElement>(sel); if (el) el.textContent = v; };
    setText('.set-bridge', h.bridge?.baseURL ?? 'not configured');
    setText('.set-default-model', h.bridge?.model ?? '—');
    const mail = h.defaultEmail || 'local workspace';
    setText('#setMail', mail);
    setText('#popMail', mail);
  } catch { /* backend offline */ }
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

const DOMAINS: DomainKey[] = ['chat', 'sessions', 'flow', 'lib', 'auto', 'set'];
let _activate: (d: DomainKey) => void = () => {};

function wireNav(): void {
  const railBtns = $$('.rail-btn[data-dom]');
  const ctxPanels = $$<HTMLElement>('.ctx[data-ctx]');
  const screens = $$<HTMLElement>('.screen[data-screen]');

  const activate = (d: DomainKey) => {
    railBtns.forEach((x) => x.classList.toggle('active', (x as HTMLElement).dataset.dom === d));
    ctxPanels.forEach((x) => x.classList.toggle('hidden', (x as HTMLElement).dataset.ctx !== d));
    screens.forEach((x) => x.classList.toggle('show', (x as HTMLElement).dataset.screen === d));
    if (location.hash !== `#${d}`) history.replaceState(null, '', `#${d}`);
    if (d === 'chat') void refreshProjectTree();
    if (d === 'sessions') void refreshSessionsView();
    if (d === 'lib') void refreshToolsView();
    if (d === 'set') void refreshSettings();
  };
  _activate = activate;

  railBtns.forEach((it) => {
    it.addEventListener('click', () => {
      const d = (it as HTMLElement).dataset.dom as DomainKey | undefined;
      if (d) activate(d);
    });
  });
  document.querySelectorAll<HTMLElement>('.pop-item[data-dom]').forEach((it) => {
    it.addEventListener('click', () => { const d = it.dataset.dom as DomainKey; if (d) activate(d); });
  });

  activate('chat');
  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '') as DomainKey;
    if (DOMAINS.includes(h)) activate(h);
  });

  wireLibTabs();
  wireProfilePop();
  wireCmdk();
  wireChatCtx();
  wireFlowNodes();
}

function goToDomain(d: DomainKey): void { _activate(d); }

function wireLibTabs(): void {
  const tabs = $$<HTMLElement>('.ctx[data-ctx="lib"] .lib-tab');
  const panes = $$<HTMLElement>('.screen[data-screen="lib"] [data-lib-pane]');
  tabs.forEach((t) => t.addEventListener('click', () => {
    const name = t.dataset.lib;
    tabs.forEach((x) => x.classList.toggle('active', x === t));
    panes.forEach((pp) => pp.classList.toggle('hidden', (pp as HTMLElement).dataset.libPane !== name));
  }));
}

function wireProfilePop(): void {
  const btn = document.getElementById('profileBtn');
  const pop = document.getElementById('profilePop');
  if (!btn || !pop) return;
  btn.addEventListener('click', (e) => { e.stopPropagation(); pop.classList.toggle('show'); });
  pop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => pop.classList.remove('show'));
}

function wireCmdk(): void {
  const overlay = document.getElementById('cmdkOverlay');
  const input = document.getElementById('cmdkInput') as HTMLInputElement | null;
  const railSearch = document.getElementById('railSearch');
  if (!overlay) return;
  const open = () => { overlay.classList.add('show'); void renderCmdk(); setTimeout(() => input?.focus(), 30); };
  const close = () => overlay.classList.remove('show');
  railSearch?.addEventListener('click', open);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); open(); }
    if (e.key === 'Escape') close();
  });
  input?.addEventListener('input', () => void renderCmdk(input.value));
}

async function renderCmdk(query = ''): Promise<void> {
  const list = document.getElementById('cmdkList');
  if (!list) return;
  const q = query.trim().toLowerCase();
  const match = (str: string) => !q || str.toLowerCase().includes(q);
  let html = '';
  try {
    const { sessions } = await fetchSessions();
    const hits = sessions.filter((x) => match(x.title)).slice(0, 6);
    if (hits.length) {
      html += '<div class="cmdk-group">Sessions</div>';
      html += hits.map((x) => `<div class="cmdk-item" data-cid="${escapeHtml(x.id)}"><svg class="ck-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8.38 8.38 0 0 1-8.9 8.4 9 9 0 0 1-4.1-.9L3 21l1.9-5a8.5 8.5 0 0 1-.9-3.9 8.38 8.38 0 0 1 8.4-8.9 8.5 8.5 0 0 1 8.5 8.3z"/></svg><span class="ck-t">${escapeHtml(x.title)}</span><span class="ck-meta">${x.turns} turns</span></div>`).join('');
    }
  } catch { /* offline */ }
  try {
    const tools = await fetchTools();
    const hits = tools.filter((t) => match(t.name) || match(t.label)).slice(0, 6);
    if (hits.length) {
      html += '<div class="cmdk-group">Tools</div>';
      html += hits.map((t) => `<div class="cmdk-item" data-dom="lib"><svg class="ck-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg><span class="ck-t">${escapeHtml(t.name)}</span><span class="ck-meta">tool</span></div>`).join('');
    }
  } catch { /* offline */ }
  if (!html) html = '<div class="cmdk-empty">No matches</div>';
  list.innerHTML = html;
  list.querySelectorAll<HTMLElement>('.cmdk-item').forEach((it) => it.addEventListener('click', () => {
    document.getElementById('cmdkOverlay')?.classList.remove('show');
    const cid = it.dataset.cid; const dom = it.dataset.dom as DomainKey | undefined;
    if (cid) { goToDomain('chat'); void resumeSession(cid); }
    else if (dom) goToDomain(dom);
  }));
}

// Project -> session tree in the chat ctx panel.
let _projects: Project[] = [];

async function refreshProjectTree(): Promise<void> {
  const tree = document.querySelector<HTMLElement>('.ctx[data-ctx="chat"] .proj-tree');
  if (!tree) return;
  try {
    _projects = await fetchProjects();
    const q = (document.querySelector<HTMLInputElement>('.ctx[data-ctx="chat"] .sess-search')?.value ?? '').trim().toLowerCase();
    tree.innerHTML = renderProjectTree(filterProjects(_projects, q), !!q);
    wireProjectTree(tree);
  } catch {
    tree.innerHTML = '<div class="work-meta" style="padding:12px 10px">projects unavailable</div>';
  }
}

function filterProjects(projects: Project[], q: string): Project[] {
  if (!q) return projects;
  return projects
    .map((p) => ({ ...p, sessions: p.sessions.filter((s) => s.title.toLowerCase().includes(q)) }))
    .filter((p) => p.sessions.length > 0);
}

// Workflow DAG: clicking a node updates the inspector (placeholder data; Stage 4).
const FLOW_NODES: Record<string, { ic: string; name: string; role: string; state: 'run' | 'done' | 'wait'; label: string }> = {
  planner:  { ic: '◇', name: 'Planner',    role: 'decompose task',        state: 'done', label: 'Done' },
  reviewer: { ic: '◆', name: 'Reviewer',   role: 'read diff · find issues', state: 'run',  label: 'Running' },
  linter:   { ic: '◆', name: 'Linter',     role: 'run cpplint',           state: 'run',  label: 'Running' },
  fixer:    { ic: '◆', name: 'Fixer',      role: 'apply fixes',           state: 'wait', label: 'Waiting' },
  sum:      { ic: '◇', name: 'Summarizer', role: 'write report',          state: 'wait', label: 'Waiting' },
};

function wireFlowNodes(): void {
  const nodes = $$<HTMLElement>('.screen[data-screen="flow"] .node');
  const stateColor: Record<string, string> = { run: 'var(--cyan)', done: 'var(--green)', wait: 'var(--amber)' };
  nodes.forEach((n) => n.addEventListener('click', () => {
    const key = n.dataset.node ?? '';
    const d = FLOW_NODES[key];
    if (!d) return;
    nodes.forEach((x) => x.classList.remove('sel'));
    n.classList.add('sel');
    const set = (id: string, v: string) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('ispIc', d.ic); set('ispName', d.name); set('ispRole', d.role);
    const badge = document.getElementById('ispBadge');
    if (badge) {
      badge.className = `badge ${d.state}`;
      badge.innerHTML = `<span class="st-dot" style="background:${stateColor[d.state]}"></span> ${d.label}`;
    }
  }));
}

// New-project button + session search box in the chat ctx panel.
function wireChatCtx(): void {
  const newBtn = document.getElementById('newProjectBtn');
  newBtn?.addEventListener('click', async () => {
    const name = window.prompt('Project name')?.trim();
    if (!name) return;
    await createProject(name);
    await refreshProjectTree();
  });
  const search = document.querySelector<HTMLInputElement>('.ctx[data-ctx="chat"] .sess-search');
  search?.addEventListener('input', () => {
    const tree = document.querySelector<HTMLElement>('.ctx[data-ctx="chat"] .proj-tree');
    if (!tree) return;
    const q = search.value.trim().toLowerCase();
    tree.innerHTML = renderProjectTree(filterProjects(_projects, q), !!q);
    wireProjectTree(tree);
  });
}

function renderProjectTree(projects: Project[], allOpen = false): string {
  if (!projects.length) return '<div class="work-meta" style="padding:12px 10px">no conversations yet — start one</div>';
  return projects.map((p, i) => {
    const open = (allOpen || i === 0) ? ' open' : '';
    const sessions = p.sessions.map((sx) => `
      <div class="sess" data-cid="${escapeHtml(sx.id)}">
        <span class="sess-dot${sx.running ? ' run' : ''}"></span>
        <div class="sess-body"><div class="sess-title">${escapeHtml(sx.title)}</div><div class="sess-sub">${sx.turns} turns</div></div>
        <span class="sess-time">${escapeHtml(relativeTime(sx.lastUsedAt))}</span>
      </div>`).join('');
    return `
      <div class="proj${open}">
        <div class="proj-head">
          <svg class="proj-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="proj-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke-linejoin="round"/></svg></span>
          <div class="proj-name">${escapeHtml(p.name)}</div><span class="proj-count">${p.sessionCount}</span>
        </div>
        <div class="proj-sessions"><div class="proj-sessions-inner">${sessions || '<div class="sess-sub" style="padding:6px 9px">empty</div>'}</div></div>
      </div>`;
  }).join('');
}

function wireProjectTree(tree: HTMLElement): void {
  tree.querySelectorAll<HTMLElement>('.proj-head').forEach((h) => {
    h.addEventListener('click', () => h.parentElement?.classList.toggle('open'));
  });
  tree.querySelectorAll<HTMLElement>('.sess').forEach((row) => {
    row.addEventListener('click', () => {
      const cid = row.dataset.cid;
      if (cid) { tree.querySelectorAll('.sess.active').forEach((x) => x.classList.remove('active')); row.classList.add('active'); void resumeSession(cid); }
    });
  });
}

// ─── suggestions + composer ─────────────────────────────────────

let _emptyState!: HTMLElement;
let _msgList!: HTMLElement;
let _composer!: HTMLTextAreaElement;
let _streaming = false;

/**
 * One stable conversation id per browser-tab session, so multi-turn memory
 * survives navigation between views (and page reloads within the tab).
 */
function conversationId(): string {
  let id = sessionStorage.getItem('crbuddy.conversationId');
  if (!id) {
    id = 'c-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
    sessionStorage.setItem('crbuddy.conversationId', id);
  }
  return id;
}

function setConversationId(id: string): void {
  sessionStorage.setItem('crbuddy.conversationId', id);
}

/**
 * Resume a past conversation: switch the active id, jump to Home, and replay
 * its transcript so you see the previous turns. The server still holds the
 * Agent's memory, so the next message continues seamlessly.
 */
async function resumeSession(id: string): Promise<void> {
  setConversationId(id);
  goToDomain('chat');
  // Reset the visible thread, then replay.
  setIdle(false);
  _emptyState.style.display = 'none';
  _msgList.innerHTML = '';
  _msgList.dataset.cleared = 'true';
  _msgList.style.display = 'block';
  try {
    const { fetchTranscript } = await import('./backend.js');
    const msgs = await fetchTranscript(id);
    for (const m of msgs) {
      if (m.role === 'user') {
        appendUserMessage(m.text);
      } else {
        const a = appendAgentMessage();
        a.stopThinking();
        const p = document.createElement('p');
        p.textContent = m.text;
        a.body.appendChild(p);
      }
    }
    scrollChatToBottom();
  } catch {
    // If the conversation is gone (server restarted), just start fresh.
    _msgList.innerHTML = '';
    _msgList.style.display = 'none';
    _emptyState.style.display = '';
  }
  _composer?.focus();
}

function chatWrap(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.screen[data-screen="chat"] .chat-wrap');
}

/** Centered welcome+composer state, before any message. */
function setIdle(on: boolean): void {
  const w = chatWrap();
  if (w) w.classList.toggle('idle', on);
}

function ensureChatVisible(): void {
  const wrap = chatWrap();
  const wasIdle = wrap?.classList.contains('idle');
  _emptyState.style.display = 'none';
  if (_msgList.dataset.cleared !== 'true') {
    _msgList.innerHTML = '';
    _msgList.dataset.cleared = 'true';
  }
  _msgList.style.display = 'block';
  if (wasIdle) {
    wrap?.classList.remove('idle');
    // play the one-shot drop animation as the composer moves to the bottom
    const cw = document.querySelector<HTMLElement>('.screen[data-screen="chat"] .composer-wrap');
    if (cw) {
      cw.classList.remove('drop');
      void cw.offsetWidth; // reflow to restart the animation
      cw.classList.add('drop');
    }
  }
}

function appendUserMessage(text: string): void {
  const div = document.createElement('div');
  div.className = 'msg msg-user';
  const bubble = document.createElement('div');
  bubble.className = 'bubble-user';
  bubble.textContent = text;
  div.appendChild(bubble);
  _msgList.appendChild(div);
  scrollChatToBottom();
}

interface AgentHandle {
  body: HTMLElement;
  thinking: HTMLElement;
  addTool(name: string): HTMLElement;
  stopThinking(): void;
}

function appendAgentMessage(): AgentHandle {
  const div = document.createElement('div');
  div.className = 'msg msg-assistant';
  const body = document.createElement('div');
  body.className = 'bubble-assistant';

  // Thinking indicator: three bouncing dots, shown until the first delta.
  const thinking = document.createElement('div');
  thinking.className = 'thinking';
  thinking.innerHTML = '<span></span><span></span><span></span>';
  body.appendChild(thinking);

  div.appendChild(body);
  _msgList.appendChild(div);
  scrollChatToBottom();

  let thinkingGone = false;
  return {
    body,
    thinking,
    stopThinking() {
      if (!thinkingGone) {
        thinking.remove();
        thinkingGone = true;
      }
    },
    addTool(toolName: string) {
      const t = document.createElement('div');
      t.className = 'tool-call';
      const b = document.createElement('b');
      b.textContent = toolName;
      t.appendChild(b);
      body.insertBefore(t, thinking);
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
  syncSendBtn();
  ensureChatVisible();
  appendUserMessage(text);
  const agent = appendAgentMessage();
  // The streamed text accumulates into a single <p>, created lazily once the
  // first real token arrives (so the thinking dots show until then).
  let textParagraph: HTMLParagraphElement | null = null;
  let wroteText = false;
  const writer = (chunk: string) => {
    agent.stopThinking();
    let p = textParagraph;
    if (!p) {
      p = document.createElement('p');
      agent.body.appendChild(p);
      textParagraph = p;
    }
    p.textContent = (p.textContent ?? '') + chunk;
    wroteText = true;
    scrollChatToBottom();
  };

  try {
    const { streamChat } = await import('./backend.js');
    for await (const ev of streamChat(text, conversationId(), chatOpts())) {
      switch (ev.kind) {
        case 'agent':
          break;
        case 'tool':
          agent.addTool(ev.args ? `${ev.name}(${ev.args})` : ev.name);
          break;
        case 'tool_end':
          break;
        case 'delta':
          writer(ev.text);
          break;
        case 'error': {
          writer((wroteText ? '\n\n' : '') + `⚠ ${ev.message}`);
          break;
        }
        case 'done':
          break;
      }
    }
    agent.stopThinking();
  } catch (err) {
    writer(`\n⚠ ${String(err instanceof Error ? err.message : err)}`);
  } finally {
    _streaming = false;
    _composer.disabled = false;
    syncSendBtn();
    _composer.focus();
  }
}

let _sendBtn!: HTMLButtonElement;

function syncSendBtn(): void {
  if (!_sendBtn) return;
  _sendBtn.disabled = _streaming || _composer.value.trim().length === 0;
}

function submitComposer(): void {
  const text = _composer.value.trim();
  if (!text || _streaming) return;
  _composer.value = '';
  _composer.style.height = 'auto';
  syncSendBtn();
  void sendPrompt(text);
}

function wireSuggestionsAndComposer(): void {
  _emptyState = $('#emptyState');
  _msgList    = $('#msgList');
  _composer   = $<HTMLTextAreaElement>('#composerInput');
  _sendBtn    = $<HTMLButtonElement>('#sendBtn');

  _composer.addEventListener('keydown', (e) => {
    // While an IME is composing (e.g. typing pinyin / selecting a candidate),
    // Enter confirms the candidate — it must NOT send. isComposing covers
    // modern browsers; keyCode 229 is the legacy signal for the same state.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e as any).keyCode !== 229) {
      e.preventDefault();
      submitComposer();
    }
  });

  _composer.addEventListener('input', () => {
    _composer.style.height = 'auto';
    _composer.style.height = Math.min(_composer.scrollHeight, 160) + 'px';
    syncSendBtn();
  });

  _sendBtn.addEventListener('click', submitComposer);

  syncSendBtn();
  _composer.focus();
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
