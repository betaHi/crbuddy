// Static workspace data. Real data (CLs, bugs, sessions, chat) comes from the
// backend; this file only holds the still-static sidebar agent list — the
// future "add your own agent" surface.

import type { Agent } from './types.js';

export const AGENTS: Agent[] = [
  { key: 'watcher',  name: 'Watcher',  role: 'oncall',   status: 'idle' },
  { key: 'explorer', name: 'Explorer', role: 'codebase', status: 'working' },
  { key: 'reviewer', name: 'Reviewer', role: 'review',   status: 'wait' },
  { key: 'fixer',    name: 'Fixer',    role: 'draft CL', status: 'idle' },
];
