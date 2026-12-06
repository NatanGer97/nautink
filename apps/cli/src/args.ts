import { parseArgs } from 'node:util';

import type { ParseArgsOptionsConfig } from 'node:util';

/** What one `nautink` invocation asks for. `port: null` leaves the port to the server (`API_PORT`, 8791). */
export type CliCommand =
  | { kind: 'run'; port: number | null; shouldOpen: boolean }
  | { kind: 'mcp' }
  | { kind: 'skill' }
  | { kind: 'help' }
  | { kind: 'version' };

type Token = NonNullable<ReturnType<typeof parseArgs>['tokens']>[number];
type OptionToken = Extract<Token, { kind: 'option' }>;

const MAX_PORT: number = 65_535;
const HINT: string = 'Run nautink --help to see the options.';

const OPTIONS: ParseArgsOptionsConfig = {
  port: { type: 'string' },
  open: { type: 'boolean' },
  'no-open': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};

export const HELP_TEXT: string = `Usage: nautink [options]
       nautink mcp
       nautink skill

Starts Nautink on http://127.0.0.1 and opens it in your browser.

\`nautink mcp\` is the MCP server a coding agent starts: it gives the agent the plan tools and
starts Nautink when it is not running. Add it to Claude Code with:
  claude mcp add nautink -- npx nautink mcp

\`nautink skill\` prints the /plan skill for Claude Code. Install it with:
  mkdir -p ~/.claude/skills/plan && npx nautink skill > ~/.claude/skills/plan/SKILL.md

Options:
  --port <number>  Port to listen on (default: API_PORT, or 8791)
  --no-open        Do not open the browser
  -h, --help       Show this help
  -v, --version    Show the version

Environment: API_PORT, CLAUDE_BIN, CODEX_BIN, REPO_DIR, NAUTINK_MCP_WAIT_SECONDS (see the README).`;

function toPort(value: string | undefined): number {
  if (value === undefined) {
    throw new Error(`Option '--port' needs a value. ${HINT}`);
  }
  if (!/^\d+$/.test(value) || Number(value) > MAX_PORT) {
    throw new Error(`--port must be a whole number from 0 to ${String(MAX_PORT)}, got '${value}'.`);
  }
  return Number(value);
}

function checkToken(token: Token): void {
  if (token.kind === 'positional') {
    throw new Error(`Unexpected argument '${token.value}'. ${HINT}`);
  }
  if (token.kind === 'option' && !Object.hasOwn(OPTIONS, token.name)) {
    throw new Error(`Unknown option '${token.rawName}'. ${HINT}`);
  }
}

function readRun(options: OptionToken[]): CliCommand {
  let port: number | null = null;
  let shouldOpen: boolean = true;
  for (const option of options) {
    if (option.name === 'port') {
      port = toPort(option.value);
    } else {
      shouldOpen = option.name === 'open';
    }
  }
  return { kind: 'run', port, shouldOpen };
}

/** Reads the command line. Throws one clear error for anything it does not understand. */
export function parseCliArgs(argv: readonly string[]): CliCommand {
  const subcommand: string | undefined = argv[0];
  if (subcommand === 'mcp' || subcommand === 'skill') {
    if (argv.length > 1) {
      throw new Error(`nautink ${subcommand} takes no options, got '${argv.slice(1).join(' ')}'.`);
    }
    return { kind: subcommand };
  }
  const { tokens } = parseArgs({ args: [...argv], options: OPTIONS, strict: false, tokens: true });
  tokens.forEach(checkToken);
  const options: OptionToken[] = tokens.filter((token: Token) => token.kind === 'option');
  if (options.some((option: OptionToken) => option.name === 'help')) {
    return { kind: 'help' };
  }
  if (options.some((option: OptionToken) => option.name === 'version')) {
    return { kind: 'version' };
  }
  return readRun(options);
}
