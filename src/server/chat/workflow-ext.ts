/**
 * pi-loom run_workflow extension, web variant for crbuddy.
 *
 * Same tool as pi-loom's extensions/workflow.ts, but instead of the terminal TUI
 * (crbuddy is a web backend with no TTY) it drives pi-loom's web tier: a shared
 * panel reducer turns the workflow event stream into PanelState, which is shipped
 * over the chat SSE as `workflow_panel` frames and rendered in the browser by
 * renderPanelHTML. Progress is also logged compactly to the server console.
 *
 * This file is crbuddy-side glue; it imports the pi-loom engine from its linked
 * package. Added to createChatSession's extensionFactories alongside weatherExtension.
 */

import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import {
  createReadToolDefinition,
  createGrepToolDefinition,
  createFindToolDefinition,
  createLsToolDefinition,
} from '@earendil-works/pi-coding-agent';
// pi-loom engine (linked via `npm link pi-loom`).
import {
  Type,
  runWorkflowSource,
  createPanelReducer,
  extractPhases,
  type AgentTool,
  type WorkflowEvent,
} from 'pi-loom';
import { currentWorkflowSink } from './workflow-bus.js';

const PARAMETERS = Type.Object({
  script: Type.String({
    description:
      'A JavaScript dynamic-workflow script body. It runs as an async function ' +
      'with these injected primitives in scope:\n' +
      '  agent(prompt, opts?)  — run one sub-agent. opts: {label, phase, schema, tools, retries}. ' +
      'Returns the assistant text, or a validated object when opts.schema (a TypeBox schema) is given, ' +
      'or null on failure (filter nulls).\n' +
      '  parallel(thunks)      — run [() => Promise]s concurrently, awaits all (barrier).\n' +
      '  pipeline(items, ...stages) — each item flows through all stages independently (no barrier).\n' +
      '  phase(title) / log(msg) — progress grouping + messages.\n' +
      '  budget                — {total, spent(), remaining()} output-token budget.\n' +
      'Sub-agents already have file tools (read/grep/find/ls) — they can inspect the repo. ' +
      'Use phase() to label stages, parallel() to fan out, and `return` the final result.\n' +
      '\nGUIDELINES for a good script (follow these):\n' +
      '  • FAN OUT the work: when a stage covers N independent items (files, packages, ' +
      'modules, questions), start one sub-agent PER item with parallel(items.map(x => () => ' +
      'agent(...))). Do NOT cram the whole job into one giant agent — that is slow and may ' +
      'overflow the output limit and come back empty.\n' +
      '  • Keep each agent focused and small; return concise notes, not a full report.\n' +
      '  • opts.label must be a SHORT identifier (e.g. "inspect:pi-ai"), never a sentence and ' +
      'never the agent\'s output.\n' +
      '  • Declare every stage with phase("…") up front so progress shows the full plan.\n' +
      '  • Do the final synthesis yourself from the returned notes if it would be large; the ' +
      'workflow should `return` the structured findings, not a 5000-word essay from one agent.\n' +
      '  • Never use require() or import() — they are blocked.',
  }),
  task: Type.Optional(
    Type.String({ description: 'Short human-readable description of what the workflow does.' }),
  ),
});

export const workflowExtension = (pi: ExtensionAPI): void => {
  pi.registerTool({
    name: 'run_workflow',
    label: 'Run dynamic workflow',
    description:
      'Orchestrate many sub-agents to take on a task too big for one pass — codebase-wide ' +
      'audits, multi-file migrations, or cross-checked research. You write a short ' +
      'orchestration script (see the `script` parameter) that fans work out across sub-agents ' +
      'and verifies results, and this tool runs it and returns the final result. ' +
      'Prefer this over doing large multi-file work yourself turn by turn.',
    parameters: PARAMETERS,
    async execute(_toolCallId, params, signal, _onUpdate, ctx: ExtensionContext) {
      const { script, task } = params as { script: string; task?: string };

      if (!ctx.model) {
        return {
          content: [{ type: 'text' as const, text: 'No model is active in this session.' }],
          details: undefined,
        };
      }

      // Sub-agents read files relative to a root directory. Default to the
      // session's cwd (falling back to the process cwd — some SDK hosts don't set
      // ctx.cwd, which would leave file tools blind). PILOOM_FILE_ROOT overrides
      // it, so an operator can point sub-agents at a different repo to inspect
      // (e.g. the pi monorepo) without changing where crbuddy itself runs.
      const cwd = process.env.PILOOM_FILE_ROOT ?? ctx.cwd ?? process.cwd();
      const fileTools = [
        createReadToolDefinition(cwd),
        createGrepToolDefinition(cwd),
        createFindToolDefinition(cwd),
        createLsToolDefinition(cwd),
      ] as unknown as AgentTool<any>[];

      // Web tier: fold events into a PanelState and ship it over the chat SSE
      // (workflow_panel frames) so the browser renders a live panel via
      // renderPanelHTML. Pre-seed the phase list by statically extracting every
      // phase("…") in the script, so the panel shows the FULL plan up front
      // (current highlighted, pending greyed, done checked) instead of revealing
      // phases one at a time as execution reaches them.
      const phases = extractPhases(script).map((title) => ({ title }));
      const reducer = createPanelReducer({ name: task ?? 'workflow', phases });
      const sink = currentWorkflowSink();
      const onEvent = (e: WorkflowEvent) => {
        reducer.onEvent(e);
        sink?.send({ kind: 'workflow_panel', state: reducer.getState() });
        if (e.type === 'phase') console.log(`[run_workflow] ━━ ${e.title}`);
        else if (e.type === 'agent_end')
          console.log(`[run_workflow]   ${e.ok ? '✓' : '✗'} ${e.label} (${e.outputTokens} tok)`);
      };

      try {
        const { result, stats } = await runWorkflowSource(script, {
          model: ctx.model,
          tools: fileTools,
          signal,
          concurrency: 16,
          onEvent,
          // Tool-using sub-agents authenticate via the host's registry. ctx.model's
          // provider is crbuddy's custom bridge provider, whose key lives in the
          // ModelRegistry (not the environment) — without this the sub-agent Agent
          // loop can't authenticate and returns empty.
          getApiKey: (provider: string) => ctx.modelRegistry.getApiKeyForProvider(provider),
          // Cap provider-requested retry delays so a sub-agent that hits a 408
          // (over-large request) can't retry indefinitely and stall the workflow.
          maxRetryDelayMs: 15_000,
        });
        const summary = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
        return {
          content: [
            {
              type: 'text' as const,
              text:
                `Workflow complete — ${stats.agentCalls} agents, ` +
                `${stats.outputTokens} output tokens.\n\n${summary}`,
            },
          ],
          details: { stats },
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Workflow failed: ${(err as Error).message}` }],
          details: undefined,
        };
      }
    },
  });
};
