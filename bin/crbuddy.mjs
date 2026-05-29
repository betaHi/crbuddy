#!/usr/bin/env node
// crbuddy — A virtual Chromium team in your terminal.
// Entry point. Real logic lives in ../dist (built from src/).

const args = process.argv.slice(2);
const cmd = args[0];

const HELP = `crbuddy — A virtual Chromium team in your terminal.

Usage:
  crbuddy init                 One-time setup (API key, checkout path, creds)
  crbuddy ask "<question>"     Ask 教授 anything about the codebase
  crbuddy review [<cl-url>]    Have 老 S review your local diff or a CL
  crbuddy triage <bug>         Have the team analyze a bug
  crbuddy brief                守夜人's morning briefing
  crbuddy watch                Start the oncall background watcher
  crbuddy help                 Show this help

Docs: https://github.com/<you>/crbuddy
`;

if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
  process.stdout.write(HELP);
  process.exit(0);
}

if (cmd === "version" || cmd === "--version" || cmd === "-v") {
  process.stdout.write("crbuddy 0.0.1\n");
  process.exit(0);
}

// TODO: dispatch to dist/cli.js once src/ is wired up.
process.stderr.write(
  `crbuddy: '${cmd}' is not implemented yet — we're in day-1 scaffolding.\n` +
    `See ROADMAP.md for the 2-week plan.\n`,
);
process.exit(2);
