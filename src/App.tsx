import { useEffect, useState } from "react";
import VideoStudio from "./video/VideoStudio";
import DocsHub from "./docs/DocsHub";
import PhotoStudio from "./photo/PhotoStudio";
import Landing from "./pages/Landing";
import About from "./pages/About";
import ComfortMenu from "./ComfortMenu";

export type Route = "home" | "studio" | "photos" | "documents" | "story";

const NAV: { id: Route; label: string }[] = [
  { id: "studio", label: "Studio" },
  { id: "photos", label: "Photos" },
  { id: "documents", label: "Documents" },
  { id: "story", label: "The Story" },
];

function routeFromHash(): Route {
  const h = location.hash.replace(/^#\/?/, "");
  if (h === "studio" || h === "video") return "studio";
  if (h === "photos" || h === "photo") return "photos";
  if (h === "documents" || h === "docs") return "documents";
  if (h === "story" || h === "about") return "story";
  return "home";
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);
  // Tool pages stay mounted after their first visit so work isn't lost
  const [seen, setSeen] = useState<Set<Route>>(() => new Set([routeFromHash()]));

  useEffect(() => {
    const on = () => {
      const r = routeFromHash();
      setRoute(r);
      setSeen((s) => (s.has(r) ? s : new Set(s).add(r)));
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <div className="app" data-theme={route === "studio" || route === "photos" ? "dark" : "light"}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <a className="brand" href="#/">Transformer</a>
        <div className="top-right">
          <nav className="tabs" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={route === n.id ? "on" : ""} aria-current={route === n.id ? "page" : undefined}>{n.label}</a>
          ))}
        </nav>
          <ComfortMenu />
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {route === "home" && <div className="page editorial" key="home"><Landing /></div>}
        {route === "story" && <div className="page editorial" key="story"><About /></div>}
        {seen.has("studio") && <div hidden={route !== "studio"} className="page"><VideoStudio /></div>}
        {seen.has("photos") && <div hidden={route !== "photos"} className="page"><PhotoStudio /></div>}
        {seen.has("documents") && <div hidden={route !== "documents"} className="page"><DocsHub /></div>}
      </main>
    </div>
  );
}
