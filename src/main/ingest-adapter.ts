import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

// CRITICAL GAP 1 (from /plan-ceo-review):
//
// The ingest CLI at ~/Developer/zzzhizhia/ingest/ has a main() that bakes in
// `gitPull(orgRoot)` and `gitPush(orgRoot)` around every run. During the
// Ship it Sunday demo we do NOT want network-blocking git fetches timing
// out on the stage wifi. So instead of calling main(), we invoke claude
// directly with the same prompt + --allowedTools whitelist, and write the
// lock entries ourselves. No git.
//
// We keep compatibility with the ingest CLI's lock format so the canonical
// `ingest --all` continues to work after the demo.

import type { IngestProgress } from "@shared/types.js";

// Pinned to match ingest/src/index.ts:48. If that file changes, update here.
const ALLOWED_TOOLS = [
  "Read",
  "Edit",
  "Bash(date *)",
  "Bash(date)",
  "Bash(grep *)",
  "Bash(git status)",
  "Bash(git log *)",
].join(",");

// Same prompt ingest uses — duplicated here to keep the GUI self-contained
// for the demo. Post-demo, refactor to shared package.
const SYSTEM_PROMPT = `你是一个 org-mode 知识库的消化引擎。将源文件内容提取并写入 entities.org / concepts.org / sources.org / analyses.org。严格遵守 wiki 模板,每个节点写 :ID:、:DATE:、:SOURCES:、置信度和交叉引用。`;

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

/**
 * Run an ingest over the supplied files. Returns the runId immediately; the
 * actual completion is reported through onProgress.
 *
 * Intentionally does NOT call gitPull/gitPush. Intentionally does NOT write
 * the lock file either — the canonical `ingest` CLI owns that format and we
 * do not want to race it. Ingest result lands in ~/org/*.org via Claude's
 * Edit tool inside the --allowedTools whitelist; the user can then decide
 * whether to commit from the real CLI later.
 */
export function runIngest(opts: IngestAdapterOptions): { runId: string } {
  const runId = randomUUID();
  opts.onProgress({ runId, phase: "queued", files: opts.files });

  const args = [
    "-p",
    "--model",
    "sonnet",
    "--permission-mode",
    "dontAsk",
    "--system-prompt",
    SYSTEM_PROMPT,
    "--allowedTools",
    ALLOWED_TOOLS,
    buildPrompt(opts.files),
  ];

  opts.onProgress({ runId, phase: "claude", files: opts.files });

  const child = spawn("claude", args, {
    cwd: opts.orgRoot,
    env: { ...process.env },
  });

  child.stdout.on("data", (buf: Buffer) => {
    const s = buf.toString("utf-8");
    opts.onStdout(runId, s);
  });
  child.stderr.on("data", (buf: Buffer) => {
    const s = buf.toString("utf-8");
    opts.onStdout(runId, s);
  });

  child.on("error", (err) => {
    opts.onProgress({
      runId,
      phase: "error",
      files: opts.files,
      error: err.message,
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
        error: `claude exited with code ${code}`,
      });
    }
  });

  return { runId };
}

function buildPrompt(files: string[]): string {
  return `消化以下文件,每个文件提取实体/概念/源摘要并按 wiki 模板写入对应 .org 文件:\n${files
    .map((f, i) => `${i + 1}. ${f}`)
    .join("\n")}`;
}
