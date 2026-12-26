import { AGENT_HEADERS, SERVER_FILE_VERSION } from '@nautink/contracts/plan-events';
import { API_ROUTES } from '@nautink/contracts/routes';

import { readServerFile } from '../server-file.ts';

import type { ServerFile } from '@nautink/contracts/plan-events';

// How `nautink mcp` reaches the Nautink server (ADR-006): it reads `~/.nautink/server.json`, starts
// the server when none answers, and sends every call with the token and the agent's folder.

/** Everything the connection touches outside itself, so tests can pass fakes. */
export interface ConnectionDeps {
  homeDir: string;
  /** The agent's working folder: the MCP server runs in the folder the agent works in. */
  cwd: string;
  /** Starts the Nautink server in the background (`nautink --no-open`). */
  launchServer: () => void;
  sleep: (ms: number) => Promise<void>;
  /** How long to wait for a server it started; 15 s when left out. */
  startTimeoutMs?: number;
}

/** One answer from the server: its HTTP status and its JSON body. */
export interface ApiAnswer {
  status: number;
  body: unknown;
}

export interface ApiCall {
  method: 'GET' | 'POST';
  route: string;
  /** The agent's name (its MCP client name), shown to the user. */
  agent: string;
  body?: unknown;
}

const DEFAULT_START_TIMEOUT_MS: number = 15_000;
const POLL_MS: number = 200;
const MS_PER_SECOND: number = 1000;
/** Header values must be printable ASCII. */
const NOT_PRINTABLE: RegExp = /[^\x20-\x7e]/g;

function baseUrl(file: ServerFile): string {
  return `http://127.0.0.1:${String(file.port)}`;
}

async function isUp(file: ServerFile): Promise<boolean> {
  try {
    return (await fetch(`${baseUrl(file)}${API_ROUTES.info}`)).ok;
  } catch {
    return false;
  }
}

/** The server file, or a clear error when it was written by another version of Nautink. */
function currentFile(homeDir: string): ServerFile | null {
  const file: ServerFile | null = readServerFile(homeDir);
  if (file !== null && file.version !== SERVER_FILE_VERSION) {
    throw new Error(
      `The running Nautink speaks version ${String(file.version)}; this MCP server speaks ${String(SERVER_FILE_VERSION)}. Restart Nautink.`,
    );
  }
  return file;
}

/** The running Nautink server, started when none answers. */
export class ServerConnection {
  private readonly deps: ConnectionDeps;
  private file: ServerFile | null = null;

  constructor(deps: ConnectionDeps) {
    this.deps = deps;
  }

  /** Sends one call; when the server is gone it starts it again and retries once. */
  async send(call: ApiCall): Promise<ApiAnswer> {
    try {
      return await this.sendTo(await this.connect(), call);
    } catch (err) {
      if (!(err instanceof TypeError)) {
        throw err;
      }
      this.file = null;
      return this.sendTo(await this.connect(), call);
    }
  }

  /**
   * Sends one call to a server that is already running and hands back the raw response, for a
   * stream the caller reads itself. Starts no server: `null` when none answers.
   */
  async openRunning(call: ApiCall): Promise<Response | null> {
    const found: ServerFile | null = currentFile(this.deps.homeDir);
    if (found === null || !(await isUp(found))) {
      return null;
    }
    return this.fetchFrom(found, call);
  }

  private async sendTo(file: ServerFile, call: ApiCall): Promise<ApiAnswer> {
    const response: Response = await this.fetchFrom(file, call);
    return { status: response.status, body: await response.json() };
  }

  private async fetchFrom(file: ServerFile, call: ApiCall): Promise<Response> {
    return fetch(`${baseUrl(file)}${call.route}`, {
      method: call.method,
      headers: {
        Authorization: `Bearer ${file.token}`,
        'Content-Type': 'application/json',
        [AGENT_HEADERS.cwd]: this.deps.cwd,
        [AGENT_HEADERS.agent]: call.agent.replace(NOT_PRINTABLE, ''),
      },
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
    });
  }

  private async connect(): Promise<ServerFile> {
    if (this.file !== null) {
      return this.file;
    }
    const found: ServerFile | null = currentFile(this.deps.homeDir);
    if (found !== null && (await isUp(found))) {
      this.file = found;
      return found;
    }
    this.deps.launchServer();
    this.file = await this.waitForStart(found?.token ?? null);
    return this.file;
  }

  /** Waits for a server file with a new token whose server answers. */
  private async waitForStart(oldToken: string | null): Promise<ServerFile> {
    const timeout: number = this.deps.startTimeoutMs ?? DEFAULT_START_TIMEOUT_MS;
    for (let waited: number = 0; waited < timeout; waited += POLL_MS) {
      await this.deps.sleep(POLL_MS);
      const file: ServerFile | null = currentFile(this.deps.homeDir);
      if (file !== null && file.token !== oldToken && (await isUp(file))) {
        return file;
      }
    }
    throw new Error(
      `Nautink did not start within ${String(timeout / MS_PER_SECOND)} s. Run nautink in a terminal to see why.`,
    );
  }
}
