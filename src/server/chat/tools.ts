/**
 * Custom tools the chat agent can call.
 *
 * Two registration paths coexist here, on purpose, for comparison:
 *   - gerrit_get_cl  → passed to createAgentSession via `customTools` (SDK path)
 *   - get_weather    → registered via an inline extension factory using
 *                      `pi.registerTool()` (extension path)
 * Both end up in the same tool registry; the difference is only the entry point.
 *
 * Unlike the built-in file tools (read/bash/edit/write — kept OFF for a
 * web-facing workspace), these are safe, read-only, domain-specific helpers.
 */

import { Type } from '@earendil-works/pi-ai';
import type { ExtensionAPI, ToolDefinition } from '@earendil-works/pi-coding-agent';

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

const getWeather: ToolDefinition = {
  name: 'get_weather',
  label: 'Get Weather',
  description:
    'Fetch the current weather for a city: temperature, condition, humidity, ' +
    'and wind. Accepts a city name (English or Chinese, e.g. "Beijing" or ' +
    '"北京"). Use this whenever the user asks about the weather somewhere.',
  promptSnippet: 'get_weather — fetch current weather for a city by name',
  parameters: Type.Object({
    city: Type.String({
      description: 'City name, e.g. "Beijing" or "北京".',
    }),
  }),
  async execute(_toolCallId, params) {
    const city = String((params as { city: string }).city).trim();
    if (!city) {
      return {
        content: [{ type: 'text', text: 'No city was provided.' }],
        details: { error: 'no-city' },
      };
    }
    try {
      // wttr.in: free, no API key. format=j1 returns JSON.
      const r = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`, {
        headers: { 'User-Agent': 'curl/8' }, // wttr.in serves JSON to curl-like agents
      });
      if (!r.ok) throw new Error(`wttr.in ${r.status}`);
      const data = (await r.json()) as {
        current_condition?: Array<{
          temp_C?: string;
          FeelsLikeC?: string;
          humidity?: string;
          windspeedKmph?: string;
          weatherDesc?: Array<{ value?: string }>;
        }>;
        nearest_area?: Array<{ areaName?: Array<{ value?: string }> }>;
      };
      const c = data.current_condition?.[0];
      if (!c) throw new Error('no current_condition in response');
      const area = data.nearest_area?.[0]?.areaName?.[0]?.value ?? city;
      const desc = c.weatherDesc?.[0]?.value ?? 'unknown';
      const text =
        `Weather for ${area}:\n` +
        `Condition: ${desc}\n` +
        `Temperature: ${c.temp_C}°C (feels like ${c.FeelsLikeC}°C)\n` +
        `Humidity: ${c.humidity}%\n` +
        `Wind: ${c.windspeedKmph} km/h`;
      return { content: [{ type: 'text', text }], details: c };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Failed to fetch weather for ${city}: ${String(err)}` }],
        details: { error: String(err) },
      };
    }
  },
};

/** Tools registered via the SDK `customTools` path. */
export const CRBUDDY_TOOLS: ToolDefinition[] = [gerritGetCl];

/**
 * Tools registered via the extension path. `weatherExtension` is an inline
 * ExtensionFactory passed to DefaultResourceLoader's `extensionFactories`; it
 * calls `pi.registerTool()` for each. Runs even with `noExtensions: true`
 * (that flag only disables on-disk extension discovery, not inline factories).
 */
const EXTENSION_TOOLS: ToolDefinition[] = [getWeather];

export const weatherExtension = (pi: ExtensionAPI): void => {
  for (const tool of EXTENSION_TOOLS) {
    pi.registerTool(tool);
  }
};

/** Every tool the agent can call, regardless of registration path (for GET /api/tools). */
const ALL_TOOLS: ToolDefinition[] = [...CRBUDDY_TOOLS, ...EXTENSION_TOOLS];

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
  return ALL_TOOLS.map((t) => {
    const props = (t.parameters as { properties?: Record<string, unknown> })?.properties ?? {};
    return {
      name: t.name,
      label: t.label,
      description: t.description,
      params: Object.keys(props),
    };
  });
}
