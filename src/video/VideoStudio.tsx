import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, Seg, fmtTime } from "../ui";
import { Engine } from "./engine";
import Inspector from "./Inspector";
import Timeline from "./Timeline";
import { Aspect, Clip, MusicTrack, Project, Selection, TextItem, layout, totalDuration, uid } from "./types";

export default function VideoStudio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engRef = useRef<Engine | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [music, setMusic] = useState<MusicTrack[]>([]);
  const [aspect, setAspect] = useState<Aspect>("16:9");
  const [sel, setSel] = useState<Selection>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pps, setPps] = useState(60);
  const [format, setFormat] = useState<"mp4" | "webm">("mp4");
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);

  const total = totalDuration(clips);
  const project: Project = { clips, texts, music, aspect };

  // engine lifetime
  useEffect(() => {
    const eng = new Engine(canvasRef.current!);
    eng.onTime = setTime;
    eng.onPlay = setPlaying;
    engRef.current = eng;
    return () => { eng.dispose(); engRef.current = null; };
  }, []);

  // keep engine in sync with state, redraw when idle
  useEffect(() => {
    const eng = engRef.current;
    if (!eng) return;
    eng.project = project;
    if (eng.t > eng.total) eng.t = eng.total;
    if (!eng.playing) eng.seek(eng.t);
  });

  const eng = () => engRef.current!;

  const addVideos = async (files: FileList | File[] | null) => {
    if (!files) return;
    setError("");
    try {
      const made: Clip[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith("video/")) continue;
        made.push(await eng().loadVideo(f));
      }
      if (!made.length) return;
      if (!clips.length) {
        const probe = document.createElement("video");
        probe.src = made[0].url;
        probe.onloadedmetadata = () => setAspect(probe.videoHeight > probe.videoWidth ? "9:16" : "16:9");
      }
      setClips((c) => [...c, ...made]);
      setSel({ kind: "clip", id: made[0].id });
    } catch (e) { setError((e as Error).message); }
  };

  const addMusic = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    try {
      const m = await eng().loadMusic(f);
      setMusic((x) => [...x, m]);
      setSel({ kind: "music", id: m.id });
    } catch (e) { setError((e as Error).message); }
  };

  const addText = () => {
    const t: TextItem = {
      id: uid(), text: "Your text", start: Math.min(time, Math.max(0, total - 1)), dur: Math.min(3, Math.max(1, total || 3)),
      color: "#ffffff", size: 7, y: 50, style: "plain",
    };
    setTexts((x) => [...x, t]);
    setSel({ kind: "text", id: t.id });
  };

  const patchClip = useCallback((id: string, p: Partial<Clip>) => setClips((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  const patchText = useCallback((id: string, p: Partial<TextItem>) => setTexts((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  const patchMusic = useCallback((id: string, p: Partial<MusicTrack>) => setMusic((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x))), []);

  const split = () => {
    const placed = layout(clips);
    const hit = placed.find((p) => time > p.start + 0.1 && time < p.end - 0.1);
    if (!hit) return;
    const c = hit.clip;
    const at = c.in + (time - hit.start) * c.speed;
    const a: Clip = { ...c, out: at };
    const b: Clip = { ...c, id: uid(), in: at };
    setClips((all) => all.flatMap((x) => (x.id === c.id ? [a, b] : [x])));
    setSel({ kind: "clip", id: b.id });
  };

  const remove = () => {
    if (!sel) return;
    if (sel.kind === "clip") setClips((c) => c.filter((x) => x.id !== sel.id));
    if (sel.kind === "text") setTexts((c) => c.filter((x) => x.id !== sel.id));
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

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest("input, textarea, select") || el.closest("[hidden]")) return;
      if (!canvasRef.current?.offsetParent) return; // studio hidden
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "s" || e.key === "S") split();
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key === "ArrowLeft") eng().seek(eng().t - 0.1);
      else if (e.key === "ArrowRight") eng().seek(eng().t + 0.1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const doExport = async () => {
    const e = eng();
    setSel(null);
    setExportPct(0);
    const prev = e.onTime;
    e.onTime = (t) => { prev(t); setExportPct(Math.min(100, Math.round((t / e.total) * 100))); };
    try {
      const out = await e.render(format);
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

  return (
    <div className="studio"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void addVideos(e.dataTransfer.files); }}
    >
      <div className="studio-main">
        <div className="toolbar">
          <label className="btn">
            <Icon name="plus" /> Video
            <input type="file" accept="video/*" multiple hidden onChange={(e) => { void addVideos(e.target.files); e.target.value = ""; }} />
          </label>
          <button className="btn" onClick={addText} disabled={empty}><Icon name="type" /> Text</button>
          <label className={"btn" + (empty ? " disabled" : "")}>
            <Icon name="music" /> Music
            <input type="file" accept="audio/*" hidden disabled={empty} onChange={(e) => { void addMusic(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="spacer" />
          <Seg<Aspect> value={aspect} options={(["16:9", "9:16", "1:1", "4:5"] as Aspect[]).map((a) => ({ value: a, label: a }))} onChange={setAspect} />
          <select className="select" value={format} onChange={(e) => setFormat(e.target.value as "mp4" | "webm")}>
            <option value="mp4">MP4</option>
            <option value="webm">WebM</option>
          </select>
          <button className="btn primary" disabled={empty || exportPct !== null} onClick={doExport}>
            <Icon name="download" /> Export
          </button>
        </div>

        <div className="stage">
          <canvas ref={canvasRef} className={empty ? "hidden" : ""} />
          {empty && (
            <label className={"dropzone" + (drag ? " over" : "")}>
              <input type="file" accept="video/*" multiple hidden onChange={(e) => { void addVideos(e.target.files); e.target.value = ""; }} />
              <Icon name="film" size={28} />
              <strong>Drop videos here</strong>
              <span>or browse your files. MP4, MOV and WebM work.</span>
            </label>
          )}
          {error && <div className="notice" onClick={() => setError("")}>{error}</div>}
        </div>

        <div className="transport">
          <button className="icon-btn" title="Back to start" onClick={() => eng().seek(0)}><Icon name="skipBack" /></button>
          <button className="icon-btn solid" title="Play / pause (Space)" onClick={togglePlay} disabled={empty}>
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <span className="timecode">{fmtTime(time)}<i> / {fmtTime(total)}</i></span>
          <span className="spacer" />
          <button className="icon-btn" title="Split at playhead (S)" onClick={split} disabled={empty}><Icon name="scissors" /></button>
          <button className="icon-btn" title="Delete selected" onClick={remove} disabled={!sel}><Icon name="trash" /></button>
          <span className="divider" />
          <Icon name="minus" size={14} />
          <input className="zoom" type="range" min={15} max={200} value={pps} onChange={(e) => setPps(+e.target.value)} />
          <Icon name="plus" size={14} />
        </div>

        <Timeline
          clips={clips} texts={texts} music={music} time={time} total={total} pps={pps} sel={sel}
          onSeek={(t) => eng().seek(t)} onSelect={setSel}
          onClip={patchClip} onText={patchText} onMusic={patchMusic} onReorder={reorder}
        />
      </div>

      <Inspector
        sel={sel} clips={clips} texts={texts} music={music} aspect={aspect} onAspect={setAspect}
        onClip={patchClip} onText={patchText} onMusic={patchMusic} onDelete={remove}
        onLookAll={(c) => setClips((all) => all.map((x) => ({ ...x, adj: { ...c.adj }, look: c.look })))}
      />

      {exportPct !== null && (
        <div className="modal">
          <div className="modal-card">
            <h2>Exporting</h2>
            <p className="hint">Rendering plays your edit through in real time, so it takes as long as the video. Keep this tab open and visible.</p>
            <div className="progress"><div style={{ width: `${exportPct}%` }} /></div>
            <div className="row between"><span>{exportPct}%</span><button className="btn" onClick={() => eng().abort()}>Cancel</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
