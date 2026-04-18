import { app, BrowserWindow, ipcMain, dialog } from "electron";
import { join } from "node:path";
import { existsSync, watch } from "node:fs";
import { homedir } from "node:os";
import { buildSnapshot } from "@shared/orgParser.js";
import { writeNodeBody, type BNBlock, blocksToOrg } from "@shared/orgSerializer.js";
import { parseSummaryLog, recentEvents } from "@shared/summaryLog.js";
import { findOrgRoot, runIngest } from "./ingest-adapter.js";
import { scanInbox } from "./inbox-scan.js";
import { checkClaude } from "./claude-check.js";
import { IPC } from "@shared/types.js";

let orgRoot: string | null = null;
let watcherStarted = false;

function defaultOrgRoot(): string | null {
  const candidate = join(homedir(), "org");
  return existsSync(join(candidate, "summary.org")) ? candidate : null;
}

async function resolveOrgRoot(mainWindow: BrowserWindow): Promise<string | null> {
  if (orgRoot && existsSync(join(orgRoot, "summary.org"))) return orgRoot;

  const fromCwd = findOrgRoot(app.getPath("home"));
  if (fromCwd) {
    orgRoot = fromCwd;
    return orgRoot;
  }
  const guess = defaultOrgRoot();
  if (guess) {
    orgRoot = guess;
    return orgRoot;
  }
  // Ask the user.
  const res = await dialog.showOpenDialog(mainWindow, {
    title: "选择你的 org 目录",
    properties: ["openDirectory"],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  orgRoot = res.filePaths[0];
  return orgRoot;
}

function ensureWatcher(win: BrowserWindow): void {
  if (watcherStarted || !orgRoot) return;
  watcherStarted = true;
  const targets = ["entities.org", "concepts.org", "sources.org", "analyses.org"];
  for (const name of targets) {
    const f = join(orgRoot, name);
    if (!existsSync(f)) continue;
    try {
      watch(f, { persistent: false }, () => {
        win.webContents.send(IPC.ORG_CHANGED, [name]);
      });
    } catch {
      // best-effort; fsevents on macOS is flaky
    }
  }
}

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.CLAUDE_CHECK, async () => checkClaude());

  ipcMain.handle(IPC.ORG_LOAD, async () => {
    const win = getMainWindow();
    if (!win) throw new Error("no main window");
    const root = await resolveOrgRoot(win);
    if (!root) throw new Error("no org root selected");

    const targets = ["entities.org", "concepts.org", "sources.org", "analyses.org"]
      .map((name) => join(root, name))
      .filter((p) => existsSync(p));

    const snapshot = buildSnapshot(root, targets);
    ensureWatcher(win);
    return snapshot;
  });

  ipcMain.handle(IPC.INBOX_SCAN, async () => {
    if (!orgRoot) return [];
    return scanInbox(orgRoot);
  });

  ipcMain.handle(IPC.SUMMARY_LOG, async (_e, days: number = 7) => {
    if (!orgRoot) return [];
    const events = parseSummaryLog(join(orgRoot, "summary.org"));
    return recentEvents(events, days);
  });

  ipcMain.handle(IPC.INGEST_RUN, async (_e, files: string[]) => {
    if (!orgRoot) throw new Error("no org root");
    const win = getMainWindow();
    if (!win) throw new Error("no main window");

    const { runId } = runIngest({
      orgRoot,
      files,
      onProgress: (p) => win.webContents.send(IPC.INGEST_PROGRESS, p),
      onStdout: (id, chunk) => win.webContents.send(IPC.INGEST_STDOUT, { runId: id, chunk }),
    });
    return { runId };
  });

  ipcMain.handle(
    IPC.ORG_WRITE,
    async (_e, args: { file: string; nodeId: string; blocks: BNBlock[] }) => {
      if (!orgRoot) return { ok: false, reason: "no org root" };
      const abs = join(orgRoot, args.file);
      if (!existsSync(abs)) return { ok: false, reason: `not found: ${abs}` };
      // Render BlockNote blocks to org body text, then write with backup+roundtrip.
      const newBody = blocksToOrg(args.blocks);
      const result = writeNodeBody(abs, args.nodeId, newBody);
      return result;
    },
  );
}

export function getOrgRoot(): string | null {
  return orgRoot;
}
