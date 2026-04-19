import React, { useState } from "react";
import { useOrgStore } from "../store/useOrgStore.js";
import "./Onboarding.css";

export const Onboarding: React.FC = () => {
  const setRootReady = useOrgStore((s) => s.setRootReady);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPick = async () => {
    setBusy(true);
    setError(null);
    try {
      const path = await window.inquiro.org.pickRoot();
      if (path) {
        await setRootReady();
      } else {
        setBusy(false);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const onCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const homeEnv = (window as unknown as { process?: { env?: Record<string, string> } }).process
        ?.env?.HOME;
      const defaultPath = homeEnv ? `${homeEnv}/org` : undefined;
      const path = defaultPath ?? (await window.inquiro.org.pickRoot());
      if (!path) {
        setBusy(false);
        return;
      }
      const res = await window.inquiro.org.createVault(path);
      if (!res.ok) {
        setError(res.reason ?? "创建失败");
        setBusy(false);
        return;
      }
      await setRootReady();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="onboarding">
      <div className="onboarding__inner">
        <div className="onboarding__mark" aria-hidden>
          <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.5} stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
            />
          </svg>
        </div>

        <h1 className="onboarding__title">欢迎到格物</h1>
        <p className="onboarding__blurb">
          格物 Inquiro 是一个围绕 org-mode 知识库的桌面 OS。
          <br />
          第一步,指一个目录作为你的 vault。
        </p>

        <div className="onboarding__actions">
          <button className="onboarding__btn primary" onClick={onPick} disabled={busy}>
            选择已有目录
          </button>
          <button className="onboarding__btn" onClick={onCreate} disabled={busy}>
            在 ~/org 创建新 vault
          </button>
        </div>

        {busy && <div className="onboarding__status">正在准备…</div>}
        {error && <div className="onboarding__error">{error}</div>}

        <div className="onboarding__foot">
          <p>
            新建 vault 会生成 <code>summary.org</code>、<code>entities.org</code>、
            <code>concepts.org</code>、<code>sources.org</code>、<code>analyses.org</code>,
            以及 <code>raw/{"{drafts,clips,plaud,researches,repos}"}</code> 子目录。
          </p>
          <p>
            消化流程由 canonical CLI 驱动(
            <a href="https://github.com/zzzhizhia/ingest" target="_blank" rel="noreferrer">
              zzzhizhia/ingest
            </a>
            )。安装后 <code>ingest</code> 命令会出现在 PATH 上。
          </p>
        </div>
      </div>
    </div>
  );
};
