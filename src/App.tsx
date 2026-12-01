import { useState } from "react";
import VideoStudio from "./video/VideoStudio";
import DocsHub from "./docs/DocsHub";

type Page = "video" | "docs";

const PAGES: { id: Page; label: string; icon: string }[] = [
  { id: "video", label: "Video Studio", icon: "◉" },
  { id: "docs", label: "Document Hub", icon: "◧" },
];

export default function App() {
  const [page, setPage] = useState<Page>("video");
  return (
    <div className="app">
      <div className="aurora" aria-hidden />
      <header className="topbar glass">
        <div className="logo">
          <span className="logo-mark">▲</span>
          <span>Transformer</span>
        </div>
        <nav className="seg">
          {PAGES.map((p) => (
            <button key={p.id} className={page === p.id ? "active" : ""} onClick={() => setPage(p.id)}>
              <i>{p.icon}</i>
              {p.label}
            </button>
          ))}
        </nav>
        <div className="status"><span className="dot" /> Runs locally · your files never leave your device</div>
      </header>
      <main>
        {/* Both stay mounted so work isn't lost when switching pages */}
        <div hidden={page !== "video"} className="page"><VideoStudio /></div>
        <div hidden={page !== "docs"} className="page"><DocsHub /></div>
      </main>
    </div>
  );
}
