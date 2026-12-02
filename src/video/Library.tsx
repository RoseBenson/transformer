import { useState } from "react";
import { Icon } from "../ui";
import { BACKGROUNDS, FONTS, SHAPES, TEXT_PRESETS, TextPreset } from "./templates";
import { Clip, ShapeKind } from "./types";

type Tab = "media" | "text" | "elements" | "audio";

interface Props {
  assets: Clip[];
  onImport: (files: FileList | null) => void;
  onAddAsset: (a: Clip) => void;
  onAddPip: (a: Clip) => void;
  onRemoveAsset: (id: string) => void;
  onAddBackground: (bg: (typeof BACKGROUNDS)[number]) => void;
  onAddText: (p: TextPreset) => void;
  onImportCaptions: (f: File | undefined) => void;
  onAddShape: (s: ShapeKind) => void;
  onAddSticker: (f: File | undefined) => void;
  onAddAudio: (f: File | undefined) => void;
  recording: boolean;
  recSeconds: number;
  onToggleRecord: () => void;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "media", label: "Media" },
  { id: "text", label: "Text" },
  { id: "elements", label: "Elements" },
  { id: "audio", label: "Audio" },
];

function ShapeIcon({ shape }: { shape: ShapeKind }) {
  const common = { fill: "currentColor", stroke: "currentColor", strokeWidth: 2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden>
      {shape === "rect" && <rect x="6" y="10" width="36" height="28" {...common} />}
      {shape === "rounded" && <rect x="6" y="10" width="36" height="28" rx="8" {...common} />}
      {shape === "circle" && <circle cx="24" cy="24" r="17" {...common} />}
      {shape === "triangle" && <path d="M24 8 42 40H6z" {...common} />}
      {shape === "star" && <path d="m24 6 5.2 11 12 1.5-8.8 8.3 2.3 11.9L24 32.9 13.3 38.7l2.3-11.9L6.8 18.5 18.8 17z" {...common} />}
      {shape === "line" && <path d="M6 24h36" {...common} fill="none" strokeWidth={4} />}
      {shape === "arrow" && <path d="M6 24h34M30 14l10 10-10 10" {...common} fill="none" strokeWidth={4} />}
    </svg>
  );
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function Library(p: Props) {
  const [tab, setTab] = useState<Tab>("media");
  return (
    <aside className="library" aria-label="Library">
      <div className="lib-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      <div className="lib-body">
        {tab === "media" && (
          <>
            <label className="btn primary"><Icon name="upload" /> Import media
              <input type="file" accept="video/*,image/*" multiple hidden onChange={(e) => { p.onImport(e.target.files); e.target.value = ""; }} />
            </label>
            {p.assets.length === 0 ? (
              <p className="hint">Imported videos and images appear here. Click one to put it on the timeline.</p>
            ) : (
              <div className="assets">
                {p.assets.map((a) => (
                  <div key={a.id} className="asset">
                    <button className="asset-btn" onClick={() => p.onAddAsset(a)} aria-label={`Add ${a.name} to timeline`} style={{ backgroundImage: `url(${a.poster})` }}>
                      <span className="badge">{a.kind === "video" ? mmss(a.srcDuration) : "Image"}</span>
                      <span className="plus"><Icon name="plus" size={18} /></span>
                    </button>
                    <span className="asset-name">{a.name}</span>
                    <button className="asset-pip" onClick={() => p.onAddPip(a)} title="Add on the layer above the video (picture-in-picture)" aria-label={`Add ${a.name} as a layer`}>
                      <Icon name="panelLeft" size={13} /> Layer
                    </button>
                    <button className="asset-x" aria-label={`Remove ${a.name} from library`} onClick={() => p.onRemoveAsset(a.id)}><Icon name="x" size={12} /></button>
                  </div>
                ))}
              </div>
            )}
            <h3 className="lib-h">Backgrounds</h3>
            <div className="bgs">
              {BACKGROUNDS.map((b) => (
                <button key={b.name} className="bg" onClick={() => p.onAddBackground(b)} aria-label={`Add ${b.name} background`}
                  style={{ background: `linear-gradient(${b.angle}deg, ${b.colors[0]}, ${b.colors[1]})` }}><span>{b.name}</span></button>
              ))}
            </div>
          </>
        )}

        {tab === "text" && (
          <>
            <div className="presets-list">
              {TEXT_PRESETS.map((t) => (
                <button key={t.name} className="text-card" onClick={() => p.onAddText(t)} aria-label={`Add ${t.name} text`}>
                  <span style={{ fontFamily: `"${FONTS[t.make().font].family}", sans-serif`, fontWeight: FONTS[t.make().font].weight }}>{t.sample}</span>
                  <small>{t.name}</small>
                </button>
              ))}
            </div>
            <label className="btn"><Icon name="type" /> Import captions (.srt)
              <input type="file" accept=".srt,text/plain" hidden onChange={(e) => { p.onImportCaptions(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <p className="hint">Captions become text on the timeline, timed to the file. Edit any of them afterwards.</p>
          </>
        )}

        {tab === "elements" && (
          <>
            <h3 className="lib-h">Shapes</h3>
            <div className="shapes">
              {SHAPES.map((s) => (
                <button key={s.shape} className="shape-btn" onClick={() => p.onAddShape(s.shape)} aria-label={`Add ${s.label}`}>
                  <ShapeIcon shape={s.shape} /><span>{s.label}</span>
                </button>
              ))}
            </div>
            <h3 className="lib-h">Stickers</h3>
            <label className="btn"><Icon name="image" /> Add image sticker
              <input type="file" accept="image/*" hidden onChange={(e) => { p.onAddSticker(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <p className="hint">Use a PNG with a transparent background. You can make one in the Photos room with Magic erase.</p>
          </>
        )}

        {tab === "audio" && (
          <>
            <label className="btn"><Icon name="music" /> Add music or audio
              <input type="file" accept="audio/*" hidden onChange={(e) => { p.onAddAudio(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <h3 className="lib-h">Voiceover</h3>
            <button className={"btn" + (p.recording ? " rec" : "")} onClick={p.onToggleRecord}>
              <Icon name={p.recording ? "stop" : "mic"} /> {p.recording ? `Stop  ${mmss(p.recSeconds)}` : "Record voiceover"}
            </button>
            <p className="hint">Recording starts at the playhead and is added as an audio track. Your browser will ask for microphone access.</p>
          </>
        )}
      </div>
    </aside>
  );
}
