import GradePanel from "../GradePanel";
import { Icon, Section, Seg, Slider } from "../ui";
import { ASPECTS, Aspect, Clip, MusicTrack, Motion, Selection, TextItem, TextStyle } from "./types";

interface Props {
  sel: Selection;
  clips: Clip[];
  texts: TextItem[];
  music: MusicTrack[];
  aspect: Aspect;
  onAspect: (a: Aspect) => void;
  onClip: (id: string, patch: Partial<Clip>) => void;
  onText: (id: string, patch: Partial<TextItem>) => void;
  onMusic: (id: string, patch: Partial<MusicTrack>) => void;
  onLookAll: (clip: Clip) => void;
  onDelete: () => void;
}

const MOTIONS: { value: Motion; label: string }[] = [
  { value: "none", label: "None" },
  { value: "zoom-in", label: "Zoom in" },
  { value: "zoom-out", label: "Zoom out" },
  { value: "pan-left", label: "Pan ←" },
  { value: "pan-right", label: "Pan →" },
];

export default function Inspector(p: Props) {
  const clip = p.sel?.kind === "clip" ? p.clips.find((c) => c.id === p.sel!.id) : undefined;
  const text = p.sel?.kind === "text" ? p.texts.find((c) => c.id === p.sel!.id) : undefined;
  const track = p.sel?.kind === "music" ? p.music.find((c) => c.id === p.sel!.id) : undefined;

  if (clip) {
    const isImage = clip.kind === "image";
    const dur = (clip.out - clip.in) / clip.speed;
    return (
      <div className="inspector">
        <header>
          <h2>{isImage ? "Image" : "Clip"}</h2>
          <button className="icon-btn danger" title="Delete" aria-label="Delete" onClick={p.onDelete}><Icon name="trash" /></button>
        </header>
        <GradePanel
          poster={clip.poster} adj={clip.adj} look={clip.look}
          onChange={(adj, look) => p.onClip(clip.id, { adj, look })}
          onApplyAll={() => p.onLookAll(clip)}
        />
        <Section title={isImage ? "Timing and motion" : "Speed, audio and motion"}>
          {isImage ? (
            <Slider label="Duration" min={1} max={30} step={0.5} unit=" s" value={+dur.toFixed(1)} onChange={(v) => p.onClip(clip.id, { out: v })} />
          ) : (
            <>
              <Slider label="Speed" min={0.25} max={4} step={0.25} unit="×" value={clip.speed} onChange={(v) => p.onClip(clip.id, { speed: v })} />
              <Slider label="Volume" min={0} max={1} step={0.05} value={clip.volume} onChange={(v) => p.onClip(clip.id, { volume: v })} />
            </>
          )}
          <div className="stack">
            <span className="mini-label">Camera motion</span>
            <div className="chips">
              {MOTIONS.map((m) => (
                <button key={m.value} className={"chip" + (clip.motion === m.value ? " on" : "")} aria-pressed={clip.motion === m.value}
                  onClick={() => p.onClip(clip.id, { motion: m.value })}>{m.label}</button>
              ))}
            </div>
          </div>
          <Slider label="Fade in" min={0} max={Math.max(0.5, Math.min(3, dur / 2))} step={0.1} unit=" s" value={clip.fadeIn} onChange={(v) => p.onClip(clip.id, { fadeIn: v })} />
          <Slider label="Fade out" min={0} max={Math.max(0.5, Math.min(3, dur / 2))} step={0.1} unit=" s" value={clip.fadeOut} onChange={(v) => p.onClip(clip.id, { fadeOut: v })} />
        </Section>
        <Section title="Frame">
          <Seg value={clip.fit} options={[{ value: "fill", label: "Fill" }, { value: "fit", label: "Fit" }]} onChange={(v) => p.onClip(clip.id, { fit: v })} />
          <button className={"btn ghost" + (clip.flip ? " on" : "")} onClick={() => p.onClip(clip.id, { flip: !clip.flip })}>
            <Icon name="flip" /> Mirror
          </button>
        </Section>
      </div>
    );
  }

  if (text) {
    return (
      <div className="inspector">
        <header><h2>Text</h2><button className="icon-btn danger" title="Delete text" aria-label="Delete text" onClick={p.onDelete}><Icon name="trash" /></button></header>
        <Section title="Content">
          <textarea className="field" rows={3} value={text.text} onChange={(e) => p.onText(text.id, { text: e.target.value })} />
        </Section>
        <Section title="Style">
          <Seg<TextStyle> value={text.style} options={[{ value: "plain", label: "Plain" }, { value: "outline", label: "Outline" }, { value: "box", label: "Box" }]}
            onChange={(v) => p.onText(text.id, { style: v })} />
          <label className="inline-row"><span>Colour</span>
            <input type="color" value={text.color} onChange={(e) => p.onText(text.id, { color: e.target.value })} />
          </label>
          <Slider label="Size" min={2} max={20} step={0.5} value={text.size} onChange={(v) => p.onText(text.id, { size: v })} />
          <Slider label="Vertical position" min={5} max={95} value={text.y} onChange={(v) => p.onText(text.id, { y: v })} />
        </Section>
        <Section title="Timing">
          <div className="two">
            <label className="num"><span>Start (s)</span>
              <input className="field" type="number" min={0} step={0.1} value={+text.start.toFixed(2)} onChange={(e) => p.onText(text.id, { start: Math.max(0, +e.target.value) })} />
            </label>
            <label className="num"><span>Duration (s)</span>
              <input className="field" type="number" min={0.3} step={0.1} value={+text.dur.toFixed(2)} onChange={(e) => p.onText(text.id, { dur: Math.max(0.3, +e.target.value) })} />
            </label>
          </div>
        </Section>
      </div>
    );
  }

  if (track) {
    return (
      <div className="inspector">
        <header><h2>Music</h2><button className="icon-btn danger" title="Remove track" aria-label="Remove track" onClick={p.onDelete}><Icon name="trash" /></button></header>
        <Section title={track.name}>
          <Slider label="Volume" min={0} max={1} step={0.05} value={track.volume} onChange={(v) => p.onMusic(track.id, { volume: v })} />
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
        <p className="hint">Pick the format for where this will be posted. Select a clip, image, text or track on the timeline to edit it.</p>
      </Section>
      <Section title="Shortcuts">
        <dl className="keys">
          <dt>Space</dt><dd>Play / pause</dd>
          <dt>S</dt><dd>Split at playhead</dd>
          <dt>Delete</dt><dd>Remove selected</dd>
          <dt>← →</dt><dd>Step 0.1 s</dd>
          <dt>Ctrl Z</dt><dd>Undo</dd>
          <dt>Ctrl Shift Z</dt><dd>Redo</dd>
        </dl>
      </Section>
    </div>
  );
}
