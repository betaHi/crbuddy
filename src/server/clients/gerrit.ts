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
  const r = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Gerrit ${r.status} ${r.statusText}: ${path}`);
  return parseGerrit<T>(await r.text());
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
