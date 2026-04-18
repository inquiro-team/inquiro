import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ClaudeCheck } from "@shared/types.js";

const execFileP = promisify(execFile);

/**
 * CRITICAL GAP 2 (from /plan-ceo-review):
 * Check at app startup whether `claude` CLI is installed and usable.
 * Results are shown as a red banner on the homepage + disable ingest.
 */
export async function checkClaude(): Promise<ClaudeCheck> {
  try {
    const { stdout } = await execFileP("claude", ["--version"], {
      timeout: 5000,
      env: { ...process.env },
    });
    return { installed: true, version: stdout.trim() };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("ENOENT")) {
      return { installed: false };
    }
    // Installed but something went wrong (auth, permission, etc).
    return { installed: true, authError: msg };
  }
}
