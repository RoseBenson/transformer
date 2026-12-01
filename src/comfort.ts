export interface Comfort {
  size: "default" | "large" | "larger";
  font: "standard" | "readable";
  spacing: "normal" | "roomy";
  contrast: "standard" | "high";
}

export const DEFAULT_COMFORT: Comfort = { size: "default", font: "standard", spacing: "normal", contrast: "standard" };
const KEY = "transformer.comfort";

export function loadComfort(): Comfort {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_COMFORT, ...JSON.parse(raw) };
  } catch { /* storage unavailable: use defaults */ }
  return DEFAULT_COMFORT;
}

export function applyComfort(c: Comfort) {
  const d = document.documentElement.dataset;
  d.size = c.size;
  d.font = c.font;
  d.spacing = c.spacing;
  d.contrast = c.contrast;
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
}
