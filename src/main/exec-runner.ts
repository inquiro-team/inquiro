import { spawn } from "node:child_process";
import type { ExecResult } from "@shared/types.js";

// Supported languages → executor command.
// Execution happens in a child process with a timeout. NOT a sandbox —
// it can touch the user's filesystem. Renderer must obtain per-session
// opt-in before calling this IPC (UI responsibility).
const RUNNERS: Record<string, { cmd: string; args: (code: string) => string[] }> = {
  bash: { cmd: "bash", args: (code) => ["-c", code] },
  sh: { cmd: "sh", args: (code) => ["-c", code] },
  zsh: { cmd: "zsh", args: (code) => ["-c", code] },
  node: { cmd: "node", args: (code) => ["-e", code] },
  javascript: { cmd: "node", args: (code) => ["-e", code] },
  python: { cmd: "python3", args: (code) => ["-c", code] },
  python3: { cmd: "python3", args: (code) => ["-c", code] },
};

const TIMEOUT_MS = 15_000;

export async function runCode(lang: string, code: string): Promise<ExecResult> {
  const key = lang.toLowerCase().trim();
  const runner = RUNNERS[key];
  const startedAt = Date.now();
  if (!runner) {
    return {
      ok: false,
      stdout: "",
      stderr: `unsupported language: ${lang}. supported: ${Object.keys(RUNNERS).join(", ")}`,
      exitCode: null,
      durationMs: 0,
    };
  }
  return await new Promise<ExecResult>((resolveResult) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child;
    try {
      child = spawn(runner.cmd, runner.args(code), {
        env: { ...process.env },
      });
    } catch (e) {
      resolveResult({
        ok: false,
        stdout: "",
        stderr: (e as Error).message,
        exitCode: null,
        durationMs: Date.now() - startedAt,
      });
      return;
    }
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      resolveResult({
        ok: false,
        stdout,
        stderr: stderr + `\n[timed out after ${TIMEOUT_MS}ms]`,
        exitCode: null,
        durationMs: Date.now() - startedAt,
      });
    }, TIMEOUT_MS);

    child.stdout?.on("data", (b: Buffer) => {
      stdout += b.toString("utf-8");
    });
    child.stderr?.on("data", (b: Buffer) => {
      stderr += b.toString("utf-8");
    });
    child.on("error", (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolveResult({
        ok: false,
        stdout,
        stderr: stderr + "\n" + err.message,
        exitCode: null,
        durationMs: Date.now() - startedAt,
      });
    });
    child.on("exit", (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolveResult({
        ok: code === 0,
        stdout,
        stderr,
        exitCode: code,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}
