import { useCallback, useEffect, useRef, useState } from "react";
import { sendToStudio } from "../bridge";
import { grader } from "../grade";
import GradePanel from "../GradePanel";
import { Icon, IconName, Section, Seg, Slider } from "../ui";
import { NEUTRAL, Adjust } from "../video/presets";
import { Box, dilate, eraseSimilar, inpaint } from "./retouch";

type Panel = "adjust" | "crop" | "retouch" | "export";
type Tool = "remove" | "clone" | "smooth" | "erase" | "magic";
type Entry =
  | { kind: "patch"; x: number; y: number; before: ImageData; after: ImageData }
  | { kind: "full"; before: HTMLCanvasElement; after: HTMLCanvasElement };
interface Rect { x: number; y: number; w: number; h: number }
interface Dab { x: number; y: number; r: number }

const PANELS: { id: Panel; label: string; icon: IconName }[] = [
  { id: "adjust", label: "Adjust", icon: "sliders" },
  { id: "crop", label: "Crop & rotate", icon: "crop" },
  { id: "retouch", label: "Retouch", icon: "brush" },
  { id: "export", label: "Export", icon: "download" },
];

const TOOLS: { id: Tool; label: string; icon: IconName; help: string }[] = [
  { id: "remove", label: "Remove object", icon: "wand", help: "Paint over what you want gone, then let go. Works best on small objects, blemishes and wires. For large areas, use Clone." },
  { id: "clone", label: "Clone", icon: "stamp", help: "Alt-click (or just click first) to pick a source, then paint to copy it over what you want to hide." },
  { id: "smooth", label: "Smooth", icon: "drop", help: "Airbrush: softens skin, noise and texture where you paint." },
  { id: "erase", label: "Eraser", icon: "eraser", help: "Rubs pixels out to transparent. Export as PNG to keep the transparency." },
  { id: "magic", label: "Magic erase", icon: "layers", help: "Click a colour to remove it. Good for plain backgrounds. Raise the tolerance to catch more shades." },
];

const ASPECTS: { value: string; label: string; ratio: number | null }[] = [
  { value: "free", label: "Free", ratio: null },
  { value: "1:1", label: "1:1", ratio: 1 },
  { value: "4:5", label: "4:5", ratio: 4 / 5 },
  { value: "3:2", label: "3:2", ratio: 3 / 2 },
  { value: "16:9", label: "16:9", ratio: 16 / 9 },
  { value: "9:16", label: "9:16", ratio: 9 / 16 },
];

const MAX_SIDE = 3000;
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const mkCanvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const copyCanvas = (src: HTMLCanvasElement) => { const c = mkCanvas(src.width, src.height); c.getContext("2d")!.drawImage(src, 0, 0); return c; };

