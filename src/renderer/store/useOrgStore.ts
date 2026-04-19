import { create } from "zustand";
import type {
  ChatTurn,
  DocsPayloadDTO,
  FeedDTO,
  InboxItem,
  InboxQueueDTO,
  IngestEvent,
  IngestProgress,
  JournalEntryDTO,
  OrgNode,
  OrgSnapshot,
} from "../../shared/types.js";

export type RootStatus = "unknown" | "ready" | "missing";

export interface ChatState {
  messages: ChatTurn[];
  /** If streaming, this is the partial text of the assistant's current reply. */
  streaming: string;
  activeAskId: string | null;
  error: string | null;
}

interface OrgStore {
  snapshot: OrgSnapshot | null;
  inbox: InboxItem[];
  events: IngestEvent[];
  journal: JournalEntryDTO[];
  inboxQueue: InboxQueueDTO[];
  feeds: FeedDTO[];
  docs: DocsPayloadDTO;
  selectedNodeId: string | null;
  rootStatus: RootStatus;
  ingest: {
    activeRunId: string | null;
    progress: IngestProgress | null;
    stdoutBuffer: string;
    lastFinishedAt: number | null;
    lastAdded: number;
  };
  chat: ChatState;

  bootstrap: () => Promise<void>;
  refreshOrg: () => Promise<void>;
  refreshInbox: () => Promise<void>;
  refreshEvents: () => Promise<void>;
  refreshJournal: () => Promise<void>;
  refreshInboxQueue: () => Promise<void>;
  refreshFeeds: () => Promise<void>;
  refreshDocs: () => Promise<void>;
  setSelected: (id: string | null) => void;
  runIngest: (files: string[]) => Promise<void>;
  appendStdout: (chunk: string) => void;
  applyProgress: (p: IngestProgress) => void;
  markRootMissing: () => void;
  setRootReady: () => Promise<void>;
  chatAsk: (question: string) => Promise<void>;
  chatAbort: () => void;
  chatReset: () => void;
}

