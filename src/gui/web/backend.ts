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

export interface HealthResponse {
  ok: boolean;
  defaultEmail: string | null;
  bridge?: { baseURL: string | null; model: string | null };
}

export async function fetchHealth(): Promise<HealthResponse> {
  const r = await fetch('/api/health');
  if (!r.ok) throw new Error(`/api/health ${r.status}`);
  return r.json();
}

export interface CommentItem {
  file: string;
  line: number | null;
  author: string;
  message: string;
  updated: string | null;
  patchSet: number | null;
  url: string;
}

export async function fetchComments(clNumber: number): Promise<CommentItem[]> {
  const r = await fetch(`/api/cl/${clNumber}/comments`);
  if (!r.ok) throw new Error(`/api/cl/${clNumber}/comments ${r.status}`);
  const j = (await r.json()) as { comments: CommentItem[] };
  return j.comments;
}

export interface BugRow {
  id: number;
  ref: string;
  url: string;
  title: string;
  status: string;
  priority: string;
  severity: string;
  component: string;
  assignee: string;
  reporter: string;
  mentionedInCLs: number[];
  accessible: boolean;
  mine: boolean;
}

export interface BugsResponse {
  email: string;
  fetchedAt: string;
  authMode: 'browser-cookie' | 'unauth';
  count: number;
  summary?: { mine: number; openOther: number; inaccessible: number; closed: number };
  rows: BugRow[];
}

export async function fetchBugs(email?: string): Promise<BugsResponse> {
  const url = email ? `/api/bugs?email=${encodeURIComponent(email)}` : '/api/bugs';
  const r = await fetch(url);
  if (!r.ok) throw new Error(`/api/bugs ${r.status}`);
  return (await r.json()) as BugsResponse;
}

export interface SessionSummary {
  id: string;
  title: string;
  turns: number;
  createdAt: number;
  lastUsedAt: number;
}

export async function fetchSessions(): Promise<{ sessions: SessionSummary[] }> {
  const r = await fetch('/api/sessions');
  if (!r.ok) throw new Error(`/api/sessions ${r.status}`);
  return (await r.json()) as { sessions: SessionSummary[] };
}

export interface TranscriptMessage { role: 'user' | 'assistant'; text: string; }

export async function fetchTranscript(id: string): Promise<TranscriptMessage[]> {
  const r = await fetch(`/api/sessions/${encodeURIComponent(id)}/messages`);
  if (!r.ok) throw new Error(`/api/sessions/${id}/messages ${r.status}`);
  const j = (await r.json()) as { messages: TranscriptMessage[] };
  return j.messages;
}

// ─── chat streaming ──────────────────────────────────────────────

export type ChatEvent =
  | { kind: 'agent'; name: string }
  | { kind: 'delta'; text: string }
  | { kind: 'tool'; name: string; args?: string }
  | { kind: 'tool_end'; name: string; ok: boolean }
  | { kind: 'done' }
  | { kind: 'error'; message: string };

/**
 * Send a prompt to /api/chat and yield SSE events as they arrive.
 * Pass the same conversationId across calls to keep multi-turn memory.
 * Caller should `for await` and switch on event.kind to update the UI.
 */
export async function* streamChat(
  prompt: string,
  conversationId: string,
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const r = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, conversationId }),
    signal,
  });
  if (!r.ok || !r.body) {
    throw new Error(`/api/chat ${r.status}`);
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split: number;
    // SSE frames split on blank lines.
    while ((split = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      for (const line of frame.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6);
        if (!payload) continue;
        try {
          yield JSON.parse(payload) as ChatEvent;
        } catch {
          // ignore unparsable frames
        }
      }
    }
  }
}
