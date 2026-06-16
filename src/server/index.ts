// Express bootstrap. Serves /api/* routes for the GUI dev server (which
// proxies these through Vite). No auth in v0.1 — only public endpoints.

import express from 'express';
import {
  GERRIT_BASE,
  getChangeComments,
  listOpenOwnedCLs,
  listOwnedBugRefs,
  listOwnedCLs,
  listReviewQueue,
  listReviewedByMe,
} from './clients/gerrit.js';
import type { GerritChange } from './clients/gerrit.js';
import { getIssues, issueTrackerReady } from './clients/issuetracker.js';
import { agentEventToFrame, collectMessageText } from './chat/events.js';
import { chatRuntimeInfo, listModels, normalizeConversationId } from './chat/runtime.js';
import { describeTools } from './chat/tools.js';
import { clearBusy, getReservedSession, getTranscript, hydrateFromDisk, listSessions, reserve, resetConversation, sessionStats } from './chat/session.js';
import { assignSession, createProject, listProjects } from './chat/projects.js';

const app = express();
app.use(express.json({ limit: '64kb' }));
const PORT = Number(process.env.CRBUDDY_API_PORT ?? 5174);
const DEFAULT_EMAIL = process.env.CRBUDDY_EMAIL ?? '';

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    defaultEmail: DEFAULT_EMAIL || null,
    bridge: {
      baseURL: process.env.ANTHROPIC_BASE_URL ?? null,
      model:   process.env.ANTHROPIC_MODEL ?? null,
    },
    chat: { ...chatRuntimeInfo(), ...sessionStats() },
  });
});

/**
 * POST /api/chat   body: { prompt: string, conversationId?: string }
 * Streams the assistant's response as text/event-stream.
 *
 * Multi-turn memory: pass the same conversationId across requests; the
 * conversation registry (chat/session.ts) reuses one pi-agent-core Agent,
 * so each turn sees the prior ones. Omit it to get a one-off (still works,
 * just no memory).
 *
 * SSE frame shapes are defined in chat/events.ts.
 */
