import { useRef, useState } from "react";
import { Icon } from "../ui";
import { Clip, MusicTrack, Overlay, Pip, Selection, clipDur, layout } from "./types";

interface Props {
  clips: Clip[];
  pips: Pip[];
  overlays: Overlay[];
  music: MusicTrack[];
  time: number;
  total: number;
  pps: number;
  sel: Selection;
  onSeek: (t: number) => void;
  onSelect: (s: Selection) => void;
  onClip: (id: string, patch: Partial<Clip>) => void;
  onPip: (id: string, patch: Partial<Pip>) => void;
  onOverlay: (id: string, patch: Partial<Overlay>) => void;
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
const LANE = 34;
const PIP_LANE = 46;

const labelOf = (o: Overlay) => (o.kind === "text" ? o.text.split("\n")[0] || "Text" : o.kind === "shape" ? o.shape : o.name);

export default function Timeline(p: Props) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const placed = layout(p.clips);

  // pack overlays into lanes so stacked elements stay readable
  const lanes: number[] = [];
  const laneOf = new Map<string, number>();
  [...p.overlays].sort((a, b) => a.start - b.start).forEach((o) => {
    let i = lanes.findIndex((end) => end <= o.start + 0.01);
    if (i < 0) { i = lanes.length; lanes.push(0); }
    lanes[i] = o.start + o.dur;
    laneOf.set(o.id, i);
  });
  const overlayH = Math.max(44, lanes.length * LANE + 10);

  const pipLanes: number[] = [];
  const pipLaneOf = new Map<string, number>();
  [...p.pips].sort((a, b) => a.start - b.start).forEach((q) => {
    let i = pipLanes.findIndex((end) => end <= q.start + 0.01);
    if (i < 0) { i = pipLanes.length; pipLanes.push(0); }
    pipLanes[i] = q.start + clipDur(q);
    pipLaneOf.set(q.id, i);
  });
  const pipH = Math.max(54, pipLanes.length * PIP_LANE + 10);

  const extent = Math.max(
    p.total, ...p.pips.map((q) => q.start + clipDur(q)), ...p.overlays.map((o) => o.start + o.dur), ...p.music.map((m) => m.offset + m.srcDuration), 10,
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
        <div className="tl-label" title="Video and images"><Icon name="film" /></div>
        <div className="tl-label thin" style={{ height: pipH }} title="Layer: picture-in-picture"><Icon name="panelLeft" /></div>
        <div className="tl-label thin" style={{ height: overlayH }} title="Text, shapes and stickers"><Icon name="layers" /></div>
        <div className="tl-label thin" title="Audio"><Icon name="music" /></div>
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
            {placed.map(({ clip, start, end, overlap }, i) => {
              const dur = end - start;
              const dragging = drag?.id === clip.id;
              const selected = p.sel?.kind === "clip" && p.sel.id === clip.id;
              return (
                <div
                  key={clip.id}
                  className={"clip" + (selected ? " sel" : "") + (dragging ? " dragging" : "") + (clip.kind === "color" ? " solid" : "")}
                  style={{
                    left: start * p.pps, width: Math.max(8, dur * p.pps), backgroundImage: `url(${clip.poster})`,
                    transform: dragging ? `translateX(${drag!.dx}px)` : undefined, zIndex: selected ? 3 : i + 1,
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
                  {overlap > 0 && <div className="trans" style={{ width: overlap * p.pps }} title={`Transition: ${clip.transition.type}`} />}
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
            {!p.clips.length && <div className="tl-empty">Add a video, image or background to start your timeline</div>}
          </div>

          <div className="tl-track thin" style={{ height: pipH }} onPointerDown={emptyDown}>
            {p.pips.map((q) => {
              const dur = clipDur(q);
              const selected = p.sel?.kind === "pip" && p.sel.id === q.id;
              return (
                <div
                  key={q.id}
                  className={"pipclip" + (selected ? " sel" : "")}
                  style={{ left: q.start * p.pps, width: Math.max(8, dur * p.pps), top: 6 + (pipLaneOf.get(q.id) ?? 0) * PIP_LANE, backgroundImage: `url(${q.poster})` }}
                  onPointerDown={(e) => {
                    p.onSelect({ kind: "pip", id: q.id });
                    const base = q.start;
                    trackPointer(e, (dx) => p.onPip(q.id, { start: Math.max(0, base + dx / p.pps) }));
                  }}
                >
                  <div className="handle l" onPointerDown={(e) => {
                    p.onSelect({ kind: "pip", id: q.id });
                    const base = q;
                    trackPointer(e, (dx) => {
                      const nin = clamp(base.in + (dx / p.pps) * base.speed, 0, base.out - 0.2);
                      p.onPip(q.id, { in: nin, start: Math.max(0, base.start + (nin - base.in) / base.speed) });
                    });
                  }} />
                  <span className="clip-name">{q.name}</span>
                  <div className="handle r" onPointerDown={(e) => {
                    p.onSelect({ kind: "pip", id: q.id });
                    const base = q;
                    trackPointer(e, (dx) => p.onPip(q.id, { out: clamp(base.out + (dx / p.pps) * base.speed, base.in + 0.2, base.srcDuration) }));
                  }} />
                </div>
              );
            })}
          </div>

          <div className="tl-track thin" style={{ height: overlayH }} onPointerDown={emptyDown}>
            {p.overlays.map((o) => (
              <div
                key={o.id}
                className={`block ${o.kind}` + (p.sel?.kind === "overlay" && p.sel.id === o.id ? " sel" : "")}
                style={{ left: o.start * p.pps, width: Math.max(8, o.dur * p.pps), top: 6 + (laneOf.get(o.id) ?? 0) * LANE }}
                onPointerDown={(e) => {
                  p.onSelect({ kind: "overlay", id: o.id });
                  const base = o.start;
                  trackPointer(e, (dx) => p.onOverlay(o.id, { start: Math.max(0, base + dx / p.pps) }));
                }}
              >
                <span>{labelOf(o)}</span>
                <div
                  className="handle r"
                  onPointerDown={(e) => {
                    p.onSelect({ kind: "overlay", id: o.id });
                    const base = o.dur;
                    trackPointer(e, (dx) => p.onOverlay(o.id, { dur: Math.max(0.3, base + dx / p.pps) }));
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
                {m.peaks.length > 0 && (
                  <svg className="wave" viewBox={`0 0 ${m.peaks.length} 1`} preserveAspectRatio="none" aria-hidden>
                    <path d={m.peaks.map((v, i) => `M${i + 0.5} ${0.5 - Math.max(0.04, v) * 0.5}V${0.5 + Math.max(0.04, v) * 0.5}`).join("")} />
                  </svg>
                )}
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
