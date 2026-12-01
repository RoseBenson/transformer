import { TextOverlay, uid } from "./types";

const toSeconds = (t: string) => {
  const m = t.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/);
  if (!m) return NaN;
  return (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, "0").slice(0, 3) / 1000;
};

/** Turns the text of an .srt file into caption overlays at the bottom of the frame. */
export function parseSrt(text: string): TextOverlay[] {
  const out: TextOverlay[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim().length);
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) continue;
    const [a, b] = lines[ti].split("-->");
    const start = toSeconds(a), end = toSeconds(b);
    const body = lines.slice(ti + 1).join("\n").replace(/<[^>]+>/g, "").trim();
    if (!isFinite(start) || !isFinite(end) || end <= start || !body) continue;
    out.push({
      id: uid(), kind: "text", text: body, start, dur: end - start, x: 50, y: 88, rot: 0, opacity: 1,
      font: "inter", color: "#ffffff", size: 4.2, style: "box", anim: "none",
    });
  }
  return out;
}
