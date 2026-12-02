import type { Adjust } from "./presets";

export type Aspect = "16:9" | "9:16" | "1:1" | "4:5";
export const ASPECTS: Record<Aspect, [number, number]> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
};

export type Motion = "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right";

export type TransitionType = "none" | "fade" | "dip-black" | "dip-white" | "slide-left" | "slide-right" | "wipe-left" | "wipe-up" | "zoom";
export interface Transition { type: TransitionType; dur: number }

export interface Clip {
  id: string;
  kind: "video" | "image" | "color";
  name: string;
  url: string;
  poster: string;
  srcDuration: number;
  in: number;
  out: number;
  speed: number;
  volume: number;
  flip: boolean;
  fit: "fill" | "fit";
  adj: Adjust;
  look: string;
  motion: Motion;
  fadeIn: number;
  fadeOut: number;
  scale: number; // percent
  posX: number; // percent of canvas width
  posY: number; // percent of canvas height
  rotate: number; // degrees
  transition: Transition; // into this clip, overlapping the previous one
  colors?: [string, string]; // for kind "color"
  angle?: number;
  chroma?: Chroma; // green-screen keying
}

export interface Chroma { color: string; tol: number; soft: number }

/** A clip on the layer above the main track (picture-in-picture). It starts wherever you place it. */
export interface Pip extends Clip { start: number }

export type Anim = "none" | "fade" | "pop" | "slide-up" | "slide-left" | "typewriter";
export type FontKey = "inter" | "bodoni" | "anton" | "bebas" | "pacifico" | "mono";
export type TextStyle = "plain" | "outline" | "box" | "glow";
export type ShapeKind = "rect" | "rounded" | "circle" | "triangle" | "star" | "line" | "arrow";

interface OverlayBase {
  id: string;
  start: number;
  dur: number;
  x: number; // centre, percent of canvas width
  y: number; // centre, percent of canvas height
  rot: number; // degrees
  opacity: number; // 0..1
  anim: Anim;
}
export interface TextOverlay extends OverlayBase {
  kind: "text";
  text: string;
  font: FontKey;
  color: string;
  size: number; // percent of canvas height
  style: TextStyle;
}
export interface ShapeOverlay extends OverlayBase {
  kind: "shape";
  shape: ShapeKind;
  w: number; // percent of canvas width
  h: number; // percent of canvas height
  fill: string;
  stroke: string;
  strokeW: number; // percent of canvas height * 10
}
export interface ImageOverlay extends OverlayBase {
  kind: "image";
  name: string;
  url: string;
  ar: number; // width / height of the source
  w: number; // percent of canvas width
}
export type Overlay = TextOverlay | ShapeOverlay | ImageOverlay;

export interface MusicTrack {
  id: string;
  name: string;
  url: string;
  srcDuration: number;
  offset: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  peaks: number[];
}

export interface Project {
  clips: Clip[];
  pips: Pip[];
  overlays: Overlay[];
  music: MusicTrack[];
  aspect: Aspect;
}

export type Selection = { kind: "clip" | "pip" | "overlay" | "music"; id: string } | null;

export const clipDur = (c: Clip) => (c.out - c.in) / c.speed;

export interface Placed { clip: Clip; start: number; end: number; overlap: number }

/** Clips run back to back; a transition makes a clip start early, overlapping the one before it. */
export function layout(clips: Clip[]): Placed[] {
  let end = 0;
  return clips.map((clip, i) => {
    const d = clipDur(clip);
    let overlap = 0;
    if (i > 0 && clip.transition.type !== "none") {
      overlap = Math.max(0, Math.min(clip.transition.dur, d * 0.9, clipDur(clips[i - 1]) * 0.9));
    }
    const start = i === 0 ? 0 : Math.max(0, end - overlap);
    const e = start + d;
    end = e;
    return { clip, start, end: e, overlap };
  });
}

export const totalDuration = (clips: Clip[]) => {
  const p = layout(clips);
  return p.length ? p[p.length - 1].end : 0;
};

export const uid = () => Math.random().toString(36).slice(2, 9);

export const NO_TRANSITION: Transition = { type: "none", dur: 0.6 };
