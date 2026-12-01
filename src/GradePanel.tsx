import { Section, Slider } from "./ui";
import { Adjust, GRADE_SLIDERS, NEUTRAL, PRESETS, cssFilter } from "./video/presets";

interface Props {
  poster: string;
  adj: Adjust;
  look: string;
  onChange: (adj: Adjust, look: string) => void;
  onApplyAll?: () => void;
}

const GROUPS: { id: "light" | "colour" | "finish"; title: string }[] = [
  { id: "light", title: "Light" },
  { id: "colour", title: "Colour" },
  { id: "finish", title: "Finish" },
];

/** Looks gallery and grading sliders, shared by the video and photo editors. */
export default function GradePanel({ poster, adj, look, onChange, onApplyAll }: Props) {
  const set = (patch: Partial<Adjust>) => onChange({ ...adj, ...patch }, "Custom");
  return (
    <>
      <Section title="Looks">
        <div className="looks">
          {PRESETS.map((pr) => {
            const a = { ...NEUTRAL, ...pr.values };
            return (
              <button key={pr.name} className={"look" + (look === pr.name ? " on" : "")} onClick={() => onChange(a, pr.name)}>
                <div className="look-thumb">
                  <div className="look-img" style={{ backgroundImage: `url(${poster})`, filter: cssFilter(a) }} />
                  {a.tintAmount > 0 && <div className="look-tint" style={{ background: a.tint, opacity: a.tintAmount / 100 }} />}
                  {a.vignette > 0 && <div className="look-tint" style={{ background: `radial-gradient(transparent 40%, rgba(0,0,0,${a.vignette / 100}))` }} />}
                </div>
                <span>{pr.name}</span>
              </button>
            );
          })}
        </div>
        {onApplyAll && <button className="btn ghost" onClick={onApplyAll}>Apply to all clips</button>}
      </Section>
      {GROUPS.map((g) => (
        <Section key={g.id} title={g.title}>
          {GRADE_SLIDERS.filter((s) => s.group === g.id).map((s) => (
            <Slider key={s.key} label={s.label} min={s.min} max={s.max} value={adj[s.key] as number} onChange={(v) => set({ [s.key]: v })} />
          ))}
          {g.id === "colour" && (
            <label className="inline-row"><span>Grade colour</span>
              <input type="color" value={adj.tint} onChange={(e) => set({ tint: e.target.value })} />
            </label>
          )}
        </Section>
      ))}
    </>
  );
}
