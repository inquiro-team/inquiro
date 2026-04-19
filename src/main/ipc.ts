import { app, BrowserWindow, ipcMain, dialog } from "electron";
import { join } from "node:path";
import { existsSync, watch } from "node:fs";
import { homedir } from "node:os";
import { buildSnapshot } from "@shared/orgParser.js";
import { writeNodeBody, blocksToOrg, type BNBlock } from "@shared/orgSerializer.js";
import { parseSummaryLog, recentEvents } from "@shared/summaryLog.js";
import { findOrgRoot, runIngest } from "./ingest-adapter.js";
import { scanInbox } from "./inbox-scan.js";
import { createVault, dropFiles, seedIfMissing } from "./vault.js";
import { scanAgenda } from "./agenda-scan.js";
import { runCode } from "./exec-runner.js";
import { runChat, abortChat } from "./chat-runner.js";
import {
  scanJournal,
  scanInboxQueue,
  scanFeeds,
  loadDocs,
  loadKnownIds,
} from "./aux-scan.js";
import { IPC, type ChatTurn } from "@shared/types.js";

let orgRoot: string | null = null;
let watcherStarted = false;

function defaultOrgRoot(): string | null {
  const candidate = join(homedir(), "org");
  return existsSync(join(candidate, "summary.org")) ? candidate : null;
}

async function resolveOrgRootAuto(): Promise<string | null> {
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
  return null;
}

async function pickRoot(win: BrowserWindow): Promise<string | null> {
  const res = await dialog.showOpenDialog(win, {
    title: "选择你的 org 目录",
    properties: ["openDirectory", "createDirectory"],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  orgRoot = res.filePaths[0];
  // If the chosen dir lacks core files, seed them so subsequent loads work.
  seedIfMissing(orgRoot);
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
      // best-effort
    }
  }
}

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.ORG_LOAD, async () => {
    const win = getMainWindow();
    if (!win) throw new Error("no main window");
    const auto = await resolveOrgRootAuto();
    if (!auto) {
      // Signal to the renderer that onboarding is needed.
      throw new Error("NO_ORG_ROOT");
    }
    const targets = ["entities.org", "concepts.org", "sources.org", "analyses.org"]
      .map((name) => join(auto, name))
      .filter((p) => existsSync(p));

    const snapshot = buildSnapshot(auto, targets);
    const knownIds = loadKnownIds(auto);
    snapshot.stats.totalIndexedIds = Math.max(knownIds.size, snapshot.stats.totalNodes);
    ensureWatcher(win);
    return snapshot;
  });

  ipcMain.handle(IPC.ORG_PICK_ROOT, async () => {
    const win = getMainWindow();
    if (!win) return null;
    const picked = await pickRoot(win);
    if (picked) ensureWatcher(win);
    return picked;
  });

  ipcMain.handle(IPC.ORG_CREATE_VAULT, async (_e, path: string) => {
    const res = createVault(path);
    if (res.ok) {
      orgRoot = path;
      const win = getMainWindow();
      if (win) ensureWatcher(win);
    }
    return res;
  });

  ipcMain.handle(
    IPC.ORG_DROP_FILES,
    async (_e, args: { bucket: string; files: Array<{ name: string; data: ArrayBuffer }> }) => {
      if (!orgRoot) return { copied: 0, paths: [] };
      return dropFiles(orgRoot, args.bucket, args.files);
    },
  );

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
      const newBody = blocksToOrg(args.blocks);
      return writeNodeBody(abs, args.nodeId, newBody);
    },
  );

  ipcMain.handle(IPC.AGENDA_SCAN, async () => {
    if (!orgRoot) return [];
    return scanAgenda(orgRoot);
  });

  ipcMain.handle(IPC.EXEC_RUN, async (_e, args: { lang: string; code: string }) => {
    return runCode(args.lang, args.code);
  });

  ipcMain.handle(
    IPC.CHAT_ASK,
    async (_e, args: { askId: string; history: ChatTurn[]; question: string }) => {
      if (!orgRoot) throw new Error("no org root");
      const win = getMainWindow();
      if (!win) throw new Error("no main window");
      runChat({
        orgRoot,
        askId: args.askId,
        history: args.history,
        question: args.question,
        onEvent: (ev) => win.webContents.send(IPC.CHAT_STREAM, ev),
      });
    },
  );

  ipcMain.handle(IPC.CHAT_ABORT, async (_e, askId: string) => {
    abortChat(askId);
  });

  ipcMain.handle(IPC.JOURNAL_SCAN, async () => {
    if (!orgRoot) return [];
    return scanJournal(orgRoot);
  });

  ipcMain.handle(IPC.INBOX_QUEUE_SCAN, async () => {
    if (!orgRoot) return [];
    return scanInboxQueue(orgRoot);
  });

  ipcMain.handle(IPC.FEEDS_SCAN, async () => {
    if (!orgRoot) return [];
    return scanFeeds(orgRoot);
  });

  ipcMain.handle(IPC.DOCS_LOAD, async () => {
    if (!orgRoot) return { claudeMd: null, readme: null };
    return loadDocs(orgRoot);
  });
}

export function getOrgRoot(): string | null {
  return orgRoot;
}
