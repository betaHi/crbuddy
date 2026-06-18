/**
 * Per-request channel for streaming workflow progress to the browser.
 *
 * The `run_workflow` tool runs deep inside `session.prompt()`, far from the
 * Express handler that owns the per-request SSE `send`. The session (and the
 * registered extension) is reused across requests, so we cannot bake a request's
 * `send` into the extension at registration time.
 *
 * AsyncLocalStorage threads the current request's `send` through the call stack:
 * the chat handler runs `session.prompt()` inside `runWithWorkflowSink({ send }, …)`,
 * and the extension reads `currentWorkflowSink()` to reach exactly the right
 * response — naturally isolated across concurrent conversations, with no id
 * bookkeeping and no coupling to pi internals.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { PanelState } from 'pi-loom';

/** The SSE frame the panel rides on (mirrored in events.ts SseFrame). */
export interface WorkflowPanelFrame {
  kind: 'workflow_panel';
  state: PanelState;
}

export interface WorkflowSink {
  /** Push one frame onto the current request's SSE stream. */
  send: (frame: WorkflowPanelFrame) => void;
}

const storage = new AsyncLocalStorage<WorkflowSink>();

/** Run `fn` with `sink` as the active workflow sink for the duration of the call. */
export function runWithWorkflowSink<T>(sink: WorkflowSink, fn: () => Promise<T>): Promise<T> {
  return storage.run(sink, fn);
}

/** The active sink for the current async context, or undefined outside a request. */
export function currentWorkflowSink(): WorkflowSink | undefined {
  return storage.getStore();
}
