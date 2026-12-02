import { grader } from "../grade";
import { NEUTRAL } from "./presets";
import { FONTS } from "./templates";
import {
  ASPECTS, Chroma, Clip, ImageOverlay, MusicTrack, NO_TRANSITION, Overlay, Pip, Placed, Project, ShapeOverlay, TextOverlay, clipDur, layout, totalDuration, uid,
} from "./types";

export interface Bounds { cx: number; cy: number; w: number; h: number; rot: number } // canvas pixels

interface Fx { alpha?: number; tx?: number; ty?: number; scale?: number; clip?: [number, number, number, number] }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeOutBack = (p: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };

/**
 * Plays and renders the project. The same render path drives the on-screen
 * preview and the exporter, so what you see is what you get.
 */
export class Engine {
  project: Project = { clips: [], pips: [], overlays: [], music: [], aspect: "16:9" };
  t = 0;
  playing = false;
  factor = 1; // output scale relative to 1080 on the short side
  onTime: (t: number) => void = () => {};
  onPlay: (p: boolean) => void = () => {};

  private ctx: CanvasRenderingContext2D;
  private layer = document.createElement("canvas");
  private lctx: CanvasRenderingContext2D;
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, HTMLImageElement>();
  private audios = new Map<string, HTMLAudioElement>();
  private ac: AudioContext | null = null;
  private monitor: GainNode | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private last = 0;
  private raf = 0;
  private onEnd: (() => void) | null = null;
  aborted = false;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.lctx = this.layer.getContext("2d")!;
  }

  // ---------- audio graph ----------
  private audio() {
    if (!this.ac) {
      this.ac = new AudioContext();
      this.monitor = this.ac.createGain();
      this.monitor.connect(this.ac.destination);
      this.dest = this.ac.createMediaStreamDestination();
    }
    return this.ac;
  }

  private wire(el: HTMLMediaElement) {
    const ac = this.audio();
    const src = ac.createMediaElementSource(el);
    src.connect(this.monitor!);
    src.connect(this.dest!);
  }

  // ---------- media ----------
  private poster(src: CanvasImageSource, w: number, h: number) {
    const pc = document.createElement("canvas");
    pc.width = 320; pc.height = 180;
    const s = Math.max(320 / w, 180 / h);
    pc.getContext("2d")!.drawImage(src, (320 - w * s) / 2, (180 - h * s) / 2, w * s, h * s);
    return pc.toDataURL("image/jpeg", 0.75);
  }

  private baseClip() {
    return {
      speed: 1, flip: false, fit: "fill" as const, adj: { ...NEUTRAL }, look: "Original", fadeIn: 0, fadeOut: 0,
      scale: 100, posX: 0, posY: 0, rotate: 0, transition: { ...NO_TRANSITION },
    };
  }

  private makeVideo(url: string) {
    const v = document.createElement("video");
    v.preload = "auto";
    v.playsInline = true;
    v.src = url;
    v.onseeked = () => { if (!this.playing) this.draw(this.t); };
    v.onloadeddata = () => { if (!this.playing) this.draw(this.t); };
    this.wire(v);
    return v;
  }

  private videoFor(c: Clip) {
    let v = this.videos.get(c.id);
    if (!v) {
      v = this.makeVideo(c.url);
      v.currentTime = c.in;
      this.videos.set(c.id, v);
    }
    return v;
  }

  private imageFor(url: string) {
    let im = this.images.get(url);
    if (!im) {
      im = new Image();
      im.onload = () => { if (!this.playing) this.draw(this.t); };
      im.src = url;
      this.images.set(url, im);
    }
    return im;
  }

  /** Create playback elements for every clip and drop the ones no longer used. */
  prepare() {
    const all: Clip[] = [...this.project.clips, ...this.project.pips];
    const ids = new Set(all.map((c) => c.id));
    for (const c of all) {
      if (c.kind === "video") this.videoFor(c);
      else if (c.kind === "image") this.imageFor(c.url);
    }
    for (const o of this.project.overlays) if (o.kind === "image") this.imageFor(o.url);
    this.videos.forEach((v, id) => {
      if (!ids.has(id)) { v.pause(); v.removeAttribute("src"); v.load(); this.videos.delete(id); }
    });
  }

  /** Reads a video's metadata and a poster frame. Playback elements are created later, per timeline clip. */
  async loadVideo(file: File): Promise<Clip> {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    await new Promise<void>((res, rej) => {
      v.onloadedmetadata = () => res();
      v.onerror = () => rej(new Error(`Can't read ${file.name}`));
    });
    const dur = v.duration;
    v.currentTime = Math.min(0.5, dur / 3);
    await new Promise<void>((res) => { v.onseeked = () => res(); });
    const poster = this.poster(v, v.videoWidth, v.videoHeight);
    v.removeAttribute("src");
    v.load();
    return {
      ...this.baseClip(), id: uid(), kind: "video", name: file.name.replace(/.[^.]+$/, ""), url, poster,
      srcDuration: dur, in: 0, out: dur, volume: 1, motion: "none",
    };
  }

  async loadImage(file: File, seconds = 4): Promise<Clip> {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error(`Can't read ${file.name}`); }
    this.images.set(url, img);
    return {
      ...this.baseClip(), id: uid(), kind: "image", name: file.name.replace(/\.[^.]+$/, ""), url,
      poster: this.poster(img, img.naturalWidth, img.naturalHeight),
      srcDuration: 3600, in: 0, out: seconds, volume: 0, motion: "zoom-in",
    };
  }

  loadColor(name: string, colors: [string, string], angle: number, seconds = 3): Clip {
    const c = document.createElement("canvas");
    c.width = 320; c.height = 180;
    this.fillGradient(c.getContext("2d")!, 320, 180, colors, angle);
    return {
      ...this.baseClip(), id: uid(), kind: "color", name, url: "", poster: c.toDataURL("image/jpeg", 0.8),
      srcDuration: 3600, in: 0, out: seconds, volume: 0, motion: "none", colors, angle,
    };
  }

  async loadOverlayImage(file: File, start: number): Promise<ImageOverlay> {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error(`Can't read ${file.name}`); }
    this.images.set(url, img);
    return {
      id: uid(), kind: "image", name: file.name.replace(/\.[^.]+$/, ""), url, ar: img.naturalWidth / img.naturalHeight,
      start, dur: 4, x: 50, y: 50, rot: 0, opacity: 1, anim: "pop", w: 30,
    };
  }

  async loadMusic(file: File, offset = 0): Promise<MusicTrack> {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "auto";
    a.src = url;
    await new Promise<void>((res, rej) => {
      a.onloadedmetadata = () => res();
      a.onerror = () => rej(new Error(`Can't read ${file.name}`));
    });
    this.wire(a);
    let peaks: number[] = [];
    try {
      const dec = await this.audio().decodeAudioData(await file.arrayBuffer());
      const ch = dec.getChannelData(0), N = 240, step = Math.max(1, Math.floor(ch.length / N));
      for (let i = 0; i < N; i++) {
        let m = 0;
        for (let j = i * step; j < Math.min(ch.length, (i + 1) * step); j += Math.max(1, Math.floor(step / 40))) m = Math.max(m, Math.abs(ch[j]));
        peaks.push(+m.toFixed(3));
      }
    } catch { peaks = []; }
    const id = uid();
    this.audios.set(id, a);
    const dur = isFinite(a.duration) ? a.duration : 0;
    return { id, name: file.name.replace(/\.[^.]+$/, ""), url, srcDuration: dur, offset, volume: 0.8, fadeIn: 0, fadeOut: 0, peaks };
  }

  get total() { return totalDuration(this.project.clips); }

  // ---------- transport ----------
  async play() {
    if (this.playing || this.total <= 0) return;
    await this.audio().resume();
    if (this.t >= this.total - 0.05) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    this.onPlay(true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.videos.forEach((v) => v.pause());
    this.audios.forEach((a) => a.pause());
    this.onPlay(false);
  }

  seek(t: number) {
    this.t = Math.max(0, Math.min(t, this.total));
    this.sync(false);
    this.draw(this.t);
    this.onTime(this.t);
  }

  private tick = (now: number) => {
    if (!this.playing) return;
    this.t += (now - this.last) / 1000;
    this.last = now;
    if (this.t >= this.total) {
      this.t = this.total;
      this.draw(this.t);
      this.onTime(this.t);
      this.pause();
      this.onEnd?.();
      return;
    }
    this.sync(true);
    this.draw(this.t);
    this.onTime(this.t);
    this.raf = requestAnimationFrame(this.tick);
  };

  private placedPips(): Placed[] {
    return this.project.pips.map((p: Pip) => ({ clip: p, start: p.start, end: p.start + clipDur(p), overlap: 0 }));
  }

  private active(t: number): { cur?: Placed; prev?: Placed; placed: Placed[] } {
    const placed = layout(this.project.clips);
    const act = placed.filter((p) => t >= p.start && t < p.end);
    if (!act.length) return { cur: placed[placed.length - 1], placed };
    const cur = act[act.length - 1];
    return { cur, prev: act.length > 1 && cur.overlap > 0 ? act[act.length - 2] : undefined, placed };
  }

  private sync(playing: boolean) {
    const t = this.t;
    const { cur, prev, placed } = this.active(t);
    const want = new Set<HTMLVideoElement>();
    const pips = this.placedPips().filter((q) => t >= q.start && t < q.end);
    for (const p of [prev, cur, ...pips]) {
      if (!p || p.clip.kind !== "video") continue;
      const v = this.videoFor(p.clip);
      want.add(v);
      const src = p.clip.in + (t - p.start) * p.clip.speed;
      v.playbackRate = clamp(p.clip.speed, 0.0625, 16);
      let vol = p.clip.volume;
      if (prev && cur && cur.overlap > 0 && (p === cur || p === prev)) { const pr = clamp01((t - cur.start) / cur.overlap); vol *= p === cur ? pr : 1 - pr; }
      v.volume = clamp01(vol);
      if (playing) {
        if (Math.abs(v.currentTime - src) > 0.3) v.currentTime = src;
        if (v.paused) void v.play();
      } else {
        v.pause();
        if (Math.abs(v.currentTime - src) > 0.02) v.currentTime = src;
      }
    }
    this.videos.forEach((v) => { if (!want.has(v) && !v.paused) v.pause(); });
    if (playing) {
      for (const p of placed) {
        if (p === cur || p === prev || p.clip.kind !== "video") continue;
        const ahead = p.start - t;
        if (ahead > 0 && ahead < 0.8) {
          const v = this.videoFor(p.clip);
          if (v.paused && Math.abs(v.currentTime - p.clip.in) > 0.05) v.currentTime = p.clip.in;
        }
      }
    }
    if (playing) {
      for (const q of this.placedPips()) {
        if (q.clip.kind !== "video") continue;
        const ahead = q.start - t;
        if (ahead > 0 && ahead < 0.8) {
          const v = this.videoFor(q.clip);
          if (v.paused && Math.abs(v.currentTime - q.clip.in) > 0.05) v.currentTime = q.clip.in;
        }
      }
    }
    for (const m of this.project.music) {
      const a = this.audios.get(m.id);
      if (!a) continue;
      const local = t - m.offset;
      const env = Math.min(m.fadeIn > 0 ? local / m.fadeIn : 1, m.fadeOut > 0 ? (m.srcDuration - local) / m.fadeOut : 1);
      a.volume = clamp01(m.volume * clamp01(env));
      if (local >= 0 && local < m.srcDuration) {
        if (playing) {
          if (Math.abs(a.currentTime - local) > 0.3) a.currentTime = local;
          if (a.paused) void a.play();
        } else a.pause();
      } else if (!a.paused) a.pause();
    }
  }

  // ---------- rendering ----------
  resize() {
    const [bw, bh] = ASPECTS[this.project.aspect];
    const w = Math.round(bw * this.factor / 2) * 2, h = Math.round(bh * this.factor / 2) * 2;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    if (this.layer.width !== w || this.layer.height !== h) { this.layer.width = w; this.layer.height = h; }
  }

  private fillGradient(ctx: CanvasRenderingContext2D, W: number, H: number, colors: [string, string], angle: number) {
    const a = ((angle - 90) * Math.PI) / 180;
    const r = Math.hypot(W, H) / 2;
    const g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
    g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /** Renders one clip, graded and with its motion applied, onto the layer canvas. */
  private renderLayer(p: Placed, t: number): boolean {
    const c = p.clip, W = this.layer.width, H = this.layer.height, ctx = this.lctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (c.kind === "color") { this.fillGradient(ctx, W, H, c.colors ?? ["#000", "#000"], c.angle ?? 0); return true; }
    let el: CanvasImageSource, sw: number, sh: number;
    if (c.kind === "image") {
      const im = this.imageFor(c.url);
      if (!im.naturalWidth) return false;
      el = im; sw = im.naturalWidth; sh = im.naturalHeight;
    } else {
      const v = this.videoFor(c);
      if (!v.videoWidth || v.readyState < 2) return false;
      el = v; sw = v.videoWidth; sh = v.videoHeight;
    }
    if (c.chroma) { el = this.key(el, sw, sh, c.chroma); sw = this.keyCanvas.width; sh = this.keyCanvas.height; }
    const span = Math.max(0.001, p.end - p.start);
    const prog = clamp01((t - p.start) / span);
    let k = c.fit === "fill" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    let panX = 0;
    if (c.motion === "zoom-in") k *= 1 + 0.15 * prog;
    else if (c.motion === "zoom-out") k *= 1.15 - 0.15 * prog;
    else if (c.motion === "pan-left") { k *= 1.12; panX = (0.5 - prog) * W * 0.1; }
    else if (c.motion === "pan-right") { k *= 1.12; panX = (prog - 0.5) * W * 0.1; }
    const dw = sw * k, dh = sh * k;
    const adj = { ...c.adj, blur: c.adj.blur * (Math.min(W, H) / 1080) };
    grader.draw(ctx, el, (W - dw) / 2 + panX, (H - dh) / 2, dw, dh, adj, W, H, Math.floor(t * 24));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return true;
  }

  private keyCanvas = document.createElement("canvas");

  /** Makes pixels near the key colour transparent, and tames colour spill on the edges. */
  private key(src: CanvasImageSource, sw: number, sh: number, ch: Chroma): HTMLCanvasElement {
    const k = Math.min(1, 1280 / sw);
    const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const cv = this.keyCanvas;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const cx = cv.getContext("2d", { willReadFrequently: true })!;
    cx.clearRect(0, 0, w, h);
    cx.drawImage(src, 0, 0, w, h);
    const img = cx.getImageData(0, 0, w, h), d = img.data;
    const hex = ch.color.replace("#", "");
    const kr = parseInt(hex.slice(0, 2), 16), kg = parseInt(hex.slice(2, 4), 16), kb = parseInt(hex.slice(4, 6), 16);
    const lo = (ch.tol / 100) * 441, hi = lo + (ch.soft / 100) * 441 + 1;
    const dom = kg >= kr && kg >= kb ? 1 : kb >= kr && kb >= kg ? 2 : 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const dist = Math.hypot(r - kr, g - kg, b - kb);
      let a = dist <= lo ? 0 : dist >= hi ? 1 : (dist - lo) / (hi - lo);
      a = a * a * (3 - 2 * a);
      d[i + 3] = d[i + 3] * a;
      if (a > 0) {
        const c = dom === 0 ? r : dom === 1 ? g : b;
        const others = dom === 0 ? Math.max(g, b) : dom === 1 ? Math.max(r, b) : Math.max(r, g);
        if (c > others) d[i + dom] = others + (c - others) * 0.25;
      }
    }
    cx.putImageData(img, 0, 0);
    return cv;
  }

  /** On-canvas rectangle of a layer clip, in canvas pixels. */
  pipBounds(c: Clip): Bounds {
    const W = this.canvas.width, H = this.canvas.height;
    let sw = W, sh = H;
    if (c.kind === "image") { const im = this.images.get(c.url); if (im?.naturalWidth) { sw = im.naturalWidth; sh = im.naturalHeight; } }
    else if (c.kind === "video") { const v = this.videos.get(c.id); if (v?.videoWidth) { sw = v.videoWidth; sh = v.videoHeight; } }
    const k = c.fit === "fill" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    const s = c.scale / 100;
    return { cx: W / 2 + (c.posX / 100) * W, cy: H / 2 + (c.posY / 100) * H, w: Math.min(W, sw * k) * s, h: Math.min(H, sh * k) * s, rot: c.rotate };
  }

  /** The topmost layer clip under a canvas-pixel point. */
  hitPip(x: number, y: number, t = this.t): Pip | null {
    const list = this.project.pips;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (t < p.start || t >= p.start + clipDur(p)) continue;
      const b = this.pipBounds(p), r = (-b.rot * Math.PI) / 180;
      const dx = x - b.cx, dy = y - b.cy;
      const lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r);
      if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return p;
    }
    return null;
  }

  private blit(p: Placed, t: number, fx: Fx = {}) {
    if (!this.renderLayer(p, t)) return;
    const c = p.clip, { ctx } = this, W = this.canvas.width, H = this.canvas.height;
    const span = Math.max(0.001, p.end - p.start);
    const local = clamp(t - p.start, 0, span);
    const fade = clamp01(Math.min(c.fadeIn > 0 ? local / c.fadeIn : 1, c.fadeOut > 0 ? (span - local) / c.fadeOut : 1));
    ctx.save();
    if (fx.clip) { ctx.beginPath(); ctx.rect(...fx.clip); ctx.clip(); }
    ctx.globalAlpha = (fx.alpha ?? 1) * fade;
    ctx.translate(W / 2 + (c.posX / 100) * W + (fx.tx ?? 0), H / 2 + (c.posY / 100) * H + (fx.ty ?? 0));
    ctx.rotate((c.rotate * Math.PI) / 180);
    const s = (c.scale / 100) * (fx.scale ?? 1);
    ctx.scale(c.flip ? -s : s, s);
    ctx.drawImage(this.layer, -W / 2, -H / 2);
    ctx.restore();
  }

  private drawTransition(prev: Placed, cur: Placed, p: number, t: number) {
    const { ctx } = this, W = this.canvas.width, H = this.canvas.height;
    const wash = (color: string, a: number) => { ctx.save(); ctx.globalAlpha = clamp01(a); ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore(); };
    switch (cur.clip.transition.type) {
      case "fade": this.blit(prev, t); this.blit(cur, t, { alpha: p }); break;
      case "dip-black": case "dip-white": {
        const col = cur.clip.transition.type === "dip-black" ? "#000" : "#fff";
        if (p < 0.5) { this.blit(prev, t); wash(col, p * 2); } else { this.blit(cur, t); wash(col, (1 - p) * 2); }
        break;
      }
      case "slide-left": this.blit(prev, t, { tx: -p * W }); this.blit(cur, t, { tx: (1 - p) * W }); break;
      case "slide-right": this.blit(prev, t, { tx: p * W }); this.blit(cur, t, { tx: -(1 - p) * W }); break;
      case "wipe-left": this.blit(prev, t); this.blit(cur, t, { clip: [0, 0, W * p, H] }); break;
      case "wipe-up": this.blit(prev, t); this.blit(cur, t, { clip: [0, H * (1 - p), W, H * p] }); break;
      case "zoom": this.blit(prev, t); this.blit(cur, t, { alpha: p, scale: 1.4 - 0.4 * p }); break;
      default: this.blit(cur, t);
    }
  }

  draw(t: number) {
    this.resize();
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const { cur, prev } = this.active(t);
    if (cur) {
      if (prev && cur.overlap > 0) this.drawTransition(prev, cur, clamp01((t - cur.start) / cur.overlap), t);
      else this.blit(cur, t);
    }
    for (const q of this.placedPips()) if (t >= q.start && t < q.end) this.blit(q, t);
    for (const o of this.project.overlays) this.drawOverlay(o, t, W, H);
    ctx.restore();
  }

  // ---------- overlays ----------
  private fontCss(o: TextOverlay, px: number) {
    const f = FONTS[o.font];
    const spec = `${f.weight} ${px}px "${f.family}", sans-serif`;
    if (typeof document !== "undefined" && document.fonts && !document.fonts.check(`${f.weight} 32px "${f.family}"`)) {
      void document.fonts.load(`${f.weight} 32px "${f.family}"`).then(() => { if (!this.playing) this.draw(this.t); });
    }
    return spec;
  }

  boundsOf(o: Overlay): Bounds {
    const W = this.canvas.width, H = this.canvas.height;
    const cx = (o.x / 100) * W, cy = (o.y / 100) * H;
    if (o.kind === "text") {
      const px = (o.size / 100) * H, ctx = this.ctx;
      ctx.save();
      ctx.font = this.fontCss(o, px);
      const lines = o.text.split("\n");
      const w = Math.max(px, ...lines.map((l) => ctx.measureText(l).width));
      ctx.restore();
      return { cx, cy, w: w + px * 0.8, h: lines.length * px * 1.2 + px * 0.4, rot: o.rot };
    }
    if (o.kind === "shape") {
      const w = (o.w / 100) * W, h = o.shape === "line" || o.shape === "arrow" ? Math.max(o.strokeW * (H / 1080) * 2, 24) : (o.h / 100) * H;
      return { cx, cy, w, h, rot: o.rot };
    }
    const w = (o.w / 100) * W;
    return { cx, cy, w, h: w / (o.ar || 1), rot: o.rot };
  }

  /** The topmost visible overlay under a canvas-pixel point. */
  hitTest(x: number, y: number, t = this.t): Overlay | null {
    const list = this.project.overlays;
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      if (t < o.start || t >= o.start + o.dur) continue;
      const b = this.boundsOf(o), r = (-b.rot * Math.PI) / 180;
      const dx = x - b.cx, dy = y - b.cy;
      const lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r);
      if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return o;
    }
    return null;
  }

  private drawOverlay(o: Overlay, t: number, W: number, H: number) {
    if (t < o.start || t >= o.start + o.dur) return;
    const { ctx } = this;
    const l = t - o.start;
    const inP = clamp01(l / 0.45);
    let alpha = o.opacity * clamp01((o.start + o.dur - t) / 0.25);
    let sc = 1, dx = 0, dy = 0, chars = Infinity;
    switch (o.anim) {
      case "fade": alpha *= clamp01(l / 0.4); break;
      case "pop": sc = 0.5 + 0.5 * easeOutBack(inP); alpha *= clamp01(l / 0.2); break;
      case "slide-up": dy = (1 - easeOut(inP)) * H * 0.08; alpha *= inP; break;
      case "slide-left": dx = -(1 - easeOut(inP)) * W * 0.12; alpha *= inP; break;
      case "typewriter": if (o.kind === "text") chars = Math.floor(o.text.length * clamp01(l / Math.max(0.3, Math.min(o.dur * 0.7, o.text.length * 0.07)))); break;
    }
    ctx.save();
    ctx.translate((o.x / 100) * W + dx, (o.y / 100) * H + dy);
    ctx.rotate((o.rot * Math.PI) / 180);
    ctx.scale(sc, sc);
    ctx.globalAlpha = clamp01(alpha);
    if (o.kind === "text") this.drawText(o, H, chars);
    else if (o.kind === "shape") this.drawShape(o, W, H);
    else {
      const im = this.imageFor(o.url);
      if (im.naturalWidth) { const w = (o.w / 100) * W; ctx.drawImage(im, -w / 2, -w / (o.ar || 1) / 2, w, w / (o.ar || 1)); }
    }
    ctx.restore();
  }

  private drawText(o: TextOverlay, H: number, chars: number) {
    const { ctx } = this;
    const px = (o.size / 100) * H;
    ctx.font = this.fontCss(o, px);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const full = o.text.split("\n");
    const shown = isFinite(chars) ? o.text.slice(0, chars).split("\n") : full;
    const lh = px * 1.2;
    const y0 = -((full.length - 1) * lh) / 2;
    if (o.style === "box") {
      const w = Math.max(...full.map((s) => ctx.measureText(s).width)) + px * 0.8;
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(-w / 2, y0 - lh / 2 - px * 0.2, w, full.length * lh + px * 0.4);
    }
    shown.forEach((line, i) => {
      const y = y0 + i * lh;
      ctx.save();
      if (o.style === "outline") {
        ctx.strokeStyle = "#000"; ctx.lineWidth = px * 0.16; ctx.strokeText(line, 0, y);
      } else if (o.style === "plain") {
        ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = px * 0.12;
      } else if (o.style === "glow") {
        ctx.shadowColor = o.color; ctx.shadowBlur = px * 0.55;
        ctx.fillStyle = o.color; ctx.fillText(line, 0, y);
      }
      ctx.fillStyle = o.color;
      ctx.fillText(line, 0, y);
      ctx.restore();
    });
  }

  private drawShape(o: ShapeOverlay, W: number, H: number) {
    const { ctx } = this;
    const w = (o.w / 100) * W, h = (o.h / 100) * H;
    const sw = o.strokeW * (H / 1080);
    ctx.fillStyle = o.fill;
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = sw;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    switch (o.shape) {
      case "rect": ctx.rect(-w / 2, -h / 2, w, h); break;
      case "rounded": ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.18); break;
      case "circle": ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); break;
      case "triangle": ctx.moveTo(0, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath(); break;
      case "star":
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
          const x = Math.cos(a) * r * (w / 2), y = Math.sin(a) * r * (h / 2);
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.closePath();
        break;
      case "line": ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); break;
      case "arrow": {
        const hd = Math.max(sw * 3, w * 0.12);
        ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0);
        ctx.moveTo(w / 2 - hd, -hd * 0.7); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - hd, hd * 0.7);
        break;
      }
    }
    if (o.shape !== "line" && o.shape !== "arrow" && o.fill !== "transparent") ctx.fill();
    if (sw > 0 || o.shape === "line" || o.shape === "arrow") { ctx.lineWidth = Math.max(sw, o.shape === "line" || o.shape === "arrow" ? 2 : 0); ctx.stroke(); }
  }

  // ---------- export ----------
  static mimeFor(format: "mp4" | "webm"): { mime: string; ext: string } {
    const mp4 = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4"];
    const webm = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const pick = (l: string[]) => l.find((m) => MediaRecorder.isTypeSupported(m));
    const m = format === "mp4" ? pick(mp4) : undefined;
    if (m) return { mime: m, ext: "mp4" };
    return { mime: pick(webm) ?? "video/webm", ext: "webm" };
  }

  /** Plays the project from the start in real time while recording the canvas + mixed audio. */
  async render(format: "mp4" | "webm", opts: { short?: number; fps?: number } = {}): Promise<{ blob: Blob; ext: string } | null> {
    if (this.total <= 0) return null;
    this.pause();
    const ac = this.audio();
    await ac.resume();
    this.aborted = false;
    const fps = opts.fps ?? 30;
    this.factor = (opts.short ?? 1080) / 1080;
    this.resize();
    const { mime, ext } = Engine.mimeFor(format);
    const stream = this.canvas.captureStream(fps);
    this.dest!.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const rec = new MediaRecorder(stream, {
      mimeType: mime, videoBitsPerSecond: Math.round(10_000_000 * this.factor * this.factor * (fps / 30)), audioBitsPerSecond: 192_000,
    });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });

    this.monitor!.gain.value = 0; // render silently
    this.seek(0);
    await new Promise((r) => setTimeout(r, 400)); // let the first frame land
    const finished = new Promise<void>((res) => { this.onEnd = res; });
    rec.start(500);
    this.t = 0;
    await this.play();
    await finished;
    this.onEnd = null;
    rec.stop();
    await stopped;
    this.monitor!.gain.value = 1;
    this.factor = 1;
    this.resize();
    return this.aborted ? null : { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext };
  }

  abort() {
    this.aborted = true;
    this.pause();
    this.onEnd?.();
  }

  dispose() {
    this.pause();
    this.videos.forEach((v) => { v.removeAttribute("src"); });
    this.images.forEach((_, url) => URL.revokeObjectURL(url));
    this.audios.forEach((a) => { a.removeAttribute("src"); });
    void this.ac?.close();
  }
}
