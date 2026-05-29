// Express bootstrap. Serves /api/* routes for the GUI dev server (which
// proxies these through Vite). No auth in v0.1 — only public endpoints.

import express from 'express';
import { GERRIT_BASE, listOpenOwnedCLs, listOwnedCLs, listReviewQueue } from './clients/gerrit.js';
import type { GerritChange } from './clients/gerrit.js';

const app = express();
const PORT = Number(process.env.CRBUDDY_API_PORT ?? 5174);
const DEFAULT_EMAIL = process.env.CRBUDDY_EMAIL ?? '';

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, defaultEmail: DEFAULT_EMAIL || null });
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
