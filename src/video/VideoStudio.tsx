import { useCallback, useEffect, useRef, useState } from "react";
import { subscribeStudio } from "../bridge";
import { Icon, Seg, fmtTime } from "../ui";
import { parseSrt } from "./captions";
import CanvasEditor from "./CanvasEditor";
import { Engine } from "./engine";
import Inspector from "./Inspector";
import Library from "./Library";
import Timeline from "./Timeline";
import { BACKGROUNDS, TextPreset } from "./templates";
import {
  Aspect, Clip, ImageOverlay, MusicTrack, NO_TRANSITION, Overlay, Pip, Project, Selection, ShapeKind, ShapeOverlay, layout, totalDuration, uid,
} from "./types";

type OverlayPatch = Partial<Overlay>;

function orientationOf(clip: Clip): Promise<"portrait" | "landscape"> {
  return new Promise((res) => {
    if (clip.kind === "image") {
      const im = new Image();
      im.onload = () => res(im.naturalHeight > im.naturalWidth ? "portrait" : "landscape");
      im.onerror = () => res("landscape");
      im.src = clip.url;
    } else {
      const v = document.createElement("video");
      v.onloadedmetadata = () => res(v.videoHeight > v.videoWidth ? "portrait" : "landscape");
      v.onerror = () => res("landscape");
      v.src = clip.url;
    }
  });
}

