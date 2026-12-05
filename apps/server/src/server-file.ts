import { SERVER_FILE_VERSION, serverFileSchema } from '@nautink/contracts/plan-events';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { ServerFile } from '@nautink/contracts/plan-events';

// `~/.nautink/server.json` (ADR-006): the running server's pid, port and a token, so the MCP wrapper
// can find it and prove it is a local tool. Only the user can read it; it goes when the server stops.

const FOLDER_MODE: number = 0o700;
const FILE_MODE: number = 0o600;
const TOKEN_BYTES: number = 32;

/** The folder Nautink keeps its own files in. */
export function nautinkDir(homeDir: string): string {
  return path.join(homeDir, '.nautink');
}

export function serverFilePath(homeDir: string): string {
  return path.join(nautinkDir(homeDir), 'server.json');
}

/** A new random token, different on every server start. */
export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex');
}

/** Writes a file only the user can read, through a temporary file so no one reads half of it. */
export function writePrivateFile(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true, mode: FOLDER_MODE });
  const temporary: string = `${file}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, text, { mode: FILE_MODE });
  renameSync(temporary, file);
}

/** Writes `server.json` for this server. */
export function writeServerFile(homeDir: string, entry: Omit<ServerFile, 'version'>): void {
  const body: ServerFile = { ...entry, version: SERVER_FILE_VERSION };
  writePrivateFile(serverFilePath(homeDir), `${JSON.stringify(body)}\n`);
}

/** The server file, or `null` when it is missing or not one. */
export function readServerFile(homeDir: string): ServerFile | null {
  try {
    return serverFileSchema.parse(JSON.parse(readFileSync(serverFilePath(homeDir), 'utf8')));
  } catch {
    return null;
  }
}

/** Removes `server.json` if it is still this server's (another server may have started since). */
export function removeServerFile(homeDir: string, pid: number): void {
  if (readServerFile(homeDir)?.pid === pid) {
    rmSync(serverFilePath(homeDir), { force: true });
  }
}
