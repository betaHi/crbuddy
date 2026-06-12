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
  /** Set when reserve() recorded a model/effort change that the next getReservedSession must apply. */
  pendingApply: boolean;
  title: string;
  createdAt: number;
  lastUsedAt: number;
  turns: number;
  /** True while a prompt is actively streaming on this conversation. */
  busy: boolean;
}

const sessions = new Map<string, Entry>();

const MAX_IDLE_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_LIVE = 200; // cap on in-memory live AgentSessions
const MAX_ENTRIES = 2000; // cap on total Map entries (live + disk-only metadata)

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

/**
 * Open a session for an entry if it isn't live yet, caching the creation
 * Promise so concurrent callers share one. Critically, a *rejected* creation
 * is cleared from the entry so a transient failure doesn't permanently brick
 * the conversation (the next call retries).
 */
function ensureEntrySession(conversationId: string, entry: Entry): Promise<AgentSession> {
  if (!entry.session) {
    const p = createChatSession({ conversationId, modelId: entry.modelId, effort: entry.effort });
    p.catch(() => {
      if (entry.session === p) entry.session = null; // don't cache a rejected promise
    });
    entry.session = p;
  }
  return entry.session;
}

/** Evict idle/excess LIVE sessions from memory, then bound total Map size. */
function evictStale(): void {
  const now = Date.now();
  for (const [, e] of sessions) {
    if (e.busy || !e.session) continue; // keep streaming + disk-only entries
    if (now - e.lastUsedAt > MAX_IDLE_MS) {
      void disposeEntry(e);
      e.session = null; // demote to disk-only; metadata stays listable
    }
  }
  const live = [...sessions.entries()].filter(([, e]) => e.session && !e.busy);
  if (live.length > MAX_LIVE) {
    live.sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (let i = 0; i < live.length - MAX_LIVE; i++) {
      const [, e] = live[i];
      void disposeEntry(e);
      e.session = null;
    }
  }
  // Bound metadata growth: drop the oldest disk-only, non-busy entries. Their
  // JSONL stays on disk and re-lists/re-opens on next touch, so nothing is lost.
  if (sessions.size > MAX_ENTRIES) {
    const droppable = [...sessions.entries()]
      .filter(([, e]) => !e.session && !e.busy)
      .sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (let i = 0; i < sessions.size - MAX_ENTRIES && i < droppable.length; i++) {
      sessions.delete(droppable[i][0]);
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
      pendingApply: false,
      title: p.title,
      createdAt: p.createdAt,
      lastUsedAt: p.lastUsedAt,
      turns: p.messageCount,
      busy: false,
    });
  }
}

/**
 * Atomically reserve a conversation for a streaming turn. SYNCHRONOUS and the
 * ONLY place that sets `busy` or mutates per-turn state — so a concurrent
 * request on the same conversation is rejected *before* any mutation, never
 * corrupting an in-flight turn. Returns false if already busy (→ caller 409s).
 *
 * Creates the entry on first use; records a model/effort change for the next
 * getReservedSession to apply (it does NOT touch the live session here).
 */
export function reserve(
  conversationId: string,
  firstPrompt?: string,
  model?: string,
  effort?: string,
): boolean {
  evictStale();
  const existing = sessions.get(conversationId);
  if (existing) {
    if (existing.busy) return false; // concurrent prompt in flight
    existing.busy = true;
    existing.lastUsedAt = Date.now();
    existing.turns += 1;
    const modelChanged = !!model && model !== existing.modelId;
    const effortChanged = effort !== existing.effort;
    if (model) existing.modelId = model;
    existing.effort = effort;
    if (modelChanged || effortChanged) existing.pendingApply = true;
    return true;
  }
  sessions.set(conversationId, {
    session: null,
    modelId: model || DEFAULT_MODEL_ID,
    effort,
    pendingApply: false, // brand-new session is created with these values
    title: titleFrom(firstPrompt),
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    turns: 1,
    busy: true,
  });
  return true;
}

/**
 * Get the AgentSession for an already-reserved conversation, opening it (and
 * restoring disk history) on first use and applying any pending model/effort
 * change in place (memory preserved via setModel). Call only after reserve()
 * returned true; release with clearBusy() when the turn finishes.
 */
export async function getReservedSession(conversationId: string): Promise<AgentSession> {
  const entry = sessions.get(conversationId);
  if (!entry) throw new Error(`getReservedSession: ${conversationId} not reserved`);
  const session = await ensureEntrySession(conversationId, entry);
  if (entry.pendingApply) {
    entry.pendingApply = false;
    await applySessionModelEffort(session, entry.modelId, entry.effort);
  }
  return session;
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
  const session = await ensureEntrySession(conversationId, entry);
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
