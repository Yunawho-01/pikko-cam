import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
const TIPS = [4, 8, 12, 16, 20];
const PALM = [0, 5, 9, 13, 17];

type P = { x: number; y: number };

/**
 * Live view of what the hand tracker sees: finger bones, joints, fingertips and the palm.
 * Drawn on its own canvas above the camera, so it never ends up in photos.
 */
export class HandViz {
  private g: CanvasRenderingContext2D;
  private target: P[] | null = null;
  private shown: P[] | null = null;
  private alpha = 0;
  private flash = 0;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = Math.round(window.innerWidth * this.dpr);
    this.canvas.height = Math.round(window.innerHeight * this.dpr);
  }

  /** New landmarks mapped to screen px, or null when no hand is visible. */
  set(lm: NormalizedLandmark[] | null, toScreen: (x: number, y: number) => P) {
    this.target = lm ? lm.map((p) => toScreen(p.x, p.y)) : null;
    if (this.target && !this.shown) this.shown = this.target.map((p) => ({ ...p }));
  }

  /** Brief glow when a gesture fires. */
  pulse() { this.flash = 1; }

  draw(dt: number, visible: boolean) {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.alpha += ((this.target && visible ? 1 : 0) - this.alpha) * Math.min(1, dt * 10);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (!this.shown || this.alpha < 0.02) {
      if (!this.target) this.shown = null;
      return;
    }
    if (this.target) {
      const k = Math.min(1, dt * 28);
      this.shown.forEach((p, i) => { p.x += (this.target![i].x - p.x) * k; p.y += (this.target![i].y - p.y) * k; });
    }
    const s = this.shown;
    const size = Math.hypot(s[0].x - s[9].x, s[0].y - s[9].y);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalAlpha = this.alpha;
    g.lineCap = 'round';

    // palm
    g.beginPath();
    PALM.forEach((i, j) => (j ? g.lineTo(s[i].x, s[i].y) : g.moveTo(s[i].x, s[i].y)));
    g.closePath();
    g.fillStyle = `rgba(198, 255, 61, ${0.12 + this.flash * 0.25})`;
    g.fill();
    const c = PALM.reduce((a, i) => ({ x: a.x + s[i].x / 5, y: a.y + s[i].y / 5 }), { x: 0, y: 0 });
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = 1.5;
    g.setLineDash([4, 5]);
    g.lineDashOffset = -performance.now() / 40;
    g.beginPath(); g.arc(c.x, c.y, size * 0.45, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);

    // bones
    g.shadowColor = '#c6ff3d';
    g.shadowBlur = 10 + this.flash * 14;
    g.strokeStyle = '#eaffb8';
    g.lineWidth = Math.max(2, size * 0.05);
    g.beginPath();
    for (const [a, b] of BONES) { g.moveTo(s[a].x, s[a].y); g.lineTo(s[b].x, s[b].y); }
    g.stroke();
    g.shadowBlur = 0;

    // joints and fingertips
    s.forEach((p, i) => {
      const tip = TIPS.includes(i);
      g.fillStyle = tip ? '#ff3ec8' : '#ffffff';
      g.beginPath(); g.arc(p.x, p.y, tip ? Math.max(4, size * 0.08) : Math.max(2.5, size * 0.045), 0, Math.PI * 2); g.fill();
      if (tip) {
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(p.x, p.y, Math.max(8, size * 0.15) + this.flash * 8, 0, Math.PI * 2); g.stroke();
      }
    });
    g.globalAlpha = 1;
  }
}
