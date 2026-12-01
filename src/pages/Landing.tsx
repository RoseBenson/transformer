import Footer from "./Footer";

function Cover() {
  return (
    <svg className="cover-art" viewBox="0 0 440 540" role="img" aria-label="A video frame above a timeline, beside a document page">
      <rect x="0.5" y="0.5" width="439" height="539" fill="none" stroke="#111" />
      {/* video frame */}
      <rect x="40" y="40" width="190" height="300" fill="#111" />
      <path d="M118 160 168 190 118 220Z" fill="none" stroke="#f6f3ee" strokeWidth="1.5" />
      <text x="52" y="320" fill="#f6f3ee" fontFamily="Bodoni Moda, serif" fontSize="13" letterSpacing="3">9:16</text>
      {/* document page */}
      <rect x="196" y="96" width="204" height="270" fill="#fbfaf7" stroke="#111" />
      <rect x="218" y="124" width="92" height="9" fill="#111" />
      {[158, 174, 190, 206, 222, 254, 270, 286].map((y, i) => (
        <rect key={y} x="218" y={y} width={i % 3 === 2 ? 110 : 160} height="3" fill="#cfc9bd" />
      ))}
      <rect x="218" y="320" width="64" height="22" fill="none" stroke="#111" />
      <text x="228" y="335" fontFamily="Inter, sans-serif" fontSize="8" letterSpacing="1.5" fill="#111">.IDML</text>
      {/* timeline */}
      <line x1="40" y1="396" x2="400" y2="396" stroke="#111" />
      <rect x="40" y="410" width="120" height="28" fill="#111" />
      <rect x="164" y="410" width="90" height="28" fill="#8a867c" />
      <rect x="258" y="410" width="142" height="28" fill="#111" />
      <rect x="84" y="446" width="104" height="16" fill="#cfc9bd" />
      <rect x="40" y="470" width="260" height="16" fill="#dad5ca" />
      <line x1="214" y1="388" x2="214" y2="500" stroke="#b1122b" strokeWidth="1.5" />
      <text x="40" y="516" fontFamily="Inter, sans-serif" fontSize="8" letterSpacing="2.5" fill="#55524c">TIMELINE</text>
    </svg>
  );
}

const CONTENTS = [
  { n: "01", title: "The Studio", note: "Cut, grade and caption video", href: "#/studio" },
  { n: "02", title: "The Photos", note: "Grade, crop and retouch images", href: "#/photos" },
  { n: "03", title: "The Documents", note: "Convert, edit and prepare files", href: "#/documents" },
  { n: "04", title: "The Story", note: "What Transformer is and does", href: "#/story" },
];

const FEATURES = [
  {
    n: "I", title: "Edit",
    body: "A timeline for video, images and backgrounds, with transitions, animated text, shapes, stickers, voiceover and music. Sixteen looks and a full colour grade, in any format from widescreen to vertical.",
  },
  {
    n: "II", title: "Retouch",
    body: "Take objects out of a photo, clone over flaws, smooth skin, erase a background and crop. Every step can be undone, and the finished image can go straight onto your timeline.",
  },
  {
    n: "III", title: "Convert",
    body: "Turn a PDF into editable InDesign pages, a Word document, plain text or images. Merge, split, rotate and stamp PDFs. Convert images between formats. Everything stays on your device.",
  },
];

export default function Landing() {
  return (
    <>
      <div className="strip"><span>Video, Photos &amp; Documents</span><span>Vol. 1 &middot; 2026</span><span>Private by design</span></div>

      <h1 className="masthead">Transformer</h1>
      <div className="rule-double" />

      <section className="hero">
        <div className="hero-copy">
          <p className="kicker">The creative toolkit</p>
          <h2 className="display">Turn anything into something worth sharing.</h2>
          <p className="lede">
            Transformer is one quiet workspace for the things you make and the files you need to move: edit and grade video, retouch
            photographs, then convert, edit and prepare documents, without leaving the page.
          </p>
          <div className="cta-row">
            <a className="cta" href="#/studio">Enter the studio</a>
            <a className="cta ghost" href="#/photos">Open photos</a>
          </div>
        </div>
        <div className="hero-art"><Cover /></div>
      </section>

      <section className="contents">
        <h3 className="label">In this issue</h3>
        <ul>
          {CONTENTS.map((c) => (
            <li key={c.n}>
              <a href={c.href}>
                <span className="n">{c.n}</span>
                <span className="t">{c.title}</span>
                <span className="leader" />
                <span className="d">{c.note}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="features">
        {FEATURES.map((f) => (
          <article key={f.n}>
            <span className="numeral">{f.n}</span>
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </article>
        ))}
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
