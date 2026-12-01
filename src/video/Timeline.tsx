import { useRef, useState } from "react";
import { Icon } from "../ui";
import { Clip, MusicTrack, Selection, TextItem, layout } from "./types";

interface Props {
  clips: Clip[];
  texts: TextItem[];
  music: MusicTrack[];
  time: number;
  total: number;
  pps: number;
  sel: Selection;
  onSeek: (t: number) => void;
  onSelect: (s: Selection) => void;
  onClip: (id: string, patch: Partial<Clip>) => void;
  onText: (id: string, patch: Partial<TextItem>) => void;
  onMusic: (id: string, patch: Partial<MusicTrack>) => void;
  onReorder: (id: string, index: number) => void;
}

/** Run `move` with the cumulative x delta until the pointer is released. */
function trackPointer(e: React.PointerEvent, move: (dx: number) => void, end?: (dx: number) => void) {
  e.stopPropagation();
  e.preventDefault();
  const x0 = e.clientX;
  let last = 0;
  const onMove = (ev: PointerEvent) => { last = ev.clientX - x0; move(last); };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    end?.(last);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export default function Timeline(p: Props) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const placed = layout(p.clips);

  const extent = Math.max(
    p.total, ...p.texts.map((t) => t.start + t.dur), ...p.music.map((m) => m.offset + m.srcDuration), 10,
  ) + 4;
  const width = extent * p.pps;

  const secondsAt = (clientX: number) => {
    const r = contentRef.current!.getBoundingClientRect();
    return clamp((clientX - r.left) / p.pps, 0, p.total);
  };
  const scrub = (e: React.PointerEvent) => {
    p.onSeek(secondsAt(e.clientX));
    const onMove = (ev: PointerEvent) => p.onSeek(secondsAt(ev.clientX));
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", onMove), { once: true });
  };
  const emptyDown = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget) return;
    p.onSelect(null);
    scrub(e);
  };

  const step = p.pps >= 90 ? 1 : p.pps >= 45 ? 2 : p.pps >= 22 ? 5 : 10;
  const ticks: number[] = [];
  for (let s = 0; s <= extent; s += step) ticks.push(s);

  return (
    <div className="timeline">
      <div className="tl-labels">
        <div className="tl-corner" />
        <div className="tl-label"><Icon name="film" /></div>
        <div className="tl-label thin"><Icon name="type" /></div>
        <div className="tl-label thin"><Icon name="music" /></div>
      </div>
      <div className="tl-scroll">
        <div className="tl-content" ref={contentRef} style={{ width }}>
          <div className="tl-ruler" onPointerDown={scrub}>
            {ticks.map((s) => (
              <span key={s} style={{ left: s * p.pps }}>
                {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
              </span>
            ))}
          </div>

          <div className="tl-track video" onPointerDown={emptyDown}>
            {placed.map(({ clip, start }, i) => {
              const dur = (clip.out - clip.in) / clip.speed;
              const dragging = drag?.id === clip.id;
              const selected = p.sel?.kind === "clip" && p.sel.id === clip.id;
              return (
                <div
                  key={clip.id}
                  className={"clip" + (selected ? " sel" : "") + (dragging ? " dragging" : "")}
                  style={{
                    left: start * p.pps, width: Math.max(8, dur * p.pps), backgroundImage: `url(${clip.poster})`,
                    transform: dragging ? `translateX(${drag!.dx}px)` : undefined,
                  }}
                  onPointerDown={(e) => {
                    p.onSelect({ kind: "clip", id: clip.id });
                    const grabbed = start + (e.clientX - e.currentTarget.getBoundingClientRect().left) / p.pps;
                    trackPointer(e, (dx) => setDrag({ id: clip.id, dx }), (dx) => {
                      setDrag(null);
                      if (Math.abs(dx) < 5) { p.onSeek(clamp(grabbed, 0, p.total)); return; }
                      const mid = start + dur / 2 + dx / p.pps;
                      const idx = placed.filter((q, qi) => qi !== i && (q.start + q.end) / 2 < mid).length;
                      p.onReorder(clip.id, idx);
                    });
                  }}
                >
                  <div
                    className="handle l"
                    onPointerDown={(e) => {
                      p.onSelect({ kind: "clip", id: clip.id });
                      const base = clip;
                      trackPointer(e, (dx) => p.onClip(clip.id, { in: clamp(base.in + (dx / p.pps) * base.speed, 0, base.out - 0.2) }));
                    }}
                  />
                  <span className="clip-name">{clip.name}{clip.speed !== 1 ? `  ${clip.speed}×` : ""}</span>
                  <div
                    className="handle r"
                    onPointerDown={(e) => {
                      p.onSelect({ kind: "clip", id: clip.id });
                      const base = clip;
                      trackPointer(e, (dx) => p.onClip(clip.id, { out: clamp(base.out + (dx / p.pps) * base.speed, base.in + 0.2, base.srcDuration) }));
                    }}
                  />
                </div>
              );
            })}
            {!p.clips.length && <div className="tl-empty">Add a video to start your timeline</div>}
          </div>

          <div className="tl-track thin" onPointerDown={emptyDown}>
            {p.texts.map((t) => (
              <div
                key={t.id}
                className={"block text" + (p.sel?.kind === "text" && p.sel.id === t.id ? " sel" : "")}
                style={{ left: t.start * p.pps, width: Math.max(8, t.dur * p.pps) }}
                onPointerDown={(e) => {
                  p.onSelect({ kind: "text", id: t.id });
                  const base = t.start;
                  trackPointer(e, (dx) => p.onText(t.id, { start: Math.max(0, base + dx / p.pps) }));
                }}
              >
                <span>{t.text || "Text"}</span>
                <div
                  className="handle r"
                  onPointerDown={(e) => {
                    p.onSelect({ kind: "text", id: t.id });
                    const base = t.dur;
                    trackPointer(e, (dx) => p.onText(t.id, { dur: Math.max(0.3, base + dx / p.pps) }));
                  }}
                />
              </div>
            ))}
          </div>

          <div className="tl-track thin" onPointerDown={emptyDown}>
            {p.music.map((m) => (
              <div
                key={m.id}
                className={"block music" + (p.sel?.kind === "music" && p.sel.id === m.id ? " sel" : "")}
                style={{ left: m.offset * p.pps, width: Math.max(8, m.srcDuration * p.pps) }}
                onPointerDown={(e) => {
                  p.onSelect({ kind: "music", id: m.id });
                  const base = m.offset;
                  trackPointer(e, (dx) => p.onMusic(m.id, { offset: Math.max(0, base + dx / p.pps) }));
                }}
              >
                <span>{m.name}</span>
              </div>
            ))}
          </div>

          <div className="tl-playhead" style={{ left: p.time * p.pps }}><i /></div>
        </div>
      </div>
    </div>
  );
}
