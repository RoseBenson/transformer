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
  tint: string; // grade colour
  tintAmount: number; // 0-100
  temperature: number; // -100 cool .. +100 warm
  greenMagenta: number; // -100 green .. +100 magenta
  highlights: number; // -100 .. +100
  shadows: number; // -100 .. +100
  fade: number; // 0-100 lifted blacks, matte film look
  sharpen: number; // 0-100
  grain: number; // 0-100 film grain
}

export const NEUTRAL: Adjust = {
  brightness: 100, contrast: 100, saturate: 100, hue: 0, sepia: 0,
  grayscale: 0, blur: 0, vignette: 0, glow: 0, tint: "#ff8800", tintAmount: 0,
  temperature: 0, greenMagenta: 0, highlights: 0, shadows: 0, fade: 0, sharpen: 0, grain: 0,
};

export interface Preset { name: string; values: Partial<Adjust> }

export const PRESETS: Preset[] = [
  { name: "Original", values: {} },
  { name: "Cinematic", values: { contrast: 125, saturate: 110, brightness: 95, vignette: 45, tint: "#0a7a8a", tintAmount: 14, grain: 15 } },
  { name: "Blockbuster", values: { contrast: 120, saturate: 115, temperature: 18, shadows: -20, highlights: -10, tint: "#0d6e86", tintAmount: 18, vignette: 30, sharpen: 25 } },
  { name: "Teal & Orange", values: { contrast: 115, saturate: 130, tint: "#ff7a00", tintAmount: 16, hue: -8, temperature: 12 } },
  { name: "Matte Film", values: { fade: 55, contrast: 95, saturate: 90, grain: 30, shadows: 15, temperature: 6 } },
  { name: "Kodak Warm", values: { temperature: 32, saturate: 112, contrast: 108, fade: 15, grain: 22, sepia: 10 } },
  { name: "Bleach Bypass", values: { saturate: 45, contrast: 145, brightness: 98, sharpen: 35, grain: 20, highlights: -15 } },
  { name: "Vintage", values: { sepia: 55, contrast: 110, saturate: 85, vignette: 35, brightness: 105, fade: 25, grain: 25 } },
  { name: "Noir", values: { grayscale: 100, contrast: 140, brightness: 90, vignette: 55, grain: 30 } },
  { name: "Airbrush", values: { glow: 55, brightness: 108, saturate: 105, contrast: 95, shadows: 20 } },
  { name: "Vivid", values: { saturate: 170, contrast: 115, brightness: 105, sharpen: 20 } },
  { name: "Dreamy", values: { glow: 80, brightness: 112, saturate: 115, tint: "#ff7ad9", tintAmount: 10, fade: 20 } },
  { name: "Pastel", values: { saturate: 80, brightness: 115, contrast: 88, fade: 30, tint: "#ffc0d9", tintAmount: 10 } },
  { name: "Neon Night", values: { contrast: 130, saturate: 160, brightness: 92, temperature: -25, greenMagenta: 25, vignette: 40, glow: 25 } },
  { name: "Cold", values: { hue: 15, saturate: 90, tint: "#2060ff", tintAmount: 18, contrast: 110, temperature: -30 } },
  { name: "Golden Hour", values: { sepia: 25, saturate: 130, brightness: 108, tint: "#ffb000", tintAmount: 14, temperature: 25, highlights: -10 } },
];

export function cssFilter(a: Adjust): string {
  return [
    `brightness(${a.brightness}%)`, `contrast(${a.contrast}%)`, `saturate(${a.saturate}%)`,
    `hue-rotate(${a.hue}deg)`, `sepia(${a.sepia}%)`, `grayscale(${a.grayscale}%)`,
    a.blur ? `blur(${a.blur}px)` : "",
  ].filter(Boolean).join(" ");
}

/** Sliders shared by the video and photo editors. */
export const GRADE_SLIDERS: { key: keyof Adjust; label: string; min: number; max: number; group: "light" | "colour" | "finish" }[] = [
  { key: "brightness", label: "Brightness", min: 20, max: 200, group: "light" },
  { key: "contrast", label: "Contrast", min: 20, max: 200, group: "light" },
  { key: "highlights", label: "Highlights", min: -100, max: 100, group: "light" },
  { key: "shadows", label: "Shadows", min: -100, max: 100, group: "light" },
  { key: "fade", label: "Fade", min: 0, max: 100, group: "light" },
  { key: "temperature", label: "Temperature", min: -100, max: 100, group: "colour" },
  { key: "greenMagenta", label: "Green / Magenta", min: -100, max: 100, group: "colour" },
  { key: "saturate", label: "Saturation", min: 0, max: 300, group: "colour" },
  { key: "hue", label: "Hue", min: -180, max: 180, group: "colour" },
  { key: "sepia", label: "Sepia", min: 0, max: 100, group: "colour" },
  { key: "grayscale", label: "Monochrome", min: 0, max: 100, group: "colour" },
  { key: "tintAmount", label: "Grade strength", min: 0, max: 60, group: "colour" },
  { key: "sharpen", label: "Sharpen", min: 0, max: 100, group: "finish" },
  { key: "blur", label: "Blur", min: 0, max: 12, group: "finish" },
  { key: "glow", label: "Airbrush glow", min: 0, max: 100, group: "finish" },
  { key: "vignette", label: "Vignette", min: 0, max: 100, group: "finish" },
  { key: "grain", label: "Film grain", min: 0, max: 100, group: "finish" },
];
