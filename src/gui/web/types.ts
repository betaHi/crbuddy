// Shared types for the GUI. These will be promoted to a shared package
// (src/shared/types.ts) once the backend lives alongside the frontend.

export type AgentKey = 'watcher' | 'explorer' | 'reviewer' | 'fixer';
export type AgentStatus = 'idle' | 'working' | 'wait';

export interface Agent {
  key: AgentKey;
  name: string;
  role: string;
  status: AgentStatus;
}

export type ViewKey = 'home' | 'work' | 'agents' | 'sessions';

export type MessageAuthor = 'user' | 'orch' | 'watcher' | 'explorer' | 'reviewer' | 'fixer';
export type Severity = 'red' | 'yellow' | 'accent';

export interface MessageAction {
  label: string;
  kbd?: string;
  primary?: boolean;
}

export interface MessageBlock {
  /** Either a paragraph of HTML-safe inline text, or a tool call chip. */
  kind: 'p' | 'tool';
  /** Inline-HTML allowed for `p` (we control all content here). */
  html: string;
}

export interface ChatMessage {
  author: MessageAuthor;
  name: string;
  time: string;
  blocks: MessageBlock[];
  actions?: MessageAction[];
}

export interface SuggestCard {
  title: string;
  sub: string;
  prompt: string;
}

export interface NowItem {
  agent: string;
  what: string;
  detail: string;
  status: AgentStatus;
}

export interface InboxItem {
  id: string;
  kind: 'approve' | 'confirm' | 'review';
  title: string;
  sub: string;
  severity: Severity;
  age: string;
}

export interface SessionRow {
  id: string;
  title: string;
  agents: string;
  age: string;
  status: 'live' | 'ok';
}

export interface WorkRow {
  ref: string;
  refKind: 'bug' | 'cl';
  priority: 'P1' | 'P2' | 'P3' | 'cl';
  title: string;
  who: string;
  age: string;
  /** Full ISO timestamp shown on hover. */
  ageTooltip?: string;
  /** Gerrit status, when known. Drives grouping + badge color. */
  status?: 'NEW' | 'MERGED' | 'ABANDONED';
  /** Optional click-through URL (e.g. the CL on Gerrit). */
  url?: string;
  /** Whether this row is something we own or are reviewing. */
  role?: 'owner' | 'reviewer';
}

export interface User {
  email: string;
  displayName: string;
  initials: string;
  method: 'oauth' | 'local';
}
