import { create } from "zustand";
import type {
  ClaudeCheck,
  InboxItem,
  IngestEvent,
  IngestProgress,
  OrgNode,
  OrgSnapshot,
} from "../../shared/types.js";

interface OrgStore {
  snapshot: OrgSnapshot | null;
  inbox: InboxItem[];
  events: IngestEvent[];
  claude: ClaudeCheck | null;
  selectedNodeId: string | null;
  ingest: {
    activeRunId: string | null;
    progress: IngestProgress | null;
    stdoutBuffer: string;
    lastFinishedAt: number | null;
    lastAdded: number;
  };

  // actions
  bootstrap: () => Promise<void>;
  refreshOrg: () => Promise<void>;
  refreshInbox: () => Promise<void>;
  refreshEvents: () => Promise<void>;
  setSelected: (id: string | null) => void;
  runIngest: (files: string[]) => Promise<void>;
  appendStdout: (chunk: string) => void;
  applyProgress: (p: IngestProgress) => void;
}

export const useOrgStore = create<OrgStore>((set, get) => ({
  snapshot: null,
  inbox: [],
  events: [],
  claude: null,
  selectedNodeId: null,
  ingest: {
    activeRunId: null,
    progress: null,
    stdoutBuffer: "",
    lastFinishedAt: null,
    lastAdded: 0,
  },

  bootstrap: async () => {
    const [claude] = await Promise.all([window.inquiro.claude.check()]);
    set({ claude });
    await get().refreshOrg();
    await get().refreshInbox();
    await get().refreshEvents();

    window.inquiro.org.onChanged(() => {
      void get().refreshOrg();
      void get().refreshEvents();
    });
    window.inquiro.ingest.onStdout((_runId, chunk) => get().appendStdout(chunk));
    window.inquiro.ingest.onProgress((p) => get().applyProgress(p));
  },

  refreshOrg: async () => {
    try {
      const snapshot = await window.inquiro.org.load();
      set({ snapshot });
    } catch (e) {
      console.error("[org load failed]", e);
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

  setSelected: (id) => set({ selectedNodeId: id }),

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

  applyProgress: (p) => {
    set((s) => ({ ingest: { ...s.ingest, progress: p } }));
    if (p.phase === "done") {
      // Refresh the world on completion, record finish time so the piano
      // chime + new-node pulse can fire.
      set((s) => ({
        ingest: {
          ...s.ingest,
          activeRunId: null,
          lastFinishedAt: Date.now(),
        },
      }));
      const before = get().snapshot?.nodes.length ?? 0;
      void get().refreshOrg().then(() => {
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

// Convenience selectors.
export const selectNodeById = (id: string | null) => (s: OrgStore): OrgNode | undefined =>
  s.snapshot?.nodes.find((n) => n.id === id);
