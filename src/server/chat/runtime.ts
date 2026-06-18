/**
 * Chat assembly layer.
 *
 * Builds pi AgentSessions aimed at the LLM transport. Everything about *how our
 * agent talks to a model* lives here:
 *   - which model + base URL (the local bridge, or real Anthropic)
 *   - the reasoning effort
 *   - the API key
 *
 * Models are reached through pi-ai's OpenAI-compatible provider, pointed at
 * the bridge's `/v1/chat/completions`. That one path covers every family the
 * bridge exposes (Claude / GPT-5 / Gemini), so model choice is just an id.
 *
 * Model + effort are *per-conversation* and switchable in place via
 * `applySessionModelEffort` (setModel saves to the session, so memory is kept).
 */

import type { Model, ThinkingLevel } from '@earendil-works/pi-ai';
import {
  AuthStorage,
  DefaultResourceLoader,
  ModelRegistry,
  SessionManager,
  createAgentSession,
} from '@earendil-works/pi-coding-agent';
import type { AgentSession } from '@earendil-works/pi-coding-agent';

import { CRBUDDY_SYSTEM_PROMPT } from './prompt.js';
import { installSseFix } from './sse-fix.js';
import { CRBUDDY_TOOLS, weatherExtension } from './tools.js';
import { workflowExtension } from './workflow-ext.js';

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
// AgentSession path — the live chat brain. One process-wide auth + registry;
// one AgentSession per conversation, persisted to disk (Stage 3) so chat
// survives a server restart. Foundation for skills/extensions (Stage 4).
// ───────────────────────────────────────────────────────────────────────────

/** One process-wide auth holder (dummy key) + registry with the bridge provider. */
const authStorage = AuthStorage.inMemory();
const modelRegistry = ModelRegistry.inMemory(authStorage);
modelRegistry.registerProvider(BRIDGE_PROVIDER, {
  api: 'openai-completions',
  baseUrl: BRIDGE_BASE + '/v1',
  apiKey: API_KEY,
});

/** Where sessions + (later) skills live. Relative by default — no home/abs path in code. */
const AGENT_DIR = process.env.CRBUDDY_AGENT_DIR ?? '.crbuddy/agent';
const SESSION_DIR = process.env.CRBUDDY_SESSION_DIR ?? `${AGENT_DIR}/sessions`;
/** cwd recorded in each session header / used to scope the session dir. */
const SESSION_CWD = process.cwd();

/**
 * Same as buildModel, but tagged with our registered provider so the registry
 * resolves its baseUrl/apiKey and auth check passes.
 */
function buildSessionModel(id: string): Model<'openai-completions'> {
  return { ...buildModel(id), provider: BRIDGE_PROVIDER } as Model<'openai-completions'>;
}

/**
 * Coerce a client conversationId into a form valid as both a pi session id and
 * our registry key (pi allows [A-Za-z0-9._-], alphanumeric ends). Exported so
 * routes can normalize ONCE at the boundary — that keeps the in-memory Map key
 * and the on-disk session id identical, and makes this idempotent.
 */
export function normalizeConversationId(conversationId: string): string {
  const cleaned = conversationId.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[-._]+|[-._]+$/g, '');
  return cleaned || `conv-${conversationId.length}`;
}

/** pi session ids allow [A-Za-z0-9._-], alphanumeric ends. Coerce our id to fit. */
function toSessionId(conversationId: string): string {
  return normalizeConversationId(conversationId);
}

export interface CreateChatSessionOptions {
  /** Stable conversation id — doubles as the on-disk pi session id (sanitized). */
  conversationId: string;
  modelId: string;
  effort?: string;
  systemPrompt?: string;
}

/**
 * Open (or create) the on-disk SessionManager for a conversation. Reusing the
 * same pi session id across restarts is what makes chat durable: if a JSONL
 * file already exists for this id we open it (history restored by
 * createAgentSession); otherwise we create a fresh one keyed by that id.
 */
async function openSessionManager(conversationId: string): Promise<SessionManager> {
  const id = toSessionId(conversationId);
  const existing = await SessionManager.list(SESSION_CWD, SESSION_DIR).catch(() => []);
  const match = existing.find((s) => s.id === id);
  if (match) return SessionManager.open(match.path, SESSION_DIR);
  return SessionManager.create(SESSION_CWD, SESSION_DIR, { id });
}

/**
 * Construct an AgentSession aimed at the bridge. Tools are off by default
 * (`noTools: 'builtin'` + a resource loader with skills/extensions disabled),
 * so this is a pure conversational agent until Stage 4 opts specific tools in.
 * The session is disk-backed, so prior turns are restored after a restart.
 */
export async function createChatSession(opts: CreateChatSessionOptions): Promise<AgentSession> {
  const loader = new DefaultResourceLoader({
    cwd: SESSION_CWD,
    agentDir: AGENT_DIR,
    systemPrompt: opts.systemPrompt ?? CRBUDDY_SYSTEM_PROMPT,
    noSkills: true,
    noExtensions: true, // no on-disk extension discovery; inline factory below still runs
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    extensionFactories: [weatherExtension, workflowExtension], // get_weather + run_workflow
  });
  await loader.reload();

  const sessionManager = await openSessionManager(opts.conversationId);
  const { session, modelFallbackMessage } = await createAgentSession({
    authStorage,
    modelRegistry,
    model: buildSessionModel(opts.modelId),
    thinkingLevel: effortToThinking(opts.effort),
    noTools: 'builtin', // disable read/bash/edit/write — web-facing, no fs access
    customTools: CRBUDDY_TOOLS, // safe, read-only domain helpers (e.g. gerrit_get_cl)
    sessionManager, // disk-backed: history restored on restart
    resourceLoader: loader,
  });
  if (modelFallbackMessage) {
    // eslint-disable-next-line no-console
    console.warn('[crbuddy] model fallback:', modelFallbackMessage);
  }
  return session;
}

/** Summary of a persisted conversation, for rehydrating the registry on boot. */
export interface PersistedSession {
  id: string;
  title: string;
  messageCount: number;
  createdAt: number;
  lastUsedAt: number;
}

/** List conversations already on disk so the registry can show them after a restart. */
export async function listPersistedSessions(): Promise<PersistedSession[]> {
  const infos = await SessionManager.list(SESSION_CWD, SESSION_DIR).catch(() => []);
  return infos.map((s) => ({
    id: s.id,
    title: (s.name || s.firstMessage || 'New conversation').slice(0, 60),
    messageCount: s.messageCount,
    createdAt: s.created.getTime(),
    lastUsedAt: s.modified.getTime(),
  }));
}

/**
 * Switch an existing session's model and/or effort in place. `setModel` saves
 * to the session, so multi-turn memory is preserved across the switch.
 *
 * Effort semantics: only touched when a non-empty `effort` string is given.
 * A real level (minimal..xhigh) is applied as-is; an explicit "none"/"off"
 * floors to "minimal" (pi's setThinkingLevel can't take "off"), so a user
 * who dials effort down actually gets less thinking instead of it sticking at
 * the previous higher level. Omitting `effort` leaves the level untouched.
 */
export async function applySessionModelEffort(
  session: AgentSession,
  modelId?: string,
  effort?: string,
): Promise<void> {
  if (modelId) await session.setModel(buildSessionModel(modelId));
  if (effort) session.setThinkingLevel(effortToThinking(effort) ?? 'minimal');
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
