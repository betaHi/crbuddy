/**
 * Conversation registry — the heart of multi-turn memory.
 *
 * Each conversationId maps to one long-lived pi-agent-core Agent. Reusing the
 * same Agent across prompts is what gives us memory: the Agent keeps its own
 * transcript, so turn N sees turns 1..N-1 for free.
 *
 * v0.1: in-memory Map. Sessions are lost on server restart. Disk persistence
 * (pi-agent-core's jsonl-repo) lands later.
 */

import type { Agent } from '@earendil-works/pi-agent-core';

import { createChatAgent, DEFAULT_MODEL_ID } from './runtime.js';
import type { ChatConfig } from './runtime.js';

interface Entry {
  agent: Agent;
  config: ChatConfig; // live handle the Agent's streamFn reads
  title: string;
  createdAt: number;
  lastUsedAt: number;
  turns: number;
}

const sessions = new Map<string, Entry>();

const MAX_IDLE_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_SESSIONS = 200;

function evictStale(): void {
  const now = Date.now();
  for (const [id, e] of sessions) {
    if (now - e.lastUsedAt > MAX_IDLE_MS) sessions.delete(id);
  }
  if (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (let i = 0; i < sessions.size - MAX_SESSIONS; i++) sessions.delete(oldest[i][0]);
  }
}

/**
 * Get the Agent for a conversation, creating it on first use.
 * `firstPrompt` titles a new conversation. `model`/`effort`, when given,
 * update the live config so the next prompt uses them (memory preserved).
 */
export function getOrCreateAgent(
  conversationId: string,
  firstPrompt?: string,
  model?: string,
  effort?: string,
): Agent {
  evictStale();
  const existing = sessions.get(conversationId);
  if (existing) {
    existing.lastUsedAt = Date.now();
    existing.turns += 1;
    if (model) existing.config.modelId = model;
    existing.config.effort = effort; // may clear it
    return existing.agent;
  }
  const config: ChatConfig = { modelId: model || DEFAULT_MODEL_ID, effort };
  const agent = createChatAgent({ config });
  sessions.set(conversationId, {
    agent,
    config,
    title: titleFrom(firstPrompt),
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    turns: 1,
  });
  return agent;
}

function titleFrom(prompt?: string): string {
  const t = (prompt ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return 'New conversation';
  return t.length > 60 ? t.slice(0, 59) + '…' : t;
}

/** Drop a conversation (e.g. "new chat"). */
export function resetConversation(conversationId: string): boolean {
  return sessions.delete(conversationId);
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
export function getTranscript(conversationId: string): TranscriptMessage[] | null {
  const entry = sessions.get(conversationId);
  if (!entry) return null;
  const out: TranscriptMessage[] = [];
  for (const m of entry.agent.state.messages as any[]) {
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
