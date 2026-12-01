export interface Adjust {
  brightness: number; // 100 = neutral
  contrast: number;
  saturate: number;
  hue: number; // degrees
  sepia: number;
  grayscale: number;
  blur: number; // px
  vignette: number; // 0-100
  glow: number; // 0-100 (soft "airbrush" bloom)
  tint: string; // overlay colour
  tintAmount: number; // 0-100
}

export const NEUTRAL: Adjust = {
  brightness: 100, contrast: 100, saturate: 100, hue: 0, sepia: 0,
  grayscale: 0, blur: 0, vignette: 0, glow: 0, tint: "#ff8800", tintAmount: 0,
};

export interface Preset { name: string; emoji: string; values: Partial<Adjust> }

export const PRESETS: Preset[] = [
  { name: "Original", emoji: "⚪", values: {} },
  { name: "Cinematic", emoji: "🎞️", values: { contrast: 125, saturate: 110, brightness: 95, vignette: 45, tint: "#0a7a8a", tintAmount: 14 } },
  { name: "Teal & Orange", emoji: "🌅", values: { contrast: 115, saturate: 130, tint: "#ff7a00", tintAmount: 16, hue: -8 } },
  { name: "Vintage", emoji: "📼", values: { sepia: 55, contrast: 110, saturate: 85, vignette: 35, brightness: 105 } },
  { name: "Noir", emoji: "🖤", values: { grayscale: 100, contrast: 140, brightness: 90, vignette: 55 } },
  { name: "Airbrush", emoji: "✨", values: { glow: 55, brightness: 108, saturate: 105, contrast: 95 } },
  { name: "Vivid Pop", emoji: "🌈", values: { saturate: 170, contrast: 115, brightness: 105 } },
  { name: "Dreamy", emoji: "☁️", values: { glow: 80, brightness: 112, saturate: 115, tint: "#ff7ad9", tintAmount: 10 } },
  { name: "Cold Blue", emoji: "🧊", values: { hue: 15, saturate: 90, tint: "#2060ff", tintAmount: 18, contrast: 110 } },
  { name: "Golden Hour", emoji: "🌇", values: { sepia: 25, saturate: 130, brightness: 108, tint: "#ffb000", tintAmount: 14 } },
];

/** CSS filter string for the base adjustments. */
export function cssFilter(a: Adjust): string {
  return [
    `brightness(${a.brightness}%)`, `contrast(${a.contrast}%)`, `saturate(${a.saturate}%)`,
    `hue-rotate(${a.hue}deg)`, `sepia(${a.sepia}%)`, `grayscale(${a.grayscale}%)`,
    a.blur ? `blur(${a.blur}px)` : "",
  ].filter(Boolean).join(" ");
}
