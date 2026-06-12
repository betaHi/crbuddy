// Gerrit REST API client. No auth needed for public Chromium data.
//
// Gerrit responses are prefixed with ")]}'\n" to defeat JSON-hijacking;
// we strip that before parsing. See:
// https://gerrit-review.googlesource.com/Documentation/rest-api.html#output

const BASE = 'https://chromium-review.googlesource.com';
export const GERRIT_BASE = BASE;

export interface GerritChange {
  _number: number;
  id: string;
  project: string;
  branch: string;
  subject: string;
  status: 'NEW' | 'MERGED' | 'ABANDONED';
  owner?: { _account_id: number; name?: string; email?: string };
  updated: string;
  created: string;
  insertions?: number;
  deletions?: number;
  total_comment_count?: number;
  unresolved_comment_count?: number;
}

/** Strip Gerrit's XSSI prefix, parse JSON. */
function parseGerrit<T>(text: string): T {
  const cleaned = text.startsWith(")]}'") ? text.slice(text.indexOf('\n') + 1) : text;
  return JSON.parse(cleaned) as T;
}

async function get<T>(path: string): Promise<T> {
  // Gerrit rate-limits bursts with 429; retry a couple times with backoff.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json' } });
    if (r.ok) return parseGerrit<T>(await r.text());
    if (r.status === 429 && attempt < 2) {
      lastErr = new Error(`Gerrit 429 Too Many Requests: ${path}`);
      await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
      continue;
    }
    throw new Error(`Gerrit ${r.status} ${r.statusText}: ${path}`);
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Gerrit request failed: ${path}`);
}

/** CLs the user owns (any status). */
export async function listOwnedCLs(email: string, limit = 200): Promise<GerritChange[]> {
  const q = encodeURIComponent(`owner:${email}`);
  return get<GerritChange[]>(`/changes/?q=${q}&n=${limit}`);
}

/** Only open CLs the user owns. */
export async function listOpenOwnedCLs(email: string, limit = 25): Promise<GerritChange[]> {
  const q = encodeURIComponent(`owner:${email} status:open`);
  return get<GerritChange[]>(`/changes/?q=${q}&n=${limit}`);
}

/** CLs assigned to the user as reviewer (excluding their own). */
export async function listReviewQueue(email: string, limit = 25): Promise<GerritChange[]> {
  const q = encodeURIComponent(`reviewer:${email} -owner:${email} status:open`);
  return get<GerritChange[]>(`/changes/?q=${q}&n=${limit}`);
}

/** CLs the user has actually reviewed (cast a Code-Review vote on), not their own. */
export async function listReviewedByMe(email: string, limit = 50): Promise<GerritChange[]> {
  const q = encodeURIComponent(`label:Code-Review,user=${email} -owner:${email}`);
  return get<GerritChange[]>(`/changes/?q=${q}&n=${limit}`);
}

export interface GerritComment {
  author?: { name?: string; email?: string };
  line?: number;
  message?: string;
  unresolved?: boolean;
  updated?: string;
  patch_set?: number;
}

/** All comments on a CL, grouped by file path. */
export async function getChangeComments(
  changeNumber: number | string,
): Promise<Record<string, GerritComment[]>> {
  return get<Record<string, GerritComment[]>>(`/changes/${changeNumber}/comments`);
}

/**
 * Pull the commit message off each owned CL and extract bug references.
 * Recognizes `Bug: 12345`, `Fixed: 12345`, `crbug/12345`, `b/12345`.
 * Returns a map from bug id → list of CL numbers that mention it (most recent first).
 */
export async function listOwnedBugRefs(
  email: string,
  limit = 100,
): Promise<Map<number, number[]>> {
  const q = encodeURIComponent(`owner:${email}`);
  const changes = await get<Array<GerritChange & { revisions?: Record<string, { commit?: { message?: string } }> }>>(
    `/changes/?q=${q}&n=${limit}&o=CURRENT_REVISION&o=CURRENT_COMMIT`,
  );
  const map = new Map<number, number[]>();
  for (const c of changes) {
    const rev = c.revisions ? Object.values(c.revisions)[0] : undefined;
    const msg = rev?.commit?.message ?? c.subject ?? '';
    const found = new Set<number>();
    for (const m of msg.matchAll(/(?:^|\b)(?:Bug|Fixed):\s*([\d, ]+)/g)) {
      for (const tok of m[1].split(',')) {
        const n = Number(tok.trim());
        if (Number.isFinite(n) && n > 0) found.add(n);
      }
    }
    for (const m of msg.matchAll(/\b(?:crbug|b)\/(\d+)/g)) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) found.add(n);
    }
    for (const id of found) {
      const list = map.get(id) ?? [];
      list.push(c._number);
      map.set(id, list);
    }
  }
  return map;
}

/** A CL packaged for review: metadata + commit message + changed files + open comments. */
export interface ChangeForReview {
  number: number;
  subject: string;
  status: 'NEW' | 'MERGED' | 'ABANDONED';
  project: string;
  branch: string;
  owner: string;
  url: string;
  commitMessage: string;
  insertions: number;
  deletions: number;
  files: Array<{ path: string; status: string; insertions: number; deletions: number }>;
  unresolvedComments: Array<{ file: string; line: number | null; author: string; message: string }>;
}

type RevisionDetail = {
  commit?: { message?: string };
  files?: Record<string, { status?: string; lines_inserted?: number; lines_deleted?: number }>;
};

/**
 * Fetch everything needed to review a CL in one call: subject, status, commit
 * message, the changed-file list (with per-file +/-), and any unresolved review
 * comments. Public Chromium data — no auth. Used by the `gerrit_get_cl` tool.
 */
export async function getChangeForReview(changeNumber: number | string): Promise<ChangeForReview> {
  const change = await get<GerritChange & { revisions?: Record<string, RevisionDetail> }>(
    `/changes/${changeNumber}?o=CURRENT_REVISION&o=CURRENT_COMMIT&o=CURRENT_FILES`,
  );
  const rev = change.revisions ? Object.values(change.revisions)[0] : undefined;
  const files = Object.entries(rev?.files ?? {})
    .filter(([path]) => path !== '/COMMIT_MSG')
    .map(([path, f]) => ({
      path,
      status: f.status ?? 'M',
      insertions: f.lines_inserted ?? 0,
      deletions: f.lines_deleted ?? 0,
    }));

  let unresolvedComments: ChangeForReview['unresolvedComments'] = [];
  try {
    const grouped = await getChangeComments(changeNumber);
    for (const [file, items] of Object.entries(grouped)) {
      for (const c of items) {
        if (!c.unresolved) continue;
        unresolvedComments.push({
          file,
          line: typeof c.line === 'number' ? c.line : null,
          author: c.author?.name ?? c.author?.email ?? '?',
          message: c.message ?? '',
        });
      }
    }
  } catch {
    /* comments are best-effort */
  }

  return {
    number: change._number,
    subject: change.subject,
    status: change.status,
    project: change.project,
    branch: change.branch,
    owner: change.owner?.name ?? change.owner?.email ?? '?',
    url: `${BASE}/c/${encodeURIComponent(change.project)}/+/${change._number}`,
    commitMessage: rev?.commit?.message ?? change.subject,
    insertions: change.insertions ?? 0,
    deletions: change.deletions ?? 0,
    files,
    unresolvedComments,
  };
}
