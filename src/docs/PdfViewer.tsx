import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Icon } from "../ui";
import { loadPdf, renderPage } from "./pdfUtils";

interface Props { bytes: ArrayBuffer | null; onPickFile?: (f: File) => void }

function Thumb({ pdf, n, active, onClick }: { pdf: PDFDocumentProxy; n: number; active: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { void renderPage(pdf, n, 0.28, el); io.disconnect(); }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [pdf, n]);
  return (
    <button className={"thumb" + (active ? " on" : "")} onClick={onClick}>
      <canvas ref={ref} width={80} height={104} />
      <span>{n}</span>
    </button>
  );
}

export default function PdfViewer({ bytes, onPickFile }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1.3);
  const [drag, setDrag] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dpr = window.devicePixelRatio || 1;

  useEffect(() => {
    let live = true;
    if (!bytes) { setPdf(null); return; }
    loadPdf(bytes).then((p) => { if (live) { setPdf(p); setPage((n) => Math.min(Math.max(n, 1), p.numPages)); } });
    return () => { live = false; };
  }, [bytes]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!pdf || !c) return;
    void renderPage(pdf, page, zoom * dpr, c).then(() => { c.style.width = `${c.width / dpr}px`; });
  }, [pdf, page, zoom, dpr]);

  if (!pdf) {
    return (
      <label className={"dropzone" + (drag ? " over" : "")}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) onPickFile?.(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && onPickFile?.(e.target.files[0])} />
        <Icon name="file" size={28} />
        <strong>Drop a PDF here</strong>
        <span>or browse your files</span>
      </label>
    );
  }

  const pages = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  return (
    <div className="viewer">
      <div className="thumbs">
        {pages.map((n) => <Thumb key={n} pdf={pdf} n={n} active={n === page} onClick={() => setPage(n)} />)}
      </div>
      <div className="viewer-main">
        <div className="viewer-bar">
          <button className="icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevronLeft" /></button>
          <span className="tabular">{page} / {pdf.numPages}</span>
          <button className="icon-btn" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}><Icon name="chevronRight" /></button>
          <span className="spacer" />
          <button className="icon-btn" onClick={() => setZoom(Math.max(0.4, zoom - 0.2))}><Icon name="minus" /></button>
          <span className="tabular">{Math.round(zoom * 100)}%</span>
          <button className="icon-btn" onClick={() => setZoom(Math.min(4, zoom + 0.2))}><Icon name="plus" /></button>
        </div>
        <div className="viewer-scroll"><canvas ref={canvasRef} /></div>
      </div>
    </div>
  );
}
