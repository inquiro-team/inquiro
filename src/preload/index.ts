import { contextBridge, ipcRenderer } from "electron";
import { IPC, type InquiroAPI, type InboxItem, type IngestEvent, type IngestProgress, type OrgSnapshot, type ClaudeCheck } from "../shared/types.js";

const api: InquiroAPI = {
  org: {
    load: () => ipcRenderer.invoke(IPC.ORG_LOAD) as Promise<OrgSnapshot>,
    write: (args) => ipcRenderer.invoke(IPC.ORG_WRITE, args),
    onChanged: (handler) => {
      const listener = (_e: Electron.IpcRendererEvent, files: string[]) => handler(files);
      ipcRenderer.on(IPC.ORG_CHANGED, listener);
      return () => ipcRenderer.off(IPC.ORG_CHANGED, listener);
    },
  },
  inbox: {
    scan: () => ipcRenderer.invoke(IPC.INBOX_SCAN) as Promise<InboxItem[]>,
  },
  ingest: {
    run: (files) => ipcRenderer.invoke(IPC.INGEST_RUN, files) as Promise<{ runId: string }>,
    onStdout: (handler) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: { runId: string; chunk: string },
      ) => handler(payload.runId, payload.chunk);
      ipcRenderer.on(IPC.INGEST_STDOUT, listener);
      return () => ipcRenderer.off(IPC.INGEST_STDOUT, listener);
    },
    onProgress: (handler) => {
      const listener = (_e: Electron.IpcRendererEvent, p: IngestProgress) => handler(p);
      ipcRenderer.on(IPC.INGEST_PROGRESS, listener);
      return () => ipcRenderer.off(IPC.INGEST_PROGRESS, listener);
    },
  },
  claude: {
    check: () => ipcRenderer.invoke(IPC.CLAUDE_CHECK) as Promise<ClaudeCheck>,
  },
  summary: {
    recent: (days) => ipcRenderer.invoke(IPC.SUMMARY_LOG, days ?? 7) as Promise<IngestEvent[]>,
  },
};

contextBridge.exposeInMainWorld("inquiro", api);
