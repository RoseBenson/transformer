import { ReactNode } from "react";
import GradePanel from "../GradePanel";
import { Icon, Section, Seg, Slider } from "../ui";
import { FONTS, SHAPES, TRANSITIONS } from "./templates";
import {
  ASPECTS, Anim, Aspect, Clip, FontKey, ImageOverlay, MusicTrack, Motion, Overlay, Pip, Selection, ShapeOverlay, TextOverlay, TextStyle, TransitionType,
} from "./types";

type OverlayPatch = Partial<TextOverlay> | Partial<ShapeOverlay> | Partial<ImageOverlay>;

interface Props {
  sel: Selection;
  clips: Clip[];
  pips: Pip[];
  overlays: Overlay[];
  music: MusicTrack[];
  aspect: Aspect;
  onAspect: (a: Aspect) => void;
  onClip: (id: string, patch: Partial<Clip>) => void;
  onPip: (id: string, patch: Partial<Pip>) => void;
  onOverlay: (id: string, patch: OverlayPatch) => void;
  onMusic: (id: string, patch: Partial<MusicTrack>) => void;
  onLookAll: (clip: Clip) => void;
  onDelete: () => void;
  onDuplicate: () => void;
}

const MOTIONS: { value: Motion; label: string }[] = [
  { value: "none", label: "None" },
  { value: "zoom-in", label: "Zoom in" },
  { value: "zoom-out", label: "Zoom out" },
  { value: "pan-left", label: "Pan left" },
  { value: "pan-right", label: "Pan right" },
];

const ANIMS: { value: Anim; label: string }[] = [
  { value: "none", label: "None" },
  { value: "fade", label: "Fade" },
  { value: "pop", label: "Pop" },
  { value: "slide-up", label: "Rise" },
  { value: "slide-left", label: "Slide in" },
  { value: "typewriter", label: "Type" },
];

function Chips<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o.value} className={"chip" + (value === o.value ? " on" : "")} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

function Head({ title, onDelete, extra }: { title: string; onDelete: () => void; extra?: ReactNode }) {
  return (
    <header>
      <h2>{title}</h2>
      <span className="head-actions">
        {extra}
        <button className="icon-btn danger" title="Delete" aria-label="Delete" onClick={onDelete}><Icon name="trash" /></button>
      </span>
    </header>
  );
}

function OverlayCommon({ o, set }: { o: Overlay; set: (p: OverlayPatch) => void }) {
  return (
    <>
      <Section title="Position">
        <Slider label="Horizontal" min={0} max={100} value={+o.x.toFixed(1)} onChange={(v) => set({ x: v })} />
        <Slider label="Vertical" min={0} max={100} value={+o.y.toFixed(1)} onChange={(v) => set({ y: v })} />
        <Slider label="Rotation" min={-180} max={180} unit="°" value={Math.round(o.rot)} onChange={(v) => set({ rot: v })} />
        <Slider label="Opacity" min={0.05} max={1} step={0.05} value={o.opacity} onChange={(v) => set({ opacity: v })} />
      </Section>
      <Section title="Animation and timing">
        <Chips value={o.anim} options={ANIMS.filter((a) => a.value !== "typewriter" || o.kind === "text")} onChange={(v) => set({ anim: v })} />
        <div className="two">
          <label className="num"><span>Start (s)</span>
            <input className="field" type="number" min={0} step={0.1} value={+o.start.toFixed(2)} onChange={(e) => set({ start: Math.max(0, +e.target.value) })} />
          </label>
          <label className="num"><span>Duration (s)</span>
            <input className="field" type="number" min={0.3} step={0.1} value={+o.dur.toFixed(2)} onChange={(e) => set({ dur: Math.max(0.3, +e.target.value) })} />
          </label>
        </div>
      </Section>
    </>
  );
}

