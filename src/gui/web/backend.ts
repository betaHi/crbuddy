// Backend API client (thin). Keeps URLs in one place.
// All routes are served by src/server/index.ts, proxied from vite in dev.

import type { WorkRow } from './types.js';

export interface WorkResponse {
  email: string;
  fetchedAt: string;
  rows: WorkRow[];
}

export async function fetchWork(email?: string): Promise<WorkResponse> {
  const url = email ? `/api/work?email=${encodeURIComponent(email)}` : '/api/work';
  const r = await fetch(url);
  if (!r.ok) throw new Error(`/api/work ${r.status}`);
  return (await r.json()) as WorkResponse;
}

export async function fetchHealth(): Promise<{ ok: boolean; defaultEmail: string | null }> {
  const r = await fetch('/api/health');
  if (!r.ok) throw new Error(`/api/health ${r.status}`);
  return r.json();
}
