import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function loadPdf(data: ArrayBuffer) {
  return pdfjs.getDocument({ data: data.slice(0) }).promise;
}

export async function renderPage(
  pdf: pdfjs.PDFDocumentProxy, pageNum: number, scale: number, canvas: HTMLCanvasElement,
) {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
}

export async function pageToBlob(
  pdf: pdfjs.PDFDocumentProxy, pageNum: number, scale = 2, type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> {
  const c = document.createElement("canvas");
  await renderPage(pdf, pageNum, scale, c);
  return new Promise((res) => c.toBlob((b) => res(b!), type, 0.92));
}

export async function pageText(pdf: pdfjs.PDFDocumentProxy, pageNum: number): Promise<string> {
  const page = await pdf.getPage(pageNum);
  const content = await page.getTextContent();
  let out = "";
  for (const item of content.items) {
    if ("str" in item) out += item.str + (item.hasEOL ? "\n" : " ");
  }
  return out.trim();
}

// ---------- layout-aware text extraction (used for IDML and Word) ----------

export interface TextBlock {
  x: number; y: number; w: number; h: number; // points, origin top-left
  size: number;
  paragraphs: string[];
}
export interface PageLayout { width: number; height: number; blocks: TextBlock[] }

interface Line { x0: number; x1: number; y: number; size: number; text: string }

export async function pageLayout(pdf: pdfjs.PDFDocumentProxy, pageNum: number): Promise<PageLayout> {
  const page = await pdf.getPage(pageNum);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();

  const items = content.items
    .filter((i) => "str" in i && i.str.trim().length > 0)
    .map((i) => i as { str: string; transform: number[]; width: number; height: number })
    .map((i) => ({
      str: i.str, x: i.transform[4], y: vp.height - i.transform[5], w: i.width,
      size: Math.hypot(i.transform[2], i.transform[3]) || i.height || 10,
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  // 1. group items into lines
  const rows: (typeof items)[] = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - it.y) < Math.max(it.size, row[0].size) * 0.5) row.push(it);
    else rows.push([it]);
  }
  const lines: Line[] = rows.map((r) => {
    r.sort((a, b) => a.x - b.x);
    let text = "";
    let end = r[0].x;
    for (const it of r) {
      if (text && it.x - end > it.size * 0.18 && !text.endsWith(" ") && !it.str.startsWith(" ")) text += " ";
      text += it.str;
      end = it.x + it.w;
    }
    return { x0: r[0].x, x1: end, y: r[0].y, size: Math.max(...r.map((i) => i.size)), text: text.trim() };
  });

  // 2. group lines into text blocks
  const groups: Line[][] = [];
  for (const ln of lines) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    const sameBlock = prev
      && ln.y - prev.y < Math.max(ln.size, prev.size) * 1.9
      && Math.abs(ln.x0 - g[0].x0) < Math.max(ln.size, prev.size) * 2.5
      && Math.abs(ln.size - prev.size) < prev.size * 0.25;
    if (sameBlock) g.push(ln); else groups.push([ln]);
  }

  const blocks: TextBlock[] = groups.map((g) => {
    const x0 = Math.min(...g.map((l) => l.x0));
    const x1 = Math.max(...g.map((l) => l.x1));
    const size = g[0].size;
    const paragraphs: string[] = [];
    let cur = "";
    g.forEach((l, i) => {
      cur += (cur ? " " : "") + l.text;
      const shortLine = x1 - l.x1 > size * 3;
      if (shortLine || i === g.length - 1) { paragraphs.push(cur); cur = ""; }
    });
    return {
      x: x0, y: g[0].y - size, w: x1 - x0 + size * 0.6, h: g[g.length - 1].y - g[0].y + size * 1.5,
      size, paragraphs,
    };
  });

  return { width: vp.width, height: vp.height, blocks };
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const readBuf = (f: File) => f.arrayBuffer();
