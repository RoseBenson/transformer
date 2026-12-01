import { useEffect, useRef, useState } from "react";
import { Adjust, NEUTRAL, PRESETS, cssFilter } from "./presets";

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number }[] = [
  { key: "brightness", label: "Brighten", min: 20, max: 200 },
  { key: "contrast", label: "Contrast", min: 20, max: 200 },
  { key: "saturate", label: "Saturation", min: 0, max: 300 },
  { key: "hue", label: "Hue shift", min: -180, max: 180 },
  { key: "sepia", label: "Warmth / Sepia", min: 0, max: 100 },
  { key: "grayscale", label: "Black & white", min: 0, max: 100 },
  { key: "blur", label: "Blur", min: 0, max: 12 },
  { key: "glow", label: "Airbrush glow", min: 0, max: 100 },
  { key: "vignette", label: "Vignette", min: 0, max: 100 },
  { key: "tintAmount", label: "Grade tint", min: 0, max: 60 },
];

/** Draw one frame with all effects onto a canvas context (used for export). */
function drawFrame(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, a: Adjust, w: number, h: number) {
  ctx.filter = cssFilter(a);
  ctx.drawImage(v, 0, 0, w, h);
  ctx.filter = "none";
  if (a.glow) {
    ctx.globalAlpha = a.glow / 200;
    ctx.globalCompositeOperation = "screen";
    ctx.filter = "blur(10px) brightness(1.1)";
    ctx.drawImage(v, 0, 0, w, h);
    ctx.filter = "none";
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  if (a.tintAmount) {
    ctx.globalAlpha = a.tintAmount / 100;
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = a.tint;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  if (a.vignette) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${a.vignette / 100})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

export default function VideoStudio() {
  const [src, setSrc] = useState<string | null>(null);
  const [adj, setAdj] = useState<Adjust>(NEUTRAL);
  const [preset, setPreset] = useState("Original");
  const [speed, setSpeed] = useState(1);
  const [flip, setFlip] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [drag, setDrag] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = speed; }, [speed, src]);

  const onFile = (f?: File) => {
    if (!f || !f.type.startsWith("video/")) return;
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(f));
  };

  const applyPreset = (name: string) => {
    setPreset(name);
    const p = PRESETS.find((x) => x.name === name)!;
    setAdj({ ...NEUTRAL, ...p.values });
  };

  const exportVideo = async () => {
    const v = videoRef.current;
    if (!v || !src) return;
    setExporting(true);
    const w = v.videoWidth, h = v.videoHeight;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.captureStream(30);
    const vs = (v as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
    vs?.getAudioTracks().forEach((t) => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    let raf = 0;
    const loop = () => {
      ctx.save();
      if (flip) { ctx.translate(w, 0); ctx.scale(-1, 1); }
      drawFrame(ctx, v, adj, w, h);
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    v.currentTime = 0;
    rec.start();
    await v.play();
    loop();
    await new Promise<void>((res) => { v.onended = () => res(); });
    cancelAnimationFrame(raf);
    rec.stop();
    await stopped;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
    a.download = "transformer-clip.webm";
    a.click();
    setExporting(false);
  };

  return (
    <div className="studio">
      <section className="stage glass">
        {src ? (
          <div className="video-wrap" style={{ transform: flip ? "scaleX(-1)" : undefined }}>
            <video ref={videoRef} src={src} controls style={{ filter: cssFilter(adj) }} />
            {adj.glow > 0 && <div className="fx glow" style={{ opacity: adj.glow / 200 }} />}
            {adj.tintAmount > 0 && (
              <div className="fx" style={{ background: adj.tint, opacity: adj.tintAmount / 100, mixBlendMode: "soft-light" }} />
            )}
            {adj.vignette > 0 && (
              <div className="fx" style={{ background: `radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,${adj.vignette / 100}) 100%)` }} />
            )}
          </div>
        ) : (
          <label
            className={drag ? "dropzone over" : "dropzone"}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); }}
          >
            <input type="file" accept="video/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="orb">◉</div>
            <strong>Drop a clip to start creating</strong>
            <span>or click to browse · MP4, MOV, WebM</span>
          </label>
        )}
      </section>

      <aside className="panel glass">
        <div className="row">
          <label className="btn">
            Replace clip
            <input type="file" accept="video/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <button className="btn primary" disabled={!src || exporting} onClick={exportVideo}>
            {exporting ? "Rendering…" : "Export ⬇"}
          </button>
        </div>

        <h3>Looks</h3>
        <div className="presets">
          {PRESETS.map((p) => (
            <button key={p.name} className={preset === p.name ? "chip active" : "chip"} onClick={() => applyPreset(p.name)}>
              <span>{p.emoji}</span>{p.name}
            </button>
          ))}
        </div>

        <h3>Colour grade &amp; effects</h3>
        {SLIDERS.map((s) => (
          <label key={s.key} className="slider">
            <span>{s.label}<em>{adj[s.key] as number}</em></span>
            <input
              type="range" min={s.min} max={s.max} value={adj[s.key] as number}
              style={{ "--pct": `${(((adj[s.key] as number) - s.min) / (s.max - s.min)) * 100}%` } as React.CSSProperties}
              onChange={(e) => { setPreset(""); setAdj({ ...adj, [s.key]: +e.target.value }); }}
            />
          </label>
        ))}
        <label className="slider inline">
          <span>Grade colour</span>
          <input type="color" value={adj.tint} onChange={(e) => setAdj({ ...adj, tint: e.target.value })} />
        </label>

        <h3>Transform</h3>
        <label className="slider">
          <span>Speed<em>{speed}x</em></span>
          <input
            type="range" min={0.25} max={3} step={0.25} value={speed}
            style={{ "--pct": `${((speed - 0.25) / 2.75) * 100}%` } as React.CSSProperties}
            onChange={(e) => setSpeed(+e.target.value)}
          />
        </label>
        <div className="row">
          <button className={flip ? "chip active" : "chip"} onClick={() => setFlip(!flip)}>↔ Mirror</button>
          <button className="chip" onClick={() => { applyPreset("Original"); setSpeed(1); setFlip(false); }}>Reset</button>
        </div>
        <p className="hint">Export renders in real time to WebM. Speed is preview-only for now.</p>
      </aside>
    </div>
  );
}
