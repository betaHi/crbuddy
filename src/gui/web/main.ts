// Entry point: mounts the shell, wires interactivity.
// Interactive behavior is a direct port of docs/prototype.html's <script>
// section, refactored for TypeScript modularity.

import { fetchHealth, fetchWork } from './backend.js';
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
  const wrap = document.querySelector<HTMLElement>('.view[data-view="work"] .work-wrap');
  if (!wrap) return;
  // Drop old rows and group headers, keep title/meta/tabs.
  wrap.querySelectorAll('.row, .work-group').forEach(el => el.remove());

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

  const tabs = wrap.querySelector('.tabs');
  if (!tabs) return;

  let html = '';
  for (const g of order) {
    const list = buckets[g.key];
    if (!list || list.length === 0) continue;
    html += `<div class="work-group">${escapeHtml(g.label)} <span class="work-group-count">${list.length}</span></div>`;
    // most recent first within a bucket (sort by ISO tooltip if present)
    list.sort((a, b) => (b.ageTooltip ?? '').localeCompare(a.ageTooltip ?? ''));
    html += list.map(workRowHtml).join('');
  }
  tabs.insertAdjacentHTML('afterend', html);

  // Wire row clicks → open in browser.
  wrap.querySelectorAll<HTMLElement>('.row[data-url]').forEach(row => {
    row.addEventListener('click', () => {
      const url = row.dataset.url;
      if (url) window.open(url, '_blank', 'noopener');
    });
  });
}

function workRowHtml(r: WorkRow): string {
  const statusKey = r.status ?? '';
  const statusLabel = STATUS_LABEL[statusKey] ?? statusKey.toLowerCase();
  const statusClass = statusKey === 'NEW' ? 'st-new' : statusKey === 'MERGED' ? 'st-merged' : statusKey === 'ABANDONED' ? 'st-aband' : '';
  const clickable = r.url ? `data-url="${escapeHtml(r.url)}"` : '';
  const cursor = r.url ? '' : ' style="cursor:default"';
  const tip = r.ageTooltip ? ` title="${escapeHtml(r.ageTooltip)}"` : '';
  return `
    <div class="row row-cl" ${clickable}${cursor}>
      <div class="ref">${escapeHtml(r.ref)}</div>
      <div class="cl-status ${statusClass}">${escapeHtml(statusLabel)}</div>
      <div class="title">${escapeHtml(r.title)}</div>
      <div class="who">${escapeHtml(r.who)}</div>
      <div class="age"${tip}>${escapeHtml(r.age)}</div>
    </div>`;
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

function revealDemoConversation(): void {
  _emptyState.style.display = 'none';
  _msgList.style.display = 'block';
  _composer.value = '';
}

function wireSuggestionsAndComposer(): void {
  _emptyState = $('#emptyState');
  _msgList    = $('#msgList');
  _composer   = $<HTMLTextAreaElement>('#composerInput');

  $$('.suggest').forEach((s) => {
    s.addEventListener('click', () => {
      const text = (s as HTMLElement).dataset.prompt ?? '';
      _composer.value = text;
      revealDemoConversation();
    });
  });

  _composer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (_composer.value.trim()) revealDemoConversation();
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
