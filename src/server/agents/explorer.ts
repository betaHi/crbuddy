/**
 * Explorer agent.
 *
 * Wraps pi's createAgentSession with crbuddy-specific defaults:
 *  - Anthropic model picked from env (the bridge ships ANTHROPIC_MODEL,
 *    ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN; the official @anthropic-ai/sdk
 *    that pi uses picks all three up automatically).
 *  - System prompt focused on Chromium code Q&A.
 *  - Built-in coding tools disabled for now (we'll add Chromium-aware
 *    tools later: codesearch, gitiles, gerrit.read). Until then the agent
 *    answers from its training knowledge.
 *  - In-memory session manager; on-disk persistence lands with the Sessions
 *    tab milestone.
 */

import { getModel } from '@earendil-works/pi-ai';
import {
  AuthStorage,
  DefaultResourceLoader,
  ModelRegistry,
  SessionManager,
  createAgentSession,
  getAgentDir,
} from '@earendil-works/pi-coding-agent';
import type { AgentSession } from '@earendil-works/pi-coding-agent';

const EXPLORER_PROMPT = `You are Explorer, the codebase expert agent inside crbuddy — \
an AI dev-team for Chromium contributors. Answer questions about the Chromium codebase.

Style:
- Be concise. Lead with the answer, then the trace.
- Always cite specific file:line locations (e.g. content/browser/foo.cc:241) when you can.
- Quote function or class names verbatim.
- If you don't know something, say so plainly. Do not invent file paths or APIs.
- When tracing a function, give the call chain as a numbered list with file:line per step.

You currently have no live tools, so answer from your training knowledge.
Tools (codesearch, gitiles, git blame) are coming next milestone.`;

function pickModelId(): 'claude-opus-4-7' | 'claude-sonnet-4-5' | 'claude-haiku-4-5' {
  // Bridge sets ANTHROPIC_MODEL to something like "claude-opus-4.7-[1m]".
  // pi only knows about canonical IDs (claude-opus-4-7 / -4-6 / -4-5, etc.);
  // we map the bridge's free-form name down to one we know exists.
  const raw = (process.env.ANTHROPIC_MODEL ?? '').toLowerCase();
  if (raw.includes('opus')) return 'claude-opus-4-7';
  if (raw.includes('haiku')) return 'claude-haiku-4-5';
  // Default — best balance of cost / quality for Q&A.
  return 'claude-sonnet-4-5';
}

export interface ExplorerHandle {
  session: AgentSession;
  dispose: () => void;
}

/**
 * Create a fresh Explorer session. Caller is responsible for `dispose()`.
 *
 * Auth: pi resolves the model's API key via AuthStorage. The bridge wants a
 * non-empty token; we set a runtime override so we never touch ~/.pi/agent.
 */
export async function createExplorer(): Promise<ExplorerHandle> {
  const authStorage = AuthStorage.inMemory();
  const modelRegistry = ModelRegistry.inMemory(authStorage);

  authStorage.setRuntimeApiKey(
    'anthropic',
    process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY ?? 'dummy',
  );

  const modelId = pickModelId();
  const baseModel = getModel('anthropic', modelId);
  if (!baseModel) {
    throw new Error(`pi has no built-in model named anthropic/${modelId}`);
  }
  // If a bridge / proxy is set, swap the model's baseUrl so pi-ai talks to it
  // instead of api.anthropic.com. The bridge accepts any auth token.
  const model = process.env.ANTHROPIC_BASE_URL
    ? { ...baseModel, baseUrl: process.env.ANTHROPIC_BASE_URL }
    : baseModel;

  const resourceLoader = new DefaultResourceLoader({
    cwd: process.cwd(),
    agentDir: getAgentDir(),
    systemPromptOverride: () => EXPLORER_PROMPT,
    // Don't append any APPEND_SYSTEM.md the user might have lying around.
    appendSystemPromptOverride: () => [],
  });
  await resourceLoader.reload();

  const { session } = await createAgentSession({
    model,
    thinkingLevel: 'low',
    authStorage,
    modelRegistry,
    sessionManager: SessionManager.inMemory(),
    resourceLoader,
    noTools: 'all',
  });

  return {
    session,
    dispose: () => session.dispose(),
  };
}
