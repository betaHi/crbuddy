// Express bootstrap. Serves /api/* routes for the GUI dev server (which
// proxies these through Vite). No auth in v0.1 — only public endpoints.

import express from 'express';
import { createExplorer } from './agents/explorer.js';
import {
  GERRIT_BASE,
  getChangeComments,
  listOpenOwnedCLs,
  listOwnedCLs,
  listReviewQueue,
} from './clients/gerrit.js';
import type { GerritChange } from './clients/gerrit.js';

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
  });
});

/**
 * POST /api/chat   body: { prompt: string }
 * Streams Explorer's response as text/event-stream.
 *
 * Each SSE message is a JSON object with one of:
 *   { kind: "agent", name, time }              — message header
 *   { kind: "delta", text }                    — token delta
 *   { kind: "tool",  name, args? }             — tool starting
 *   { kind: "tool_end", name, ok }             — tool finished
 *   { kind: "done" }                           — turn complete
 *   { kind: "error", message }                 — fatal error
 */
app.post('/api/chat', async (req, res) => {
  const prompt = String((req.body && req.body.prompt) ?? '').trim();
  if (!prompt) {
    res.status(400).json({ error: 'missing prompt' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  let explorer: Awaited<ReturnType<typeof createExplorer>> | null = null;
  let unsubscribe: (() => void) | null = null;

  const cleanup = () => {
    try { unsubscribe?.(); } catch {}
    try { explorer?.dispose(); } catch {}
    explorer = null;
  };

  req.on('close', cleanup);

  try {
    explorer = await createExplorer();
    send({ kind: 'agent', name: 'Explorer', time: 'now' });

    let sawDelta = false;
    let lastFinalText = '';

    unsubscribe = explorer.session.subscribe((event: any) => {
      if (event.type === 'message_update') {
        const am = event.assistantMessageEvent;
        if (am?.type === 'text_delta' && typeof am.delta === 'string') {
          sawDelta = true;
          send({ kind: 'delta', text: am.delta });
        }
      } else if (event.type === 'message_end' && event.message) {
        // If pi didn't stream (e.g. provider returned in one shot), use the final text.
        if (!sawDelta) {
          const text = collectMessageText(event.message);
          if (text && text !== lastFinalText) {
            lastFinalText = text;
            send({ kind: 'delta', text });
          }
        }
      } else if (event.type === 'tool_execution_start') {
        send({ kind: 'tool', name: event.toolName ?? 'tool' });
      } else if (event.type === 'tool_execution_end') {
        send({ kind: 'tool_end', name: event.toolName ?? 'tool', ok: !event.isError });
      }
    });

    await explorer.session.prompt(prompt);
    send({ kind: 'done' });
    res.end();
  } catch (err) {
    send({ kind: 'error', message: String(err instanceof Error ? err.message : err) });
    res.end();
  } finally {
    cleanup();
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
    const [owned, reviewing] = await Promise.all([
      listOwnedCLs(email, 300),
      listReviewQueue(email, 50),
    ]);
    res.json({
      email,
      fetchedAt: new Date().toISOString(),
      rows: [...owned.map(c => toRow(c, 'owner')), ...reviewing.map(c => toRow(c, 'reviewer'))],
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

/** Extract text from an assistant message regardless of internal shape. */
function collectMessageText(message: any): string {
  if (!message) return '';
  const role = message.role;
  if (role && role !== 'assistant') return '';
  const content = message.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block: any) => {
      if (typeof block === 'string') return block;
      if (block?.type === 'text' && typeof block.text === 'string') return block.text;
      return '';
    })
    .join('');
}

function toRow(c: GerritChange, role: 'owner' | 'reviewer') {
  const status = c.status; // NEW | MERGED | ABANDONED
  const url = `${GERRIT_BASE}/c/${encodeURIComponent(c.project)}/+/${c._number}`;
  let who: string;
  if (role === 'reviewer') {
    who = 'awaiting your review';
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
});