export default function PhotoStudio() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const histRef = useRef<{ past: Entry[]; future: Entry[] }>({ past: [], future: [] });

  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("photo");
  const [poster, setPoster] = useState("");
  const [panel, setPanel] = useState<Panel>("adjust");
  const [adj, setAdj] = useState<Adjust>(NEUTRAL);
  const [look, setLook] = useState("Original");
  const [tool, setTool] = useState<Tool>("remove");
  const [size, setSize] = useState(48);
  const [hardness, setHardness] = useState(60);
  const [strength, setStrength] = useState(80);
  const [tolerance, setTolerance] = useState(28);
  const [contiguous, setContiguous] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [aspect, setAspect] = useState("free");
  const [fmt, setFmt] = useState<"image/png" | "image/jpeg" | "image/webp">("image/jpeg");
  const [quality, setQuality] = useState(0.92);
  const [maxSide, setMaxSide] = useState(0);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  // live values for event handlers
  const live = useRef({ adj, panel, tool, size, hardness, strength, tolerance, contiguous, zoom, aspect });
  live.current = { adj, panel, tool, size, hardness, strength, tolerance, contiguous, zoom, aspect };

  const crop = useRef<Rect | null>(null);
  const cloneSrc = useRef<{ x: number; y: number } | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const dabs = useRef<Dab[]>([]);
  const stroke = useRef<{
    base: HTMLCanvasElement; blurred?: HTMLCanvasElement; last: { x: number; y: number } | null; box: Box;
    off?: { dx: number; dy: number }; maxR: number; drag?: { mode: string; start: { x: number; y: number }; rect: Rect };
  } | null>(null);

  const scale = () => {
    const w = workRef.current, v = viewRef.current;
    return w && v ? v.getBoundingClientRect().width / w.width || 1 : 1;
  };

  // ---------- rendering ----------
  const drawOverlay = useCallback(() => {
    const work = workRef.current, ov = overRef.current, view = viewRef.current;
    if (!work || !ov || !view) return;
    if (ov.width !== view.width || ov.height !== view.height) { ov.width = view.width; ov.height = view.height; }
    const ctx = ov.getContext("2d")!;
    ctx.clearRect(0, 0, ov.width, ov.height);
    const k = ov.width / work.width;
    const st = live.current;
    ctx.save();
    ctx.scale(k, k);
    if (st.panel === "crop" && crop.current) {
      const c = crop.current;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.beginPath();
      ctx.rect(0, 0, work.width, work.height);
      ctx.rect(c.x, c.y, c.w, c.h);
      ctx.fill("evenodd");
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 / k;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 1 / k;
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(c.x + (c.w * i) / 3, c.y); ctx.lineTo(c.x + (c.w * i) / 3, c.y + c.h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c.x, c.y + (c.h * i) / 3); ctx.lineTo(c.x + c.w, c.y + (c.h * i) / 3); ctx.stroke();
      }
      ctx.fillStyle = "#fff";
      const hs = 9 / k;
      for (const [hx, hy] of [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]]) ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    }
    if (st.panel === "retouch") {
      if (dabs.current.length) {
        ctx.fillStyle = "rgba(255,70,70,0.45)";
        for (const d of dabs.current) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
      }
      if (st.tool === "clone" && cloneSrc.current) {
        const s = cloneSrc.current;
        const o = stroke.current?.off;
        const h = hover.current;
        const cx = o && h ? h.x + o.dx : s.x, cy = o && h ? h.y + o.dy : s.y;
        ctx.strokeStyle = "#ffd24a"; ctx.lineWidth = 2 / k;
        ctx.beginPath(); ctx.moveTo(cx - 10 / k, cy); ctx.lineTo(cx + 10 / k, cy); ctx.moveTo(cx, cy - 10 / k); ctx.lineTo(cx, cy + 10 / k); ctx.stroke();
      }
      const h = hover.current;
      if (h && st.tool !== "magic") {
        const r = st.size / 2 / (view.getBoundingClientRect().width / work.width);
        ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = 1.5 / k;
        ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.lineWidth = 0.75 / k;
        ctx.beginPath(); ctx.arc(h.x, h.y, r + 1.5 / k, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.restore();
  }, []);

  const render = useCallback(() => {
    const work = workRef.current, view = viewRef.current, wrap = wrapRef.current;
    if (!work || !view || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min((wrap.clientWidth - 48) / work.width, (wrap.clientHeight - 48) / work.height);
    const cssScale = Math.max(0.02, fit) * live.current.zoom;
    const cssW = Math.round(work.width * cssScale), cssH = Math.round(work.height * cssScale);
    const pw = Math.min(4096, Math.round(cssW * dpr)), ph = Math.max(1, Math.round((pw * work.height) / work.width));
    if (view.width !== pw || view.height !== ph) { view.width = pw; view.height = ph; }
    view.style.width = `${cssW}px`; view.style.height = `${cssH}px`;
    const ov = overRef.current!;
    ov.style.width = `${cssW}px`; ov.style.height = `${cssH}px`;
    const ctx = view.getContext("2d")!;
    ctx.clearRect(0, 0, pw, ph);
    const a = live.current.adj;
    const k = pw / work.width;
    grader.draw(ctx, work, 0, 0, pw, ph, { ...a, blur: a.blur * k }, pw, ph, 0);
    drawOverlay();
  }, [drawOverlay]);

  useEffect(() => { render(); }, [adj, zoom, panel, loaded, render]);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => render());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [render]);
  useEffect(() => { drawOverlay(); }, [tool, panel, drawOverlay]);

  // ---------- loading ----------
  const makePoster = (c: HTMLCanvasElement) => {
    const p = mkCanvas(320, 200);
    const s = Math.max(320 / c.width, 200 / c.height);
    p.getContext("2d")!.drawImage(c, (320 - c.width * s) / 2, (200 - c.height * s) / 2, c.width * s, c.height * s);
    return p.toDataURL("image/jpeg", 0.75);
  };

  const openFile = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setNote({ ok: false, text: "Choose an image file (JPG, PNG or WebP)." }); return; }
    setBusy("Opening"); setNote(null);
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const c = mkCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      workRef.current = c;
      originalRef.current = copyCanvas(c);
      histRef.current = { past: [], future: [] };
      crop.current = null; cloneSrc.current = null; dabs.current = [];
      setName(stem(f.name)); setPoster(makePoster(c)); setAdj(NEUTRAL); setLook("Original"); setZoom(1); setPanel("adjust");
      setLoaded(true);
      if (k < 1) setNote({ ok: true, text: `Large image scaled to ${c.width} × ${c.height} for smooth editing.` });
    } catch { setNote({ ok: false, text: "That image could not be opened." }); }
    setBusy("");
  };

  // ---------- history ----------
  const push = (e: Entry) => {
    const h = histRef.current;
    h.past.push(e);
    if (h.past.length > 30) h.past.shift();
    h.future = [];
    bump();
  };
  const applyEntry = (e: Entry, dir: "undo" | "redo") => {
    if (e.kind === "patch") {
      workRef.current!.getContext("2d")!.putImageData(dir === "undo" ? e.before : e.after, e.x, e.y);
    } else {
      workRef.current = dir === "undo" ? e.before : e.after;
      crop.current = null;
      setPoster(makePoster(workRef.current));
    }
  };
  const undo = () => {
    const h = histRef.current, e = h.past.pop();
    if (!e) return;
    applyEntry(e, "undo"); h.future.push(e); bump(); render();
  };
  const redo = () => {
    const h = histRef.current, e = h.future.pop();
    if (!e) return;
    applyEntry(e, "redo"); h.past.push(e); bump(); render();
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target instanceof Element ? ev.target : document.body;
      if (el.closest("input, textarea, select") || !wrapRef.current?.offsetParent) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); }
      else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") { ev.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------- whole-image operations ----------
  const replaceWork = (next: HTMLCanvasElement) => {
    const before = workRef.current!;
    push({ kind: "full", before, after: next });
    workRef.current = next;
    crop.current = null;
    setPoster(makePoster(next));
    render();
  };
  const transform = (kind: "left" | "right" | "flipH" | "flipV") => {
    const w = workRef.current!;
    const turn = kind === "left" || kind === "right";
    const c = mkCanvas(turn ? w.height : w.width, turn ? w.width : w.height);
    const ctx = c.getContext("2d")!;
    if (kind === "right") { ctx.translate(c.width, 0); ctx.rotate(Math.PI / 2); }
    else if (kind === "left") { ctx.translate(0, c.height); ctx.rotate(-Math.PI / 2); }
    else if (kind === "flipH") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    else { ctx.translate(0, c.height); ctx.scale(1, -1); }
    ctx.drawImage(w, 0, 0);
    replaceWork(c);
  };
  const applyCrop = () => {
    const w = workRef.current!, r = crop.current;
    if (!r) return;
    const c = mkCanvas(Math.max(1, Math.round(r.w)), Math.max(1, Math.round(r.h)));
    c.getContext("2d")!.drawImage(w, Math.round(r.x), Math.round(r.y), c.width, c.height, 0, 0, c.width, c.height);
    replaceWork(c);
    initCrop();
  };
  const revert = () => {
    if (!originalRef.current) return;
    replaceWork(copyCanvas(originalRef.current));
    setAdj(NEUTRAL); setLook("Original");
  };

  const initCrop = useCallback(() => {
    const w = workRef.current;
    if (!w) return;
    const ratio = ASPECTS.find((a) => a.value === live.current.aspect)?.ratio ?? null;
    let cw = w.width * 0.9, ch = w.height * 0.9;
    if (ratio) { if (cw / ch > ratio) cw = ch * ratio; else ch = cw / ratio; }
    crop.current = { x: (w.width - cw) / 2, y: (w.height - ch) / 2, w: cw, h: ch };
    drawOverlay();
  }, [drawOverlay]);

  useEffect(() => { if (panel === "crop" && loaded) initCrop(); }, [panel, loaded, aspect, initCrop]);

  // ---------- brush engine ----------
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const dab = (x: number, y: number, r: number) => {
    const work = workRef.current!, wctx = work.getContext("2d")!, st = live.current, s = stroke.current!;
    const grad = (cx: number, cy: number, rr: number, alpha: number) => {
      const g = wctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, `rgba(0,0,0,${alpha})`);
      g.addColorStop(Math.min(0.99, st.hardness / 100), `rgba(0,0,0,${alpha})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      return g;
    };
    const a = st.strength / 100;
    if (st.tool === "erase") {
      wctx.save();
      wctx.globalCompositeOperation = "destination-out";
      wctx.fillStyle = grad(x, y, r, a);
      wctx.beginPath(); wctx.arc(x, y, r, 0, Math.PI * 2); wctx.fill();
      wctx.restore();
    } else {
      const d = Math.max(2, Math.ceil(r * 2));
      if (!scratch.current) scratch.current = mkCanvas(d, d);
      const t = scratch.current;
      if (t.width < d || t.height < d) { t.width = d; t.height = d; }
      const tctx = t.getContext("2d")!;
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.globalCompositeOperation = "source-over";
      tctx.clearRect(0, 0, t.width, t.height);
      const src = st.tool === "clone" ? s.base : s.blurred!;
      const sx = st.tool === "clone" ? x + s.off!.dx : x, sy = st.tool === "clone" ? y + s.off!.dy : y;
      tctx.drawImage(src, sx - r, sy - r, d, d, 0, 0, d, d);
      tctx.globalCompositeOperation = "destination-in";
      const g = tctx.createRadialGradient(r, r, 0, r, r, r);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(Math.min(0.99, st.hardness / 100), "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      tctx.fillStyle = g;
      tctx.fillRect(0, 0, d, d);
      wctx.globalAlpha = st.tool === "clone" ? Math.max(0.25, a) : a;
      wctx.drawImage(t, 0, 0, d, d, x - r, y - r, d, d);
      wctx.globalAlpha = 1;
    }
    const m = r + 3;
    s.box.x0 = Math.min(s.box.x0, x - m); s.box.y0 = Math.min(s.box.y0, y - m);
    s.box.x1 = Math.max(s.box.x1, x + m); s.box.y1 = Math.max(s.box.y1, y + m);
  };

  const clampBox = (b: Box): Box => {
    const w = workRef.current!;
    return { x0: Math.max(0, Math.floor(b.x0)), y0: Math.max(0, Math.floor(b.y0)), x1: Math.min(w.width, Math.ceil(b.x1)), y1: Math.min(w.height, Math.ceil(b.y1)) };
  };
  const commitPatch = (base: HTMLCanvasElement, raw: Box) => {
    const b = clampBox(raw);
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (w < 1 || h < 1) return;
    const before = base.getContext("2d")!.getImageData(b.x0, b.y0, w, h);
    const after = workRef.current!.getContext("2d")!.getImageData(b.x0, b.y0, w, h);
    push({ kind: "patch", x: b.x0, y: b.y0, before, after });
  };

  const finishRemove = () => {
    const s = stroke.current!, work = workRef.current!;
    const list = dabs.current;
    dabs.current = [];
    if (!list.length) return;
    let box: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const d of list) { box.x0 = Math.min(box.x0, d.x - d.r); box.y0 = Math.min(box.y0, d.y - d.r); box.x1 = Math.max(box.x1, d.x + d.r); box.y1 = Math.max(box.y1, d.y + d.r); }
    box = clampBox(box);
    const pad = 28;
    const reg = clampBox({ x0: box.x0 - pad, y0: box.y0 - pad, x1: box.x1 + pad, y1: box.y1 + pad });
    const w = reg.x1 - reg.x0, h = reg.y1 - reg.y0;
    const mc = mkCanvas(w, h), mctx = mc.getContext("2d")!;
    mctx.fillStyle = "#000";
    for (const d of list) { mctx.beginPath(); mctx.arc(d.x - reg.x0, d.y - reg.y0, d.r, 0, Math.PI * 2); mctx.fill(); }
    const md = mctx.getImageData(0, 0, w, h).data;
    let mask: Uint8Array = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = md[i * 4 + 3] > 100 ? 1 : 0;
    mask = dilate(mask, w, h, 3);
    const wctx = work.getContext("2d")!;
    const img = wctx.getImageData(reg.x0, reg.y0, w, h);
    if (!inpaint(img, mask)) { setNote({ ok: false, text: "Not enough surrounding image to fill from. Try a smaller area." }); return; }
    wctx.putImageData(img, reg.x0, reg.y0);
    commitPatch(s.base, reg);
  };

  const pos = (e: React.PointerEvent) => {
    const w = workRef.current!, r = overRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * w.width, y: ((e.clientY - r.top) / r.height) * w.height };
  };
  const radius = () => live.current.size / 2 / scale();

  const onDown = (e: React.PointerEvent) => {
    if (!workRef.current || e.button !== 0) return;
    const st = live.current, p = pos(e);
    const work = workRef.current;
    (e.target as Element).setPointerCapture(e.pointerId);

    if (st.panel === "crop" && crop.current) {
      const c = crop.current, k = scale();
      const tol = 14 / k;
      const corners: [string, number, number][] = [["tl", c.x, c.y], ["tr", c.x + c.w, c.y], ["bl", c.x, c.y + c.h], ["br", c.x + c.w, c.y + c.h]];
      const hit = corners.find(([, cx, cy]) => Math.abs(p.x - cx) < tol && Math.abs(p.y - cy) < tol);
      const inside = p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h;
      if (hit) stroke.current = { base: work, last: null, box: { x0: 0, y0: 0, x1: 0, y1: 0 }, maxR: 0, drag: { mode: hit[0], start: p, rect: { ...c } } };
      else if (inside) stroke.current = { base: work, last: null, box: { x0: 0, y0: 0, x1: 0, y1: 0 }, maxR: 0, drag: { mode: "move", start: p, rect: { ...c } } };
      return;
    }
    if (st.panel !== "retouch") return;

    if (st.tool === "magic") {
      const wctx = work.getContext("2d")!;
      const base = copyCanvas(work);
      const img = wctx.getImageData(0, 0, work.width, work.height);
      const box = eraseSimilar(img, p.x, p.y, st.tolerance, st.contiguous);
      if (box) { wctx.putImageData(img, 0, 0); commitPatch(base, box); render(); }
      else setNote({ ok: false, text: "Nothing similar to remove there. Try a higher tolerance." });
      return;
    }
    if (st.tool === "clone" && (e.altKey || !cloneSrc.current)) {
      cloneSrc.current = p;
      setNote({ ok: true, text: "Source set. Now paint where you want the copy to appear." });
      drawOverlay();
      return;
    }
    const base = copyCanvas(work);
    stroke.current = { base, last: null, box: { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, maxR: radius() };
    if (st.tool === "clone") stroke.current.off = { dx: cloneSrc.current!.x - p.x, dy: cloneSrc.current!.y - p.y };
    if (st.tool === "smooth") {
      const b = mkCanvas(work.width, work.height);
      const bctx = b.getContext("2d")!;
      bctx.filter = `blur(${Math.max(2, radius() * 0.18)}px)`;
      bctx.drawImage(work, 0, 0);
      stroke.current.blurred = b;
    }
    if (st.tool === "remove") dabs.current = [{ ...p, r: radius() }];
    else { dab(p.x, p.y, radius()); render(); }
    stroke.current.last = p;
    drawOverlay();
  };

  const onMove = (e: React.PointerEvent) => {
    if (!workRef.current) return;
    const st = live.current, p = pos(e);
    hover.current = p;
    const s = stroke.current;
    if (!s) { if (st.panel === "retouch") drawOverlay(); return; }

    if (s.drag && crop.current) {
      const w = workRef.current, d = s.drag, dx = p.x - d.start.x, dy = p.y - d.start.y;
      const ratio = ASPECTS.find((a) => a.value === st.aspect)?.ratio ?? null;
      let r = { ...d.rect };
      if (d.mode === "move") {
        r.x = Math.min(w.width - r.w, Math.max(0, r.x + dx));
        r.y = Math.min(w.height - r.h, Math.max(0, r.y + dy));
      } else {
        const left = d.mode.includes("l"), top = d.mode.includes("t");
        const fx = left ? r.x + r.w : r.x, fy = top ? r.y + r.h : r.y; // fixed corner
        let nx = Math.min(w.width, Math.max(0, p.x)), ny = Math.min(w.height, Math.max(0, p.y));
        let nw = Math.abs(nx - fx), nh = Math.abs(ny - fy);
        if (ratio) {
          if (nw / Math.max(1, nh) > ratio) nw = nh * ratio; else nh = nw / ratio;
          const maxW = left ? fx : w.width - fx, maxH = top ? fy : w.height - fy;
          if (nw > maxW) { nw = maxW; nh = nw / ratio; }
          if (nh > maxH) { nh = maxH; nw = nh * ratio; }
        }
        nw = Math.max(20, nw); nh = Math.max(20, nh);
        r = { x: left ? fx - nw : fx, y: top ? fy - nh : fy, w: nw, h: nh };
      }
      crop.current = r;
      drawOverlay();
      return;
    }

    if (st.panel === "retouch" && s.last) {
      const r = radius();
      if (st.tool === "remove") {
        dabs.current.push({ ...p, r });
      } else {
        const dist = Math.hypot(p.x - s.last.x, p.y - s.last.y);
        const step = Math.max(1, r * 0.2);
        const n = Math.max(1, Math.floor(dist / step));
        for (let i = 1; i <= n; i++) dab(s.last.x + ((p.x - s.last.x) * i) / n, s.last.y + ((p.y - s.last.y) * i) / n, r);
        render();
      }
      s.last = p;
      drawOverlay();
    } else if (st.panel === "retouch") drawOverlay();
  };

  const onUp = () => {
    const s = stroke.current;
    if (!s) return;
    stroke.current = null;
    if (s.drag) return;
    const st = live.current;
    if (st.tool === "remove") { stroke.current = s; finishRemove(); stroke.current = null; }
    else if (s.box.x1 > s.box.x0) commitPatch(s.base, s.box);
    render();
  };
  const onLeave = () => { hover.current = null; if (!stroke.current) drawOverlay(); };

  // ---------- export ----------
  const renderExport = (): HTMLCanvasElement => {
    const w = workRef.current!;
    const k = maxSide > 0 ? Math.min(1, maxSide / Math.max(w.width, w.height)) : 1;
    const c = mkCanvas(Math.round(w.width * k), Math.round(w.height * k));
    const ctx = c.getContext("2d")!;
    if (fmt === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
    grader.draw(ctx, w, 0, 0, c.width, c.height, { ...adj, blur: adj.blur * (c.width / w.width) }, c.width, c.height, 0);
    return c;
  };
  const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Export failed"))), type, q));

  const download = async () => {
    setBusy("Exporting");
    try {
      const blob = await toBlob(renderExport(), fmt, quality);
      const ext = fmt === "image/png" ? "png" : fmt === "image/webp" ? "webp" : "jpg";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${name}-edited.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setNote({ ok: true, text: `Saved ${a.download}.` });
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };

  const toStudio = async () => {
    setBusy("Sending");
    try {
      const prevFmt = fmt;
      const c = renderExport();
      const blob = await toBlob(c, prevFmt === "image/png" ? "image/png" : "image/jpeg", 0.95);
      sendToStudio([new File([blob], `${name}-edited.${prevFmt === "image/png" ? "png" : "jpg"}`, { type: blob.type })]);
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };

  const h = histRef.current;
  const toolInfo = TOOLS.find((t) => t.id === tool)!;
  const cursor = panel === "retouch" ? (tool === "magic" ? "crosshair" : "none") : panel === "crop" ? "move" : "default";

  return (
    <div className="photo">
      <nav className="rail" aria-label="Photo tools">
        {PANELS.map((p) => (
          <button key={p.id} className={"rail-item" + (panel === p.id ? " on" : "")} onClick={() => setPanel(p.id)} disabled={!loaded && p.id !== "adjust"}>
            <Icon name={p.icon} /><span>{p.label}</span>
          </button>
        ))}
      </nav>

      <section className="stage photo-stage" ref={wrapRef}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void openFile(e.dataTransfer.files[0]); }}
      >
        {!loaded && (
          <label className={"dropzone" + (drag ? " over" : "")}>
            <input type="file" accept="image/*" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ""; }} />
            <Icon name="image" size={28} />
            <strong>Drop a photo here</strong>
            <span>or browse your files. JPG, PNG and WebP work.</span>
          </label>
        )}
        <div className={"photo-canvas" + (loaded ? "" : " hidden")} style={{ cursor }}>
          <canvas ref={viewRef} className="photo-view" />
          <canvas ref={overRef} className="photo-over" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onLeave} />
        </div>
        {loaded && (
          <div className="photo-bar">
            <button className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo} disabled={!h.past.length}><Icon name="undo" /></button>
            <button className="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={redo} disabled={!h.future.length}><Icon name="redo" /></button>
            <span className="divider" />
            <Icon name="minus" size={14} />
            <input className="zoom" type="range" aria-label="Zoom" min={1} max={4} step={0.1} value={zoom} onChange={(e) => setZoom(+e.target.value)} />
            <Icon name="plus" size={14} />
            <span className="tabular">{Math.round(zoom * 100)}%</span>
          </div>
        )}
      </section>

      <aside className="inspector">
        <header>
          <h2>{PANELS.find((p) => p.id === panel)!.label}</h2>
          {loaded && (
            <label className="icon-btn" title="Open another photo" aria-label="Open another photo">
              <Icon name="upload" />
              <input type="file" accept="image/*" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </header>

        {!loaded && (
          <Section title="Photo room">
            <p className="hint">Open a photo to colour grade it, crop and rotate, and retouch: remove objects, clone, smooth skin or erase backgrounds.</p>
            <label className="btn primary"><Icon name="upload" /> Open photo
              <input type="file" accept="image/*" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </Section>
        )}

        {loaded && panel === "adjust" && (
          <>
            <GradePanel poster={poster} adj={adj} look={look} onChange={(a, l) => { setAdj(a); setLook(l); }} />
            <div className="sect"><button className="btn ghost" onClick={revert}>Revert photo to original</button></div>
          </>
        )}

        {loaded && panel === "crop" && (
          <>
            <Section title="Crop">
              <Seg value={aspect} options={ASPECTS.map((a) => ({ value: a.value, label: a.label }))} onChange={setAspect} />
              <p className="hint">Drag the box to move it, or a corner to resize.</p>
              <div className="row">
                <button className="btn primary" onClick={applyCrop}><Icon name="check" /> Apply crop</button>
                <button className="btn" onClick={initCrop}>Reset</button>
              </div>
            </Section>
            <Section title="Rotate and flip">
              <div className="row">
                <button className="btn" onClick={() => transform("left")}><Icon name="rotateLeft" /> Left</button>
                <button className="btn" onClick={() => transform("right")}><Icon name="rotate" /> Right</button>
              </div>
              <div className="row">
                <button className="btn" onClick={() => transform("flipH")}><Icon name="flip" /> Flip</button>
                <button className="btn" onClick={() => transform("flipV")}><Icon name="flipV" /> Flip</button>
              </div>
            </Section>
          </>
        )}

        {loaded && panel === "retouch" && (
          <>
            <Section title="Tool">
              <div className="tools">
                {TOOLS.map((t) => (
                  <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                    <Icon name={t.icon} /><span>{t.label}</span>
                  </button>
                ))}
              </div>
              <p className="hint">{toolInfo.help}</p>
              {tool === "clone" && <button className="btn ghost" onClick={() => { cloneSrc.current = null; drawOverlay(); }}>Reset clone source</button>}
            </Section>
            <Section title="Brush">
              {tool !== "magic" ? (
                <>
                  <Slider label="Size" min={6} max={240} unit=" px" value={size} onChange={setSize} />
                  {tool !== "remove" && <Slider label="Hardness" min={0} max={100} value={hardness} onChange={setHardness} />}
                  {tool !== "remove" && <Slider label="Strength" min={10} max={100} value={strength} onChange={setStrength} />}
                </>
              ) : (
                <>
                  <Slider label="Tolerance" min={0} max={100} value={tolerance} onChange={setTolerance} />
                  <label className="check"><input type="checkbox" checked={contiguous} onChange={(e) => setContiguous(e.target.checked)} /> Only connected areas</label>
                </>
              )}
            </Section>
            <Section title="History">
              <div className="row">
                <button className="btn" onClick={undo} disabled={!h.past.length}><Icon name="undo" /> Undo</button>
                <button className="btn" onClick={redo} disabled={!h.future.length}><Icon name="redo" /> Redo</button>
              </div>
            </Section>
          </>
        )}

        {loaded && panel === "export" && (
          <>
            <Section title="Format">
              <Seg value={fmt} options={[{ value: "image/jpeg", label: "JPG" }, { value: "image/png", label: "PNG" }, { value: "image/webp", label: "WebP" }]} onChange={setFmt} />
              {fmt !== "image/png" && <Slider label="Quality" min={0.4} max={1} step={0.02} value={quality} onChange={setQuality} />}
              <label className="num"><span>Longest side (px, 0 keeps original)</span>
                <input className="field" type="number" min={0} step={100} value={maxSide} onChange={(e) => setMaxSide(Math.max(0, +e.target.value))} />
              </label>
              <p className="hint">Use PNG to keep transparent areas from the eraser.</p>
            </Section>
            <Section title="Save">
              <button className="btn primary" disabled={!!busy} onClick={download}><Icon name="download" /> Download</button>
              <button className="btn" disabled={!!busy} onClick={toStudio}><Icon name="arrowRight" /> Add to video Studio</button>
            </Section>
          </>
        )}

        {busy && <div className="note"><span className="spinner" /> {busy}…</div>}
        {note && <div className={"note " + (note.ok ? "ok" : "bad")} role="status" onClick={() => setNote(null)}>{note.text}</div>}
      </aside>
    </div>
  );
}
