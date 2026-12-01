import { useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import mammoth from "mammoth";
import PdfViewer from "./PdfViewer";
import { download, loadPdf, pageText, pageToPng, readBuf } from "./pdfUtils";

type Tab = "view" | "edit" | "word" | "images" | "convert";

const TABS: { id: Tab; label: string; icon: string; blurb: string }[] = [
  { id: "view", label: "View", icon: "◧", blurb: "Open any PDF in a large, zoomable canvas." },
  { id: "edit", label: "Edit PDF", icon: "✎", blurb: "Merge, rotate, delete, extract pages, add watermarks." },
  { id: "word", label: "Word → PDF", icon: "W", blurb: "Turn .docx files into a clean PDF." },
  { id: "images", label: "Images → PDF", icon: "▣", blurb: "Combine photos and scans into one PDF." },
  { id: "convert", label: "PDF → Design", icon: "⇄", blurb: "Export text and page images, ready for InDesign." },
];

/** "1-3,5" -> [0,1,2,4] (zero-based, de-duplicated, within bounds) */
function parseRange(input: string, max: number): number[] {
  const out = new Set<number>();
  for (const part of input.split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

export default function DocsHub() {
  const [tab, setTab] = useState<Tab>("view");
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [name, setName] = useState("document.pdf");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [range, setRange] = useState("1");
  const [mark, setMark] = useState("CONFIDENTIAL");
  const [wordHtml, setWordHtml] = useState("");
  const [wordName, setWordName] = useState("document");
  const printRef = useRef<HTMLDivElement>(null);

  const current = TABS.find((t) => t.id === tab)!;

  const openPdf = async (f: File) => {
    setBytes(await readBuf(f));
    setName(f.name);
    setMsg("");
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setMsg("");
    try { await fn(); } catch (e) { setMsg(`Something went wrong: ${(e as Error).message}`); }
    setBusy("");
  };

  const edit = (label: string, fn: (doc: PDFDocument) => Promise<void> | void, note: string) =>
    run(label, async () => {
      if (!bytes) throw new Error("Open a PDF first.");
      const doc = await PDFDocument.load(bytes);
      await fn(doc);
      const out = await doc.save();
      setBytes(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer);
      setMsg(note);
    });

  const mergeWith = (files: FileList | null) =>
    files && edit("Merging", async (doc) => {
      for (const f of Array.from(files)) {
        const other = await PDFDocument.load(await readBuf(f));
        const pages = await doc.copyPages(other, other.getPageIndices());
        pages.forEach((p) => doc.addPage(p));
      }
    }, "Merged. Download when ready.");

  const rotate = () => edit("Rotating", (doc) => {
    doc.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + 90) % 360)));
  }, "Rotated all pages 90°.");

  const deletePages = () => edit("Deleting", (doc) => {
    const idx = parseRange(range, doc.getPageCount());
    if (!idx.length) throw new Error("Enter pages like 1-3,5");
    if (idx.length >= doc.getPageCount()) throw new Error("Can't delete every page.");
    [...idx].reverse().forEach((i) => doc.removePage(i));
  }, "Pages deleted.");

  const extractPages = () => edit("Extracting", async (doc) => {
    const idx = parseRange(range, doc.getPageCount());
    if (!idx.length) throw new Error("Enter pages like 1-3,5");
    const out = await PDFDocument.create();
    (await out.copyPages(doc, idx)).forEach((p) => out.addPage(p));
    // replace contents of doc with the extracted pages
    for (let i = doc.getPageCount() - 1; i >= 0; i--) doc.removePage(i);
    (await doc.copyPages(out, out.getPageIndices())).forEach((p) => doc.addPage(p));
  }, "Kept only the chosen pages.");

  const watermark = () => edit("Stamping", async (doc) => {
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const p of doc.getPages()) {
      const { width, height } = p.getSize();
      const size = Math.min(width, height) / 8;
      const w = font.widthOfTextAtSize(mark, size);
      p.drawText(mark, {
        x: width / 2 - (w / 2) * Math.cos(Math.PI / 4), y: height / 2 - (w / 2) * Math.sin(Math.PI / 4),
        size, font, color: rgb(0.8, 0.1, 0.3), opacity: 0.25, rotate: degrees(45),
      });
    }
  }, "Watermark added.");

  const imagesToPdf = (files: FileList | null) => files && run("Building PDF", async () => {
    const doc = await PDFDocument.create();
    for (const f of Array.from(files)) {
      const buf = await readBuf(f);
      const img = f.type === "image/png" ? await doc.embedPng(buf) : await doc.embedJpg(buf);
      const p = doc.addPage([img.width, img.height]);
      p.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    const out = await doc.save();
    setBytes(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer);
    setName("images.pdf");
    setTab("view");
    setMsg("Created from your images.");
  });

  const loadWord = (f?: File) => f && run("Reading Word file", async () => {
    const res = await mammoth.convertToHtml({ arrayBuffer: await readBuf(f) });
    setWordHtml(res.value);
    setWordName(f.name.replace(/\.docx?$/i, ""));
    setMsg(res.messages.length ? `${res.messages.length} formatting notes (some styles simplified).` : "");
  });

  const printWord = () => {
    const w = window.open("", "_blank");
    if (!w || !printRef.current) return;
    w.document.write(`<title>${wordName}</title><style>body{font:12pt Georgia,serif;max-width:700px;margin:40px auto;line-height:1.5}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px}</style>${printRef.current.innerHTML}`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  const exportImages = () => run("Rendering pages", async () => {
    if (!bytes) throw new Error("Open a PDF first.");
    const pdf = await loadPdf(bytes);
    const base = name.replace(/\.pdf$/i, "");
    for (let i = 1; i <= pdf.numPages; i++) download(await pageToPng(pdf, i, 2), `${base}-page-${String(i).padStart(2, "0")}.png`);
    setMsg(`Saved ${pdf.numPages} page image(s).`);
  });

  const exportText = (forInDesign: boolean) => run("Extracting text", async () => {
    if (!bytes) throw new Error("Open a PDF first.");
    const pdf = await loadPdf(bytes);
    const base = name.replace(/\.pdf$/i, "");
    let all = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const t = await pageText(pdf, i);
      all += forInDesign ? `<ASCII-WIN>\r\n<pstyle:Body>${t.replace(/\n/g, "\r\n<pstyle:Body>")}\r\n\r\n` : `--- Page ${i} ---\n${t}\n\n`;
    }
    if (forInDesign) all = "<ASCII-WIN>\r\n" + all.replace(/<ASCII-WIN>\r\n/g, "");
    download(new Blob([all], { type: "text/plain" }), `${base}${forInDesign ? "-indesign-tagged" : ""}.txt`);
    setMsg("Text exported.");
  });

  const saveCurrent = () => bytes && download(new Blob([bytes], { type: "application/pdf" }), name.replace(/(\.pdf)?$/i, "-edited.pdf"));

  const needsPdf = tab === "view" || tab === "edit" || tab === "convert";

  return (
    <div className="docs">
      <nav className="rail glass">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "rail-item active" : "rail-item"} onClick={() => setTab(t.id)}>
            <i>{t.icon}</i><span>{t.label}</span>
          </button>
        ))}
      </nav>

      <section className="stage glass">
        {needsPdf && <PdfViewer bytes={bytes} onPickFile={openPdf} />}
        {tab === "images" && !bytes && (
          <label className="dropzone">
            <input type="file" accept="image/png,image/jpeg" multiple hidden onChange={(e) => imagesToPdf(e.target.files)} />
            <div className="orb">▣</div>
            <strong>Drop images to build a PDF</strong>
            <span>PNG or JPG · pages follow selection order</span>
          </label>
        )}
        {tab === "images" && bytes && <PdfViewer bytes={bytes} onPickFile={openPdf} />}
        {tab === "word" && (wordHtml ? (
          <div className="paper"><div ref={printRef} dangerouslySetInnerHTML={{ __html: wordHtml }} /></div>
        ) : (
          <label className="dropzone">
            <input type="file" accept=".docx" hidden onChange={(e) => loadWord(e.target.files?.[0])} />
            <div className="orb">W</div>
            <strong>Drop a Word document</strong>
            <span>.docx · preview full-size, then save as PDF</span>
          </label>
        ))}
      </section>

      <aside className="panel glass">
        <h2>{current.label}</h2>
        <p className="hint">{current.blurb}</p>

        {tab === "view" && (
          <label className="btn">Open PDF<input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && openPdf(e.target.files[0])} /></label>
        )}

        {tab === "edit" && (<>
          <label className="btn">Open PDF<input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && openPdf(e.target.files[0])} /></label>
          <h3>Pages</h3>
          <input className="field" value={range} onChange={(e) => setRange(e.target.value)} placeholder="e.g. 1-3,5" />
          <div className="row">
            <button className="chip" disabled={!bytes || !!busy} onClick={extractPages}>Keep only</button>
            <button className="chip" disabled={!bytes || !!busy} onClick={deletePages}>Delete</button>
            <button className="chip" disabled={!bytes || !!busy} onClick={rotate}>Rotate ↻</button>
          </div>
          <h3>Merge</h3>
          <label className={bytes ? "btn" : "btn disabled"}>Add PDFs to end
            <input type="file" accept="application/pdf" multiple hidden disabled={!bytes} onChange={(e) => mergeWith(e.target.files)} />
          </label>
          <h3>Watermark</h3>
          <input className="field" value={mark} onChange={(e) => setMark(e.target.value)} />
          <button className="chip" disabled={!bytes || !!busy} onClick={watermark}>Stamp every page</button>
        </>)}

        {tab === "word" && (<>
          <label className="btn">Choose .docx<input type="file" accept=".docx" hidden onChange={(e) => loadWord(e.target.files?.[0])} /></label>
          <button className="btn primary" disabled={!wordHtml} onClick={printWord}>Save as PDF ⬇</button>
          <p className="hint">Opens your print dialog — choose “Save as PDF” as the destination.</p>
        </>)}

        {tab === "images" && (
          <label className="btn primary">Choose images<input type="file" accept="image/png,image/jpeg" multiple hidden onChange={(e) => imagesToPdf(e.target.files)} /></label>
        )}

        {tab === "convert" && (<>
          <label className="btn">Open PDF<input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && openPdf(e.target.files[0])} /></label>
          <h3>InDesign-ready</h3>
          <button className="chip" disabled={!bytes || !!busy} onClick={() => exportText(true)}>Tagged text (.txt)</button>
          <button className="chip" disabled={!bytes || !!busy} onClick={exportImages}>Page images (PNG, 2×)</button>
          <h3>Other</h3>
          <button className="chip" disabled={!bytes || !!busy} onClick={() => exportText(false)}>Plain text (.txt)</button>
          <p className="hint">Place the tagged text and images into InDesign. Fully editable .idml output needs a server step — planned.</p>
        </>)}

        {needsPdf || tab === "images" ? (
          <button className="btn primary" disabled={!bytes} onClick={saveCurrent}>Download PDF ⬇</button>
        ) : null}

        {busy && <p className="toast">⏳ {busy}…</p>}
        {msg && <p className="toast">{msg}</p>}
      </aside>
    </div>
  );
}
