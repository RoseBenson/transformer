import Footer from "./Footer";

const VIDEO = [
  ["Timeline", "Add several clips, trim by dragging their edges, split at the playhead, reorder by dragging."],
  ["Looks", "Ten one-click looks, from Cinematic and Noir to Dreamy and Golden Hour, previewed on your own footage."],
  ["Colour grade", "Brightness, contrast, saturation, hue, warmth, a grade tint, vignette and a soft airbrush glow."],
  ["Text and music", "Titles in plain, outline or box styles, and music tracks placed anywhere on the timeline."],
  ["Speed and sound", "Slow a clip to a quarter speed or push it to four times. Set the volume per clip."],
  ["Formats", "Compose for 16:9, 9:16, 1:1 or 4:5, then export to MP4 or WebM."],
];

const DOCS: [string, string, string][] = [
  ["PDF", "InDesign (.idml)", "Editable text frames, one page per page"],
  ["PDF", "Word (.docx)", "Reading order kept, headings sized"],
  ["PDF", "Text, PNG or JPG", "Plain text, or every page as an image"],
  ["Word (.docx)", "PDF, HTML or text", "Full-size preview first"],
  ["Images", "PDF", "Combine photos and scans into one file"],
  ["PNG, JPG, WebP", "PNG, JPG, WebP", "Convert between formats, with quality control"],
  ["PDF", "Edited PDF", "Merge, split, keep or delete pages, rotate, number, watermark"],
];

const LIMITS = [
  "Export renders in real time. A thirty-second video takes thirty seconds, and the tab must stay open and visible.",
  "MP4 export works in Chrome, Edge and Safari. Firefox saves WebM instead.",
  "PDF to InDesign carries over text only. Images and vector artwork are not included.",
  "PDF to InDesign and Word need selectable text. A scanned PDF has to go through text recognition first.",
];

export default function About() {
  return (
    <>
      <header className="story-head">
        <p className="kicker">The Story</p>
        <h1 className="display xl">What Transformer does.</h1>
        <p className="standfirst">
          A single, considered place to shape video and to move documents from one form to another. Nothing to install and nothing to upload.
        </p>
      </header>
      <div className="rule-double" />

      <section className="prose two-col">
        <p className="dropcap">
          Making things for an audience rarely stays in one tool. A clip needs cutting, colouring and captioning. A brochure arrives as a PDF
          and has to become something a designer can open. A report is a Word file that must go out as a PDF by five o&rsquo;clock.
          Transformer gathers those jobs into one workspace with a calm, uncluttered face.
        </p>
        <p>
          It has two rooms. The Studio is a video editor built around a timeline: you assemble clips, finish them with a look, and send out
          a file ready to post. The Documents room is a set of converters and editors for the files that surround the work, each one with
          a large view so you can see exactly what you are changing before you save it.
        </p>
      </section>

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">I</span><h2>The Studio</h2></div>
        <dl className="spec">
          {VIDEO.map(([t, d]) => (
            <div key={t}><dt>{t}</dt><dd>{d}</dd></div>
          ))}
        </dl>
        <a className="cta" href="#/studio">Open the studio</a>
      </section>

      <blockquote className="pull">Your files never leave your device.</blockquote>

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">II</span><h2>The Documents</h2></div>
        <table className="ledger">
          <thead><tr><th>From</th><th>To</th><th>Notes</th></tr></thead>
          <tbody>
            {DOCS.map(([a, b, c]) => (
              <tr key={a + b}><td>{a}</td><td>{b}</td><td>{c}</td></tr>
            ))}
          </tbody>
        </table>
        <a className="cta" href="#/documents">Open documents</a>
      </section>

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">III</span><h2>Private by design</h2></div>
        <div className="prose two-col">
          <p>
            Transformer does its work inside your browser. When you open a video or a document, it is read on your own machine, edited there,
            and saved from there. There is no account, no upload and no server holding a copy.
          </p>
          <p>
            The practical result is speed, because nothing waits on a connection, and peace of mind for work that is not ready to be seen.
            Close the tab and the session is gone.
          </p>
        </div>
      </section>

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">IV</span><h2>Good to know</h2></div>
        <ul className="notes">
          {LIMITS.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </section>

      <section className="closer">
        <h2 className="display">Begin.</h2>
        <p>Drop a clip or a document. That is the whole setup.</p>
        <a className="cta inverse" href="#/studio">Open the studio</a>
      </section>

      <Footer />
    </>
  );
}
