import { ReactNode, RefObject, useEffect, useRef, useState } from "react";
import type { Engine } from "./engine";
import { ASPECTS, Aspect, Clip, Overlay, ImageOverlay, Pip, Selection, ShapeOverlay, TextOverlay, clipDur } from "./types";

type OverlayPatch = Partial<TextOverlay> | Partial<ShapeOverlay> | Partial<ImageOverlay>;

interface Props {
  canvasRef: RefObject<HTMLCanvasElement>;
  getEngine: () => Engine | null;
  aspect: Aspect;
  hasClips: boolean;
  overlays: Overlay[];
  clips: Clip[];
  pips: Pip[];
  sel: Selection;
  time: number;
  onSelect: (s: Selection) => void;
  onOverlay: (id: string, patch: OverlayPatch) => void;
  onClip: (id: string, patch: Partial<Clip>) => void;
  onPip: (id: string, patch: Partial<Pip>) => void;
  children?: ReactNode;
}

/** The preview. Overlays can be dragged, resized and rotated right on it. */
export default function CanvasEditor(p: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 360 });

  useEffect(() => {
    const el = stageRef.current!;
    const calc = () => {
      const [aw, ah] = ASPECTS[p.aspect];
      const maxW = Math.max(120, el.clientWidth - 56), maxH = Math.max(120, el.clientHeight - 56);
      const k = Math.min(maxW / aw, maxH / ah);
      setSize({ w: Math.round(aw * k), h: Math.round(ah * k) });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.aspect]);

  const eng = p.getEngine();
  const [cw, ch] = ASPECTS[p.aspect];
  const k = size.w / cw; // canvas px -> screen px

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cw, y: ((e.clientY - r.top) / r.height) * ch };
  };

  const track = (e: React.PointerEvent, move: (ev: PointerEvent) => void) => {
    e.stopPropagation();
    e.preventDefault();
    const onUp = () => window.removeEventListener("pointermove", move);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  const onCanvasDown = (e: React.PointerEvent) => {
    if (!eng) return;
    const pt = toCanvas(e);
    const hit = eng.hitTest(pt.x, pt.y);
    if (hit) {
      p.onSelect({ kind: "overlay", id: hit.id });
      const bx = hit.x, by = hit.y;
      track(e, (ev) => {
        const q = toCanvas(ev);
        p.onOverlay(hit.id, { x: Math.min(100, Math.max(0, bx + ((q.x - pt.x) / cw) * 100)), y: Math.min(100, Math.max(0, by + ((q.y - pt.y) / ch) * 100)) });
      });
      return;
    }
    const pipHit = eng.hitPip(pt.x, pt.y);
    if (pipHit) {
      p.onSelect({ kind: "pip", id: pipHit.id });
      const bx = pipHit.posX, by = pipHit.posY;
      track(e, (ev) => {
        const q = toCanvas(ev);
        p.onPip(pipHit.id, { posX: Math.round(bx + ((q.x - pt.x) / cw) * 100), posY: Math.round(by + ((q.y - pt.y) / ch) * 100) });
      });
      return;
    }
    const clip = p.sel?.kind === "clip" ? p.clips.find((c) => c.id === p.sel!.id) : undefined;
    if (clip) {
      const bx = clip.posX, by = clip.posY;
      track(e, (ev) => {
        const q = toCanvas(ev);
        p.onClip(clip.id, { posX: Math.round(bx + ((q.x - pt.x) / cw) * 100), posY: Math.round(by + ((q.y - pt.y) / ch) * 100) });
      });
    } else p.onSelect(null);
  };

  const ov = p.sel?.kind === "overlay" ? p.overlays.find((o) => o.id === p.sel!.id) : undefined;
  const pip = p.sel?.kind === "pip" ? p.pips.find((o) => o.id === p.sel!.id) : undefined;
  const b = ov && eng ? eng.boundsOf(ov) : pip && eng ? eng.pipBounds(pip) : null;
  const visible = ov ? p.time >= ov.start && p.time < ov.start + ov.dur : pip ? p.time >= pip.start && p.time < pip.start + clipDur(pip) : false;

  const resize = (e: React.PointerEvent) => {
    if (pip && b) {
      const start = toCanvas(e), d0 = Math.max(10, Math.hypot(start.x - b.cx, start.y - b.cy)), base = pip;
      track(e, (ev) => {
        const q = toCanvas(ev);
        p.onPip(base.id, { scale: Math.round(Math.min(400, Math.max(8, base.scale * (Math.hypot(q.x - b.cx, q.y - b.cy) / d0)))) });
      });
      return;
    }
    if (!ov || !b) return;
    const start = toCanvas(e), d0 = Math.max(10, Math.hypot(start.x - b.cx, start.y - b.cy));
    const base = ov;
    track(e, (ev) => {
      const q = toCanvas(ev), s = Math.max(0.1, Math.hypot(q.x - b.cx, q.y - b.cy) / d0);
      if (base.kind === "text") p.onOverlay(base.id, { size: Math.min(40, Math.max(1.5, base.size * s)) });
      else if (base.kind === "shape") p.onOverlay(base.id, { w: Math.min(100, Math.max(1, base.w * s)), h: Math.min(100, Math.max(1, base.h * s)) });
      else p.onOverlay(base.id, { w: Math.min(100, Math.max(2, base.w * s)) });
    });
  };
  const rotate = (e: React.PointerEvent) => {
    if (pip && b) {
      track(e, (ev) => {
        const q = toCanvas(ev);
        let deg = (Math.atan2(q.y - b.cy, q.x - b.cx) * 180) / Math.PI + 90;
        if (deg > 180) deg -= 360;
        for (const snap of [0, 90, -90, 180, -180, 45, -45]) if (Math.abs(deg - snap) < 4) deg = snap;
        p.onPip(pip.id, { rotate: Math.round(deg) });
      });
      return;
    }
    if (!ov || !b) return;
    const id = ov.id;
    track(e, (ev) => {
      const q = toCanvas(ev);
      let deg = (Math.atan2(q.y - b.cy, q.x - b.cx) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      for (const snap of [0, 90, -90, 180, -180, 45, -45]) if (Math.abs(deg - snap) < 4) deg = snap;
      p.onOverlay(id, { rot: Math.round(deg) });
    });
  };

  return (
    <div className="stage" ref={stageRef}>
      <div className={"canvas-box" + (p.hasClips ? "" : " hidden")} ref={boxRef} style={{ width: size.w, height: size.h }}>
        <canvas ref={p.canvasRef} onPointerDown={onCanvasDown} />
        {b && (ov || pip) && (
          <div className={"sel-box" + (visible ? "" : " dim")}
            style={{ left: (b.cx - b.w / 2) * k, top: (b.cy - b.h / 2) * k, width: b.w * k, height: b.h * k, transform: `rotate(${b.rot}deg)` }}>
            <span className="handle-rot" onPointerDown={rotate} title="Rotate" />
            <span className="handle-size" onPointerDown={resize} title="Resize" />
          </div>
        )}
      </div>
      {p.children}
    </div>
  );
}
