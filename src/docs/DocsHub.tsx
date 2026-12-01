import { useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import JSZip from "jszip";
import mammoth from "mammoth";
import { Icon, IconName, Seg, Section, Slider } from "../ui";
import PdfViewer from "./PdfViewer";
import { buildDocx } from "./docx";
import { buildIdml } from "./idml";
import { download, loadPdf, pageLayout, pageText, pageToBlob, readBuf } from "./pdfUtils";

type Tab = "view" | "edit" | "word" | "images" | "convert";

const TABS: { id: Tab; label: string; icon: IconName; blurb: string }[] = [
  { id: "view", label: "Viewer", icon: "eye", blurb: "Open a PDF and read it full size." },
  { id: "edit", label: "Edit PDF", icon: "pen", blurb: "Merge, split, reorder, rotate, number and stamp pages." },
  { id: "word", label: "Word to PDF", icon: "file", blurb: "Preview a .docx, then save it as a PDF or export it as HTML or text." },
  { id: "images", label: "Images", icon: "image", blurb: "Combine images into a PDF, or convert between PNG, JPG and WebP." },
  { id: "convert", label: "Convert PDF", icon: "convert", blurb: "Turn a PDF into InDesign, Word, text or images." },
];

/** "1-3,5" becomes [0,1,2,4] (zero-based, unique, in bounds) */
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

const toBuf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
const stem = (n: string) => n.replace(/\.[^.]+$/, "");

interface Img { id: string; file: File; url: string }

export default function DocsHub() {
  const [tab, setTab] = useState<Tab>("view");
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [name, setName] = useState("document.pdf");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [range, setRange] = useState("1");
  const [mark, setMark] = useState("CONFIDENTIAL");
  const [wordHtml, setWordHtml] = useState("");
  const [wordName, setWordName] = useState("document");
  const [images, setImages] = useState<Img[]>([]);
  const [imgFmt, setImgFmt] = useState<"image/png" | "image/jpeg" | "image/webp">("image/jpeg");
  const [quality, setQuality] = useState(0.9);
  const [pageImg, setPageImg] = useState<"png" | "jpg">("png");
  const paperRef = useRef<HTMLDivElement>(null);

  const current = TABS.find((t) => t.id === tab)!;
  useEffect(() => () => images.forEach((i) => URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const openPdf = async (f: File) => {
    setBytes(await readBuf(f));
    setName(f.name);
    setNote(null);
  };

  const run = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label); setNote(null);
    try {
      const done = await fn();
      if (done) setNote({ ok: true, text: done });
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };

  const needPdf = () => { if (!bytes) throw new Error("Open a PDF first."); return bytes; };

  /** Apply an edit with pdf-lib and show the result in the viewer. */
  const edit = (label: string, fn: (doc: PDFDocument) => Promise<void> | void, done: string) =>
    run(label, async () => {
      const doc = await PDFDocument.load(needPdf());
      await fn(doc);
      setBytes(toBuf(await doc.save()));
      return done;
    });

  const pickPdf = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) void openPdf(f); e.target.value = ""; };

  // ---------- edit ----------
  const mergeWith = (files: FileList | null) => files && edit("Merging", async (doc) => {
    for (const f of Array.from(files)) {
      const other = await PDFDocument.load(await readBuf(f));
      (await doc.copyPages(other, other.getPageIndices())).forEach((p) => doc.addPage(p));
    }
  }, "Merged into the open document.");

  const rotate = () => edit("Rotating", (doc) => {
    doc.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + 90) % 360)));
  }, "Rotated every page by 90 degrees.");

  const pagesFromRange = (doc: PDFDocument) => {
    const idx = parseRange(range, doc.getPageCount());
    if (!idx.length) throw new Error("Enter pages such as 1-3, 5.");
    return idx;
  };

  const deletePages = () => edit("Deleting", (doc) => {
    const idx = pagesFromRange(doc);
    if (idx.length >= doc.getPageCount()) throw new Error("That would delete every page.");
    [...idx].reverse().forEach((i) => doc.removePage(i));
  }, "Pages deleted.");

  const keepPages = () => edit("Extracting", async (doc) => {
    const idx = pagesFromRange(doc);
    const out = await PDFDocument.create();
    (await out.copyPages(doc, idx)).forEach((p) => out.addPage(p));
    for (let i = doc.getPageCount() - 1; i >= 0; i--) doc.removePage(i);
    (await doc.copyPages(out, out.getPageIndices())).forEach((p) => doc.addPage(p));
  }, "Kept only the chosen pages.");

  const reverse = () => edit("Reordering", async (doc) => {
    const n = doc.getPageCount();
    const pages = await doc.copyPages(doc, Array.from({ length: n }, (_, i) => n - 1 - i));
    for (let i = n - 1; i >= 0; i--) doc.removePage(i);
    pages.forEach((p) => doc.addPage(p));
  }, "Page order reversed.");

  const numberPages = () => edit("Numbering", async (doc) => {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const all = doc.getPages();
    all.forEach((p, i) => {
      const t = `${i + 1} / ${all.length}`;
      const { width } = p.getSize();
      p.drawText(t, { x: width / 2 - font.widthOfTextAtSize(t, 10) / 2, y: 22, size: 10, font, color: rgb(0.3, 0.3, 0.3) });
    });
  }, "Page numbers added.");

  const watermark = () => edit("Stamping", async (doc) => {
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const p of doc.getPages()) {
      const { width, height } = p.getSize();
      const size = Math.min(width, height) / 8;
      const w = font.widthOfTextAtSize(mark, size);
      p.drawText(mark, {
        x: width / 2 - (w / 2) * Math.cos(Math.PI / 4), y: height / 2 - (w / 2) * Math.sin(Math.PI / 4),
        size, font, color: rgb(0.8, 0.1, 0.2), opacity: 0.22, rotate: degrees(45),
      });
    }
  }, "Watermark added.");

  const splitAll = () => run("Splitting", async () => {
    const src = await PDFDocument.load(needPdf());
    const zip = new JSZip();
    for (let i = 0; i < src.getPageCount(); i++) {
      const d = await PDFDocument.create();
      (await d.copyPages(src, [i])).forEach((p) => d.addPage(p));
      zip.file(`${stem(name)}-page-${String(i + 1).padStart(2, "0")}.pdf`, await d.save());
    }
    download(await zip.generateAsync({ type: "blob" }), `${stem(name)}-pages.zip`);
    return `Saved ${src.getPageCount()} single-page PDFs as a zip.`;
  });

  const savePdf = () => bytes && download(new Blob([bytes], { type: "application/pdf" }), `${stem(name)}-edited.pdf`);

  // ---------- word ----------
  const loadWord = (f?: File) => f && run("Reading document", async () => {
    const res = await mammoth.convertToHtml({ arrayBuffer: await readBuf(f) });
    setWordHtml(res.value);
    setWordName(stem(f.name));
    return res.messages.length ? `Loaded. ${res.messages.length} complex styles were simplified.` : "Loaded.";
  });

  const printWord = () => {
    const w = window.open("", "_blank");
    if (!w || !paperRef.current) return;
    w.document.write(`<title>${wordName}</title><style>body{font:12pt Georgia,serif;max-width:700px;margin:40px auto;line-height:1.5}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px}</style>${paperRef.current.innerHTML}`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };
  const wordHtmlFile = () => download(new Blob([`<!doctype html><meta charset="utf-8"><title>${wordName}</title>${wordHtml}`], { type: "text/html" }), `${wordName}.html`);
  const wordTextFile = () => download(new Blob([paperRef.current?.innerText ?? ""], { type: "text/plain" }), `${wordName}.txt`);

  // ---------- images ----------
  const addImages = (files: FileList | null) => {
    if (!files) return;
    const add = Array.from(files).filter((f) => f.type.startsWith("image/")).map((file) => ({ id: Math.random().toString(36).slice(2), file, url: URL.createObjectURL(file) }));
    setImages((x) => [...x, ...add]);
  };
  const dropImage = (id: string) => setImages((x) => x.filter((i) => i.id !== id));

  const toCanvas = async (f: File) => {
    const bmp = await createImageBitmap(f);
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0);
    return c;
  };

  const imagesToPdf = () => run("Building PDF", async () => {
    if (!images.length) throw new Error("Add some images first.");
    const doc = await PDFDocument.create();
    for (const { file } of images) {
      let img;
      if (file.type === "image/png") img = await doc.embedPng(await readBuf(file));
      else if (file.type === "image/jpeg") img = await doc.embedJpg(await readBuf(file));
      else {
        const c = await toCanvas(file);
        const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.92));
        img = await doc.embedJpg(await blob.arrayBuffer());
      }
      doc.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    setBytes(toBuf(await doc.save()));
    setName("images.pdf");
    setTab("view");
    return `Created a ${images.length}-page PDF.`;
  });

  const convertImages = () => run("Converting", async () => {
    if (!images.length) throw new Error("Add some images first.");
    const ext = imgFmt === "image/png" ? "png" : imgFmt === "image/webp" ? "webp" : "jpg";
    const outs: { name: string; blob: Blob }[] = [];
    for (const { file } of images) {
      const c = await toCanvas(file);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), imgFmt, quality));
      outs.push({ name: `${stem(file.name)}.${ext}`, blob });
    }
    if (outs.length === 1) download(outs[0].blob, outs[0].name);
    else {
      const zip = new JSZip();
      outs.forEach((o) => zip.file(o.name, o.blob));
      download(await zip.generateAsync({ type: "blob" }), "converted-images.zip");
    }
    return `Converted ${outs.length} image${outs.length > 1 ? "s" : ""} to ${ext.toUpperCase()}.`;
  });

  // ---------- convert from PDF ----------
  const layouts = async () => {
    const pdf = await loadPdf(needPdf());
    const out = [];
    for (let i = 1; i <= pdf.numPages; i++) out.push(await pageLayout(pdf, i));
    if (!out.some((p) => p.blocks.length)) throw new Error("No selectable text found. This looks like a scanned PDF.");
    return out;
  };

  const toIdml = () => run("Building InDesign file", async () => {
    const pages = await layouts();
    download(await buildIdml(pages, stem(name)), `${stem(name)}.idml`);
    return `Exported ${pages.length} page${pages.length > 1 ? "s" : ""} as editable InDesign text frames.`;
  });

  const toDocx = () => run("Building Word file", async () => {
    const pages = await layouts();
    download(await buildDocx(pages), `${stem(name)}.docx`);
    return "Exported as a Word document.";
  });

  const toText = () => run("Extracting text", async () => {
    const pdf = await loadPdf(needPdf());
    let all = "";
    for (let i = 1; i <= pdf.numPages; i++) all += `--- Page ${i} ---\n${await pageText(pdf, i)}\n\n`;
    download(new Blob([all], { type: "text/plain" }), `${stem(name)}.txt`);
    return "Text exported.";
  });

  const toImages = () => run("Rendering pages", async () => {
    const pdf = await loadPdf(needPdf());
    const zip = new JSZip();
    const type = pageImg === "png" ? "image/png" : "image/jpeg";
    for (let i = 1; i <= pdf.numPages; i++) zip.file(`${stem(name)}-page-${String(i).padStart(2, "0")}.${pageImg}`, await pageToBlob(pdf, i, 2, type));
    download(await zip.generateAsync({ type: "blob" }), `${stem(name)}-images.zip`);
    return `Saved ${pdf.numPages} page image${pdf.numPages > 1 ? "s" : ""} as a zip.`;
  });

  const showsPdf = tab === "view" || tab === "edit" || tab === "convert";
  const off = !bytes || !!busy;

  return (
    <div className="docs">
      <nav className="rail">
        {TABS.map((t) => (
          <button key={t.id} className={"rail-item" + (tab === t.id ? " on" : "")} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </button>
        ))}
      </nav>

      <section className="stage">
        {showsPdf && <PdfViewer bytes={bytes} onPickFile={openPdf} />}

        {tab === "word" && (wordHtml
          ? <div className="paper-wrap"><div className="paper" ref={paperRef} dangerouslySetInnerHTML={{ __html: wordHtml }} /></div>
          : (
            <label className="dropzone">
              <input type="file" accept=".docx" hidden onChange={(e) => { loadWord(e.target.files?.[0]); e.target.value = ""; }} />
              <Icon name="file" size={28} />
              <strong>Drop a Word document</strong>
              <span>.docx files open as a full-size preview</span>
            </label>
          ))}

        {tab === "images" && (images.length === 0 ? (
          <label className="dropzone">
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} />
            <Icon name="image" size={28} />
            <strong>Drop images here</strong>
            <span>PNG, JPG or WebP. Order here becomes page order.</span>
          </label>
        ) : (
          <div className="img-grid">
            {images.map((im, i) => (
              <figure key={im.id}>
                <img src={im.url} alt={im.file.name} />
                <figcaption><b>{i + 1}</b> {im.file.name}</figcaption>
                <button className="icon-btn" onClick={() => dropImage(im.id)} title="Remove"><Icon name="x" size={14} /></button>
              </figure>
            ))}
          </div>
        ))}
      </section>

      <aside className="inspector">
        <header><h2>{current.label}</h2></header>
        <p className="hint pad">{current.blurb}</p>

        {showsPdf && (
          <Section title="Document">
            <label className="btn"><Icon name="upload" /> {bytes ? "Open another PDF" : "Open PDF"}
              <input type="file" accept="application/pdf" hidden onChange={pickPdf} />
            </label>
            {bytes && <p className="hint filename">{name}</p>}
          </Section>
        )}

        {tab === "edit" && (<>
          <Section title="Pages">
            <input className="field" value={range} onChange={(e) => setRange(e.target.value)} placeholder="e.g. 1-3, 5" />
            <div className="row">
              <button className="btn" disabled={off} onClick={keepPages}>Keep only</button>
              <button className="btn" disabled={off} onClick={deletePages}>Delete</button>
            </div>
            <div className="row">
              <button className="btn" disabled={off} onClick={rotate}><Icon name="rotate" /> Rotate</button>
              <button className="btn" disabled={off} onClick={reverse}>Reverse</button>
            </div>
          </Section>
          <Section title="Combine &amp; split">
            <label className={"btn" + (off ? " disabled" : "")}><Icon name="merge" /> Merge PDFs
              <input type="file" accept="application/pdf" multiple hidden disabled={off} onChange={(e) => { mergeWith(e.target.files); e.target.value = ""; }} />
            </label>
            <button className="btn" disabled={off} onClick={splitAll}><Icon name="layers" /> Split into pages</button>
          </Section>
          <Section title="Mark up">
            <button className="btn" disabled={off} onClick={numberPages}><Icon name="hash" /> Add page numbers</button>
            <input className="field" value={mark} onChange={(e) => setMark(e.target.value)} />
            <button className="btn" disabled={off} onClick={watermark}><Icon name="stamp" /> Stamp watermark</button>
          </Section>
        </>)}

        {tab === "word" && (
          <Section title="Document">
            <label className="btn"><Icon name="upload" /> {wordHtml ? "Open another" : "Open .docx"}
              <input type="file" accept=".docx" hidden onChange={(e) => { loadWord(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <button className="btn primary" disabled={!wordHtml} onClick={printWord}><Icon name="download" /> Save as PDF</button>
            <p className="hint">Your browser's print dialog opens. Choose Save as PDF as the destination.</p>
            <div className="row">
              <button className="btn" disabled={!wordHtml} onClick={wordHtmlFile}>HTML</button>
              <button className="btn" disabled={!wordHtml} onClick={wordTextFile}>Plain text</button>
            </div>
          </Section>
        )}

        {tab === "images" && (<>
          <Section title="Images">
            <label className="btn"><Icon name="plus" /> Add images
              <input type="file" accept="image/*" multiple hidden onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} />
            </label>
            <p className="hint">{images.length} selected</p>
          </Section>
          <Section title="Make a PDF">
            <button className="btn primary" disabled={!images.length || !!busy} onClick={imagesToPdf}><Icon name="file" /> Create PDF</button>
          </Section>
          <Section title="Convert format">
            <Seg value={imgFmt} options={[{ value: "image/jpeg", label: "JPG" }, { value: "image/png", label: "PNG" }, { value: "image/webp", label: "WebP" }]} onChange={setImgFmt} />
            {imgFmt !== "image/png" && <Slider label="Quality" min={0.3} max={1} step={0.05} value={quality} onChange={setQuality} />}
            <button className="btn" disabled={!images.length || !!busy} onClick={convertImages}><Icon name="convert" /> Convert {images.length > 1 ? "all" : ""}</button>
          </Section>
        </>)}

        {tab === "convert" && (
          <>
            <Section title="Design">
              <button className="btn primary" disabled={off} onClick={toIdml}><Icon name="layers" /> InDesign (.idml)</button>
              <p className="hint">One page per PDF page with live, editable text frames in their original positions. Images and vector art are not included.</p>
            </Section>
            <Section title="Documents">
              <button className="btn" disabled={off} onClick={toDocx}><Icon name="file" /> Word (.docx)</button>
              <button className="btn" disabled={off} onClick={toText}><Icon name="type" /> Plain text (.txt)</button>
            </Section>
            <Section title="Images">
              <Seg value={pageImg} options={[{ value: "png", label: "PNG" }, { value: "jpg", label: "JPG" }]} onChange={setPageImg} />
              <button className="btn" disabled={off} onClick={toImages}><Icon name="image" /> Pages to images (.zip)</button>
            </Section>
          </>
        )}

        {showsPdf && tab !== "convert" && (
          <div className="foot">
            <button className="btn primary" disabled={!bytes} onClick={savePdf}><Icon name="download" /> Download PDF</button>
          </div>
        )}

        {busy && <div className="note"><span className="spinner" /> {busy}…</div>}
        {note && <div className={"note " + (note.ok ? "ok" : "bad")} onClick={() => setNote(null)}>{note.text}</div>}
      </aside>
    </div>
  );
}
