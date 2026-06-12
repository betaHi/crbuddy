/**
 * Chat assembly layer.
 *
 * Wires pi-agent-core's `Agent` to the LLM transport (pi-ai's `streamSimple`).
 * Everything about *how our agent talks to a model* lives here:
 *   - which model + base URL (the local bridge, or real Anthropic)
 *   - the reasoning effort
 *   - the API key
 *
 * Models are reached through pi-ai's OpenAI-compatible provider, pointed at
 * the bridge's `/v1/chat/completions`. That one path covers every family the
 * bridge exposes (Claude / GPT-5 / Gemini), so model choice is just an id.
 *
 * Model + effort are *per-conversation* and *mutable*: each Agent carries a
 * config holder that `streamFn` reads lazily, so switching the model takes
 * effect on the next message without rebuilding the Agent (memory is kept).
 */

import { Agent } from '@earendil-works/pi-agent-core';
import { streamSimple } from '@earendil-works/pi-ai';
import type { Model, ThinkingLevel } from '@earendil-works/pi-ai';
import {
  AuthStorage,
  DefaultResourceLoader,
  ModelRegistry,
  SessionManager,
  convertToLlm,
  createAgentSession,
} from '@earendil-works/pi-coding-agent';
import type { AgentSession } from '@earendil-works/pi-coding-agent';

import { CRBUDDY_SYSTEM_PROMPT } from './prompt.js';
import { installSseFix } from './sse-fix.js';

// The bridge sends empty `data:` keepalive frames that crash the OpenAI SDK's
// SSE parser (seen with gpt-5.5). Patch global fetch before any model client
// is built. Safe + idempotent; no-op for non-SSE responses.
installSseFix();

const BRIDGE_BASE = (process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/+$/, '');
const API_KEY = process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY ?? 'dummy';

/**
 * Provider name under which we register the local bridge. A model's `provider`
 * field MUST equal this so the registry resolves baseUrl + apiKey for it and
 * `hasConfiguredAuth()` passes (otherwise createAgentSession/setModel throws
 * "no auth configured"). See model-registry: hasConfiguredAuth reads
 * providerRequestConfigs.get(model.provider).apiKey.
 */
const BRIDGE_PROVIDER = 'crbuddy-bridge';

/** Default model id when the client doesn't specify one. */
export const DEFAULT_MODEL_ID = process.env.CRBUDDY_MODEL ?? 'claude-opus-4.7';

/**
 * The bridge advertises efforts as low/medium/high/xhigh/max. pi's
 * ThinkingLevel is off/minimal/low/medium/high/xhigh. We map the bridge's
 * `max` onto pi's highest level; everything else passes through. The bridge
 * clamps to what each model actually accepts.
 */
export function effortToThinking(effort: string | undefined): ThinkingLevel | undefined {
  if (!effort) return undefined;
  const e = effort.toLowerCase();
  if (e === 'none' || e === 'off') return undefined;
  if (e === 'max') return 'xhigh';
  if (['minimal', 'low', 'medium', 'high', 'xhigh'].includes(e)) return e as ThinkingLevel;
  return undefined;
}

/** Build an OpenAI-compatible Model object aimed at the bridge. */
function buildModel(id: string): Model<'openai-completions'> {
  return {
    id,
    name: id,
    api: 'openai-completions',
    provider: 'openai',
    baseUrl: BRIDGE_BASE + '/v1',
    reasoning: true,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200000,
    maxTokens: 16000,
  } as unknown as Model<'openai-completions'>;
}

// ───────────────────────────────────────────────────────────────────────────
// createAgentSession path (Stage 1 — runs in parallel with the legacy Agent
// path above; not yet wired into /api/chat). This is the foundation for
// skills / extensions / persistence the workspace will grow into.
// ───────────────────────────────────────────────────────────────────────────

