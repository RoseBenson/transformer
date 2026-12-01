import { Adjust, cssFilter } from "./video/presets";

const SVG_NS = "http://www.w3.org/2000/svg";
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Colour grading shared by the video and photo editors.
 * Temperature, tint, highlights, shadows, fade and sharpen run through an SVG filter
 * the canvas can reference; the rest use standard CSS filter functions.
 */
class Grader {
  private ready = false;
  private matrix!: SVGFEColorMatrixElement;
  private funcs: SVGFEFuncRElement[] = [];
  private kernel!: SVGFEConvolveMatrixElement;
  private lastKey = "";
  private noise: HTMLCanvasElement | null = null;

  private init() {
    if (this.ready) return;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    const mk = (id: string, sharpen: boolean) => {
      const f = document.createElementNS(SVG_NS, "filter");
      f.setAttribute("id", id);
      f.setAttribute("color-interpolation-filters", "sRGB");
      f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", "100%"); f.setAttribute("height", "100%");
      const m = document.createElementNS(SVG_NS, "feColorMatrix");
      m.setAttribute("type", "matrix");
      const ct = document.createElementNS(SVG_NS, "feComponentTransfer");
      const fn = ["feFuncR", "feFuncG", "feFuncB"].map((n) => {
        const e = document.createElementNS(SVG_NS, n);
        e.setAttribute("type", "table");
        ct.appendChild(e);
        return e as SVGFEFuncRElement;
      });
      f.appendChild(m); f.appendChild(ct);
      let k: SVGFEConvolveMatrixElement | null = null;
      if (sharpen) {
        k = document.createElementNS(SVG_NS, "feConvolveMatrix") as SVGFEConvolveMatrixElement;
        k.setAttribute("order", "3");
        k.setAttribute("preserveAlpha", "true");
        k.setAttribute("edgeMode", "duplicate");
        f.appendChild(k);
      }
      svg.appendChild(f);
      return { m: m as SVGFEColorMatrixElement, fn, k };
    };
    const a = mk("tf-grade", false);
    const b = mk("tf-grade-s", true);
    this.matrix = a.m; this.funcs = a.fn;
    (this as unknown as { m2: SVGFEColorMatrixElement; f2: SVGFEFuncRElement[] }).m2 = b.m;
    (this as unknown as { m2: SVGFEColorMatrixElement; f2: SVGFEFuncRElement[] }).f2 = b.fn;
    this.kernel = b.k!;
    document.body.appendChild(svg);
    this.ready = true;
  }

  /** Builds the value tables for an adjustment set. */
  private tables(a: Adjust) {
    const t = a.temperature, g = a.greenMagenta;
    const r = 1 + t * 0.0035 + g * 0.0012;
    const gg = 1 - g * 0.0025;
    const b = 1 - t * 0.0035 + g * 0.0012;
    const matrix = `${r} 0 0 0 0  0 ${gg} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;
    const pts: string[] = [];
    const lift = (a.fade / 100) * 0.18;
    for (let i = 0; i <= 8; i++) {
      const x = i / 8;
      const sw = 6.75 * x * (1 - x) * (1 - x);
      const hw = 6.75 * (1 - x) * x * x;
      let y = x + (a.shadows / 100) * 0.25 * sw + (a.highlights / 100) * 0.25 * hw;
      y = lift + y * (1 - lift - (a.fade / 100) * 0.04);
      pts.push(clamp01(y).toFixed(4));
    }
    const k = (a.sharpen / 100) * 1.1;
    const kernel = `0 ${-k} 0 ${-k} ${1 + 4 * k} ${-k} 0 ${-k} 0`;
    return { matrix, table: pts.join(" "), kernel };
  }

  private needsSvg(a: Adjust) {
    return a.temperature || a.greenMagenta || a.highlights || a.shadows || a.fade;
  }

  /** The value for ctx.filter. Updates the hidden SVG filter as a side effect. */
  filterFor(a: Adjust): string {
    const css = cssFilter(a);
    const svg = this.needsSvg(a) || a.sharpen;
    if (!svg) return css;
    this.init();
    const { matrix, table, kernel } = this.tables(a);
    const key = matrix + table + kernel;
    if (key !== this.lastKey) {
      this.lastKey = key;
      const w = this as unknown as { m2: SVGFEColorMatrixElement; f2: SVGFEFuncRElement[] };
      for (const [m, fs] of [[this.matrix, this.funcs], [w.m2, w.f2]] as const) {
        m.setAttribute("values", matrix);
        fs.forEach((f) => f.setAttribute("tableValues", table));
      }
      this.kernel.setAttribute("kernelMatrix", kernel);
    }
    return `url(#${a.sharpen ? "tf-grade-s" : "tf-grade"}) ${css}`;
  }

  private grainTexture() {
    if (this.noise) return this.noise;
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const cx = c.getContext("2d")!;
    const img = cx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 170;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    this.noise = c;
    return c;
  }

  /**
   * Draws `src` into the rectangle (dx,dy,dw,dh) of a W x H canvas with the full grade applied.
   * The context transform must already be set by the caller.
   */
  draw(
    ctx: CanvasRenderingContext2D, src: CanvasImageSource, dx: number, dy: number, dw: number, dh: number,
    a: Adjust, W: number, H: number, seed = 0,
  ) {
    ctx.filter = this.filterFor(a);
    ctx.drawImage(src, dx, dy, dw, dh);
    ctx.filter = "none";
    if (a.glow) {
      ctx.globalAlpha = a.glow / 200;
      ctx.globalCompositeOperation = "screen";
      ctx.filter = `blur(${Math.max(6, W / 140)}px) brightness(1.1)`;
      ctx.drawImage(src, dx, dy, dw, dh);
      ctx.filter = "none";
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    if (a.tintAmount) {
      ctx.globalAlpha = a.tintAmount / 100;
      ctx.globalCompositeOperation = "soft-light";
      ctx.fillStyle = a.tint;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    if (a.vignette) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${a.vignette / 100})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (a.grain) {
      const pat = ctx.createPattern(this.grainTexture(), "repeat");
      if (pat) {
        ctx.save();
        const k = Math.max(1, W / 900);
        ctx.scale(k, k);
        ctx.translate(-((seed * 53) % 256), -((seed * 97) % 256));
        ctx.globalAlpha = (a.grain / 100) * 0.55;
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W / k + 256, H / k + 256);
        ctx.restore();
      }
    }
  }
}

export const grader = new Grader();
