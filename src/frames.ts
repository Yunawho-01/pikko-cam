import { type Ctx, rr, starPath, heartPath, sprite } from './draw';

export interface Pt { x: number; y: number }
export interface Nail { x: number; y: number; a: number; s: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** Where the person is on screen (CSS px). Built from the body tracker, or a centered stand-in. */
export interface Person {
  present: boolean;
  face: Pt;
  /** half the face width */
  r: number;
  /** head tilt in radians (0 = upright) */
  tilt: number;
  top: Pt;
  earL: Pt; earR: Pt;
  eyeL: Pt; eyeR: Pt;
  nose: Pt; mouth: Pt;
  shoulderL: Pt; shoulderR: Pt;
  chest: Pt;
  chin?: Pt;
  /** fingertips of the visible hands, if any */
  fingers?: Pt[];
  /** fingernails of the visible hands: position, angle along the finger (radians), nail size */
  nails?: Nail[];
  hip: Pt | null;
  feet: Pt | null;
  box: Rect;
}

/** An extra view of the camera: shows the `src` region of the full view inside `rect` (both CSS px). */
export interface Panel {
  rect: Rect;
  src: Rect;
  /** 0 = same color filter, 1 = b&w halftone, 2 = pink duo, 3 = blue duo, 4 = untouched, 5 = burgundy duo, 6 = pen sketch, 7 = pop color, 8 = blur, 9 = mustard duo, 10 = mint duo */
  tone?: number;
  /** only the person shows (needs the person mask) */
  cutout?: boolean;
  /** only shows through holes cut in the back layer */
  inHoles?: boolean;
  /** only shows where the back layer has paint (outside its holes) */
  outsideHoles?: boolean;
  /** sticker outline around a cut-out panel */
  outline?: boolean;
  alpha?: number;
}

/** A "frame filter": graphics placed around the person, behind and in front of them. */
export interface Frame {
  /** which trackers this frame needs */
  face?: boolean;
  body?: boolean;
  /** needs hand points (fingernails) every frame */
  hands?: boolean;
  /** needs the person mask even without popOut (cut-out panels) */
  mask?: boolean;
  /** shows a button to type your own letters */
  wantsText?: boolean;
  /** shader mode (0 none, 1 grade, 2 poster, 3 halftone mono, 4 black & white TV) and color grade (by name) */
  mode?: number;
  grade?: string;
  /** camera panels drawn above the back layer */
  panels?(W: number, H: number, p: Person): Panel[];
  /** draw the person cut out on top of the back layer */
  popOut?: boolean;
  /** white sticker outline around the cut-out person */
  outline?: boolean;
  /** outline color; 'random' picks a new soft color every time the filter is chosen */
  outlineColor?: string;
  /** outline thickness in px (default 7) */
  outlineWidth?: number;
  /** paper texture on the outline */
  outlinePaper?: boolean;
  /** graphics never move: drawn once, which also keeps the app light */
  static?: boolean;
  /** called when the filter is chosen (for random choices) */
  onApply?(): void;
  /** photo slot: the camera is cropped around the face into this rect */
  crop?(W: number, H: number): Rect;
  back(g: Ctx, W: number, H: number, t: number, p: Person): void;
  front?(g: Ctx, W: number, H: number, t: number, p: Person): void;
  /** one themed sticker at the origin, for gesture bursts */
  sticker(g: Ctx, kind: 'victory' | 'heart' | 'wow', seed: number, t: number): void;
}

export function defaultPerson(W: number, H: number): Person {
  const r = Math.min(W, H) * 0.17;
  const f = { x: W / 2, y: H * 0.38 };
  return {
    present: false, face: f, r, tilt: 0, top: { x: f.x, y: f.y - r * 1.35 },
    earL: { x: f.x - r * 0.95, y: f.y }, earR: { x: f.x + r * 0.95, y: f.y },
    eyeL: { x: f.x - r * 0.38, y: f.y - r * 0.12 }, eyeR: { x: f.x + r * 0.38, y: f.y - r * 0.12 },
    nose: { x: f.x, y: f.y + r * 0.15 }, mouth: { x: f.x, y: f.y + r * 0.5 },
    shoulderL: { x: f.x - r * 2, y: f.y + r * 2.3 }, shoulderR: { x: f.x + r * 2, y: f.y + r * 2.3 },
    chest: { x: f.x, y: f.y + r * 2.6 }, hip: null, feet: null,
    box: { x: f.x - r * 2.2, y: f.y - r * 1.4, w: r * 4.4, h: H - (f.y - r * 1.4) },
  };
}

type LM = { x: number; y: number; visibility?: number };

/** Refines the face part of a Person with the 478-point face mesh (more exact than the body model). */
export function applyFaceMesh(base: Person, f: LM[], toScreen: (x: number, y: number) => Pt): Person {
  const P = (i: number) => toScreen(f[i].x, f[i].y);
  const avg = (...ids: number[]) => { const ps = ids.map(P); return { x: ps.reduce((a, q) => a + q.x, 0) / ps.length, y: ps.reduce((a, q) => a + q.y, 0) / ps.length }; };
  const [c1, c2] = [P(234), P(454)].sort((a, b) => a.x - b.x);
  const [y1, y2] = [avg(33, 133, 159, 145), avg(362, 263, 386, 374)].sort((a, b) => a.x - b.x);
  const nose = P(1);
  const mouth = avg(13, 14, 61, 291);
  const forehead = P(10);
  const chin = P(152);
  const r = Math.hypot(c2.x - c1.x, c2.y - c1.y) / 2;
  // eye corners give a steadier head angle than the cheeks when the face is turned
  const [o1, o2] = [P(33), P(263)].sort((a, b) => a.x - b.x);
  const tilt = Math.atan2(o2.y - o1.y, o2.x - o1.x);
  const face = { x: (forehead.x + chin.x) / 2 * 0.4 + nose.x * 0.6, y: (forehead.y + chin.y) / 2 };
  const up = { x: Math.sin(tilt), y: -Math.cos(tilt) };
  const headLen = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);
  const top = { x: forehead.x + up.x * headLen * 0.18, y: forehead.y + up.y * headLen * 0.18 };
  // ears sit just outside the cheek edge, a little below eye level
  const down = { x: -up.x, y: -up.y };
  const ear = (c: Pt, dir: number) => ({ x: c.x + dir * Math.cos(tilt) * r * 0.08 + down.x * r * 0.15, y: c.y + dir * Math.sin(tilt) * r * 0.08 + down.y * r * 0.15 });
  const out: Person = { ...base, present: true, face, r, tilt, top, eyeL: y1, eyeR: y2, nose, mouth, earL: ear(c1, -1), earR: ear(c2, 1) };
  out.chin = chin;
  if (!base.present) {
    // no body model yet: estimate the shoulders from the face
    out.shoulderL = { x: face.x - r * 2.1, y: chin.y + r * 1.1 };
    out.shoulderR = { x: face.x + r * 2.1, y: chin.y + r * 1.1 };
    out.chest = { x: face.x, y: chin.y + r * 1.5 };
    out.box = { x: face.x - r * 2.3, y: top.y, w: r * 4.6, h: 9999 };
  }
  return out;
}
/** Builds a Person from the 33 body landmarks; toScreen maps camera coords to CSS px. */
export function buildPerson(lm: LM[], toScreen: (x: number, y: number) => Pt, W: number, H: number): Person {
  const P = (i: number) => toScreen(lm[i].x, lm[i].y);
  const vis = (i: number) => (lm[i].visibility ?? 1) > 0.5;
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const [e1, e2] = [P(7), P(8)].sort((a, b) => a.x - b.x);
  const [y1, y2] = [P(2), P(5)].sort((a, b) => a.x - b.x);
  const [s1, s2] = [P(11), P(12)].sort((a, b) => a.x - b.x);
  const nose = P(0);
  const mouth = mid(P(9), P(10));
  const eyeMid = mid(y1, y2);
  const r = Math.max(dist(e1, e2) * 0.6, dist(y1, y2) * 1.25, 12);
  const tilt = Math.atan2(e2.y - e1.y, e2.x - e1.x);
  const face = { x: (e1.x + e2.x) / 2 * 0.5 + nose.x * 0.5, y: (eyeMid.y + mouth.y) / 2 };
  const up = { x: Math.sin(tilt), y: -Math.cos(tilt) };
  const top = { x: face.x + up.x * r * 1.4, y: face.y + up.y * r * 1.4 };
  const hip = vis(23) && vis(24) ? mid(P(23), P(24)) : null;
  let feet: Pt | null = null;
  if (vis(27) && vis(28)) {
    const f = mid(P(29), P(30));
    if (f.y < H * 0.98) feet = { x: f.x, y: Math.max(P(29).y, P(30).y) };
  }
  const xs = [e1.x, e2.x, s1.x, s2.x];
  const bx0 = Math.min(...xs) - r * 0.3;
  const bx1 = Math.max(...xs) + r * 0.3;
  const by0 = top.y;
  const by1 = feet ? feet.y : hip ? Math.max(hip.y, H) : H;
  return {
    present: true, face, r, tilt, top, earL: e1, earR: e2, eyeL: y1, eyeR: y2, nose, mouth,
    shoulderL: s1, shoulderR: s2, chest: mid(s1, s2), hip, feet,
    box: { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 },
  };
}