/** One process-wide auth holder (dummy key) + registry with the bridge provider. */
const authStorage = AuthStorage.inMemory();
const modelRegistry = ModelRegistry.inMemory(authStorage);
modelRegistry.registerProvider(BRIDGE_PROVIDER, {
  api: 'openai-completions',
  baseUrl: BRIDGE_BASE + '/v1',
  apiKey: API_KEY,
});

/**
 * Same as buildModel, but tagged with our registered provider so the registry
 * resolves its baseUrl/apiKey and auth check passes.
 */
function buildSessionModel(id: string): Model<'openai-completions'> {
  return { ...buildModel(id), provider: BRIDGE_PROVIDER } as Model<'openai-completions'>;
}

export interface CreateChatSessionOptions {
  modelId: string;
  effort?: string;
  systemPrompt?: string;
}

/**
 * Construct an AgentSession aimed at the bridge. Tools are off by default
 * (`noTools: 'builtin'` + a resource loader with skills/extensions disabled),
 * so this is a pure conversational agent until Stage 4 opts specific tools in.
 */
export async function createChatSession(opts: CreateChatSessionOptions): Promise<AgentSession> {
  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    agentDir: process.env.CRBUDDY_AGENT_DIR ?? '.crbuddy/agent',
    systemPrompt: opts.systemPrompt ?? CRBUDDY_SYSTEM_PROMPT,
    noSkills: true,
    noExtensions: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
  });
  await loader.reload();

  const { session, modelFallbackMessage } = await createAgentSession({
    authStorage,
    modelRegistry,
    model: buildSessionModel(opts.modelId),
    thinkingLevel: effortToThinking(opts.effort),
    noTools: 'builtin', // disable read/bash/edit/write — web-facing, no fs access
    sessionManager: SessionManager.inMemory(), // matches today's lost-on-restart behavior
    resourceLoader: loader,
  });
  if (modelFallbackMessage) {
    // eslint-disable-next-line no-console
    console.warn('[crbuddy] model fallback:', modelFallbackMessage);
  }
  return session;
}

/** Mutable per-conversation runtime config the Agent's streamFn reads live. */
export interface ChatConfig {
  modelId: string;
  effort?: string;
}

export interface CreateAgentOptions {
  systemPrompt?: string;
  config: ChatConfig;
}

/**
 * Construct a fresh pi-agent-core Agent. The returned `config` object is the
 * live handle — mutate `config.modelId` / `config.effort` and the next prompt
 * uses them (no rebuild, memory preserved).
 */
export function createChatAgent(opts: CreateAgentOptions): Agent {
  const config = opts.config;
  return new Agent({
    convertToLlm,
    streamFn: (_m, ctx, options) =>
      streamSimple(buildModel(config.modelId), ctx, {
        ...options,
        apiKey: API_KEY,
        reasoning: effortToThinking(config.effort),
      }),
    getApiKey: () => API_KEY,
    initialState: { systemPrompt: opts.systemPrompt ?? CRBUDDY_SYSTEM_PROMPT },
  });
}

/** Diagnostics for /api/health. */
export function chatRuntimeInfo() {
  return { defaultModel: DEFAULT_MODEL_ID, baseURL: BRIDGE_BASE };
}

/** Fetch the bridge's advertised model list, normalized for the UI. */
export interface ModelInfo {
  id: string;
  label: string;
  efforts: string[];
}

export async function listModels(): Promise<ModelInfo[]> {
  // Real Anthropic has no /v1/models in this shape; only the bridge does.
  const r = await fetch(BRIDGE_BASE + '/v1/models', {
    headers: { Authorization: `Bearer ${API_KEY}` },
  });
  if (!r.ok) throw new Error(`/v1/models ${r.status}`);
  const body = (await r.json()) as { data?: any[] };
  const out: ModelInfo[] = [];
  for (const m of body.data ?? []) {
    if (m.model_picker_enabled === false) continue;
    const efforts: string[] = m?.capabilities?.supports?.reasoning_effort ?? [];
    out.push({
      id: String(m.id),
      label: String(m.name ?? m.id),
      efforts: Array.isArray(efforts) ? efforts : [],
    });
  }
  return out;
}
