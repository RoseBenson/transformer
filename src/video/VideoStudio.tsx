import { useCallback, useEffect, useRef, useState } from "react";
import { subscribeStudio } from "../bridge";
import { Icon, Seg, fmtTime } from "../ui";
import { Engine } from "./engine";
import Inspector from "./Inspector";
import Timeline from "./Timeline";
import { Aspect, Clip, MusicTrack, Project, Selection, TextItem, layout, totalDuration, uid } from "./types";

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
  const [, setHistVersion] = useState(0);

  const total = totalDuration(clips);
  const project: Project = { clips, texts, music, aspect };

  // ---------- undo / redo ----------
  const hist = useRef<{ past: Project[]; future: Project[]; committed: Project; timer: number; pending: boolean; skip: boolean } | null>(null);
  if (!hist.current) hist.current = { past: [], future: [], committed: project, timer: 0, pending: false, skip: false };

  useEffect(() => {
    const h = hist.current!;
    if (h.skip) { h.skip = false; h.committed = project; h.pending = false; clearTimeout(h.timer); return; }
    const c = h.committed;
    if (c.clips === clips && c.texts === texts && c.music === music && c.aspect === aspect) return;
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
  }, [clips, texts, music, aspect]);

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
    setClips(p.clips); setTexts(p.texts); setMusic(p.music); setAspect(p.aspect);
    setSel((s) => (s && ![...p.clips, ...p.texts, ...p.music].some((x) => x.id === s.id) ? null : s));
    setHistVersion((v) => v + 1);
  };
  const undo = () => {
    flush();
    const h = hist.current!;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(h.committed);
    h.committed = prev;
    restore(prev);
  };
  const redo = () => {
    const h = hist.current!;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(h.committed);
    h.committed = next;
    restore(next);
  };

  // ---------- engine ----------
  useEffect(() => {
    const eng = new Engine(canvasRef.current!);
    eng.onTime = setTime;
    eng.onPlay = setPlaying;
    engRef.current = eng;
    return () => { eng.dispose(); engRef.current = null; };
  }, []);

  useEffect(() => {
    const eng = engRef.current;
    if (!eng) return;
    eng.project = project;
    if (eng.t > eng.total) eng.t = eng.total;
    if (!eng.playing) eng.seek(eng.t);
  });

  const eng = () => engRef.current!;

  const addMedia = async (files: FileList | File[] | null) => {
    if (!files) return;
    setError("");
    try {
      const made: Clip[] = [];
      for (const f of Array.from(files)) {
        if (f.type.startsWith("video/")) made.push(await eng().loadVideo(f));
        else if (f.type.startsWith("image/")) made.push(await eng().loadImage(f));
      }
      if (!made.length) { setError("Choose a video or an image file."); return; }
      if (!clips.length) setAspect((await orientationOf(made[0])) === "portrait" ? "9:16" : "16:9");
      setClips((c) => [...c, ...made]);
      setSel({ kind: "clip", id: made[0].id });
    } catch (e) { setError((e as Error).message); }
  };
  const addMediaRef = useRef(addMedia);
  addMediaRef.current = addMedia;

  // files sent from the Photo room
  useEffect(() => subscribeStudio((files) => { void addMediaRef.current(files); }), []);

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

  const duplicate = () => {
    if (sel?.kind !== "clip") return;
    setClips((all) => {
      const i = all.findIndex((c) => c.id === sel.id);
      if (i < 0) return all;
      const copy = { ...all[i], id: uid() };
      return [...all.slice(0, i + 1), copy, ...all.slice(i + 1)];
    });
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest("input, textarea, select") || el.closest("[hidden]")) return;
      if (!canvasRef.current?.offsetParent) return;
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
  const h = hist.current!;
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { void addMedia(e.target.files); e.target.value = ""; };

  return (
    <div className="studio"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void addMedia(e.dataTransfer.files); }}
    >
      <div className="studio-main">
        <div className="toolbar">
          <label className="btn">
            <Icon name="plus" /> Media
            <input type="file" accept="video/*,image/*" multiple hidden onChange={pick} />
          </label>
          <button className="btn" onClick={addText} disabled={empty}><Icon name="type" /> Text</button>
          <label className={"btn" + (empty ? " disabled" : "")}>
            <Icon name="music" /> Music
            <input type="file" accept="audio/*" hidden disabled={empty} onChange={(e) => { void addMusic(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="spacer" />
          <Seg<Aspect> value={aspect} options={(["16:9", "9:16", "1:1", "4:5"] as Aspect[]).map((a) => ({ value: a, label: a }))} onChange={setAspect} />
          <select className="select" aria-label="Export format" value={format} onChange={(e) => setFormat(e.target.value as "mp4" | "webm")}>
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
              <input type="file" accept="video/*,image/*" multiple hidden onChange={pick} />
              <Icon name="film" size={28} />
              <strong>Drop videos or images here</strong>
              <span>or browse your files. MP4, MOV, WebM, JPG, PNG and WebP work.</span>
            </label>
          )}
          {error && <div className="notice" role="alert" onClick={() => setError("")}>{error}</div>}
        </div>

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
          <button className="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate clip" onClick={duplicate} disabled={sel?.kind !== "clip"}><Icon name="copy" /></button>
          <button className="icon-btn" title="Delete selected" aria-label="Delete selected" onClick={remove} disabled={!sel}><Icon name="trash" /></button>
          <span className="divider" />
          <Icon name="minus" size={14} />
          <input className="zoom" type="range" aria-label="Timeline zoom" min={15} max={200} value={pps} onChange={(e) => setPps(+e.target.value)} />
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
        <div className="modal" role="dialog" aria-label="Exporting">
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
