import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdf, renderPage } from "./pdfUtils";

interface Props { bytes: ArrayBuffer | null; onPickFile?: (f: File) => void }

export default function PdfViewer({ bytes, onPickFile }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1.4);
  const [drag, setDrag] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    if (!bytes) { setPdf(null); return; }
    loadPdf(bytes).then((p) => { if (live) { setPdf(p); setPage((n) => Math.min(n, p.numPages) || 1); } });
    return () => { live = false; };
  }, [bytes]);

  useEffect(() => {
    if (pdf && canvasRef.current) renderPage(pdf, page, zoom * (window.devicePixelRatio || 1), canvasRef.current);
  }, [pdf, page, zoom]);

  if (!pdf) {
    return (
      <label
        className={drag ? "dropzone over" : "dropzone"}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) onPickFile?.(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && onPickFile?.(e.target.files[0])} />
        <div className="orb">◧</div>
        <strong>Drop a PDF to open it full-size</strong>
        <span>or click to browse</span>
      </label>
    );
  }

  return (
    <div className="viewer">
      <div className="viewer-bar">
        <button className="chip" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
        <span>Page {page} / {pdf.numPages}</span>
        <button className="chip" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>›</button>
        <span className="spacer" />
        <button className="chip" onClick={() => setZoom(Math.max(0.4, zoom - 0.2))}>−</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="chip" onClick={() => setZoom(Math.min(4, zoom + 0.2))}>+</button>
      </div>
      <div className="viewer-scroll">
        <canvas ref={canvasRef} style={{ width: `${(canvasRef.current?.width ?? 0) / (window.devicePixelRatio || 1)}px` }} />
      </div>
    </div>
  );
}
