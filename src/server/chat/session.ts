/**
 * Conversation registry — the heart of multi-turn memory.
 *
 * Each conversationId maps to one long-lived pi AgentSession. Reusing the same
 * session across prompts is what gives us memory: the session keeps its own
 * transcript, so turn N sees turns 1..N-1 for free.
 *
 * v0.2: in-memory Map of AgentSessions. Sessions are lost on server restart;
 * disk persistence (SessionManager on disk) lands in Stage 3.
 */

import { applySessionModelEffort, createChatSession, DEFAULT_MODEL_ID } from './runtime.js';
import type { AgentSession } from '@earendil-works/pi-coding-agent';

interface Entry {
  /** Stored as the creation Promise so two concurrent first-hits don't build two sessions. */
  session: Promise<AgentSession>;
  modelId: string;
  effort?: string;
  title: string;
  createdAt: number;
  lastUsedAt: number;
  turns: number;
  /** True while a prompt is actively streaming on this conversation. */
  busy: boolean;
}

const sessions = new Map<string, Entry>();

const MAX_IDLE_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_SESSIONS = 200;

/** Best-effort teardown of a session entry (awaits the session, then disposes). */
async function disposeEntry(entry: Entry): Promise<void> {
  try {
    const s = await entry.session;
    s.dispose();
  } catch {
    /* session never resolved or already gone — nothing to clean up */
  }
}

function evictStale(): void {
  const now = Date.now();
  for (const [id, e] of sessions) {
    if (e.busy) continue; // never evict a streaming conversation
    if (now - e.lastUsedAt > MAX_IDLE_MS) {
      sessions.delete(id);
      void disposeEntry(e);
    }
  }
  if (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()]
      .filter(([, e]) => !e.busy)
      .sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    const over = sessions.size - MAX_SESSIONS;
    for (let i = 0; i < over && i < oldest.length; i++) {
      const [id, e] = oldest[i];
      sessions.delete(id);
      void disposeEntry(e);
    }
  }
}

/**
 * Get the AgentSession for a conversation, creating it on first use.
 * `firstPrompt` titles a new conversation. `model`/`effort`, when given on an
 * existing conversation, are applied in place (memory preserved via setModel).
 */
export async function getOrCreateSession(
  conversationId: string,
  firstPrompt?: string,
  model?: string,
  effort?: string,
): Promise<AgentSession> {
  evictStale();
  const existing = sessions.get(conversationId);
  if (existing) {
    existing.lastUsedAt = Date.now();
    existing.turns += 1;
    const modelChanged = !!model && model !== existing.modelId;
    const effortChanged = effort !== existing.effort;
    if (model) existing.modelId = model;
    existing.effort = effort; // may clear it
    const session = await existing.session;
    if (modelChanged || effortChanged) {
      await applySessionModelEffort(session, modelChanged ? model : undefined, effort);
    }
    return session;
  }
  const modelId = model || DEFAULT_MODEL_ID;
  // Store the creation Promise synchronously so a concurrent first-hit reuses it.
  const sessionPromise = createChatSession({ modelId, effort });
  sessions.set(conversationId, {
    session: sessionPromise,
    modelId,
    effort,
    title: titleFrom(firstPrompt),
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    turns: 1,
    busy: false,
  });
  return sessionPromise;
}

/**
 * Reserve a conversation for streaming. Returns false if it's already busy
 * (a concurrent prompt is in flight) — the caller should reject with 409.
 * Synchronous test-and-set so there's no await gap to race through.
 */
export function markBusy(conversationId: string): boolean {
  const e = sessions.get(conversationId);
  if (!e) return true; // not created yet — getOrCreateSession will make it; can't be busy
  if (e.busy) return false;
  e.busy = true;
  return true;
}

/** Release a conversation after streaming finishes. */
export function clearBusy(conversationId: string): void {
  const e = sessions.get(conversationId);
  if (e) e.busy = false;
}

function titleFrom(prompt?: string): string {
  const t = (prompt ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return 'New conversation';
  return t.length > 60 ? t.slice(0, 59) + '…' : t;
}

/** Drop a conversation (e.g. "new chat"). */
export function resetConversation(conversationId: string): boolean {
  const e = sessions.get(conversationId);
  if (!e) return false;
  sessions.delete(conversationId);
  void disposeEntry(e);
  return true;
}

export interface SessionSummary {
  id: string;
  title: string;
  turns: number;
  createdAt: number;
  lastUsedAt: number;
}

/** All live conversations, most-recently-used first. */
export function listSessions(): SessionSummary[] {
  return [...sessions.entries()]
    .map(([id, e]) => ({
      id,
      title: e.title,
      turns: e.turns,
      createdAt: e.createdAt,
      lastUsedAt: e.lastUsedAt,
    }))
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

/** Lightweight stats for diagnostics. */
export function sessionStats() {
  return { active: sessions.size };
}

export interface TranscriptMessage {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * Replay a conversation's visible transcript (user + assistant turns).
 * Returns null if the conversation isn't in memory (e.g. after a restart).
 */
export async function getTranscript(conversationId: string): Promise<TranscriptMessage[] | null> {
  const entry = sessions.get(conversationId);
  if (!entry) return null;
  const session = await entry.session;
  const out: TranscriptMessage[] = [];
  for (const m of session.messages as any[]) {
    const role = m?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const text = messageText(m);
    if (text.trim()) out.push({ role, text });
  }
  return out;
}

function messageText(m: any): string {
  const c = m?.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c
    .map((b: any) => (typeof b === 'string' ? b : b?.type === 'text' ? b.text ?? '' : ''))
    .join('');
}
