/**
 * Translate pi-agent-core Agent events into crbuddy's SSE frame protocol.
 *
 * The frame shape is the frontend contract (see backend.ts streamChat):
 *   { kind: "agent",    name }
 *   { kind: "delta",    text }
 *   { kind: "tool",     name, args? }
 *   { kind: "tool_end", name, ok }
 *   { kind: "done" }
 *   { kind: "error",    message }
 *
 * Keeping this in one place means the SSE contract is stable no matter which
 * pi layer produces the events.
 */

import type { PanelState } from 'pi-loom';

export type SseFrame =
  | { kind: 'agent'; name: string }
  | { kind: 'delta'; text: string }
  | { kind: 'tool'; name: string; args?: string }
  | { kind: 'tool_end'; name: string; ok: boolean }
  | { kind: 'workflow_panel'; state: PanelState }
  | { kind: 'done' }
  | { kind: 'error'; message: string };

/**
 * Map a single Agent event to zero-or-one SSE frame.
 * Returns null for events we don't surface (turn_start, message_start, …).
 */
export function agentEventToFrame(event: any): SseFrame | null {
  switch (event?.type) {
    case 'message_update': {
      const ame = event.assistantMessageEvent;
      if (ame?.type === 'text_delta' && typeof ame.delta === 'string') {
        return { kind: 'delta', text: ame.delta };
      }
      return null;
    }
    case 'tool_execution_start':
      return {
        kind: 'tool',
        name: event.toolName ?? 'tool',
        args: shortArgs(event.args),
      };
    case 'tool_execution_end':
      return { kind: 'tool_end', name: event.toolName ?? 'tool', ok: !event.isError };
    default:
      return null;
  }
}

/** A compact, human-readable rendering of tool args for the chat chip. */
function shortArgs(args: unknown): string | undefined {
  if (args == null) return undefined;
  if (typeof args === 'string') return truncate(args);
  if (typeof args === 'object') {
    const first = Object.values(args as Record<string, unknown>)[0];
    if (typeof first === 'string' || typeof first === 'number') return truncate(String(first));
  }
  return undefined;
}

function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Extract plain text from a finished assistant message (fallback path). */
export function collectMessageText(message: any): string {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((b: any) => (typeof b === 'string' ? b : b?.type === 'text' ? b.text ?? '' : ''))
    .join('');
}
