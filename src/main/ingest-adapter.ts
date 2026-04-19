import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { IngestProgress } from "@shared/types.js";

// Delegates to the canonical ingest CLI at ~/Library/pnpm/ingest (pnpm global).
// The CLI owns git pull/push, lock-file writes, and the claude invocation.
// We just stream its output and translate exit code to our progress channel.

export interface IngestAdapterOptions {
  orgRoot: string;
  files: string[];
  onProgress: (p: IngestProgress) => void;
  onStdout: (runId: string, chunk: string) => void;
}

export function findOrgRoot(start: string): string | null {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, "raw")) && existsSync(join(dir, "summary.org"))) return dir;
    const parent = resolve(dir, "..");
    if (parent === dir) return null;
    dir = parent;
  }
}

export function runIngest(opts: IngestAdapterOptions): { runId: string } {
  const runId = randomUUID();
  opts.onProgress({ runId, phase: "queued", files: opts.files });

  // Spawn the canonical CLI with explicit file args — it skips the
  // interactive checkbox picker when files are passed positionally.
  const child = spawn("ingest", opts.files, {
    cwd: opts.orgRoot,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });

  opts.onProgress({ runId, phase: "claude", files: opts.files });

  child.stdout?.on("data", (buf: Buffer) => {
    opts.onStdout(runId, buf.toString("utf-8"));
  });
  child.stderr?.on("data", (buf: Buffer) => {
    opts.onStdout(runId, buf.toString("utf-8"));
  });

  child.on("error", (err) => {
    opts.onProgress({
      runId,
      phase: "error",
      files: opts.files,
      error:
        err.message.includes("ENOENT")
          ? "canonical ingest CLI not on PATH. Run: pnpm -g add ingest (or build from ~/Developer/zzzhizhia/ingest)"
          : err.message,
    });
  });

  child.on("exit", (code) => {
    if (code === 0) {
      opts.onProgress({ runId, phase: "done", files: opts.files });
    } else {
      opts.onProgress({
        runId,
        phase: "error",
        files: opts.files,
        error: `ingest exited with code ${code}`,
      });
    }
  });

  return { runId };
}
