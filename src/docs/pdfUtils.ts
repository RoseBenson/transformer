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

export async function pageToPng(pdf: pdfjs.PDFDocumentProxy, pageNum: number, scale = 2): Promise<Blob> {
  const c = document.createElement("canvas");
  await renderPage(pdf, pageNum, scale, c);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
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

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const readBuf = (f: File) => f.arrayBuffer();
