import { Icon, Section, Seg, Slider } from "../ui";
import { Adjust, NEUTRAL, PRESETS, cssFilter } from "./presets";
import { ASPECTS, Aspect, Clip, MusicTrack, Selection, TextItem, TextStyle } from "./types";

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

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number }[] = [
  { key: "brightness", label: "Brightness", min: 20, max: 200 },
  { key: "contrast", label: "Contrast", min: 20, max: 200 },
  { key: "saturate", label: "Saturation", min: 0, max: 300 },
  { key: "hue", label: "Hue", min: -180, max: 180 },
  { key: "sepia", label: "Warmth", min: 0, max: 100 },
  { key: "grayscale", label: "Monochrome", min: 0, max: 100 },
  { key: "blur", label: "Blur", min: 0, max: 12 },
  { key: "glow", label: "Airbrush", min: 0, max: 100 },
  { key: "vignette", label: "Vignette", min: 0, max: 100 },
  { key: "tintAmount", label: "Grade strength", min: 0, max: 60 },
];

export default function Inspector(p: Props) {
  const clip = p.sel?.kind === "clip" ? p.clips.find((c) => c.id === p.sel!.id) : undefined;
  const text = p.sel?.kind === "text" ? p.texts.find((c) => c.id === p.sel!.id) : undefined;
  const track = p.sel?.kind === "music" ? p.music.find((c) => c.id === p.sel!.id) : undefined;

  if (clip) {
    const setAdj = (patch: Partial<Adjust>) => p.onClip(clip.id, { adj: { ...clip.adj, ...patch }, look: "Custom" });
    return (
      <div className="inspector">
        <header><h2>Clip</h2><button className="icon-btn danger" title="Delete clip" onClick={p.onDelete}><Icon name="trash" /></button></header>
        <Section title="Looks">
          <div className="looks">
            {PRESETS.map((pr) => {
              const a = { ...NEUTRAL, ...pr.values };
              return (
                <button key={pr.name} className={"look" + (clip.look === pr.name ? " on" : "")}
                  onClick={() => p.onClip(clip.id, { adj: a, look: pr.name })}>
                  <div className="look-thumb">
                    <div className="look-img" style={{ backgroundImage: `url(${clip.poster})`, filter: cssFilter(a) }} />
                    {a.tintAmount > 0 && <div className="look-tint" style={{ background: a.tint, opacity: a.tintAmount / 100 }} />}
                    {a.vignette > 0 && <div className="look-tint" style={{ background: `radial-gradient(transparent 40%, rgba(0,0,0,${a.vignette / 100}))` }} />}
                  </div>
                  <span>{pr.name}</span>
                </button>
              );
            })}
          </div>
          <button className="btn ghost" onClick={() => p.onLookAll(clip)}>Apply to all clips</button>
        </Section>
        <Section title="Adjust">
          {SLIDERS.map((s) => (
            <Slider key={s.key} label={s.label} min={s.min} max={s.max} value={clip.adj[s.key] as number}
              onChange={(v) => setAdj({ [s.key]: v })} />
          ))}
          <label className="inline-row"><span>Grade colour</span>
            <input type="color" value={clip.adj.tint} onChange={(e) => setAdj({ tint: e.target.value })} />
          </label>
        </Section>
        <Section title="Speed &amp; audio">
          <Slider label="Speed" min={0.25} max={4} step={0.25} unit="×" value={clip.speed} onChange={(v) => p.onClip(clip.id, { speed: v })} />
          <Slider label="Volume" min={0} max={1} step={0.05} value={clip.volume} onChange={(v) => p.onClip(clip.id, { volume: v })} />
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
        <header><h2>Text</h2><button className="icon-btn danger" title="Delete text" onClick={p.onDelete}><Icon name="trash" /></button></header>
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
        <header><h2>Music</h2><button className="icon-btn danger" title="Remove track" onClick={p.onDelete}><Icon name="trash" /></button></header>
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
        <p className="hint">Pick the format for where this will be posted. Select a clip, text or track on the timeline to edit it.</p>
      </Section>
      <Section title="Shortcuts">
        <dl className="keys">
          <dt>Space</dt><dd>Play / pause</dd>
          <dt>S</dt><dd>Split at playhead</dd>
          <dt>Delete</dt><dd>Remove selected</dd>
          <dt>← →</dt><dd>Step 0.1 s</dd>
        </dl>
      </Section>
    </div>
  );
}
