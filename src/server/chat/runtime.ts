/**
 * Chat assembly layer.
 *
 * This is the ~30-line "foundation" that wires pi's lowest useful layer
 * (pi-agent-core's `Agent`) to the LLM transport (pi-ai's `streamSimple`).
 *
 * Everything about *how our agent talks to a model* lives here and only here:
 *   - which model + base URL (bridge vs real Anthropic)
 *   - the API key resolution
 *   - the message → LLM conversion
 *
 * To change the model, thinking level, or provider, edit this file alone.
 */

import { Agent } from '@earendil-works/pi-agent-core';
import { getModel, streamSimple } from '@earendil-works/pi-ai';
import type { Model } from '@earendil-works/pi-ai';
// `convertToLlm` is a pure AgentMessage→Message function exported by
// pi-coding-agent. It has nothing to do with coding; we borrow it instead
// of reimplementing message conversion.
import { convertToLlm } from '@earendil-works/pi-coding-agent';

import { CRBUDDY_SYSTEM_PROMPT } from './prompt.js';

/** Normalize whatever the bridge reports to a canonical pi model id. */
function pickModelId(): 'claude-opus-4-7' | 'claude-sonnet-4-5' | 'claude-haiku-4-5' {
  const raw = (process.env.ANTHROPIC_MODEL ?? '').toLowerCase();
  if (raw.includes('opus')) return 'claude-opus-4-7';
  if (raw.includes('haiku')) return 'claude-haiku-4-5';
  return 'claude-sonnet-4-5';
}

function resolveModel(): Model<'anthropic-messages'> {
  const base = getModel('anthropic', pickModelId());
  // When a bridge / proxy is set, point pi-ai at it. Same code path works
  // against real api.anthropic.com when ANTHROPIC_BASE_URL is unset.
  return process.env.ANTHROPIC_BASE_URL
    ? { ...base, baseUrl: process.env.ANTHROPIC_BASE_URL }
    : base;
}

function resolveApiKey(): string {
  return process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY ?? 'dummy';
}

export interface CreateAgentOptions {
  /** Override the system prompt (defaults to the general crbuddy assistant). */
  systemPrompt?: string;
}

/**
 * Construct a fresh pi-agent-core Agent configured for crbuddy.
 *
 * The Agent owns its own transcript, so multi-turn memory is automatic as
 * long as the *same* Agent instance is reused across prompts (see session.ts).
 */
export function createChatAgent(opts: CreateAgentOptions = {}): Agent {
  const model = resolveModel();
  const apiKey = resolveApiKey();
  return new Agent({
    convertToLlm,
    streamFn: (_m, ctx, options) => streamSimple(model, ctx, { ...options, apiKey }),
    getApiKey: () => apiKey,
    initialState: {
      systemPrompt: opts.systemPrompt ?? CRBUDDY_SYSTEM_PROMPT,
    },
  });
}

/** Diagnostics for /api/health. */
export function chatRuntimeInfo() {
  return {
    model: pickModelId(),
    baseURL: process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com',
  };
}
