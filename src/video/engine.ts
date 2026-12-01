import { NEUTRAL, cssFilter } from "./presets";
import { ASPECTS, Clip, MusicTrack, Placed, Project, TextItem, layout, totalDuration, uid } from "./types";

/**
 * Plays and renders the project. The same render path drives the on-screen
 * preview and the exporter, so what you see is what you get.
 */
export class Engine {
  project: Project = { clips: [], texts: [], music: [], aspect: "16:9" };
  t = 0;
  playing = false;
  onTime: (t: number) => void = () => {};
  onPlay: (p: boolean) => void = () => {};

  private ctx: CanvasRenderingContext2D;
  private videos = new Map<string, HTMLVideoElement>();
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

  // ---------- media loading ----------
  async loadVideo(file: File): Promise<Clip> {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "auto";
    v.playsInline = true;
    v.src = url;
    await new Promise<void>((res, rej) => {
      v.onloadedmetadata = () => res();
      v.onerror = () => rej(new Error(`Can't read ${file.name}`));
    });
    const dur = v.duration;
    // poster frame for thumbnails
    v.currentTime = Math.min(0.5, dur / 3);
    await new Promise<void>((res) => { v.onseeked = () => res(); });
    const pc = document.createElement("canvas");
    pc.width = 320; pc.height = 180;
    const pctx = pc.getContext("2d")!;
    const s = Math.max(320 / v.videoWidth, 180 / v.videoHeight);
    pctx.drawImage(v, (320 - v.videoWidth * s) / 2, (180 - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
    const poster = pc.toDataURL("image/jpeg", 0.75);
    v.currentTime = 0;
    v.onseeked = () => { if (!this.playing) this.draw(this.t); };
    this.wire(v);
    this.videos.set(url, v);
    return {
      id: uid(), name: file.name.replace(/\.[^.]+$/, ""), url, poster, srcDuration: dur,
      in: 0, out: dur, speed: 1, volume: 1, flip: false, fit: "fill", adj: { ...NEUTRAL }, look: "Original",
    };
  }

  async loadMusic(file: File): Promise<MusicTrack> {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "auto";
    a.src = url;
    await new Promise<void>((res, rej) => {
      a.onloadedmetadata = () => res();
      a.onerror = () => rej(new Error(`Can't read ${file.name}`));
    });
    this.wire(a);
    const id = uid();
    this.audios.set(id, a);
    return { id, name: file.name.replace(/\.[^.]+$/, ""), url, srcDuration: a.duration, offset: 0, volume: 0.8 };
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

  private active(t: number): { cur?: Placed; next?: Placed } {
    const placed = layout(this.project.clips);
    const i = placed.findIndex((p) => t >= p.start && t < p.end);
    return i < 0 ? { cur: placed[placed.length - 1] } : { cur: placed[i], next: placed[i + 1] };
  }

  private sync(playing: boolean) {
    const t = this.t;
    const { cur, next } = this.active(t);
    const curVid = cur ? this.videos.get(cur.clip.url) : undefined;
    this.videos.forEach((v) => { if (v !== curVid && !v.paused) v.pause(); });
    if (cur && curVid) {
      const src = cur.clip.in + (t - cur.start) * cur.clip.speed;
      curVid.playbackRate = Math.min(16, Math.max(0.0625, cur.clip.speed));
      curVid.volume = Math.min(1, Math.max(0, cur.clip.volume));
      if (playing) {
        if (Math.abs(curVid.currentTime - src) > 0.3) curVid.currentTime = src;
        if (curVid.paused) void curVid.play();
      } else {
        curVid.pause();
        if (Math.abs(curVid.currentTime - src) > 0.02) curVid.currentTime = src;
      }
    }
    // warm up the next clip so the cut is clean
    if (playing && next && cur && cur.end - t < 0.6) {
      const nv = this.videos.get(next.clip.url);
      if (nv && nv !== curVid && Math.abs(nv.currentTime - next.clip.in) > 0.05) nv.currentTime = next.clip.in;
    }
    for (const m of this.project.music) {
      const a = this.audios.get(m.id);
      if (!a) continue;
      a.volume = Math.min(1, Math.max(0, m.volume));
      const local = t - m.offset;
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
    const [w, h] = ASPECTS[this.project.aspect];
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  draw(t: number) {
    this.resize();
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const { cur } = this.active(t);
    const v = cur ? this.videos.get(cur.clip.url) : undefined;
    if (cur && v && v.videoWidth) {
      const c = cur.clip;
      const k = c.fit === "fill" ? Math.max(W / v.videoWidth, H / v.videoHeight) : Math.min(W / v.videoWidth, H / v.videoHeight);
      const dw = v.videoWidth * k, dh = v.videoHeight * k;
      const dx = (W - dw) / 2, dy = (H - dh) / 2;
      if (c.flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      const a = c.adj;
      ctx.filter = cssFilter(a);
      ctx.drawImage(v, dx, dy, dw, dh);
      ctx.filter = "none";
      if (a.glow) {
        ctx.globalAlpha = a.glow / 200;
        ctx.globalCompositeOperation = "screen";
        ctx.filter = "blur(14px) brightness(1.1)";
        ctx.drawImage(v, dx, dy, dw, dh);
        ctx.filter = "none";
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
      if (a.tintAmount) {
        ctx.globalAlpha = a.tintAmount / 100;
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = a.tint;
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
      if (a.vignette) {
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, `rgba(0,0,0,${a.vignette / 100})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    for (const tx of this.project.texts) this.drawText(tx, t, W, H);
    ctx.restore();
  }

  private drawText(tx: TextItem, t: number, W: number, H: number) {
    if (t < tx.start || t >= tx.start + tx.dur || !tx.text.trim()) return;
    const { ctx } = this;
    const px = (tx.size / 100) * H;
    const fade = Math.min(1, (t - tx.start) / 0.25, (tx.start + tx.dur - t) / 0.25);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.font = `700 ${px}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const lines = tx.text.split("\n");
    const lh = px * 1.2;
    const y0 = (tx.y / 100) * H - ((lines.length - 1) * lh) / 2;
    if (tx.style === "box") {
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + px * 0.8;
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(W / 2 - w / 2, y0 - lh / 2 - px * 0.2, w, lines.length * lh + px * 0.4);
    }
    lines.forEach((l, i) => {
      const y = y0 + i * lh;
      if (tx.style === "outline") {
        ctx.strokeStyle = "#000";
        ctx.lineWidth = px * 0.16;
        ctx.strokeText(l, W / 2, y);
      } else if (tx.style === "plain") {
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = px * 0.12;
      }
      ctx.fillStyle = tx.color;
      ctx.fillText(l, W / 2, y);
    });
    ctx.restore();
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
  async render(format: "mp4" | "webm"): Promise<{ blob: Blob; ext: string } | null> {
    if (this.total <= 0) return null;
    this.pause();
    const ac = this.audio();
    await ac.resume();
    this.aborted = false;
    const { mime, ext } = Engine.mimeFor(format);
    const stream = this.canvas.captureStream(30);
    this.dest!.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 });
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
    return this.aborted ? null : { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext };
  }

  abort() {
    this.aborted = true;
    this.pause();
    this.onEnd?.();
  }

  dispose() {
    this.pause();
    this.videos.forEach((v, url) => { v.removeAttribute("src"); URL.revokeObjectURL(url); });
    this.audios.forEach((a) => { a.removeAttribute("src"); });
    void this.ac?.close();
  }
}
