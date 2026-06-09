/**
 * Google Issue Tracker (issues.chromium.org / "Buganizer") client.
 *
 * Auth: cookies stolen from the local browser (see browser-cookies.ts) plus
 * a SAPISIDHASH Authorization header. No OAuth, no API key, no GCP project.
 *
 * The web frontend talks to /action/issues/<id>, which returns a protobuf
 * serialized as a deeply nested anonymous-array JSON. We unwrap a few well
 * known indexes; the rest is opaque on purpose.
 */

import { getBrowserAuth, sapisidHashHeader } from './browser-cookies.js';

const ORIGIN = 'https://issues.chromium.org';

export interface IssueBrief {
  id: number;
  title: string;
  status: string;
  priority: string;
  severity: string;
  reporter: string;
  assignee: string;
  component: string;
  url: string;
}

const STATUS_LABELS: Record<number, string> = {
  1: 'NEW',
  2: 'ASSIGNED',
  3: 'ACCEPTED',
  4: 'FIXED',
  5: 'VERIFIED',
  6: 'NOT_REPRODUCIBLE',
  7: 'INTENDED_BEHAVIOR',
  8: 'OBSOLETE',
  9: 'INFEASIBLE',
  10: 'DUPLICATE',
};

const PRIORITY_LABELS: Record<number, string> = {
  0: 'P0', 1: 'P1', 2: 'P2', 3: 'P3', 4: 'P4',
};

const SEVERITY_LABELS: Record<number, string> = {
  1: 'S1', 2: 'S2', 3: 'S3', 4: 'S4',
};

/** Strip the XSSI `)]}'\n` prefix Google APIs use. */
function parseGoogleJson<T>(text: string): T {
  const i = text.indexOf('\n');
  return JSON.parse(i > 0 && text.startsWith(")]}'") ? text.slice(i + 1) : text) as T;
}

/** Best-effort plucker: walk an unknown array shape, never throw. */
function pick(node: unknown, ...path: number[]): unknown {
  let n: unknown = node;
  for (const k of path) {
    if (!Array.isArray(n)) return undefined;
    n = n[k];
  }
  return n;
}

/**
 * Fetch a single issue. Returns null when the cookie auth is missing or the
 * user doesn't have permission to view it (rather than throwing) so the
 * caller can render a sensible "private / unknown" row.
 */
export async function getIssue(id: number): Promise<IssueBrief | null> {
  const auth = getBrowserAuth();
  if (!auth) return null;
  const r = await fetch(`${ORIGIN}/action/issues/${id}`, {
    headers: {
      Cookie: auth.cookieHeader,
      Authorization: sapisidHashHeader(auth.sapisid, ORIGIN),
      'X-Origin': ORIGIN,
      Origin: ORIGIN,
      Referer: ORIGIN + '/',
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 crbuddy',
    },
  });
  if (r.status === 403 || r.status === 404) return null;
  if (!r.ok) throw new Error(`issuetracker ${r.status} for ${id}`);
  const body = await r.text();
  const parsed = parseGoogleJson<unknown>(body);
  // Shape: [[ "b.IssueFetchResponse", [ ...wrapper..., issueState ] ]]
  // issueState lives at index 22 within the wrapper; its core fields
  // sit at [22][2].
  const state = pick(parsed, 0, 1, 22, 2);
  if (!Array.isArray(state)) return null;

  const priorityCode = Number(state[1] ?? -1);
  const severityCode = Number(state[2] ?? -1);
  const statusCode = Number(state[3] ?? -1);
  const title = (state[5] as string) ?? `crbug/${id}`;
  const reporter = (pick(state, 6, 1) as string) ?? '';
  const assignee = (pick(state, 7, 1) as string) ?? '';
  const component =
    (pick(state, 14, 0, 9) as string) ??
    (pick(state, 14, 1, 9) as string) ??
    '';
  return {
    id,
    title,
    status: STATUS_LABELS[statusCode] ?? `status:${statusCode}`,
    priority: PRIORITY_LABELS[priorityCode] ?? '',
    severity: SEVERITY_LABELS[severityCode] ?? '',
    reporter,
    assignee,
    component,
    url: `${ORIGIN}/issues/${id}`,
  };
}

/** Fetch many issues in parallel; null entries are dropped. */
export async function getIssues(ids: number[]): Promise<IssueBrief[]> {
  const results = await Promise.allSettled(ids.map(getIssue));
  const out: IssueBrief[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) out.push(r.value);
  }
  return out;
}

/** Whether we can talk to Issue Tracker at all on this machine. */
export function issueTrackerReady(): boolean {
  return getBrowserAuth() !== null;
}
