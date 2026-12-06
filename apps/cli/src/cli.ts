#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createProcessLogger } from '@nautink/server/logger';
import { runMcpServer } from '@nautink/server/mcp';
import { startServer } from '@nautink/server/server';
import { removeServerFileOnSignal } from '@nautink/server/server-file';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { openBrowser } from './open-browser.ts';
import { run } from './run.ts';

/** `process.argv` starts with the Node binary and this script. */
const FIRST_ARG: number = 2;

// Built, this file is `dist/cli.js`: the web app sits in `dist/web` and `package.json` one level up.
const packageJson: { version: string } = JSON.parse(
  readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8'),
) as { version: string };

/** `nautink mcp` starts Nautink in the background when it is not running: this command, no browser. */
function launchServer(): void {
  const script: string = process.argv[1] ?? '';
  spawn(process.execPath, [script, '--no-open'], { detached: true, stdio: 'ignore' }).unref();
}

async function runMcp(): Promise<void> {
  const deps: Parameters<typeof runMcpServer>[0] = {
    homeDir: os.homedir(),
    cwd: process.cwd(),
    env: process.env,
    version: packageJson.version,
    launchServer,
    sleep: async (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    openBrowser: async (url: string) => openBrowser(url, process.platform, spawn),
  };
  await runMcpServer(deps, new StdioServerTransport());
}

removeServerFileOnSignal(os.homedir());

process.exitCode = await run(process.argv.slice(FIRST_ARG), {
  env: process.env,
  homeDir: os.homedir(),
  platform: process.platform,
  version: packageJson.version,
  webDistDir: path.join(import.meta.dirname, 'web'),
  logger: createProcessLogger(),
  startServer,
  openBrowser: async (url: string, platform: NodeJS.Platform) => openBrowser(url, platform, spawn),
  runMcp,
});
