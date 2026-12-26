import { execFile } from 'node:child_process';

// GitHub issues at handoff go through the user's own `gh` CLI (PRD-plan-canvas §7.5): its sign-in,
// its repo, its permissions. `GH_BIN` points at another binary.

/** Thrown when `gh` is missing or fails. */
export class GitHubCliError extends Error {
  override name: string = 'GitHubCliError';
}

/** The most output `gh` may print, so a runaway command cannot fill memory. */
const MAX_OUTPUT_BYTES: number = 1_048_576;

function failure(err: Error & { code?: unknown }, stderr: string): GitHubCliError {
  if (err.code === 'ENOENT') {
    return new GitHubCliError(
      'The GitHub CLI (gh) was not found. Install it and run `gh auth login`, or set GH_BIN.',
    );
  }
  const detail: string = stderr.trim() === '' ? err.message : stderr.trim();
  return new GitHubCliError(`gh failed: ${detail}`);
}

/** Runs `gh <args>` in `cwd` and resolves to what it printed. */
export async function runGh(args: readonly string[], cwd: string): Promise<string> {
  const bin: string = process.env.GH_BIN ?? 'gh';
  return new Promise<string>((resolve, reject) => {
    execFile(bin, [...args], { cwd, maxBuffer: MAX_OUTPUT_BYTES }, (err, stdout, stderr) => {
      if (err === null) {
        resolve(stdout);
      } else {
        reject(failure(err, stderr));
      }
    });
  });
}
