import { useState } from "react";
import VideoStudio from "./video/VideoStudio";
import DocsHub from "./docs/DocsHub";
import { Icon, IconName } from "./ui";

type Page = "video" | "docs";

const PAGES: { id: Page; label: string; icon: IconName }[] = [
  { id: "video", label: "Video", icon: "film" },
  { id: "docs", label: "Documents", icon: "file" },
];

export default function App() {
  const [page, setPage] = useState<Page>(location.hash === "#docs" ? "docs" : "video");
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path d="M12 3 22 20H2z" fill="currentColor" /></svg>
          Transformer
        </div>
        <nav className="tabs">
          {PAGES.map((p) => (
            <button key={p.id} className={page === p.id ? "on" : ""} onClick={() => setPage(p.id)}>
              <Icon name={p.icon} size={15} />{p.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {/* Both stay mounted so work isn't lost when switching pages */}
        <div hidden={page !== "video"} className="page"><VideoStudio /></div>
        <div hidden={page !== "docs"} className="page"><DocsHub /></div>
      </main>
    </div>
  );
}