export const today = () => {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
};
export const bob = (t: number, speed = 2, amp = 4, phase = 0) => Math.sin(t * speed + phase) * amp;

// ---------------------------------------------------------------- pixel sprites (original)
export const SPR = {
  heart: ['.rr.rr.', 'rwrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  gem: ['..ccc..', '.cwccc.', 'cwccccc', 'ccccccd', '.cccdd.', '..cdd..', '...d...'],
  coin: ['.yyyy.', 'yywyyo', 'ywyyyo', 'yyyyyo', 'yyyyyo', '.oooo.'],
  potion: ['..kk..', '..ww..', '.wppw.', 'wppppw', 'wpwppw', 'wppppw', '.wwww.'],
  apple: ['...g..', '..bg..', '.rrrr.', 'rwrrrr', 'rrrrrr', 'rrrrrr', '.rrrr.'],
  key: ['.yy....', 'y..y...', 'y..yyyy', '.yy..y.', '.....yy'],
  wand: ['......y', '.....yw', '....b..', '...b...', '..b....', '.b.....', 'b......'],
  shirt: ['cc..cc', 'cccccc', '.cddc.', '.cccc.', '.cccc.', '.cccc.'],
};
export const PAL: Record<string, string> = {
  r: '#ff3b6b', w: '#ffffff', c: '#3de7ff', d: '#1a9fbf', y: '#ffd23d', o: '#d8891a', k: '#7a4a1e', p: '#ff3ec8', g: '#4ccf3a', b: '#8a5a2b',
};

export function crystal(g: Ctx, x: number, y: number, s: number, t: number) {
  // a floating octahedron, slowly spinning
  const turn = Math.sin(t * 1.6) * 0.5;
  const w = s * 0.42;
  const top = { x, y: y - s * 0.55 };
  const bot = { x, y: y + s * 0.75 };
  const l = { x: x - w, y };
  const r = { x: x + w, y };
  const m = { x: x + turn * w * 0.8, y: y + s * 0.04 };
  g.save();
  g.shadowColor = '#7dff4a';
  g.shadowBlur = s * 0.5;
  const faces: [Pt, Pt, Pt, string][] = [
    [top, l, m, '#b8ff7a'], [top, m, r, '#58e03a'], [bot, l, m, '#3dbb2a'], [bot, m, r, '#228a1c'],
  ];
  for (const [a, b, c, col] of faces) {
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath();
    g.fillStyle = col; g.fill();
  }
  g.shadowBlur = 0;
  g.globalAlpha = 0.6;
  g.strokeStyle = '#eaffd8'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(m.x, m.y); g.lineTo(bot.x, bot.y); g.stroke();
  g.restore();
}

export function spinRing(g: Ctx, x: number, y: number, r: number, t: number) {
  g.save();
  g.translate(x, y);
  g.scale(1, 0.32);
  g.lineWidth = r * 0.13;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(190, 240, 255, 0.95)';
  g.shadowColor = '#7fe9ff';
  g.shadowBlur = 12;
  const rot = t * 1.4;
  for (const off of [0, Math.PI]) {
    const a0 = rot + off + 0.35;
    const a1 = rot + off + Math.PI - 0.35;
    g.beginPath(); g.arc(0, 0, r, a0, a1); g.stroke();
    const hx = Math.cos(a1) * r;
    const hy = Math.sin(a1) * r;
    const tx = -Math.sin(a1);
    const ty = Math.cos(a1);
    g.beginPath();
    g.moveTo(hx + tx * r * 0.28, hy + ty * r * 0.28);
    g.lineTo(hx + Math.cos(a1) * r * 0.2, hy + Math.sin(a1) * r * 0.2);
    g.lineTo(hx - Math.cos(a1) * r * 0.2, hy - Math.sin(a1) * r * 0.2);
    g.closePath();
    g.fillStyle = 'rgba(190, 240, 255, 0.95)';
    g.fill();
  }
  g.restore();
}

// ---------------------------------------------------------------- shared bits
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const near = (p: Person, x: number, y: number, k = 1.6) => Math.hypot(x - p.face.x, y - p.face.y) < p.r * k;

export function pixelSticker(g: Ctx, seed: number, px = 3) {
  const keys = Object.keys(SPR) as (keyof typeof SPR)[];
  const rows = SPR[keys[Math.floor(seed) % keys.length]];
  sprite(g, rows, PAL, -(rows[0].length * px) / 2, -(rows.length * px) / 2, px);
}
export function starSticker(g: Ctx, seed: number, fill: string, size = 14) {
  starPath(g, 0, 0, size, size * 0.48, 5, -Math.PI / 2 + (seed % 1));
  g.fillStyle = fill; g.fill();
}
export function heartSticker(g: Ctx, fill: string, size = 26) {
  heartPath(g, 0, 0, size); g.fillStyle = fill; g.fill();
  g.globalAlpha *= 0.7; g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(-size * 0.2, -size * 0.18, size * 0.08, size * 0.05, -0.6, 0, Math.PI * 2); g.fill();
}

export function earbud(g: Ctx, x: number, y: number, s: number, side: number) {
  g.save();
  g.translate(x, y);
  g.rotate(side * 0.35);
  g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4;
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.62, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(-s * 0.14, s * 0.3, s * 0.28, s * 1.0);
  g.shadowBlur = 0;
  g.fillStyle = '#e6e6ee'; g.beginPath(); g.ellipse(-side * s * 0.12, -s * 0.05, s * 0.2, s * 0.26, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function bar(g: Ctx, x: number, y: number, w: number, h: number, accent: string) {
  const tg = g.createLinearGradient(0, y, 0, y + h);
  tg.addColorStop(0, '#7aa6ff'); tg.addColorStop(0.4, accent); tg.addColorStop(1, '#1d46b8');
  g.fillStyle = tg; rr(g, x, y, w, h, [7, 7, 0, 0]); g.fill();
  const bx = x + w - h + 3;
  g.fillStyle = '#e2563a'; rr(g, bx, y + 3, h - 6, h - 6, 3); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(bx + 5, y + 8); g.lineTo(bx + h - 11, y + h - 8); g.moveTo(bx + h - 11, y + 8); g.lineTo(bx + 5, y + h - 8); g.stroke();
  g.fillStyle = '#4a7cf0'; rr(g, bx - h + 3, y + 3, h - 6, h - 6, 3); g.fill();
  g.fillStyle = '#fff'; g.fillRect(bx - h + 8, y + h - 10, h - 16, 2);
}
export function miniWin(g: Ctx, x: number, y: number, w: number, h: number, accent = '#2f63d8') {
  g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
  g.fillStyle = '#ece9d8'; rr(g, x, y, w, h, 7); g.fill(); g.restore();
  bar(g, x, y, w, 20, accent);
  g.fillStyle = '#c9c5b2';
  for (let i = 0; i < 3; i++) g.fillRect(x + 10, y + 30 + i * 10, (w - 20) * (0.9 - i * 0.25), 4);
}

export const JELLY = ['#ff6f91', '#ff9a4d', '#ffd24d', '#6fd86f', '#4fb6ff', '#b07cff', '#ff6fd0'];
export function gummy(g: Ctx, x: number, y: number, s: number, col: string, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha *= 0.82; g.fillStyle = col;
  const c = (cx: number, cy: number, r: number) => { g.beginPath(); g.arc(cx * s, cy * s, r * s, 0, Math.PI * 2); g.fill(); };
  c(-0.22, -0.62, 0.12); c(0.22, -0.62, 0.12); c(0, -0.42, 0.3);
  g.beginPath(); g.ellipse(0, 0.1, 0.32 * s, 0.38 * s, 0, 0, Math.PI * 2); g.fill();
  c(-0.36, -0.05, 0.12); c(0.36, -0.05, 0.12); c(-0.2, 0.46, 0.14); c(0.2, 0.46, 0.14);
  g.globalAlpha = 0.85; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-0.1 * s, -0.5 * s, 0.07 * s, 0.04 * s, -0.5, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** bumps when an image asset finishes loading, so static frames redraw */
export const assets = { version: 0 };
