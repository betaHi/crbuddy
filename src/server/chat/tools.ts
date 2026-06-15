/**
 * Custom tools the chat agent can call.
 *
 * These are pi `ToolDefinition`s passed to createAgentSession via `customTools`.
 * Unlike the built-in file tools (read/bash/edit/write — kept OFF for a
 * web-facing workspace), these are safe, read-only, domain-specific helpers.
 *
 * First tool: gerrit_get_cl — fetch a Chromium CL (subject, commit message,
 * changed files, unresolved comments) so the model can actually review a CL
 * the user pastes, instead of saying "I can't open links".
 */

import { Type } from '@earendil-works/pi-ai';
import type { ToolDefinition } from '@earendil-works/pi-coding-agent';

import { getChangeForReview } from '../clients/gerrit.js';

/** Pull a CL number out of a raw number, a gerrit URL, or "cl/123" style text. */
function extractClNumber(input: string): number | null {
  const s = input.trim();
  // chromium-review.googlesource.com/c/chromium/src/+/7915991
  const url = /\/\+\/(\d+)/.exec(s);
  if (url) return Number(url[1]);
  // bare number, or "cl/123" / "CL 123"
  const num = /(\d{3,})/.exec(s);
  return num ? Number(num[1]) : null;
}

const gerritGetCl: ToolDefinition = {
  name: 'gerrit_get_cl',
  label: 'Get Gerrit CL',
  description:
    'Fetch a Chromium Gerrit changelist (CL) for review: subject, status, ' +
    'commit message, the list of changed files with per-file line counts, and ' +
    'any unresolved review comments. Accepts a CL number or a ' +
    'chromium-review.googlesource.com URL. Use this whenever the user asks you ' +
    'to look at, review, or summarize a CL.',
  promptSnippet: 'gerrit_get_cl — fetch a Chromium CL by number or URL for review',
  parameters: Type.Object({
    cl: Type.String({
      description: 'CL number (e.g. "7915991") or a chromium-review URL.',
    }),
  }),
  async execute(_toolCallId, params) {
    const n = extractClNumber(String((params as { cl: string }).cl));
    if (!n) {
      return {
        content: [{ type: 'text', text: 'Could not find a CL number in the input.' }],
        details: { error: 'no-cl-number' },
      };
    }
    try {
      const cl = await getChangeForReview(n);
      const fileLines = cl.files
        .map((f) => `  ${f.status} ${f.path} (+${f.insertions} -${f.deletions})`)
        .join('\n');
      const commentLines = cl.unresolvedComments.length
        ? cl.unresolvedComments
            .map((c) => `  ${c.file}:${c.line ?? '?'} [${c.author}] ${c.message}`)
            .join('\n')
        : '  (none)';
      const text =
        `CL ${cl.number}: ${cl.subject}\n` +
        `Status: ${cl.status} | Owner: ${cl.owner} | ${cl.project}@${cl.branch}\n` +
        `Changes: +${cl.insertions} -${cl.deletions} across ${cl.files.length} file(s)\n` +
        `URL: ${cl.url}\n\n` +
        `--- Commit message ---\n${cl.commitMessage}\n\n` +
        `--- Changed files ---\n${fileLines || '  (none)'}\n\n` +
        `--- Unresolved comments ---\n${commentLines}\n`;
      return { content: [{ type: 'text', text }], details: cl };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Failed to fetch CL ${n}: ${String(err)}` }],
        details: { error: String(err) },
      };
    }
  },
};

/** All custom tools enabled for the chat agent. */
export const CRBUDDY_TOOLS: ToolDefinition[] = [gerritGetCl];

/** Lightweight, UI-facing description of each enabled tool (for GET /api/tools). */
export interface ToolInfo {
  name: string;
  label: string;
  description: string;
  /** Parameter names the tool accepts, for display. */
  params: string[];
}

/** Describe the enabled tools so the GUI can list what crbuddy can do. */
export function describeTools(): ToolInfo[] {
  return CRBUDDY_TOOLS.map((t) => {
    const props = (t.parameters as { properties?: Record<string, unknown> })?.properties ?? {};
    return {
      name: t.name,
      label: t.label,
      description: t.description,
      params: Object.keys(props),
    };
  });
}
