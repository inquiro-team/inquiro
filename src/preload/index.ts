import { contextBridge, ipcRenderer } from "electron";
import {
  IPC,
  type InquiroAPI,
  type InboxItem,
  type IngestEvent,
  type IngestProgress,
  type OrgSnapshot,
  type ExecResult,
  type AgendaItem,
  type ChatStreamEvent,
  type JournalEntryDTO,
  type InboxQueueDTO,
  type FeedDTO,
  type DocsPayloadDTO,
} from "../shared/types.js";

const api: InquiroAPI = {
  org: {
    load: () => ipcRenderer.invoke(IPC.ORG_LOAD) as Promise<OrgSnapshot>,
    write: (args) => ipcRenderer.invoke(IPC.ORG_WRITE, args),
    onChanged: (handler) => {
      const listener = (_e: Electron.IpcRendererEvent, files: string[]) => handler(files);
      ipcRenderer.on(IPC.ORG_CHANGED, listener);
      return () => ipcRenderer.off(IPC.ORG_CHANGED, listener);
    },
    pickRoot: () => ipcRenderer.invoke(IPC.ORG_PICK_ROOT) as Promise<string | null>,
    createVault: (path) => ipcRenderer.invoke(IPC.ORG_CREATE_VAULT, path),
    dropFiles: (args) => ipcRenderer.invoke(IPC.ORG_DROP_FILES, args),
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
  summary: {
    recent: (days) => ipcRenderer.invoke(IPC.SUMMARY_LOG, days ?? 7) as Promise<IngestEvent[]>,
  },
  exec: {
    run: (args) => ipcRenderer.invoke(IPC.EXEC_RUN, args) as Promise<ExecResult>,
  },
  agenda: {
    scan: () => ipcRenderer.invoke(IPC.AGENDA_SCAN) as Promise<AgendaItem[]>,
  },
  chat: {
    ask: (args) => ipcRenderer.invoke(IPC.CHAT_ASK, args) as Promise<void>,
    abort: (askId) => ipcRenderer.invoke(IPC.CHAT_ABORT, askId) as Promise<void>,
    onStream: (handler) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: ChatStreamEvent) =>
        handler(payload);
      ipcRenderer.on(IPC.CHAT_STREAM, listener);
      return () => ipcRenderer.off(IPC.CHAT_STREAM, listener);
    },
  },
  journal: {
    scan: () => ipcRenderer.invoke(IPC.JOURNAL_SCAN) as Promise<JournalEntryDTO[]>,
  },
  inboxQueue: {
    scan: () => ipcRenderer.invoke(IPC.INBOX_QUEUE_SCAN) as Promise<InboxQueueDTO[]>,
  },
  feeds: {
    scan: () => ipcRenderer.invoke(IPC.FEEDS_SCAN) as Promise<FeedDTO[]>,
  },
  docs: {
    load: () => ipcRenderer.invoke(IPC.DOCS_LOAD) as Promise<DocsPayloadDTO>,
  },
};

contextBridge.exposeInMainWorld("inquiro", api);
