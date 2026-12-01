import { useEffect, useRef, useState } from "react";
import { Comfort, DEFAULT_COMFORT, applyComfort, loadComfort } from "./comfort";

function Group<T extends string>(p: {
  legend: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend>{p.legend}</legend>
      <div className="comfort-opts">
        {p.options.map((o) => (
          <button key={o.value} aria-pressed={p.value === o.value} onClick={() => p.onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

export default function ComfortMenu() {
  const [open, setOpen] = useState(false);
  const [c, setC] = useState<Comfort>(loadComfort);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { applyComfort(c); }, [c]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const set = <K extends keyof Comfort>(k: K, v: Comfort[K]) => setC((x) => ({ ...x, [k]: v }));

  return (
    <div className="comfort" ref={ref}>
      <button className="comfort-btn" aria-expanded={open} aria-controls="comfort-pop" onClick={() => setOpen(!open)}>
        <b aria-hidden>Aa</b> Reading
      </button>
      {open && (
        <div className="comfort-pop" id="comfort-pop" role="dialog" aria-label="Reading comfort">
          <h2>Reading comfort</h2>
          <p>Choose what is easiest on your eyes. Your choices are remembered on this device.</p>
          <Group legend="Text size" value={c.size} onChange={(v) => set("size", v)}
            options={[{ value: "default", label: "Default" }, { value: "large", label: "Large" }, { value: "larger", label: "Larger" }]} />
          <Group legend="Typeface" value={c.font} onChange={(v) => set("font", v)}
            options={[{ value: "standard", label: "Standard" }, { value: "readable", label: "Easy to read" }]} />
          <Group legend="Spacing" value={c.spacing} onChange={(v) => set("spacing", v)}
            options={[{ value: "normal", label: "Normal" }, { value: "roomy", label: "Roomy" }]} />
          <Group legend="Contrast" value={c.contrast} onChange={(v) => set("contrast", v)}
            options={[{ value: "standard", label: "Standard" }, { value: "high", label: "High" }]} />
          <button className="comfort-reset" onClick={() => setC(DEFAULT_COMFORT)}>Reset to default</button>
        </div>
      )}
    </div>
  );
}