export default function VideoStudio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engRef = useRef<Engine | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [pips, setPips] = useState<Pip[]>([]);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [music, setMusic] = useState<MusicTrack[]>([]);
  const [assets, setAssets] = useState<Clip[]>([]);
  const [aspect, setAspect] = useState<Aspect>("16:9");
  const [sel, setSel] = useState<Selection>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pps, setPps] = useState(60);
  const [libOpen, setLibOpen] = useState(() => window.innerWidth >= 1280);
  const [exportOpen, setExportOpen] = useState(false);
  const [format, setFormat] = useState<"mp4" | "webm">("mp4");
  const [short, setShort] = useState<720 | 1080>(1080);
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [, setHistVersion] = useState(0);

  const total = totalDuration(clips);
  const project: Project = { clips, pips, overlays, music, aspect };

  // ---------- undo / redo ----------
  const hist = useRef<{ past: Project[]; future: Project[]; committed: Project; timer: number; pending: boolean; skip: boolean } | null>(null);
  if (!hist.current) hist.current = { past: [], future: [], committed: project, timer: 0, pending: false, skip: false };

  useEffect(() => {
    const h = hist.current!;
    if (h.skip) { h.skip = false; h.committed = project; h.pending = false; clearTimeout(h.timer); return; }
    const c = h.committed;
    if (c.clips === clips && c.pips === pips && c.overlays === overlays && c.music === music && c.aspect === aspect) return;
    h.pending = true;
    clearTimeout(h.timer);
    h.timer = window.setTimeout(() => {
      h.past.push(h.committed);
      if (h.past.length > 100) h.past.shift();
      h.committed = project;
      h.future = [];
      h.pending = false;
      setHistVersion((v) => v + 1);
    }, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips, pips, overlays, music, aspect]);

  const flush = () => {
    const h = hist.current!;
    if (!h.pending) return;
    clearTimeout(h.timer);
    h.past.push(h.committed);
    h.committed = project;
    h.future = [];
    h.pending = false;
  };
  const restore = (p: Project) => {
    hist.current!.skip = true;
    setClips(p.clips); setPips(p.pips); setOverlays(p.overlays); setMusic(p.music); setAspect(p.aspect);
    setSel((s) => (s && ![...p.clips, ...p.pips, ...p.overlays, ...p.music].some((x) => x.id === s.id) ? null : s));
    setHistVersion((v) => v + 1);
  };
  const undo = () => {
    flush();
    const h = hist.current!, prev = h.past.pop();
    if (!prev) return;
    h.future.push(h.committed); h.committed = prev; restore(prev);
  };
  const redo = () => {
    const h = hist.current!, next = h.future.pop();
    if (!next) return;
    h.past.push(h.committed); h.committed = next; restore(next);
  };

  // ---------- engine ----------
  useEffect(() => {
    const eng = new Engine(canvasRef.current!);
    eng.onTime = setTime;
    eng.onPlay = setPlaying;
    engRef.current = eng;
    if (import.meta.env.DEV) (window as unknown as { __eng?: Engine }).__eng = eng;
    return () => { eng.dispose(); engRef.current = null; };
  }, []);

  useEffect(() => {
    const eng = engRef.current;
    if (!eng) return;
    eng.project = project;
    eng.prepare();
    if (eng.t > eng.total) eng.t = eng.total;
    if (!eng.playing) eng.seek(eng.t);
  });

  const eng = () => engRef.current!;

  // ---------- adding things ----------
  const importMedia = async (files: FileList | File[] | null, toTimeline: boolean) => {
    if (!files) return;
    setError("");
    try {
      const made: Clip[] = [];
      for (const f of Array.from(files)) {
        if (f.type.startsWith("video/")) made.push(await eng().loadVideo(f));
        else if (f.type.startsWith("image/")) made.push(await eng().loadImage(f));
      }
      if (!made.length) { setError("Choose a video or an image file."); return; }
      setAssets((a) => [...a, ...made]);
      if (toTimeline) {
        if (!clips.length) setAspect((await orientationOf(made[0])) === "portrait" ? "9:16" : "16:9");
        const placed = made.map((m) => ({ ...m, id: uid() }));
        setClips((c) => [...c, ...placed]);
        setSel({ kind: "clip", id: placed[0].id });
      }
    } catch (e) { setError((e as Error).message); }
  };
  const importRef = useRef(importMedia);
  importRef.current = importMedia;
  useEffect(() => subscribeStudio((files) => { void importRef.current(files, true); }), []);

  const addAsset = (a: Clip) => {
    const c = { ...a, id: uid() };
    setClips((all) => [...all, c]);
    setSel({ kind: "clip", id: c.id });
  };
  const addPip = (a: Clip) => {
    const c: Pip = { ...a, id: uid(), start: Math.max(0, time), fit: "fit", scale: 38, posX: 28, posY: 26, motion: "none", transition: { ...NO_TRANSITION } };
    setPips((all) => [...all, c]);
    setSel({ kind: "pip", id: c.id });
  };
  const addBackground = (bg: (typeof BACKGROUNDS)[number]) => {
    const c = eng().loadColor(bg.name, bg.colors, bg.angle);
    setClips((all) => [...all, c]);
    setSel({ kind: "clip", id: c.id });
  };

  const addOverlay = (o: Overlay) => { setOverlays((all) => [...all, o]); setSel({ kind: "overlay", id: o.id }); };
  const startAt = () => Math.min(time, Math.max(0, total - 1));
  const addText = (preset: TextPreset) => {
    const o = preset.make();
    addOverlay({ ...o, start: startAt(), dur: Math.min(3, Math.max(1, total || 3)) });
  };
  const addShape = (shape: ShapeKind) => {
    const line = shape === "line" || shape === "arrow";
    const o: ShapeOverlay = {
      id: uid(), kind: "shape", shape, start: startAt(), dur: Math.min(4, Math.max(1, total || 4)), x: 50, y: 50, rot: 0, opacity: 1, anim: "pop",
      w: line ? 30 : shape === "circle" || shape === "star" || shape === "triangle" ? 22 : 30, h: line ? 4 : shape === "circle" || shape === "star" || shape === "triangle" ? 36 : 20,
      fill: line ? "transparent" : "#ffffff", stroke: line ? "#ffffff" : "#000000", strokeW: line ? 8 : 0,
    };
    addOverlay(o);
  };
  const addSticker = async (f?: File) => {
    if (!f) return;
    try { const o: ImageOverlay = await eng().loadOverlayImage(f, startAt()); addOverlay(o); }
    catch (e) { setError((e as Error).message); }
  };
  const addAudio = async (f?: File) => {
    if (!f) return;
    try {
      const m = await eng().loadMusic(f, Math.max(0, time));
      setMusic((x) => [...x, m]);
      setSel({ kind: "music", id: m.id });
    } catch (e) { setError((e as Error).message); }
  };
  const importCaptions = async (f?: File) => {
    if (!f) return;
    const caps = parseSrt(await f.text());
    if (!caps.length) { setError("No captions found in that file. It should be an .srt subtitle file."); return; }
    setOverlays((all) => [...all, ...caps]);
    setSel({ kind: "overlay", id: caps[0].id });
  };

  // ---------- voiceover ----------
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; chunks: Blob[]; at: number; timer: number } | null>(null);
  const toggleRecord = async () => {
    if (rec.current) { rec.current.r.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const state = { r, stream, chunks: [] as Blob[], at: Math.max(0, time), timer: 0 };
      r.ondataavailable = (e) => { if (e.data.size) state.chunks.push(e.data); };
      r.onstop = async () => {
        clearInterval(state.timer);
        stream.getTracks().forEach((t) => t.stop());
        rec.current = null;
        setRecording(false);
        const file = new File(state.chunks, "Voiceover.webm", { type: r.mimeType || "audio/webm" });
        try { const m = await eng().loadMusic(file, state.at); m.name = "Voiceover"; setMusic((x) => [...x, m]); setSel({ kind: "music", id: m.id }); }
        catch (e) { setError((e as Error).message); }
      };
      rec.current = state;
      r.start();
      setRecSeconds(0);
      setRecording(true);
      state.timer = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      setError("Couldn't use the microphone. Allow microphone access in your browser and try again.");
    }
  };

  // ---------- editing ----------
  const patchClip = useCallback((id: string, p: Partial<Clip>) => setClips((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  const patchPip = useCallback((id: string, p: Partial<Pip>) => setPips((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  const patchOverlay = useCallback((id: string, p: OverlayPatch) => setOverlays((c) => c.map((x) => (x.id === id ? ({ ...x, ...p } as Overlay) : x))), []);
  const patchMusic = useCallback((id: string, p: Partial<MusicTrack>) => setMusic((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);

  const split = () => {
    const placed = layout(clips);
    const hit = placed.find((p) => time > p.start + 0.1 && time < p.end - 0.1);
    if (!hit) return;
    const c = hit.clip;
    const at = c.in + (time - hit.start) * c.speed;
    const a: Clip = { ...c, out: at };
    const b: Clip = { ...c, id: uid(), in: at, transition: { ...NO_TRANSITION }, fadeIn: 0 };
    a.fadeOut = 0;
    setClips((all) => all.flatMap((x) => (x.id === c.id ? [a, b] : [x])));
    setSel({ kind: "clip", id: b.id });
  };

  const duplicate = () => {
    if (sel?.kind === "clip") {
      setClips((all) => {
        const i = all.findIndex((c) => c.id === sel.id);
        if (i < 0) return all;
        const copy = { ...all[i], id: uid(), transition: { ...NO_TRANSITION } };
        setSel({ kind: "clip", id: copy.id });
        return [...all.slice(0, i + 1), copy, ...all.slice(i + 1)];
      });
    } else if (sel?.kind === "pip") {
      const q = pips.find((x) => x.id === sel.id);
      if (!q) return;
      const copy: Pip = { ...q, id: uid(), posX: q.posX - 6, posY: q.posY - 6 };
      setPips((all) => [...all, copy]);
      setSel({ kind: "pip", id: copy.id });
    } else if (sel?.kind === "overlay") {
      const o = overlays.find((x) => x.id === sel.id);
      if (!o) return;
      const copy = { ...o, id: uid(), x: Math.min(95, o.x + 4), y: Math.min(95, o.y + 4) } as Overlay;
      setOverlays((all) => [...all, copy]);
      setSel({ kind: "overlay", id: copy.id });
    }
  };

  const remove = () => {
    if (!sel) return;
    if (sel.kind === "clip") setClips((c) => c.filter((x) => x.id !== sel.id));
    if (sel.kind === "pip") setPips((c) => c.filter((x) => x.id !== sel.id));
    if (sel.kind === "overlay") setOverlays((c) => c.filter((x) => x.id !== sel.id));
    if (sel.kind === "music") setMusic((c) => c.filter((x) => x.id !== sel.id));
    setSel(null);
  };

  const reorder = (id: string, index: number) =>
    setClips((all) => {
      const from = all.findIndex((c) => c.id === id);
      const next = all.filter((c) => c.id !== id);
      next.splice(Math.min(index, next.length), 0, all[from]);
      return next;
    });

  const togglePlay = () => (playing ? eng().pause() : void eng().play());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest("input, textarea, select") || el.closest("[hidden]")) return;
      const page = canvasRef.current?.closest(".page") as HTMLElement | null;
      if (!page || page.hidden) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicate(); }
      else if (mod) return;
      else if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "s" || e.key === "S") split();
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key === "ArrowLeft") eng().seek(eng().t - 0.1);
      else if (e.key === "ArrowRight") eng().seek(eng().t + 0.1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------- export ----------
  const doExport = async () => {
    const e = eng();
    setExportOpen(false);
    setSel(null);
    setExportPct(0);
    const prev = e.onTime;
    e.onTime = (t) => { prev(t); setExportPct(Math.min(100, Math.round((t / e.total) * 100))); };
    try {
      const out = await e.render(format, { short, fps });
      if (out) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(out.blob);
        a.download = `transformer-export.${out.ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        if (format === "mp4" && out.ext !== "mp4") setError("This browser can't write MP4 directly, so a WebM file was saved. Chrome or Edge will give you MP4.");
      }
    } catch (err) { setError((err as Error).message); }
    e.onTime = prev;
    setExportPct(null);
    e.seek(0);
  };

  const empty = clips.length === 0;
  const h = hist.current!;
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { void importMedia(e.target.files, true); e.target.value = ""; };

  return (
    <div className="studio"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void importMedia(e.dataTransfer.files, true); }}
    >
      {libOpen && (
        <Library
          assets={assets} onImport={(f) => void importMedia(f, false)} onAddAsset={addAsset} onAddPip={addPip}
          onRemoveAsset={(id) => setAssets((a) => a.filter((x) => x.id !== id))}
          onAddBackground={addBackground} onAddText={addText} onImportCaptions={(f) => void importCaptions(f)}
          onAddShape={addShape} onAddSticker={(f) => void addSticker(f)} onAddAudio={(f) => void addAudio(f)}
          recording={recording} recSeconds={recSeconds} onToggleRecord={() => void toggleRecord()}
        />
      )}

      <div className="studio-main">
        <div className="toolbar">
          <button className={"icon-btn" + (libOpen ? " on" : "")} title="Library" aria-label="Toggle library" aria-pressed={libOpen} onClick={() => setLibOpen(!libOpen)}><Icon name="panelLeft" /></button>
          <label className="btn">
            <Icon name="plus" /> Media
            <input type="file" accept="video/*,image/*" multiple hidden onChange={pick} />
          </label>
          <button className="btn" onClick={() => addText({ name: "", sample: "", make: () => ({ id: uid(), kind: "text", text: "Your text", start: 0, dur: 3, x: 50, y: 50, rot: 0, opacity: 1, font: "inter", color: "#ffffff", size: 7, style: "plain", anim: "fade" }) })}><Icon name="type" /> Text</button>
          <span className="spacer" />
          <Seg<Aspect> value={aspect} options={(["16:9", "9:16", "1:1", "4:5"] as Aspect[]).map((a) => ({ value: a, label: a }))} onChange={setAspect} />
          <button className="btn primary" disabled={empty || exportPct !== null} onClick={() => setExportOpen(true)}>
            <Icon name="download" /> Export
          </button>
        </div>

        <CanvasEditor
          canvasRef={canvasRef} getEngine={() => engRef.current} aspect={aspect} hasClips={!empty} overlays={overlays} clips={clips} pips={pips} sel={sel} time={time}
          onSelect={setSel} onOverlay={patchOverlay} onClip={patchClip} onPip={patchPip}
        >
          {empty && (
            <label className={"dropzone" + (drag ? " over" : "")}>
              <input type="file" accept="video/*,image/*" multiple hidden onChange={pick} />
              <Icon name="film" size={28} />
              <strong>Drop videos or images here</strong>
              <span>or browse your files. MP4, MOV, WebM, JPG, PNG and WebP work. You can also start from a Background in the library.</span>
            </label>
          )}
          {error && <div className="notice" role="alert" onClick={() => setError("")}>{error}</div>}
        </CanvasEditor>

        <div className="transport">
          <button className="icon-btn" title="Back to start" aria-label="Back to start" onClick={() => eng().seek(0)}><Icon name="skipBack" /></button>
          <button className="icon-btn solid" title="Play / pause (Space)" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay} disabled={empty}>
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <span className="timecode">{fmtTime(time)}<i> / {fmtTime(total)}</i></span>
          <span className="spacer" />
          <button className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo} disabled={!h.past.length && !h.pending}><Icon name="undo" /></button>
          <button className="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={redo} disabled={!h.future.length}><Icon name="redo" /></button>
          <span className="divider" />
          <button className="icon-btn" title="Split at playhead (S)" aria-label="Split at playhead" onClick={split} disabled={empty}><Icon name="scissors" /></button>
          <button className="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={duplicate} disabled={sel?.kind !== "clip" && sel?.kind !== "pip" && sel?.kind !== "overlay"}><Icon name="copy" /></button>
          <button className="icon-btn" title="Delete selected" aria-label="Delete selected" onClick={remove} disabled={!sel}><Icon name="trash" /></button>
          <span className="divider" />
          <Icon name="minus" size={14} />
          <input className="zoom" type="range" aria-label="Timeline zoom" min={15} max={200} value={pps} onChange={(e) => setPps(+e.target.value)} />
          <Icon name="plus" size={14} />
        </div>

        <Timeline
          clips={clips} pips={pips} overlays={overlays} music={music} time={time} total={total} pps={pps} sel={sel}
          onSeek={(t) => eng().seek(t)} onSelect={setSel}
          onClip={patchClip} onPip={patchPip} onOverlay={patchOverlay} onMusic={patchMusic} onReorder={reorder}
        />
      </div>

      <Inspector
        sel={sel} clips={clips} pips={pips} overlays={overlays} music={music} aspect={aspect} onAspect={setAspect}
        onClip={patchClip} onPip={patchPip} onOverlay={patchOverlay} onMusic={patchMusic} onDelete={remove} onDuplicate={duplicate}
        onLookAll={(c) => setClips((all) => all.map((x) => ({ ...x, adj: { ...c.adj }, look: c.look })))}
      />

      {exportOpen && (
        <div className="modal" role="dialog" aria-label="Export settings" onClick={(e) => { if (e.target === e.currentTarget) setExportOpen(false); }}>
          <div className="modal-card">
            <h2>Export</h2>
            <div className="stack"><span className="mini-label">Format</span>
              <Seg value={format} options={[{ value: "mp4", label: "MP4" }, { value: "webm", label: "WebM" }]} onChange={setFormat} /></div>
            <div className="stack"><span className="mini-label">Resolution</span>
              <Seg value={String(short)} options={[{ value: "720", label: "720p" }, { value: "1080", label: "1080p" }]} onChange={(v) => setShort(+v as 720 | 1080)} /></div>
            <div className="stack"><span className="mini-label">Frame rate</span>
              <Seg value={String(fps)} options={[{ value: "24", label: "24" }, { value: "30", label: "30" }, { value: "60", label: "60" }]} onChange={(v) => setFps(+v as 24 | 30 | 60)} /></div>
            <p className="hint">Length {fmtTime(total)}. Rendering plays your edit through in real time, so it takes about that long. Keep this tab open and visible.</p>
            <div className="row between"><button className="btn" onClick={() => setExportOpen(false)}>Cancel</button><button className="btn primary" onClick={doExport}><Icon name="download" /> Start export</button></div>
          </div>
        </div>
      )}

      {exportPct !== null && (
        <div className="modal" role="dialog" aria-label="Exporting">
          <div className="modal-card">
            <h2>Exporting</h2>
            <p className="hint">Keep this tab open and visible until it finishes.</p>
            <div className="progress"><div style={{ width: `${exportPct}%` }} /></div>
            <div className="row between"><span>{exportPct}%</span><button className="btn" onClick={() => eng().abort()}>Cancel</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
