// Shared GUI types. Only what the app actually uses.

export type ViewKey = 'home' | 'work' | 'agents' | 'sessions' | 'tools';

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
  /** Whether this row is something we own, are reviewing, or have reviewed. */
  role?: 'owner' | 'reviewer' | 'reviewed';
}
