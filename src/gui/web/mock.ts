// Mock data — the GUI runs entirely off these arrays until the backend
// is wired up. Each export is shaped to match src/gui/web/types.ts and is
// trivially replaceable by a fetch() call later.

import type {
  Agent,
  ChatMessage,
  InboxItem,
  NowItem,
  SessionRow,
  SuggestCard,
  WorkRow,
} from './types.js';

export const AGENTS: Agent[] = [
  { key: 'watcher',  name: 'Watcher',  role: 'oncall',   status: 'idle' },
  { key: 'explorer', name: 'Explorer', role: 'codebase', status: 'working' },
  { key: 'reviewer', name: 'Reviewer', role: 'review',   status: 'wait' },
  { key: 'fixer',    name: 'Fixer',    role: 'draft CL', status: 'idle' },
];

export const SUGGESTIONS: SuggestCard[] = [
  {
    title: 'Review my diff',
    sub: 'Reviewer scans local changes',
    prompt: 'Review my current diff before I upload.',
  },
  {
    title: "What's on my plate today?",
    sub: 'Watcher summarizes CLs + bugs',
    prompt: "What's on my plate today?",
  },
  {
    title: 'Trace a function',
    sub: 'Explorer follows the call chain',
    prompt: 'Trace NavigationRequest::OnResponseStarted',
  },
  {
    title: 'Investigate a bug',
    sub: 'Team triages end-to-end',
    prompt: 'Investigate crbug/41499821 and propose a fix.',
  },
];

export const DEMO_CONVERSATION: ChatMessage[] = [
  {
    author: 'user',
    name: 'You',
    time: 'just now',
    blocks: [{ kind: 'p', html: 'Investigate crbug/41499821 and propose a fix.' }],
  },
  {
    author: 'orch',
    name: 'crbuddy',
    time: 'routing',
    blocks: [{
      kind: 'p',
      html: "On it. I'll have <b>Watcher</b> pull the bug, <b>Explorer</b> find the suspect code, then ask <b>Reviewer</b> to draft a fix approach. I'll come back when there's something to decide.",
    }],
  },
  {
    author: 'watcher',
    name: 'Watcher',
    time: '8s',
    blocks: [
      { kind: 'tool', html: '<b>issuetracker.get</b>(41499821)' },
      { kind: 'p',    html: 'P1 · crash in <code>NavigationRequest::OnFailure</code>. Assigned to you 4h ago. 3 dupes pending. Latest stack trace attached.' },
    ],
  },
  {
    author: 'explorer',
    name: 'Explorer',
    time: 'working…',
    blocks: [
      { kind: 'tool', html: '<b>codesearch</b>("NavigationRequest::OnFailure")' },
      { kind: 'tool', html: '<b>git.blame</b>(navigation_request.cc:4128)' },
      { kind: 'p',    html: 'Found it. <a class="ref" href="#">content/browser/renderer_host/navigation_request.cc:4128</a>. Last touched by <code>cl/5820112</code> 6 days ago by <code>@abc</code>. Two similar past bugs: <a class="ref" href="#">crbug/40912334</a> (fixed) and <a class="ref" href="#">crbug/40887122</a> (dupe).' },
    ],
  },
  {
    author: 'reviewer',
    name: 'Reviewer',
    time: 'just now',
    blocks: [{
      kind: 'p',
      html: 'The crash is a null deref on <code>response_</code> at <code>:4131</code>. Cleanest fix: null-check before deref, log a UMA so we know how often this hits. Want me to hand it to <b>Fixer</b> to draft the CL?',
    }],
    actions: [
      { label: 'Hand to Fixer', kbd: '↵', primary: true },
      { label: 'Show diff preview' },
      { label: 'Discuss' },
    ],
  },
];

export const NOW_ITEMS: NowItem[] = [
  { agent: 'Explorer', what: 'Tracing call chain', detail: 'codesearch · 3 hits · 1.2s', status: 'working' },
];

export const INBOX_ITEMS: InboxItem[] = [
  {
    id: 'inbox-1',
    kind: 'approve',
    title: 'Approve CL upload',
    sub: 'Fixer · disable BrowserTest.NavigationTimingFlaky',
    severity: 'red',
    age: '20m',
  },
  {
    id: 'inbox-2',
    kind: 'confirm',
    title: 'Confirm bug owner change',
    sub: 'Watcher · crbug/41499821 → you',
    severity: 'yellow',
    age: '4h',
  },
  {
    id: 'inbox-3',
    kind: 'review',
    title: 'Reviewer reply draft',
    sub: 'cl/5821043 · 3 comments addressed',
    severity: 'accent',
    age: '1h',
  },
];

export const RECENT_SESSIONS: SessionRow[] = [
  { id: 's-1', title: 'Investigate crbug/41499821',         agents: 'Explorer + Reviewer', age: '5 min ago',  status: 'live' },
  { id: 's-2', title: 'Flake disable draft',                agents: 'Fixer',               age: '20 min ago', status: 'live' },
  { id: 's-3', title: 'Refactor scoped_refptr in scheduler', agents: 'all four',           age: '2h ago',     status: 'ok'   },
  { id: 's-4', title: 'Trace BackForwardCache restore',     agents: 'Explorer',            age: 'yesterday',  status: 'ok'   },
];

export const WORK_ROWS: WorkRow[] = [
  { ref: 'crbug/41499821', refKind: 'bug', priority: 'P1', title: 'Crash in NavigationRequest::OnFailure',           who: 'Explorer probing',   age: '4h'  },
  { ref: 'cl/5821043',     refKind: 'cl',  priority: 'cl', title: 'Refactor scoped_refptr usage in scheduler',       who: '3 review comments',  age: '2h'  },
  { ref: 'cl/5820901',     refKind: 'cl',  priority: 'cl', title: 'Add metric for bf-cache restore time',            who: 'CQ running',         age: '12m' },
  { ref: 'crbug/41499104', refKind: 'bug', priority: 'P2', title: 'Flaky: NavigationTimingFlaky in browser_tests',    who: 'Fixer drafted',      age: '20m' },
  { ref: 'crbug/41498822', refKind: 'bug', priority: 'P2', title: 'Memory leak when re-entering bf-cache',            who: '—',                  age: '1d'  },
  { ref: 'cl/5819772',     refKind: 'cl',  priority: 'cl', title: 'Cleanup of deprecated base::Bind callsites',       who: 'awaiting owner',     age: '1d'  },
  { ref: 'crbug/41497231', refKind: 'bug', priority: 'P3', title: 'Improve docs for NavigationThrottle',              who: '—',                  age: '3d'  },
  { ref: 'crbug/41494012', refKind: 'bug', priority: 'P3', title: 'TODO: simplify CommitDeferringCondition',          who: '—',                  age: '1w'  },
];

export const CHECK_SEQUENCE = [
  { key: 'git',    label: 'found',      delayMs: 600 },
  { key: 'gcloud', label: 'valid · 7d', delayMs: 700 },
  { key: 'gerrit', label: '200 OK',     delayMs: 900 },
  { key: 'issue',  label: '200 OK',     delayMs: 800 },
] as const;

export const OAUTH_DEMO_URL =
  'https://accounts.google.com/o/oauth2/v2/auth?client_id=crbuddy.apps&redirect_uri=http://localhost:8976/cb&scope=email%20…&state=a8f3';
