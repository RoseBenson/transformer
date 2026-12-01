import { FontKey, ShapeKind, TextOverlay, TransitionType, uid } from "./types";

export const FONTS: Record<FontKey, { label: string; family: string; weight: number }> = {
  inter: { label: "Clean", family: "Inter", weight: 700 },
  bodoni: { label: "Editorial", family: "Bodoni Moda", weight: 700 },
  anton: { label: "Impact", family: "Anton", weight: 400 },
  bebas: { label: "Condensed", family: "Bebas Neue", weight: 400 },
  pacifico: { label: "Script", family: "Pacifico", weight: 400 },
  mono: { label: "Typewriter", family: "Space Mono", weight: 700 },
};

export const TRANSITIONS: { type: TransitionType; label: string }[] = [
  { type: "none", label: "None" },
  { type: "fade", label: "Crossfade" },
  { type: "dip-black", label: "Dip to black" },
  { type: "dip-white", label: "Dip to white" },
  { type: "slide-left", label: "Push left" },
  { type: "slide-right", label: "Push right" },
  { type: "wipe-left", label: "Wipe" },
  { type: "wipe-up", label: "Wipe up" },
  { type: "zoom", label: "Zoom" },
];

export interface TextPreset { name: string; sample: string; make: () => TextOverlay }

const base = { start: 0, dur: 3, x: 50, y: 50, rot: 0, opacity: 1 };

export const TEXT_PRESETS: TextPreset[] = [
  { name: "Headline", sample: "HEADLINE", make: () => ({ ...base, id: uid(), kind: "text", text: "HEADLINE", font: "anton", color: "#ffffff", size: 12, style: "outline", anim: "pop", y: 45 }) },
  { name: "Subtitle", sample: "A quiet subtitle", make: () => ({ ...base, id: uid(), kind: "text", text: "A quiet subtitle", font: "inter", color: "#ffffff", size: 5, style: "plain", anim: "fade", y: 60 }) },
  { name: "Lower third", sample: "NAME SURNAME", make: () => ({ ...base, id: uid(), kind: "text", text: "NAME SURNAME\nRole or place", font: "bebas", color: "#ffffff", size: 6, style: "box", anim: "slide-left", x: 25, y: 84 }) },
  { name: "Quote", sample: "“Words worth keeping.”", make: () => ({ ...base, id: uid(), kind: "text", text: "“Words worth\nkeeping.”", font: "bodoni", color: "#ffffff", size: 8, style: "plain", anim: "fade" }) },
  { name: "Caption", sample: "Caption on a box", make: () => ({ ...base, id: uid(), kind: "text", text: "Caption on a box", font: "inter", color: "#ffffff", size: 4.2, style: "box", anim: "none", y: 88 }) },
  { name: "Script", sample: "Handwritten", make: () => ({ ...base, id: uid(), kind: "text", text: "Handwritten", font: "pacifico", color: "#ffd24a", size: 10, style: "outline", anim: "pop" }) },
  { name: "Typewriter", sample: "typing…", make: () => ({ ...base, id: uid(), kind: "text", text: "typing this out", font: "mono", color: "#ffffff", size: 5.5, style: "box", anim: "typewriter", y: 70 }) },
  { name: "Neon", sample: "NEON", make: () => ({ ...base, id: uid(), kind: "text", text: "NEON", font: "bebas", color: "#6ef3ff", size: 14, style: "glow", anim: "fade" }) },
];

export const SHAPES: { shape: ShapeKind; label: string }[] = [
  { shape: "rect", label: "Rectangle" },
  { shape: "rounded", label: "Rounded" },
  { shape: "circle", label: "Circle" },
  { shape: "triangle", label: "Triangle" },
  { shape: "star", label: "Star" },
  { shape: "line", label: "Line" },
  { shape: "arrow", label: "Arrow" },
];

export const BACKGROUNDS: { name: string; colors: [string, string]; angle: number }[] = [
  { name: "Black", colors: ["#000000", "#000000"], angle: 0 },
  { name: "White", colors: ["#ffffff", "#ffffff"], angle: 0 },
  { name: "Ivory", colors: ["#f1eee8", "#f1eee8"], angle: 0 },
  { name: "Crimson", colors: ["#b1122b", "#5c0a17"], angle: 160 },
  { name: "Ocean", colors: ["#0b3d5c", "#2a8fa8"], angle: 135 },
  { name: "Dusk", colors: ["#2b1b4d", "#e8705a"], angle: 160 },
  { name: "Forest", colors: ["#0c2a1f", "#3f8a5f"], angle: 150 },
  { name: "Graphite", colors: ["#0d0e10", "#3a3d44"], angle: 180 },
];
