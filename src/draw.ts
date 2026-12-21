/** Small 2D canvas helpers shared by the frame filters. */
export type Ctx = CanvasRenderingContext2D;

export const PIXEL = "'Galmuri11', monospace";
export const BOLD = "'Black Han Sans', system-ui, sans-serif";
export const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Deterministic random numbers so decorations don't jump around between frames. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function starPath(g: Ctx, cx: number, cy: number, outer: number, inner: number, points = 5, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
}

/** Four-point twinkle. */
export function sparkle(g: Ctx, x: number, y: number, r: number, color = '#fff') {
  g.save();
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = r * 0.8;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + r * 0.12, y - r * 0.12, x + r, y);
  g.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x, y + r);
  g.quadraticCurveTo(x - r * 0.12, y + r * 0.12, x - r, y);
  g.quadraticCurveTo(x - r * 0.12, y - r * 0.12, x, y - r);
  g.fill();
  g.restore();
}

export function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x - s * 0.1, y + s * 0.25, x - s * 0.55, y, x - s * 0.5, y - s * 0.22);
  g.bezierCurveTo(x - s * 0.45, y - s * 0.5, x - s * 0.08, y - s * 0.5, x, y - s * 0.22);
  g.bezierCurveTo(x + s * 0.08, y - s * 0.5, x + s * 0.45, y - s * 0.5, x + s * 0.5, y - s * 0.22);
  g.bezierCurveTo(x + s * 0.55, y, x + s * 0.1, y + s * 0.25, x, y + s * 0.35);
  g.closePath();
}

export function text(g: Ctx, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'alphabetic') {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = base;
  g.fillText(s, x, y);
}

/** A boxed text label; returns its width. */
export function label(g: Ctx, s: string, x: number, y: number, size: number, bg: string, fg: string, font = SANS, pad = 0.45) {
  g.font = `700 ${size}px ${font}`;
  const w = g.measureText(s).width + size * pad * 2;
  const h = size * 1.5;
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  text(g, s, x + size * pad, y + h / 2 + 1, `700 ${size}px ${font}`, fg, 'left', 'middle');
  return w;
}

export function checker(g: Ctx, x: number, y: number, w: number, h: number, cell: number, a: string, b: string) {
  g.fillStyle = a;
  g.fillRect(x, y, w, h);
  g.fillStyle = b;
  for (let j = 0; j * cell < h; j++) {
    for (let i = j % 2; i * cell < w; i += 2) g.fillRect(x + i * cell, y + j * cell, cell, cell);
  }
}

/** Draws a pixel-art sprite. Rows are strings; each char is a palette key, '.' is empty. */
export function sprite(g: Ctx, rows: string[], pal: Record<string, string>, x: number, y: number, px: number) {
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < rows[j].length; i++) {
      const c = pal[rows[j][i]];
      if (!c) continue;
      g.fillStyle = c;
      g.fillRect(Math.round(x + i * px), Math.round(y + j * px), Math.ceil(px), Math.ceil(px));
    }
  }
}

export function arrowCursor(g: Ctx, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.scale(s / 20, s / 20);
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, 17); g.lineTo(4.5, 13); g.lineTo(7.5, 20); g.lineTo(10.5, 18.6); g.lineTo(7.5, 12); g.lineTo(13, 12);
  g.closePath();
  g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = '#000'; g.stroke();
  g.restore();
}

export function musicNote(g: Ctx, x: number, y: number, s: number, color: string, lw = 2) {
  g.save();
  g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round';
  g.beginPath(); g.ellipse(x, y, s * 0.22, s * 0.16, -0.4, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.ellipse(x + s * 0.5, y - s * 0.12, s * 0.22, s * 0.16, -0.4, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(x + s * 0.2, y); g.lineTo(x + s * 0.2, y - s * 0.75); g.lineTo(x + s * 0.7, y - s * 0.87); g.lineTo(x + s * 0.7, y - s * 0.12); g.stroke();
  g.restore();
}
