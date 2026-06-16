/**
 * Projects — a lightweight grouping layer over sessions.
 *
 * A project is just {id, name} plus a sessionId → projectId mapping. Sessions
 * stay in the session registry (chat/session.ts); this module only records
 * which project each session belongs to and the set of projects. Both persist
 * to a single JSON file so groupings survive a restart. Sessions with no
 * mapping fall into a synthetic "Unfiled" group.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';

import { listSessions } from './session.js';
import type { SessionSummary } from './session.js';

const AGENT_DIR = process.env.CRBUDDY_AGENT_DIR ?? '.crbuddy/agent';
const PROJECTS_FILE = process.env.CRBUDDY_PROJECTS_FILE ?? path.join(AGENT_DIR, 'projects.json');

interface ProjectRecord {
  id: string;
  name: string;
  createdAt: number;
}
interface ProjectsData {
  projects: ProjectRecord[];
  /** sessionId → projectId */
  membership: Record<string, string>;
}

let data: ProjectsData = { projects: [], membership: {} };
let loaded = false;

async function load(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await fs.readFile(PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ProjectsData>;
    data = {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      membership: parsed.membership && typeof parsed.membership === 'object' ? parsed.membership : {},
    };
  } catch {
    /* no file yet — start empty */
  }
}

async function save(): Promise<void> {
  try {
    await fs.mkdir(path.dirname(PROJECTS_FILE), { recursive: true });
    await fs.writeFile(PROJECTS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[crbuddy] projects save failed:', err);
  }
}

function sanitizeId(name: string): string {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return base || `proj-${Date.now().toString(36)}`;
}

export interface ProjectSession {
  id: string;
  title: string;
  turns: number;
  lastUsedAt: number;
  running?: boolean;
}
export interface ProjectGroup {
  id: string;
  name: string;
  sessionCount: number;
  sessions: ProjectSession[];
}

/** Projects with their sessions, plus an "Unfiled" group for unmapped sessions. */
export async function listProjects(): Promise<ProjectGroup[]> {
  await load();
  const sessions = listSessions();
  const byProject = new Map<string, ProjectSession[]>();
  for (const p of data.projects) byProject.set(p.id, []);

  const toPS = (s: SessionSummary): ProjectSession => ({
    id: s.id, title: s.title, turns: s.turns, lastUsedAt: s.lastUsedAt,
  });

  const unfiled: ProjectSession[] = [];
  for (const s of sessions) {
    const pid = data.membership[s.id];
    if (pid && byProject.has(pid)) byProject.get(pid)!.push(toPS(s));
    else unfiled.push(toPS(s));
  }

  const groups: ProjectGroup[] = data.projects.map((p) => {
    const list = byProject.get(p.id) ?? [];
    return { id: p.id, name: p.name, sessionCount: list.length, sessions: list };
  });
  // Unfiled last (or only group if no projects defined yet).
  if (unfiled.length || !groups.length) {
    groups.push({ id: 'unfiled', name: 'Unfiled', sessionCount: unfiled.length, sessions: unfiled });
  }
  return groups;
}

/** Create a project. Returns the created record. */
export async function createProject(name: string): Promise<ProjectRecord> {
  await load();
  const trimmed = name.trim() || 'Untitled';
  let id = sanitizeId(trimmed);
  // de-dupe id
  if (data.projects.some((p) => p.id === id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;
  const rec: ProjectRecord = { id, name: trimmed, createdAt: Date.now() };
  data.projects.push(rec);
  await save();
  return rec;
}

/** Assign a session to a project (or pass null/'unfiled' to remove mapping). */
export async function assignSession(sessionId: string, projectId: string | null): Promise<void> {
  await load();
  if (!projectId || projectId === 'unfiled') delete data.membership[sessionId];
  else data.membership[sessionId] = projectId;
  await save();
}
