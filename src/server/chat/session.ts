/**
 * Conversation registry — the heart of multi-turn memory.
 *
 * Each conversationId maps to one long-lived pi AgentSession. Reusing the same
 * session across prompts is what gives us memory: the session keeps its own
 * transcript, so turn N sees turns 1..N-1 for free.
 *
 * v0.3: sessions are persisted to disk (SessionManager under the agent dir), so
 * conversations survive a server restart. The in-memory Map holds live sessions
 * plus lightweight metadata; conversations that exist only on disk (e.g. right
 * after a restart) are listed lazily and opened on first use.
 */

import {
  applySessionModelEffort,
  createChatSession,
  DEFAULT_MODEL_ID,
  listPersistedSessions,
} from './runtime.js';
import type { AgentSession } from '@earendil-works/pi-coding-agent';

interface Entry {
  /**
   * The live session (as a creation Promise so concurrent first-hits share one).
   * Null when the conversation is known only from disk and not yet opened.
   */
  session: Promise<AgentSession> | null;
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

/** Best-effort teardown of a live session entry. Disk data is left intact. */
async function disposeEntry(entry: Entry): Promise<void> {
  if (!entry.session) return;
  try {
    const s = await entry.session;
    s.dispose();
  } catch {
    /* never resolved or already gone */
  }
}

/** Evict idle/excess LIVE sessions from memory. Their disk JSONL is kept. */
function evictStale(): void {
  const now = Date.now();
  for (const [id, e] of sessions) {
    if (e.busy || !e.session) continue; // keep streaming + disk-only entries
    if (now - e.lastUsedAt > MAX_IDLE_MS) {
      void disposeEntry(e);
      e.session = null; // demote to disk-only; metadata stays listable
    }
  }
  const live = [...sessions.entries()].filter(([, e]) => e.session && !e.busy);
  if (live.length > MAX_SESSIONS) {
    live.sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (let i = 0; i < live.length - MAX_SESSIONS; i++) {
      const [, e] = live[i];
      void disposeEntry(e);
      e.session = null;
    }
  }
}

/** Load disk-resident conversations into the registry as disk-only entries (once, on boot). */
let hydrated = false;
export async function hydrateFromDisk(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  const persisted = await listPersistedSessions();
  for (const p of persisted) {
    if (sessions.has(p.id)) continue;
    sessions.set(p.id, {
      session: null,
      modelId: DEFAULT_MODEL_ID,
      title: p.title,
      createdAt: p.createdAt,
      lastUsedAt: p.lastUsedAt,
      turns: p.messageCount,
      busy: false,
    });
  }
}

/**
 * Get the AgentSession for a conversation, opening/creating it on first use.
 * `firstPrompt` titles a brand-new conversation. `model`/`effort`, when given
 * on an existing conversation, are applied in place (memory preserved).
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
    existing.effort = effort;
    // Open the on-disk session lazily if it isn't live yet (restores history).
    if (!existing.session) {
      existing.session = createChatSession({ conversationId, modelId: existing.modelId, effort });
    }
    const session = await existing.session;
    if (modelChanged || effortChanged) {
      await applySessionModelEffort(session, modelChanged ? model : undefined, effort);
    }
    return session;
  }
  const modelId = model || DEFAULT_MODEL_ID;
  const sessionPromise = createChatSession({ conversationId, modelId, effort });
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
 */
export function markBusy(conversationId: string): boolean {
  const e = sessions.get(conversationId);
  if (!e) return true; // not created yet — getOrCreateSession will make it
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

/** Drop a conversation from memory (e.g. "new chat"). Disk data is left as-is. */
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

/** All known conversations (live + disk-only), most-recently-used first. */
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
 * Opens the on-disk session if needed. Returns null if the conversation is
 * unknown (not in memory and not on disk).
 */
export async function getTranscript(conversationId: string): Promise<TranscriptMessage[] | null> {
  const entry = sessions.get(conversationId);
  if (!entry) return null;
  if (!entry.session) {
    entry.session = createChatSession({ conversationId, modelId: entry.modelId, effort: entry.effort });
  }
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
