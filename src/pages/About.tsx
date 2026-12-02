import Footer from "./Footer";

const VIDEO = [
  ["Video and images", "Put clips, still images and colour backgrounds on one timeline. Trim by dragging edges, split at the playhead, reorder, duplicate and undo."],
  ["Looks and grade", "Sixteen one-click looks and a full grade: highlights, shadows, fade, temperature, tint, sharpen, vignette, film grain and an airbrush glow."],
  ["Transitions and layers", "Crossfades, dips, pushes and wipes between clips, plus a layer above the video for picture-in-picture, with green-screen removal."],
  ["Text, shapes and stickers", "Eight text styles in six typefaces with animated entrances, plus shapes and image stickers. Drag, resize and rotate them right on the preview."],
  ["Library and captions", "A media bin, gradient backgrounds, voiceover recording from your microphone, and caption import from .srt files."],
  ["Sound and export", "Music with waveforms and fades, clip speed from a quarter to four times, and export at 720p or 1080p, 24, 30 or 60 frames, as MP4 or WebM."],
];

const PHOTO = [
  ["Adjust", "The same looks and grade as the Studio, applied to a still photo."],
  ["Crop and rotate", "Crop to common ratios or freehand, rotate in quarter turns and flip."],
  ["Remove object", "Paint over a small object, blemish or wire and let go. Transformer fills the gap from the surrounding picture."],
  ["Clone and smooth", "Copy one area over another, or airbrush skin and texture where you paint."],
  ["Eraser and magic erase", "Rub pixels to transparent, or click a colour to remove it from a plain background."],
  ["Save and share", "Export JPG, PNG or WebP, or send the result straight to the video Studio."],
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
  "Remove object is best for small things. For a large area, use Clone, which gives you control over what goes in.",
  "Photos are scaled to 3000 pixels on the longest side while you edit, to keep the tools quick.",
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
          A single, considered place to shape video, retouch photographs and move documents from one form to another. Nothing to install and nothing to upload.
        </p>
      </header>
      <div className="rule-double" />

      <section className="prose two-col">
        <p>
          Making things for an audience rarely stays in one tool. A clip needs cutting, colouring and captioning. A brochure arrives as a PDF
          and has to become something a designer can open. A report is a Word file that must go out as a PDF by five o&rsquo;clock.
          Transformer gathers those jobs into one workspace with a calm, uncluttered face.
        </p>
        <p>
          It has three rooms. The Studio is a video editor built around a timeline: you assemble clips and images, finish them with a look, and
          send out a file ready to post. The Photos room is for single images: grade them, crop them and take things out. The Documents room is a
          set of converters and editors for the files that surround the work, each with a large view so you can see exactly what you are changing
          before you save it.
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

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">II</span><h2>The Photos</h2></div>
        <dl className="spec">
          {PHOTO.map(([t, d]) => (
            <div key={t}><dt>{t}</dt><dd>{d}</dd></div>
          ))}
        </dl>
        <a className="cta" href="#/photos">Open photos</a>
      </section>

      <blockquote className="pull">Your files never leave your device.</blockquote>

      <section className="chapter">
        <div className="chapter-head"><span className="numeral">III</span><h2>The Documents</h2></div>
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
        <div className="chapter-head"><span className="numeral">IV</span><h2>Private by design</h2></div>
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
        <div className="chapter-head"><span className="numeral">V</span><h2>Good to know</h2></div>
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
