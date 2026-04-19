import React, { useCallback, useEffect, useState } from "react";
import { Chat } from "./pages/Chat.js";
import { Homepage } from "./pages/Homepage.js";
import { NodeDetail } from "./pages/NodeDetail.js";
import { Onboarding } from "./pages/Onboarding.js";
import { Agenda } from "./pages/Agenda.js";
import { Journal } from "./pages/Journal.js";
import { useOrgStore, selectNodeById } from "./store/useOrgStore.js";
import "./App.css";

type View = "chat" | "files" | "node" | "agenda" | "journal";

export const App: React.FC = () => {
  const bootstrap = useOrgStore((s) => s.bootstrap);
  const setSelected = useOrgStore((s) => s.setSelected);
  const selectedId = useOrgStore((s) => s.selectedNodeId);
  const selected = useOrgStore(selectNodeById(selectedId));
  const rootStatus = useOrgStore((s) => s.rootStatus);
  const [view, setView] = useState<View>("chat");

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const onOpenNode = useCallback(
    (id: string) => {
      setSelected(id);
      setView("node");
    },
    [setSelected],
  );

  const onBackFromNode = useCallback(() => {
    setSelected(null);
    setView("files");
  }, [setSelected]);

  if (rootStatus === "missing") {
    return (
      <div className="app">
        <header className="app__chrome" aria-hidden />
        <main className="app__main">
          <Onboarding />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app__chrome" aria-hidden />
      <nav className="app__nav">
        <div className="app__brand">
          <span className="app__brand-dot" aria-hidden />
          <span className="app__brand-name">Inquiro</span>
          <span className="app__brand-han">格物</span>
        </div>
        <div className="app__nav-links">
          <button
            className={"app__nav-btn" + (view === "chat" ? " active" : "")}
            onClick={() => setView("chat")}
          >
            问库
          </button>
          <button
            className={"app__nav-btn" + (view === "files" || view === "node" ? " active" : "")}
            onClick={() => {
              setSelected(null);
              setView("files");
            }}
          >
            文件
          </button>
          <button
            className={"app__nav-btn" + (view === "journal" ? " active" : "")}
            onClick={() => setView("journal")}
          >
            日志
          </button>
          <button
            className={"app__nav-btn" + (view === "agenda" ? " active" : "")}
            onClick={() => setView("agenda")}
          >
            日程
          </button>
        </div>
      </nav>
      <main className="app__main">
        {view === "chat" && <Chat />}
        {view === "files" && <Homepage onOpenNode={onOpenNode} />}
        {view === "node" && selected && <NodeDetail node={selected} onBack={onBackFromNode} />}
        {view === "agenda" && <Agenda onBack={() => setView("files")} />}
        {view === "journal" && <Journal />}
      </main>
    </div>
  );
};