export const useOrgStore = create<OrgStore>((set, get) => ({
  snapshot: null,
  inbox: [],
  events: [],
  journal: [],
  inboxQueue: [],
  feeds: [],
  docs: { claudeMd: null, readme: null },
  selectedNodeId: null,
  rootStatus: "unknown",
  ingest: {
    activeRunId: null,
    progress: null,
    stdoutBuffer: "",
    lastFinishedAt: null,
    lastAdded: 0,
  },
  chat: {
    messages: [],
    streaming: "",
    activeAskId: null,
    error: null,
  },

  bootstrap: async () => {
    await get().refreshOrg();
    if (get().rootStatus === "ready") {
      await Promise.all([
        get().refreshInbox(),
        get().refreshEvents(),
        get().refreshJournal(),
        get().refreshInboxQueue(),
        get().refreshFeeds(),
        get().refreshDocs(),
      ]);
    }
    window.inquiro.org.onChanged(() => {
      void get().refreshOrg();
      void get().refreshEvents();
    });
    window.inquiro.ingest.onStdout((_runId, chunk) => get().appendStdout(chunk));
    window.inquiro.ingest.onProgress((p) => get().applyProgress(p));
    window.inquiro.chat.onStream((ev) => {
      const { chat } = get();
      if (chat.activeAskId !== ev.askId && ev.phase !== "start") return;
      if (ev.phase === "start") {
        set({ chat: { ...chat, streaming: "", error: null } });
      } else if (ev.phase === "chunk") {
        set({ chat: { ...chat, streaming: chat.streaming + ev.text } });
      } else if (ev.phase === "done") {
        const text = chat.streaming.trim();
        const assistantTurn: ChatTurn = {
          role: "assistant",
          content: text,
          at: Date.now(),
        };
        set({
          chat: {
            messages: text ? [...chat.messages, assistantTurn] : chat.messages,
            streaming: "",
            activeAskId: null,
            error: null,
          },
        });
      } else if (ev.phase === "error") {
        // Still preserve whatever partial text arrived before the error.
        const partial = chat.streaming.trim();
        const messages = partial
          ? [
              ...chat.messages,
              { role: "assistant" as const, content: partial, at: Date.now() },
            ]
          : chat.messages;
        set({
          chat: {
            messages,
            streaming: "",
            activeAskId: null,
            error: ev.error,
          },
        });
      }
    });
  },

  refreshOrg: async () => {
    try {
      const snapshot = await window.inquiro.org.load();
      set({ snapshot, rootStatus: "ready" });
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("NO_ORG_ROOT")) {
        set({ snapshot: null, rootStatus: "missing" });
      } else {
        console.error("[org load failed]", e);
      }
    }
  },

  refreshInbox: async () => {
    try {
      const inbox = await window.inquiro.inbox.scan();
      set({ inbox });
    } catch (e) {
      console.error("[inbox scan failed]", e);
    }
  },

  refreshEvents: async () => {
    try {
      const events = await window.inquiro.summary.recent(14);
      set({ events });
    } catch (e) {
      console.error("[summary log failed]", e);
    }
  },

  refreshJournal: async () => {
    try {
      set({ journal: await window.inquiro.journal.scan() });
    } catch (e) {
      console.error("[journal scan failed]", e);
    }
  },

  refreshInboxQueue: async () => {
    try {
      set({ inboxQueue: await window.inquiro.inboxQueue.scan() });
    } catch (e) {
      console.error("[inbox queue scan failed]", e);
    }
  },

  refreshFeeds: async () => {
    try {
      set({ feeds: await window.inquiro.feeds.scan() });
    } catch (e) {
      console.error("[feeds scan failed]", e);
    }
  },

  refreshDocs: async () => {
    try {
      set({ docs: await window.inquiro.docs.load() });
    } catch (e) {
      console.error("[docs load failed]", e);
    }
  },

  setSelected: (id) => set({ selectedNodeId: id }),

  markRootMissing: () => set({ rootStatus: "missing" }),

  setRootReady: async () => {
    await get().refreshOrg();
    if (get().rootStatus === "ready") {
      await Promise.all([
        get().refreshInbox(),
        get().refreshEvents(),
        get().refreshJournal(),
        get().refreshInboxQueue(),
        get().refreshFeeds(),
        get().refreshDocs(),
      ]);
    }
  },

  runIngest: async (files) => {
    const { runId } = await window.inquiro.ingest.run(files);
    set((s) => ({
      ingest: {
        ...s.ingest,
        activeRunId: runId,
        stdoutBuffer: "",
        progress: { runId, phase: "queued", files },
      },
    }));
  },

  appendStdout: (chunk) =>
    set((s) => ({
      ingest: { ...s.ingest, stdoutBuffer: (s.ingest.stdoutBuffer + chunk).slice(-16000) },
    })),

  chatAsk: async (question) => {
    const q = question.trim();
    if (!q) return;
    const askId = crypto.randomUUID();
    const userTurn: ChatTurn = { role: "user", content: q, at: Date.now() };
    const priorHistory = get().chat.messages;
    set((s) => ({
      chat: {
        messages: [...s.chat.messages, userTurn],
        streaming: "",
        activeAskId: askId,
        error: null,
      },
    }));
    try {
      await window.inquiro.chat.ask({
        askId,
        history: priorHistory,
        question: q,
      });
    } catch (e) {
      set((s) => ({
        chat: {
          ...s.chat,
          activeAskId: null,
          error: (e as Error).message,
        },
      }));
    }
  },

  chatAbort: () => {
    const { chat } = get();
    if (!chat.activeAskId) return;
    void window.inquiro.chat.abort(chat.activeAskId);
    set({ chat: { ...chat, activeAskId: null } });
  },

  chatReset: () =>
    set({
      chat: { messages: [], streaming: "", activeAskId: null, error: null },
    }),

  applyProgress: (p) => {
    set((s) => ({ ingest: { ...s.ingest, progress: p } }));
    if (p.phase === "done") {
      set((s) => ({
        ingest: {
          ...s.ingest,
          activeRunId: null,
          lastFinishedAt: Date.now(),
        },
      }));
      const before = get().snapshot?.nodes.length ?? 0;
      void get()
        .refreshOrg()
        .then(() => {
          const after = get().snapshot?.nodes.length ?? 0;
          set((s) => ({ ingest: { ...s.ingest, lastAdded: Math.max(0, after - before) } }));
        });
      void get().refreshInbox();
      void get().refreshEvents();
    }
    if (p.phase === "error") {
      set((s) => ({ ingest: { ...s.ingest, activeRunId: null } }));
    }
  },
}));

export const selectNodeById = (id: string | null) => (s: OrgStore): OrgNode | undefined =>
  s.snapshot?.nodes.find((n) => n.id === id);