app.post('/api/chat', async (req, res) => {
  const prompt = String((req.body && req.body.prompt) ?? '').trim();
  const rawId = String((req.body && req.body.conversationId) ?? '') || `anon-${Date.now()}`;
  const conversationId = normalizeConversationId(rawId);
  const model = req.body?.model ? String(req.body.model) : undefined;
  const effort = req.body?.effort ? String(req.body.effort) : undefined;
  if (!prompt) {
    res.status(400).json({ error: 'missing prompt' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  let unsubscribe: (() => void) | null = null;
  let finished = false;
  let reserved = false;
  // Tear down only if the *response* closes before we finish normally
  // (i.e. the client actually went away mid-stream). Listening on `req`
  // 'close' is wrong: for a buffered POST it fires once the request body
  // is fully read, which aborts the agent run after its first event.
  res.on('close', () => { if (!finished) { try { unsubscribe?.(); } catch {} } });

  try {
    // Reserve the conversation BEFORE touching any session state. reserve() is
    // synchronous and atomic: a concurrent prompt on the same conversation is
    // rejected here, before turns++/setModel can corrupt the in-flight turn.
    if (!reserve(conversationId, prompt, model, effort)) {
      finished = true;
      send({ kind: 'error', message: 'conversation busy' });
      res.end();
      return;
    }
    reserved = true;
    // Now open the reserved session (restores disk history; applies any pending
    // model/effort change in place, memory preserved).
    const session = await getReservedSession(conversationId);
    send({ kind: 'agent', name: 'crbuddy' });

    let sawDelta = false;
    unsubscribe = session.subscribe((event: any) => {
      const frame = agentEventToFrame(event);
      if (frame) {
        if (frame.kind === 'delta') sawDelta = true;
        send(frame);
      } else if (event?.type === 'message_end' && event.message?.role === 'assistant' && !sawDelta) {
        // Provider returned in one shot instead of streaming — emit final text.
        // Guard on role: AgentSession also emits message_end for the user turn,
        // which must never be echoed back as assistant output.
        const text = collectMessageText(event.message);
        if (text) send({ kind: 'delta', text });
      }
    });

    await session.prompt(prompt);
    finished = true;
    try { unsubscribe?.(); } catch {}
    send({ kind: 'done' });
    res.end();
  } catch (err) {
    finished = true;
    try { unsubscribe?.(); } catch {}
    send({ kind: 'error', message: String(err instanceof Error ? err.message : err) });
    res.end();
  } finally {
    if (reserved) clearBusy(conversationId);
  }
});

/** POST /api/chat/reset { conversationId } — start a fresh conversation. */
app.post('/api/chat/reset', (req, res) => {
  const raw = String((req.body && req.body.conversationId) ?? '');
  if (!raw) return res.status(400).json({ error: 'missing conversationId' });
  const existed = resetConversation(normalizeConversationId(raw));
  res.json({ ok: true, existed });
});

/** GET /api/sessions — chat conversations (live + disk-resident). */
app.get('/api/sessions', (_req, res) => {
  res.json({ sessions: listSessions() });
});

/** GET /api/projects — sessions grouped by project (+ an Unfiled group). */
app.get('/api/projects', async (_req, res) => {
  try {
    res.json({ projects: await listProjects() });
  } catch (err) {
    res.status(500).json({ error: String(err instanceof Error ? err.message : err) });
  }
});

/** POST /api/projects { name } — create a project. */
app.post('/api/projects', async (req, res) => {
  const name = String((req.body && req.body.name) ?? '').trim();
  if (!name) return res.status(400).json({ error: 'missing name' });
  try {
    res.json({ project: await createProject(name) });
  } catch (err) {
    res.status(500).json({ error: String(err instanceof Error ? err.message : err) });
  }
});

/** PUT /api/sessions/:id/project { projectId } — assign a session to a project. */
app.put('/api/sessions/:id/project', async (req, res) => {
  const id = normalizeConversationId(String(req.params.id));
  const projectId = req.body?.projectId ? String(req.body.projectId) : null;
  try {
    await assignSession(id, projectId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: String(err instanceof Error ? err.message : err) });
  }
});

/** GET /api/models — model list from the bridge, normalized for the picker. */
app.get('/api/models', async (_req, res) => {
  try {
    const models = await listModels();
    res.json({ models, default: chatRuntimeInfo().defaultModel });
  } catch (err) {
    // Bridge unreachable / real Anthropic (no /v1/models): degrade gracefully.
    res.json({ models: [], default: chatRuntimeInfo().defaultModel, error: String(err) });
  }
});

/** GET /api/tools — the custom tools crbuddy can call (for the Tools view). */
app.get('/api/tools', (_req, res) => {
  res.json({ tools: describeTools() });
});

/** GET /api/sessions/:id/messages — replay a conversation's transcript. */
app.get('/api/sessions/:id/messages', async (req, res) => {
  try {
    const t = await getTranscript(normalizeConversationId(String(req.params.id)));
    if (t === null) return res.status(404).json({ error: 'conversation not found' });
    res.json({ messages: t });
  } catch (err) {
    // getTranscript now opens the on-disk session (disk I/O) — without this
    // catch a failure would reject the async handler and hang the request
    // (Express 4 has no async error middleware here).
    res.status(500).json({ error: String(err instanceof Error ? err.message : err) });
  }
});

/**
 * GET /api/work?email=<email>
 * Returns every CL the user owns plus the review queue, with status + url
 * so the GUI can group/sort/click-through.
 */
app.get('/api/work', async (req, res) => {
  const email = String(req.query.email ?? DEFAULT_EMAIL);
  if (!email) return res.status(400).json({ error: 'missing email; set CRBUDDY_EMAIL or pass ?email=' });
  try {
    const [owned, reviewing, reviewed] = await Promise.all([
      listOwnedCLs(email, 300),
      listReviewQueue(email, 50),
      listReviewedByMe(email, 50),
    ]);
    // A CL in my open review queue shouldn't also show under "reviewed".
    const queueIds = new Set(reviewing.map(c => c._number));
    res.json({
      email,
      fetchedAt: new Date().toISOString(),
      rows: [
        ...owned.map(c => toRow(c, 'owner')),
        ...reviewing.map(c => toRow(c, 'reviewer')),
        ...reviewed.filter(c => !queueIds.has(c._number)).map(c => toRow(c, 'reviewed')),
      ],
    });
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

/**
 * GET /api/bugs?email=<email>
 * Returns bugs referenced from the user's CLs, enriched with title / status /
 * priority / component fetched from Issue Tracker using local browser cookies.
 * If cookie auth isn't available, returns the raw refs only.
 */
app.get('/api/bugs', async (req, res) => {
  const email = String(req.query.email ?? DEFAULT_EMAIL);
  if (!email) return res.status(400).json({ error: 'missing email' });
  try {
    const refs = await listOwnedBugRefs(email, 150);
    const ids = [...refs.keys()];
    const ready = issueTrackerReady();
    const issues = ready ? await getIssues(ids) : [];
    const byId = new Map(issues.map(i => [i.id, i]));
    const me = email.toLowerCase();
    const meLocal = me.split('@')[0] ?? '';
    const meDomain = me.split('@')[1] ?? '';

    /** Buganizer abbreviates assignee emails like "ab...@example.com".
     *  Match against the user's full email, tolerating that ellipsis. */
    const isMine = (asn: string): boolean => {
      if (!asn) return false;
      const a = asn.toLowerCase();
      if (a === me) return true;
      const m = /^([a-z0-9]+)\.\.\.@(.+)$/.exec(a);
      if (!m) return false;
      const [, prefix, domain] = m;
      return domain === meDomain && meLocal.startsWith(prefix);
    };

    /** 0 = needs me now, 3 = terminal/closed. Lower sorts first. */
    const TERMINAL = new Set([
      'FIXED', 'VERIFIED', 'OBSOLETE', 'DUPLICATE',
      'NOT_REPRODUCIBLE', 'INTENDED_BEHAVIOR', 'INFEASIBLE',
    ]);
    const bucket = (r: { status: string; assignee: string; accessible: boolean }): number => {
      const terminal = TERMINAL.has(r.status);
      if (!r.accessible) return 2;                    // private bugs in the middle
      if (isMine(r.assignee) && !terminal) return 0;  // mine + open: top
      if (!terminal) return 1;                        // other open
      return 3;                                       // closed: bottom
    };

    const rows = ids
      .map(id => {
        const cls = refs.get(id) ?? [];
        const i = byId.get(id);
        return {
          id,
          ref: `crbug/${id}`,
          url: `https://issues.chromium.org/issues/${id}`,
          title: i?.title ?? '(private or no access)',
          status: i?.status ?? '',
          priority: i?.priority ?? '',
          severity: i?.severity ?? '',
          component: i?.component ?? '',
          assignee: i?.assignee ?? '',
          reporter: i?.reporter ?? '',
          mentionedInCLs: cls,
          accessible: !!i,
          mine: !!i && isMine(i.assignee),
        };
      })
      .sort((a, b) => {
        const ba = bucket(a), bb = bucket(b);
        if (ba !== bb) return ba - bb;
        // Within the same bucket, more recently referenced (= higher max CL number) first.
        const aMax = Math.max(...a.mentionedInCLs, 0);
        const bMax = Math.max(...b.mentionedInCLs, 0);
        return bMax - aMax;
      });

    res.json({
      email,
      fetchedAt: new Date().toISOString(),
      authMode: ready ? 'browser-cookie' : 'unauth',
      count: rows.length,
      summary: {
        mine:         rows.filter(r => r.accessible && r.mine && !TERMINAL.has(r.status)).length,
        openOther:    rows.filter(r => r.accessible && !r.mine && !TERMINAL.has(r.status)).length,
        inaccessible: rows.filter(r => !r.accessible).length,
        closed:       rows.filter(r => r.accessible && TERMINAL.has(r.status)).length,
      },
      rows,
    });
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

/**
 * GET /api/cl/:number/comments
 * Returns unresolved comments for a CL, flattened across files.
 */
app.get('/api/cl/:number/comments', async (req, res) => {
  const num = Number(req.params.number);
  if (!Number.isFinite(num)) return res.status(400).json({ error: 'invalid CL number' });
  try {
    const grouped = await getChangeComments(num);
    const flat: Array<{
      file: string;
      line: number | null;
      author: string;
      message: string;
      updated: string | null;
      patchSet: number | null;
      url: string;
    }> = [];
    for (const [file, items] of Object.entries(grouped)) {
      for (const c of items) {
        if (!c.unresolved) continue;
        flat.push({
          file,
          line: typeof c.line === 'number' ? c.line : null,
          author: c.author?.name ?? c.author?.email ?? '?',
          message: c.message ?? '',
          updated: c.updated ?? null,
          patchSet: typeof c.patch_set === 'number' ? c.patch_set : null,
          url: `${GERRIT_BASE}/c/+/${num}/comment/${file === '/PATCHSET_LEVEL' ? '' : ''}`,
        });
      }
    }
    flat.sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
    res.json({ change: num, count: flat.length, comments: flat });
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

/**
 * GET /api/cls?email=<email>&which=open|merged|abandoned|all|reviewing
 */
app.get('/api/cls', async (req, res) => {
  const email = String(req.query.email ?? DEFAULT_EMAIL);
  const which = String(req.query.which ?? 'all');
  if (!email) return res.status(400).json({ error: 'missing email' });
  try {
    let data: GerritChange[] = [];
    if      (which === 'open')      data = await listOpenOwnedCLs(email, 100);
    else if (which === 'all')       data = await listOwnedCLs(email, 300);
    else if (which === 'reviewing') data = await listReviewQueue(email, 50);
    else return res.status(400).json({ error: 'which must be open|all|reviewing' });
    res.json({ count: data.length, items: data });
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

function toRow(c: GerritChange, role: 'owner' | 'reviewer' | 'reviewed') {
  const status = c.status; // NEW | MERGED | ABANDONED
  const url = `${GERRIT_BASE}/c/${encodeURIComponent(c.project)}/+/${c._number}`;
  let who: string;
  if (role === 'reviewer') {
    who = 'awaiting your review';
  } else if (role === 'reviewed') {
    who = status === 'MERGED' ? 'reviewed · merged'
        : status === 'ABANDONED' ? 'reviewed · abandoned'
        : 'reviewed';
  } else if (status === 'MERGED') {
    who = 'merged';
  } else if (status === 'ABANDONED') {
    who = 'abandoned';
  } else if (c.unresolved_comment_count) {
    who = `${c.unresolved_comment_count} unresolved`;
  } else {
    who = 'open';
  }
  return {
    ref: `cl/${c._number}`,
    refKind: 'cl' as const,
    priority: 'cl' as const,
    title: c.subject,
    who,
    age: formatDate(c.updated),
    ageTooltip: c.updated,
    role,
    status,
    project: c.project,
    url,
  };
}

/** "2026-05-28" — always full ISO date. */
function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : iso;
}

function relativeAge(iso: string): string {
  const d = Date.parse(iso.replace(' ', 'T') + 'Z');
  const ms = Date.now() - d;
  const m = Math.round(ms / 60000);
  if (m < 60)        return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24)        return `${h}h`;
  const days = Math.round(h / 24);
  if (days < 14)     return `${days}d`;
  return `${Math.round(days / 7)}w`;
}

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[crbuddy api] listening on http://localhost:${PORT}  (email=${DEFAULT_EMAIL || 'unset'})`);
  // Load disk-resident conversations so they show up in the sidebar after a
  // restart. Lazy: each is only re-opened (history restored) on first use.
  void hydrateFromDisk().catch((err) => {
    // eslint-disable-next-line no-console
    console.warn('[crbuddy api] session hydrate failed:', err);
  });
});