export default function Inspector(p: Props) {
  const isPip = p.sel?.kind === "pip";
  const clip: Clip | undefined = p.sel?.kind === "clip" ? p.clips.find((c) => c.id === p.sel!.id) : isPip ? p.pips.find((c) => c.id === p.sel!.id) : undefined;
  const ov = p.sel?.kind === "overlay" ? p.overlays.find((c) => c.id === p.sel!.id) : undefined;
  const track = p.sel?.kind === "music" ? p.music.find((c) => c.id === p.sel!.id) : undefined;

  if (clip) {
    const isVideo = clip.kind === "video", isColor = clip.kind === "color";
    const index = p.clips.findIndex((c) => c.id === clip.id);
    const dur = (clip.out - clip.in) / clip.speed;
    const set = (patch: Partial<Clip>) => (isPip ? p.onPip(clip.id, patch) : p.onClip(clip.id, patch));
    const pip = isPip ? (clip as Pip) : null;
    const eyedropper = "EyeDropper" in window;
    const pickColour = async () => {
      try {
        const r = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open();
        set({ chroma: { ...(clip.chroma ?? { tol: 28, soft: 12 }), color: r.sRGBHex } });
      } catch { /* cancelled */ }
    };
    return (
      <div className="inspector">
        <Head title={isPip ? "Layer" : isVideo ? "Clip" : isColor ? "Background" : "Image"} onDelete={p.onDelete}
          extra={<button className="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={p.onDuplicate}><Icon name="copy" /></button>} />

        {pip && (
          <Section title="Layer timing">
            <label className="num"><span>Starts at (s)</span>
              <input className="field" type="number" min={0} step={0.1} value={+pip.start.toFixed(2)} onChange={(e) => p.onPip(pip.id, { start: Math.max(0, +e.target.value) })} />
            </label>
            <p className="hint">Drag on the preview to move it, or use the handles to resize and rotate. Drag its bar on the timeline to change when it appears.</p>
          </Section>
        )}

        {isColor && (
          <Section title="Colour">
            <label className="inline-row"><span>From</span>
              <input type="color" value={clip.colors?.[0] ?? "#000000"} onChange={(e) => set({ colors: [e.target.value, clip.colors?.[1] ?? "#000000"] })} />
            </label>
            <label className="inline-row"><span>To</span>
              <input type="color" value={clip.colors?.[1] ?? "#000000"} onChange={(e) => set({ colors: [clip.colors?.[0] ?? "#000000", e.target.value] })} />
            </label>
            <Slider label="Angle" min={0} max={360} unit="°" value={clip.angle ?? 0} onChange={(v) => set({ angle: v })} />
          </Section>
        )}

        {!isColor && (
          <Section title="Green screen">
            <label className="check"><input type="checkbox" checked={!!clip.chroma}
              onChange={(e) => set({ chroma: e.target.checked ? { color: "#00b140", tol: 28, soft: 12 } : undefined })} /> Remove a colour</label>
            {clip.chroma && (
              <>
                <label className="inline-row"><span>Colour</span>
                  <span className="row">
                    {eyedropper && <button className="btn ghost" onClick={pickColour}>Pick</button>}
                    <input type="color" value={clip.chroma.color} onChange={(e) => set({ chroma: { ...clip.chroma!, color: e.target.value } })} />
                  </span>
                </label>
                <Slider label="Tolerance" min={0} max={80} value={clip.chroma.tol} onChange={(v) => set({ chroma: { ...clip.chroma!, tol: v } })} />
                <Slider label="Edge softness" min={0} max={40} value={clip.chroma.soft} onChange={(v) => set({ chroma: { ...clip.chroma!, soft: v } })} />
                <p className="hint">Put this clip on the Layer above a background. Raise tolerance until the colour disappears, then add softness to smooth the edge.</p>
              </>
            )}
          </Section>
        )}

        {!isColor && (
          <GradePanel poster={clip.poster} adj={clip.adj} look={clip.look} onChange={(adj, look) => set({ adj, look })} onApplyAll={() => p.onLookAll(clip)} />
        )}

        {!isPip && index > 0 && (
          <Section title="Transition in">
            <Chips<TransitionType> value={clip.transition.type} options={TRANSITIONS.map((t) => ({ value: t.type, label: t.label }))} onChange={(type) => set({ transition: { ...clip.transition, type } })} />
            {clip.transition.type !== "none" && (
              <Slider label="Length" min={0.2} max={2} step={0.1} unit=" s" value={clip.transition.dur} onChange={(v) => set({ transition: { ...clip.transition, dur: v } })} />
            )}
            <p className="hint">The clip slides under the one before it, so the video gets shorter by the length of the transition.</p>
          </Section>
        )}

        <Section title={isVideo ? "Speed, audio and motion" : "Timing and motion"}>
          {isVideo ? (
            <>
              <Slider label="Speed" min={0.25} max={4} step={0.25} unit="×" value={clip.speed} onChange={(v) => set({ speed: v })} />
              <Slider label="Volume" min={0} max={1} step={0.05} value={clip.volume} onChange={(v) => set({ volume: v })} />
            </>
          ) : (
            <Slider label="Duration" min={1} max={30} step={0.5} unit=" s" value={+dur.toFixed(1)} onChange={(v) => set({ out: v })} />
          )}
          {!isColor && (
            <div className="stack">
              <span className="mini-label">Camera motion</span>
              <Chips value={clip.motion} options={MOTIONS} onChange={(v) => set({ motion: v })} />
            </div>
          )}
          <Slider label="Fade in" min={0} max={Math.max(0.5, Math.min(3, dur / 2))} step={0.1} unit=" s" value={clip.fadeIn} onChange={(v) => set({ fadeIn: v })} />
          <Slider label="Fade out" min={0} max={Math.max(0.5, Math.min(3, dur / 2))} step={0.1} unit=" s" value={clip.fadeOut} onChange={(v) => set({ fadeOut: v })} />
        </Section>

        <Section title="Transform">
          <Slider label="Scale" min={20} max={300} unit="%" value={clip.scale} onChange={(v) => set({ scale: v })} />
          <Slider label="Position X" min={-100} max={100} unit="%" value={clip.posX} onChange={(v) => set({ posX: v })} />
          <Slider label="Position Y" min={-100} max={100} unit="%" value={clip.posY} onChange={(v) => set({ posY: v })} />
          <Slider label="Rotate" min={-180} max={180} unit="°" value={clip.rotate} onChange={(v) => set({ rotate: v })} />
          <div className="row">
            <Seg value={clip.fit} options={[{ value: "fill", label: "Fill" }, { value: "fit", label: "Fit" }]} onChange={(v) => set({ fit: v })} />
            <button className={"btn ghost" + (clip.flip ? " on" : "")} onClick={() => set({ flip: !clip.flip })}><Icon name="flip" /> Mirror</button>
          </div>
          <button className="btn ghost" onClick={() => set({ scale: 100, posX: 0, posY: 0, rotate: 0 })}>Reset transform</button>
        </Section>
      </div>
    );
  }

  if (ov) {
    const set = (patch: OverlayPatch) => p.onOverlay(ov.id, patch);
    const title = ov.kind === "text" ? "Text" : ov.kind === "shape" ? "Shape" : "Sticker";
    const dup = <button className="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={p.onDuplicate}><Icon name="copy" /></button>;
    return (
      <div className="inspector">
        <Head title={title} onDelete={p.onDelete} extra={dup} />
        {ov.kind === "text" && (
          <>
            <Section title="Content">
              <textarea className="field" rows={3} value={ov.text} onChange={(e) => set({ text: e.target.value })} />
            </Section>
            <Section title="Font">
              <div className="fonts">
                {(Object.keys(FONTS) as FontKey[]).map((k) => (
                  <button key={k} className={"font" + (ov.font === k ? " on" : "")} aria-pressed={ov.font === k}
                    style={{ fontFamily: `"${FONTS[k].family}", sans-serif`, fontWeight: FONTS[k].weight }} onClick={() => set({ font: k })}>
                    {FONTS[k].label}
                  </button>
                ))}
              </div>
            </Section>
            <Section title="Style">
              <Seg<TextStyle> value={ov.style} options={[{ value: "plain", label: "Plain" }, { value: "outline", label: "Outline" }, { value: "box", label: "Box" }, { value: "glow", label: "Glow" }]}
                onChange={(v) => set({ style: v })} />
              <label className="inline-row"><span>Colour</span>
                <input type="color" value={ov.color} onChange={(e) => set({ color: e.target.value })} />
              </label>
              <Slider label="Size" min={2} max={30} step={0.5} value={ov.size} onChange={(v) => set({ size: v })} />
            </Section>
          </>
        )}
        {ov.kind === "shape" && (
          <>
            <Section title="Shape">
              <Chips value={ov.shape} options={SHAPES.map((s) => ({ value: s.shape, label: s.label }))} onChange={(v) => set({ shape: v })} />
            </Section>
            <Section title="Look">
              {ov.shape !== "line" && ov.shape !== "arrow" && (
                <>
                  <label className="inline-row"><span>Fill</span>
                    <input type="color" value={ov.fill === "transparent" ? "#ffffff" : ov.fill} onChange={(e) => set({ fill: e.target.value })} />
                  </label>
                  <label className="check"><input type="checkbox" checked={ov.fill === "transparent"} onChange={(e) => set({ fill: e.target.checked ? "transparent" : "#ffffff" })} /> No fill</label>
                </>
              )}
              <label className="inline-row"><span>{ov.shape === "line" || ov.shape === "arrow" ? "Colour" : "Outline"}</span>
                <input type="color" value={ov.stroke} onChange={(e) => set({ stroke: e.target.value })} />
              </label>
              <Slider label="Outline width" min={0} max={40} value={ov.strokeW} onChange={(v) => set({ strokeW: v })} />
              <Slider label="Width" min={2} max={100} unit="%" value={ov.w} onChange={(v) => set({ w: v })} />
              {ov.shape !== "line" && ov.shape !== "arrow" && <Slider label="Height" min={2} max={100} unit="%" value={ov.h} onChange={(v) => set({ h: v })} />}
            </Section>
          </>
        )}
        {ov.kind === "image" && (
          <Section title="Sticker">
            <p className="hint">{ov.name}</p>
            <Slider label="Size" min={3} max={100} unit="%" value={ov.w} onChange={(v) => set({ w: v })} />
          </Section>
        )}
        <OverlayCommon o={ov} set={set} />
      </div>
    );
  }

  if (track) {
    return (
      <div className="inspector">
        <Head title="Audio" onDelete={p.onDelete} />
        <Section title={track.name}>
          <Slider label="Volume" min={0} max={1} step={0.05} value={track.volume} onChange={(v) => p.onMusic(track.id, { volume: v })} />
          <Slider label="Fade in" min={0} max={10} step={0.5} unit=" s" value={track.fadeIn} onChange={(v) => p.onMusic(track.id, { fadeIn: v })} />
          <Slider label="Fade out" min={0} max={10} step={0.5} unit=" s" value={track.fadeOut} onChange={(v) => p.onMusic(track.id, { fadeOut: v })} />
          <label className="num"><span>Starts at (s)</span>
            <input className="field" type="number" min={0} step={0.1} value={+track.offset.toFixed(2)} onChange={(e) => p.onMusic(track.id, { offset: Math.max(0, +e.target.value) })} />
          </label>
          <p className="hint">Drag the track on the timeline to move it. Audio past the end of your video is cut off.</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="inspector">
      <header><h2>Project</h2></header>
      <Section title="Canvas">
        <Seg<Aspect> value={p.aspect} options={(Object.keys(ASPECTS) as Aspect[]).map((a) => ({ value: a, label: a }))} onChange={p.onAspect} />
        <p className="hint">Pick the format for where this will be posted. Select anything on the timeline or the preview to edit it. Drag text and stickers right on the preview.</p>
      </Section>
      <Section title="Shortcuts">
        <dl className="keys">
          <dt>Space</dt><dd>Play / pause</dd>
          <dt>S</dt><dd>Split at playhead</dd>
          <dt>Delete</dt><dd>Remove selected</dd>
          <dt>← →</dt><dd>Step 0.1 s</dd>
          <dt>Ctrl D</dt><dd>Duplicate</dd>
          <dt>Ctrl Z</dt><dd>Undo</dd>
          <dt>Ctrl Shift Z</dt><dd>Redo</dd>
        </dl>
      </Section>
    </div>
  );
}
