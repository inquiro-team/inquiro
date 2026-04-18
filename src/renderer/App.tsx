import React, { useEffect, useState } from "react";
import { Homepage } from "./pages/Homepage.js";
import { EchoTerminal } from "./components/EchoTerminal.js";
import { PianoChime } from "./components/PianoChime.js";
import { WatercolorDefs } from "./components/Watercolor.js";
import { useOrgStore, selectNodeById } from "./store/useOrgStore.js";
import "./App.css";

type View = "home" | "node";

export const App: React.FC = () => {
  const bootstrap = useOrgStore((s) => s.bootstrap);
  const setSelected = useOrgStore((s) => s.setSelected);
  const selectedId = useOrgStore((s) => s.selectedNodeId);
  const selected = useOrgStore(selectNodeById(selectedId));
  const [view, setView] = useState<View>("home");

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <div className="app">
      <WatercolorDefs />
      <header className="app__chrome" aria-hidden="true" />
      <main className="app__main">
        {view === "home" && (
          <Homepage
            onOpenNode={(id) => {
              setSelected(id);
              setView("node");
            }}
          />
        )}
        {view === "node" && selected && (
          <NodeDetail
            node={selected}
            onBack={() => {
              setSelected(null);
              setView("home");
            }}
          />
        )}
      </main>
      <EchoTerminal />
      <PianoChime />
    </div>
  );
};

// Minimal read-only NodeDetail for v0.1 bootstrap. BlockNote editor is
// planned for the P1 phase; this keeps the navigation working today.
const NodeDetail: React.FC<{
  node: ReturnType<typeof useOrgStore.getState>["snapshot"] extends null
    ? never
    : NonNullable<ReturnType<typeof useOrgStore.getState>["snapshot"]>["nodes"][number];
  onBack: () => void;
}> = ({ node, onBack }) => (
  <div className="node-detail">
    <button className="node-detail__back" onClick={onBack}>
      ← 返回
    </button>
    <header className="node-detail__head">
      <span className="node-detail__kind">{node.kind}</span>
      <h1 className="node-detail__title">{node.title}</h1>
      <p className="node-detail__meta">
        {node.date ?? "—"} · {node.file.split("/").pop()}:{node.line}
      </p>
    </header>
    <article className="node-detail__body">
      <pre>{node.rawBody}</pre>
    </article>
    {node.sources.length > 0 && (
      <aside className="node-detail__sources">
        <h3>来源</h3>
        <ul>
          {node.sources.map((s, i) => (
            <li key={i}>
              <code>{s.path}</code>
              {s.section && <em> § {s.section}</em>}
              <span className="node-detail__conf">{s.confidence}</span>
            </li>
          ))}
        </ul>
      </aside>
    )}
  </div>
);
