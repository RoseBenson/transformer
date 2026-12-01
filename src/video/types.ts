import type { Adjust } from "./presets";

export type Aspect = "16:9" | "9:16" | "1:1" | "4:5";
export const ASPECTS: Record<Aspect, [number, number]> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
};

export type Motion = "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right";

export interface Clip {
  id: string;
  kind: "video" | "image";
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
}

export type TextStyle = "plain" | "outline" | "box";
export interface TextItem {
  id: string;
  text: string;
  start: number;
  dur: number;
  color: string;
  size: number; // percent of canvas height
  y: number; // percent from top
  style: TextStyle;
}

export interface MusicTrack {
  id: string;
  name: string;
  url: string;
  srcDuration: number;
  offset: number;
  volume: number;
}

export interface Project {
  clips: Clip[];
  texts: TextItem[];
  music: MusicTrack[];
  aspect: Aspect;
}

export type Selection = { kind: "clip" | "text" | "music"; id: string } | null;

export const clipDur = (c: Clip) => (c.out - c.in) / c.speed;

export interface Placed { clip: Clip; start: number; end: number }

export function layout(clips: Clip[]): Placed[] {
  let t = 0;
  return clips.map((clip) => {
    const start = t;
    t += clipDur(clip);
    return { clip, start, end: t };
  });
}

export const totalDuration = (clips: Clip[]) => clips.reduce((s, c) => s + clipDur(c), 0);

export const uid = () => Math.random().toString(36).slice(2, 9);
