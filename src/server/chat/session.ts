/**
 * Conversation registry — the heart of multi-turn memory.
 *
 * Each conversationId maps to one long-lived pi-agent-core Agent. Reusing the
 * same Agent across prompts is what gives us memory: the Agent keeps its own
 * transcript, so turn N sees turns 1..N-1 for free.
 *
 * v0.1: in-memory Map. Sessions are lost on server restart. Disk persistence
 * (pi-agent-core's jsonl-repo) lands with the Sessions tab milestone.
 */

import type { Agent } from '@earendil-works/pi-agent-core';

import { createChatAgent } from './runtime.js';

interface Entry {
  agent: Agent;
  createdAt: number;
  lastUsedAt: number;
  turns: number;
}

const sessions = new Map<string, Entry>();

/** Evict idle conversations so the Map can't grow unbounded. */
const MAX_IDLE_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_SESSIONS = 200;

function evictStale(): void {
  const now = Date.now();
  for (const [id, e] of sessions) {
    if (now - e.lastUsedAt > MAX_IDLE_MS) sessions.delete(id);
  }
  // Hard cap: drop the oldest if we're over budget.
  if (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (let i = 0; i < sessions.size - MAX_SESSIONS; i++) sessions.delete(oldest[i][0]);
  }
}

/**
 * Get the Agent for a conversation, creating it on first use.
 * Pass the same conversationId across prompts to keep memory.
 */
export function getOrCreateAgent(conversationId: string): Agent {
  evictStale();
  const existing = sessions.get(conversationId);
  if (existing) {
    existing.lastUsedAt = Date.now();
    existing.turns += 1;
    return existing.agent;
  }
  const agent = createChatAgent();
  sessions.set(conversationId, {
    agent,
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    turns: 1,
  });
  return agent;
}

/** Drop a conversation (e.g. "new chat"). */
export function resetConversation(conversationId: string): boolean {
  return sessions.delete(conversationId);
}

/** Lightweight stats for diagnostics. */
export function sessionStats() {
  return { active: sessions.size };
}
