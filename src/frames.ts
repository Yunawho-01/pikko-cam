import {
  type Ctx, PIXEL, BOLD, SANS, seeded, rr, starPath, sparkle, heartPath, text, label, checker, sprite, arrowCursor, musicNote,
} from './draw';

export interface Pt { x: number; y: number }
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
  hip: Pt | null;
  feet: Pt | null;
  box: Rect;
}

/** A "frame filter": graphics placed around the person, behind and in front of them. */
export interface Frame {
  /** draw the person cut out on top of the back layer */
  popOut?: boolean;
  /** white sticker outline around the cut-out person */
  outline?: boolean;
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

const today = () => {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
};
const bob = (t: number, speed = 2, amp = 4, phase = 0) => Math.sin(t * speed + phase) * amp;

// ---------------------------------------------------------------- pixel sprites (original)
const SPR = {
  heart: ['.rr.rr.', 'rwrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  gem: ['..ccc..', '.cwccc.', 'cwccccc', 'ccccccd', '.cccdd.', '..cdd..', '...d...'],
  coin: ['.yyyy.', 'yywyyo', 'ywyyyo', 'yyyyyo', 'yyyyyo', '.oooo.'],
  potion: ['..kk..', '..ww..', '.wppw.', 'wppppw', 'wpwppw', 'wppppw', '.wwww.'],
  apple: ['...g..', '..bg..', '.rrrr.', 'rwrrrr', 'rrrrrr', 'rrrrrr', '.rrrr.'],
  key: ['.yy....', 'y..y...', 'y..yyyy', '.yy..y.', '.....yy'],
  wand: ['......y', '.....yw', '....b..', '...b...', '..b....', '.b.....', 'b......'],
  shirt: ['cc..cc', 'cccccc', '.cddc.', '.cccc.', '.cccc.', '.cccc.'],
};
const PAL: Record<string, string> = {
  r: '#ff3b6b', w: '#ffffff', c: '#3de7ff', d: '#1a9fbf', y: '#ffd23d', o: '#d8891a', k: '#7a4a1e', p: '#ff3ec8', g: '#4ccf3a', b: '#8a5a2b',
};

function crystal(g: Ctx, x: number, y: number, s: number, t: number) {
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

function spinRing(g: Ctx, x: number, y: number, r: number, t: number) {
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
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const near = (p: Person, x: number, y: number, k = 1.6) => Math.hypot(x - p.face.x, y - p.face.y) < p.r * k;

function pixelSticker(g: Ctx, seed: number, px = 3) {
  const keys = Object.keys(SPR) as (keyof typeof SPR)[];
  const rows = SPR[keys[Math.floor(seed) % keys.length]];
  sprite(g, rows, PAL, -(rows[0].length * px) / 2, -(rows.length * px) / 2, px);
}
function starSticker(g: Ctx, seed: number, fill: string, size = 14) {
  starPath(g, 0, 0, size, size * 0.48, 5, -Math.PI / 2 + (seed % 1));
  g.fillStyle = fill; g.fill();
}
function heartSticker(g: Ctx, fill: string, size = 26) {
  heartPath(g, 0, 0, size); g.fillStyle = fill; g.fill();
  g.globalAlpha *= 0.7; g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(-size * 0.2, -size * 0.18, size * 0.08, size * 0.05, -0.6, 0, Math.PI * 2); g.fill();
}

// ---------------------------------------------------------------- 1. game character
const game: Frame = {
  back() {},
  front(g, W, H, t, p) {
    const u = p.r;
    crystal(g, p.top.x, p.top.y - u * 1.05 + bob(t, 2.2, u * 0.08), u * 0.8, t);
    if (p.feet) spinRing(g, p.feet.x, p.feet.y, Math.max(u * 2.2, p.box.w * 0.45), t);
    // pixel items scattered around the body, never on the face
    const rnd = seeded(7);
    const keys = Object.keys(SPR) as (keyof typeof SPR)[];
    const px = Math.max(2, u * 0.07);
    for (let i = 0; i < 10; i++) {
      const x = p.box.x - u * 1.5 + rnd() * (p.box.w + u * 3);
      const y = p.face.y - u + rnd() * Math.min(H - p.face.y, u * 9);
      if (near(p, x, y, 1.8)) continue;
      sprite(g, SPR[keys[i % keys.length]], PAL, x, y + bob(t, 2, px * 2, i), px);
    }
    for (let i = 0; i < 12; i++) {
      const x = p.box.x - u + rnd() * (p.box.w + u * 2);
      const y = p.chest.y + rnd() * Math.max(u * 2, H - p.chest.y) + bob(t, 3, 3, i);
      g.save(); g.fillStyle = '#b6ff3d'; g.shadowColor = '#b6ff3d'; g.shadowBlur = 10;
      g.beginPath(); g.arc(x, y, px * (1 + rnd()), 0, Math.PI * 2); g.fill(); g.restore();
    }
    // status bar: hearts + XP, no words
    const hx = 14, hy = H * 0.11;
    rr(g, hx, hy, 118, 34, 8); g.fillStyle = 'rgba(15,15,30,.45)'; g.fill();
    for (let i = 0; i < 5; i++) sprite(g, SPR.heart, PAL, hx + 8 + i * 21, hy + 5, 2.4);
    g.fillStyle = '#333'; g.fillRect(hx + 8, hy + 24, 102, 5);
    g.fillStyle = '#7dff4a'; g.fillRect(hx + 8, hy + 24, 102 * ((t * 0.08) % 1), 5);
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') sprite(g, SPR.heart, PAL, -10, -10, 3);
    else pixelSticker(g, seed, 3);
  },
};

// ---------------------------------------------------------------- 2. music player (earphones on the ears)
function earbud(g: Ctx, x: number, y: number, s: number, side: number) {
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
const music: Frame = {
  back() {},
  front(g, W, H, t, p) {
    const u = p.r;
    const pw = clamp(u * 2.4, 90, 180);
    // the player sits beside the head, on the side with more room
    const leftRoom = p.face.x;
    const side = leftRoom > W - p.face.x ? -1 : 1;
    const px = clamp(p.face.x + side * u * 2.3 - (side < 0 ? pw : 0), 8, W - pw - 8);
    const py = clamp(p.face.y - u * 1.6, H * 0.09, H - pw * 1.2);
    g.save(); g.shadowColor = 'rgba(255,100,180,.45)'; g.shadowBlur = 14;
    rr(g, px, py, pw, pw * 1.05, pw * 0.1); g.fillStyle = '#ffd6ea'; g.fill(); g.restore();
    g.lineWidth = 2; g.strokeStyle = '#fff'; rr(g, px, py, pw, pw * 1.05, pw * 0.1); g.stroke();
    const ax = px + pw * 0.1, ay = py + pw * 0.1, aw = pw * 0.8, ah = pw * 0.56;
    const grd = g.createLinearGradient(ax, ay, ax + aw, ay + ah);
    grd.addColorStop(0, '#ff9fd2'); grd.addColorStop(1, '#a6dcff');
    rr(g, ax, ay, aw, ah, 8); g.fillStyle = grd; g.fill();
    heartPath(g, ax + aw / 2, ay + ah / 2, ah * 0.5); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill();
    const by = ay + ah + pw * 0.1;
    g.fillStyle = '#fff'; g.fillRect(ax, by, aw, 3);
    const prog = (t * 0.03) % 1;
    g.fillStyle = '#ff5fae'; g.fillRect(ax, by, aw * prog, 3);
    g.beginPath(); g.arc(ax + aw * prog, by + 1.5, 4, 0, Math.PI * 2); g.fill();
    const cy = by + pw * 0.15, cx = px + pw / 2, z = pw * 0.045;
    g.fillStyle = '#b0306f';
    const tri = (x: number, dir: number) => { g.beginPath(); g.moveTo(x, cy - z); g.lineTo(x + dir * z * 1.2, cy); g.lineTo(x, cy + z); g.closePath(); g.fill(); };
    tri(cx - pw * 0.24, -1); tri(cx - pw * 0.18, -1);
    g.fillRect(cx - pw * 0.045, cy - z, pw * 0.03, z * 2); g.fillRect(cx + pw * 0.015, cy - z, pw * 0.03, z * 2);
    tri(cx + pw * 0.18, 1); tri(cx + pw * 0.24, 1);
    // cables: from each ear down past the chin to a joint, then to the player
    const joint = { x: p.face.x + Math.sin(t) * 2, y: Math.min(H - 10, p.mouth.y + u * 1.6) };
    g.save(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.6, u * 0.04); g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 3;
    for (const e of [p.earL, p.earR]) {
      g.beginPath(); g.moveTo(e.x, e.y + u * 0.4);
      g.bezierCurveTo(e.x, e.y + u * 1.4, joint.x + (e.x - joint.x) * 0.3, joint.y - u * 0.5, joint.x, joint.y); g.stroke();
    }
    const sx = px + pw / 2, sy = py + pw * 1.05;
    g.beginPath(); g.moveTo(joint.x, joint.y);
    g.bezierCurveTo(joint.x, joint.y + u * 1.2, sx, sy + u * 1.5, sx, sy); g.stroke();
    g.restore();
    earbud(g, p.earL.x, p.earL.y, u * 0.32, -1);
    earbud(g, p.earR.x, p.earR.y, u * 0.32, 1);
    // doodles around the head
    const ring = [[-2.2, -1.2], [2.3, -0.8], [-2.6, 1.2], [2.5, 1.6]];
    ring.forEach(([dx, dy], i) => {
      const x = p.face.x + dx * u, y = p.face.y + dy * u + bob(t, 2, 4, i);
      if (i % 2) musicNote(g, x, y, u * 0.55, '#fff', 2.2);
      else { g.save(); g.lineWidth = 2; g.strokeStyle = '#fff'; starPath(g, x, y, u * 0.28, u * 0.12); g.stroke(); g.restore(); }
    });
    for (const [dx, dy, k] of [[1.6, -1.9, 0.18], [-1.7, -2.1, 0.14], [2.9, 0.4, 0.16]] as const) {
      starPath(g, p.face.x + dx * u, p.face.y + dy * u + bob(t, 3, 2, dx), u * k, u * k * 0.45); g.fillStyle = '#ff8fc6'; g.fill();
    }
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, '#ff8fc6', 24);
    else if (seed % 2 < 1) musicNote(g, -8, 8, 22, '#fff', 2.4);
    else starSticker(g, seed, '#ffb3d9');
  },
};

// ---------------------------------------------------------------- 3. star punch (person cut out over a star window)
const starPunch: Frame = {
  popOut: true,
  back(g, W, H, t, p) {
    const u = p.r;
    const big: [number, number, number, number] = [p.face.x, p.face.y + u * 0.9, clamp(u * 3.4, 80, Math.max(W, H)), p.tilt * 0.5 - 0.12];
    const holes = [big, [W * 0.14, H * 0.16, u * 0.9, 0.3] as typeof big, [W * 0.86, H * 0.8, u * 0.8, -0.4] as typeof big];
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#c4e6ff'); bg.addColorStop(1, '#a9d6ff');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.45)';
    for (let y = 8; y < H; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < W; x += 16) g.fillRect(x, y, 2, 2);
    g.save(); g.globalCompositeOperation = 'destination-out';
    for (const [x, y, r, rot] of holes) { starPath(g, x, y, r, r * 0.52, 5, -Math.PI / 2 + rot); g.fill(); }
    g.restore();
    g.save(); g.setLineDash([2, 6]); g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowColor = '#fff'; g.shadowBlur = 8;
    for (const [x, y, r, rot] of holes) { starPath(g, x, y, r + 10, (r + 10) * 0.52, 5, -Math.PI / 2 + rot); g.stroke(); }
    g.restore();
  },
  front(g, W, H, t, p) {
    const u = p.r;
    const rnd = seeded(31);
    const cols = ['#ff9ccc', '#2a2340', '#ffffff', '#ffc2e0', '#8fb8ff'];
    for (let i = 0; i < 14; i++) {
      const x = rnd() * W, y = rnd() * H;
      if (near(p, x, y, 2)) continue;
      const r = u * (0.2 + rnd() * 0.35);
      g.save(); g.translate(x, y + bob(t, 1.5, 3, i)); g.rotate(rnd() * 2 + Math.sin(t + i) * 0.15);
      starPath(g, 0, 0, r, r * 0.5);
      if (i % 3 === 0) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); }
      else { const sg = g.createLinearGradient(-r, -r, r, r); sg.addColorStop(0, '#fff'); sg.addColorStop(1, cols[i % cols.length]); g.fillStyle = sg; g.fill(); }
      g.restore();
    }
    for (let i = 0; i < 7; i++) sparkle(g, rnd() * W, rnd() * H, 5 + 5 * (0.6 + 0.4 * Math.sin(t * 4 + i)));
    // speech bubble beside the head, typing dots only
    const bx = clamp(p.face.x - u * 3.6, 8, W - u * 1.9 - 8), by = p.face.y - u * 2;
    g.save(); g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5;
    g.fillRect(bx, by, u * 1.9, u * 0.8); g.strokeRect(bx, by, u * 1.9, u * 0.8);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = (Math.floor(t * 3) % 3) === i ? '#ff6fb5' : '#222';
      g.beginPath(); g.arc(bx + u * (0.55 + i * 0.4), by + u * 0.4, u * 0.08, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.save(); g.strokeStyle = '#5aa0ff'; g.lineWidth = 2.5; g.lineCap = 'round';
    heartPath(g, p.face.x + u * 2.2, p.face.y - u * 1.6, u * 0.55); g.stroke(); g.restore();
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, '#ff9ccc', 24);
    else starSticker(g, seed, seed % 3 < 1 ? '#2a2340' : '#ff9ccc', 15);
  },
};

// ---------------------------------------------------------------- 4. retro desktop (person comes out of a window)
function bar(g: Ctx, x: number, y: number, w: number, h: number, accent: string) {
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
function miniWin(g: Ctx, x: number, y: number, w: number, h: number, accent = '#2f63d8') {
  g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
  g.fillStyle = '#ece9d8'; rr(g, x, y, w, h, 7); g.fill(); g.restore();
  bar(g, x, y, w, 20, accent);
  g.fillStyle = '#c9c5b2';
  for (let i = 0; i < 3; i++) g.fillRect(x + 10, y + 30 + i * 10, (w - 20) * (0.9 - i * 0.25), 4);
}
const desktopWin = (W: number, H: number, p: Person): Rect => {
  const w = clamp(p.r * 5.6, W * 0.5, W * 0.94);
  const h = clamp(p.r * 5.2, H * 0.3, H * 0.6);
  return { x: clamp(p.face.x - w / 2, 4, W - w - 4), y: clamp(p.face.y - p.r * 1.2, H * 0.1, H - h - 60), w, h };
};
const desktop: Frame = {
  popOut: true,
  back(g, W, H, t, p) {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#2f7bff'); sky.addColorStop(0.6, '#a6d4ff');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.85)';
    const rnd = seeded(4);
    for (let i = 0; i < 6; i++) {
      const cx = ((rnd() * W + t * 6 * (0.5 + rnd())) % (W + 200)) - 100, cy = rnd() * H * 0.5;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(cx + k * 22, cy + (k % 2) * 6, 30, 16, 0, 0, Math.PI * 2); g.fill(); }
    }
    const hill = g.createRadialGradient(W * 0.4, H * 1.25, 10, W * 0.4, H * 1.25, H * 0.6);
    hill.addColorStop(0, '#7be04a'); hill.addColorStop(1, '#2f9a2a');
    g.fillStyle = hill; g.beginPath(); g.ellipse(W * 0.4, H * 1.2, W * 1.2, H * 0.45, 0, 0, Math.PI * 2); g.fill();
    // side windows and a menu, no words
    miniWin(g, W * 0.56, H * 0.04 + 50, W * 0.4, 70);
    miniWin(g, 10, H * 0.72, W * 0.42, 80, '#d84a2f');
    // the main window: a hole that follows the person
    const r = desktopWin(W, H, p);
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
    g.fillStyle = '#ece9d8'; rr(g, r.x - 6, r.y - 30, r.w + 12, r.h + 66, 8); g.fill(); g.restore();
    bar(g, r.x - 6, r.y - 30, r.w + 12, 24, '#2f63d8');
    g.clearRect(r.x, r.y, r.w, r.h);
    const cy = r.y + r.h + 18;
    const bg = g.createLinearGradient(0, cy - 12, 0, cy + 12); bg.addColorStop(0, '#5b7fd6'); bg.addColorStop(1, '#2a4aa5');
    g.fillStyle = bg; rr(g, r.x, cy - 12, r.w, 24, 12); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r.x + 14, cy, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a4aa5'; g.beginPath(); g.moveTo(r.x + 11, cy - 5); g.lineTo(r.x + 18, cy); g.lineTo(r.x + 11, cy + 5); g.fill();
    g.fillStyle = '#9fb7ef'; g.fillRect(r.x + 32, cy - 2, r.w - 46, 4);
    g.fillStyle = '#7dff4a'; g.fillRect(r.x + 32, cy - 2, (r.w - 46) * ((t * 0.05) % 1), 4);
  },
  front(g, W, H, t, p) {
    arrowCursor(g, p.face.x + p.r * 1.6 + bob(t, 1.3, 8), p.face.y + p.r * 1.4 + bob(t, 1.7, 6), 22);
    const rnd = seeded(8);
    for (let i = 0; i < 6; i++) {
      const x = rnd() * W, y = rnd() * H * 0.9;
      if (near(p, x, y, 2)) continue;
      starPath(g, x, y + bob(t, 2, 3, i), 9, 4); g.fillStyle = '#ffe23a'; g.fill();
    }
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, '#ff6fa8', 24);
    else if (seed % 2 < 1) { g.fillStyle = '#ece9d8'; rr(g, -16, -12, 32, 24, 4); g.fill(); bar(g, -16, -12, 32, 9, '#2f63d8'); }
    else starSticker(g, seed, '#ffe23a', 13);
  },
};

// ---------------------------------------------------------------- 5. idol poster
const poster: Frame = {
  popOut: true,
  outline: true,
  back(g, W, H, t, p) {
    const u = p.r;
    const corner = (pts: Pt[]) => {
      g.save(); g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath(); g.clip();
      checker(g, 0, 0, W, H, 9, '#ff6fc0', '#ffd0ec'); g.restore();
    };
    corner([{ x: 0, y: H * 0.42 }, { x: W * 0.3, y: H * 0.56 }, { x: 0, y: H * 0.72 }]);
    corner([{ x: W, y: H * 0.06 }, { x: W * 0.7, y: 0 }, { x: W, y: 0 }]);
    corner([{ x: W * 0.6, y: H }, { x: W, y: H * 0.8 }, { x: W, y: H }]);
    // big star behind the person
    g.save(); g.lineJoin = 'round';
    starPath(g, p.face.x, p.face.y + u * 0.8, u * 4.4, u * 2.1, 5, -Math.PI / 2 - 0.15 + p.tilt * 0.4);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fill();
    g.lineWidth = 10; g.strokeStyle = '#4fa8ff'; g.stroke();
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
    const rnd = seeded(12);
    for (let i = 0; i < 18; i++) {
      if (Math.sin(t * 3 + i * 1.7) < -0.3) continue;
      const x = W * (0.6 + rnd() * 0.38), y = H * (0.05 + rnd() * 0.25), z = 6 + rnd() * 12;
      g.fillStyle = i % 4 ? '#fff' : '#4fa8ff'; g.fillRect(x, y, z, z);
    }
  },
  front(g, W, H, t, p) {
    const u = p.r;
    // halo ring above the head
    g.save(); g.strokeStyle = '#ff3ec8'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(p.top.x, p.top.y - u * 0.25, u * 0.9, u * 0.28, p.tilt - 0.15, 0, Math.PI * 2); g.stroke(); g.restore();
    sparkle(g, p.face.x - u * 1.5, p.face.y - u * 0.6, u * 0.35 + bob(t, 4, 3));
    sparkle(g, p.face.x + u * 1.7, p.face.y + u * 0.9, u * 0.25 + bob(t, 4, 3, 2));
    sparkle(g, p.eyeR.x + u * 0.25, p.eyeR.y - u * 0.15, u * 0.15 + bob(t, 5, 2, 1));
  },
  sticker(g, kind, seed, t) {
    if (kind === 'heart') heartSticker(g, '#ff6fc0', 24);
    else sparkle(g, 0, 0, 12 + Math.sin(t * 8 + seed) * 3);
  },
};

// ---------------------------------------------------------------- 6. magazine collage (boxes on the eyes and lips)
const BLUE = '#1f35ff';
const magazine: Frame = {
  back() {},
  front(g, W, H, t, p) {
    const u = p.r;
    g.save(); g.strokeStyle = BLUE; g.lineWidth = 2;
    const boxes: [Pt, number, number, Pt][] = [
      [p.eyeL, u * 0.75, u * 0.5, { x: p.face.x - u * 3, y: p.face.y - u * 1.6 }],
      [p.eyeR, u * 0.75, u * 0.5, { x: p.face.x + u * 2.7, y: p.face.y - u * 0.4 }],
      [p.mouth, u * 0.95, u * 0.55, { x: p.face.x + u * 2.2, y: p.face.y + u * 1.8 }],
    ];
    for (const [c, w, h, tag] of boxes) {
      g.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
      g.beginPath(); g.moveTo(c.x + (tag.x > c.x ? w / 2 : -w / 2), c.y); g.lineTo(tag.x, tag.y); g.stroke();
      g.fillStyle = BLUE; g.fillRect(tag.x - u * 0.3, tag.y - u * 0.12, u * 0.6, u * 0.24);
    }
    // outline frame around the head
    g.strokeRect(p.face.x - u * 1.8, p.top.y - u * 0.3, u * 3.6, u * 3.4);
    g.restore();
    g.save(); g.globalAlpha = 0.55; g.fillStyle = '#ffe23a';
    g.translate(p.face.x + u * 1.2, p.top.y - u * 0.1); g.rotate(0.25); g.fillRect(0, 0, u * 1.4, u * 0.4); g.restore();
    const rnd = seeded(5);
    for (let i = 0; i < 8; i++) {
      const x = rnd() * W, y = H * (0.12 + rnd() * 0.7);
      if (near(p, x, y, 1.6)) continue;
      starPath(g, x, y, u * (0.15 + rnd() * 0.15), u * 0.08, 5, t * 0.3 + i); g.fillStyle = BLUE; g.fill();
    }
    for (const [dx, dy] of [[-2.6, 1.4], [2.5, -1.9]]) {
      g.fillStyle = BLUE; g.fillRect(p.face.x + dx * u - u * 0.25, p.face.y + dy * u - u * 0.25, u * 0.5, u * 0.5);
      g.fillStyle = '#fff'; for (let k = 0; k < 3; k++) g.fillRect(p.face.x + dx * u - u * 0.15 + k * u * 0.12, p.face.y + dy * u - u * 0.14, u * 0.05, u * 0.2);
    }
    // scribbles near the shoulders
    g.save(); g.strokeStyle = BLUE; g.lineWidth = 2; g.lineCap = 'round';
    for (const s of [p.shoulderL, p.shoulderR]) {
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const x = s.x - u + i * u * 0.13 + Math.sin(i * 1.7 + t) * u * 0.15, y = s.y + u * 0.6 + Math.cos(i * 2.3) * u * 0.25;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, BLUE, 22);
    else starSticker(g, seed, BLUE, 13);
  },
};

// ---------------------------------------------------------------- 7. phone screen (photo card follows the person)
const phoneCard = (W: number, H: number, p: Person): Rect => {
  const w = clamp(p.r * 4.6, W * 0.45, W * 0.86);
  const h = clamp(p.r * 5.4, H * 0.3, H * 0.58);
  return { x: clamp(p.face.x - w / 2, 6, W - w - 6), y: clamp(p.face.y - p.r * 1.7, H * 0.12, H * 0.66 - h), w, h };
};
const phone: Frame = {
  popOut: true,
  back(g, W, H, t, p) {
    g.fillStyle = '#eef2f8'; g.fillRect(0, 0, W, H);
    const d = today();
    const cw = W / 7;
    for (let i = 0; i < 35; i++) {
      const x = cw * (i % 7) + cw / 2, y = H * 0.16 + Math.floor(i / 7) * H * 0.1;
      g.fillStyle = '#d4dbe6'; g.fillRect(cw * (i % 7) + 4, y - H * 0.03, cw - 8, 1);
      const n = i - 1;
      if (n >= 1 && n <= 31) text(g, String(n), x, y, `15px ${SANS}`, n === d.d ? '#ff3b30' : '#8a93a3', 'center');
    }
    for (const y of [0.06, 0.11]) { rr(g, W * 0.62, H * y, W * 0.34, 30, 15); g.fillStyle = 'rgba(255,255,255,.8)'; g.fill(); }
    const r = phoneCard(W, H, p);
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 20; g.shadowOffsetY = 8;
    rr(g, r.x - 6, r.y - 22, r.w + 12, r.h + 28, 14); g.fillStyle = '#f7f7f9'; g.fill(); g.restore();
    for (let i = 0; i < 3; i++) { g.fillStyle = '#bbb'; g.beginPath(); g.arc(r.x + 8 + i * 10, r.y - 11, 3, 0, Math.PI * 2); g.fill(); }
    g.clearRect(r.x, r.y, r.w, r.h);
    // keyboard
    const ky = H * 0.7;
    g.fillStyle = '#d1d5db'; g.fillRect(0, ky, W, H - ky);
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const kw = (W - 22) / 10, kh = (H - ky) / 5.6;
    rows.forEach((row, j) => {
      const ox = (W - row.length * kw) / 2;
      for (let i = 0; i < row.length; i++) {
        const x = ox + i * kw + 3, y = ky + 10 + j * (kh + 8);
        g.fillStyle = '#fff'; rr(g, x, y, kw - 6, kh, 5); g.fill();
        text(g, row[i], x + (kw - 6) / 2, y + kh * 0.68, `${Math.round(kh * 0.5)}px ${SANS}`, '#111', 'center');
      }
    });
    g.fillStyle = '#fff'; rr(g, W * 0.26, ky + 10 + 3 * (kh + 8), W * 0.48, kh, 5); g.fill();
  },
  front(g, W, H, t, p) {
    const u = p.r;
    // selection box locked to the head
    g.save(); g.translate(p.face.x, p.face.y - u * 0.2); g.rotate(p.tilt + 0.1 + Math.sin(t) * 0.02);
    g.strokeStyle = '#2f7bff'; g.lineWidth = 2; const bw = u * 3.2, bh = u * 3.4;
    g.strokeRect(-bw / 2, -bh / 2, bw, bh);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) { g.fillStyle = '#2f7bff'; g.beginPath(); g.arc((x * bw) / 2, (y * bh) / 2, 5, 0, Math.PI * 2); g.fill(); }
    g.restore();
    const r = phoneCard(W, H, p);
    const fx = clamp(r.x - 34, 4, W - 50), fy = r.y + r.h * 0.2;
    g.fillStyle = '#8fc6ff'; rr(g, fx, fy, 46, 34, 5); g.fill(); g.fillStyle = '#6fb2f5'; rr(g, fx, fy - 6, 20, 10, 3); g.fill();
    // a tiny x-ray style sticker card at the bottom corner of the photo
    g.save(); g.translate(r.x + r.w - 10, r.y + r.h - 20); g.rotate(-0.12);
    g.fillStyle = '#fff'; g.fillRect(-24, -30, 48, 60); g.fillStyle = '#9ad0ff'; g.fillRect(-20, -26, 40, 52);
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(0, -16 + i * 8, 10, 0.2, Math.PI - 0.2); g.stroke(); }
    g.restore();
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, '#ff3b30', 22);
    else { g.strokeStyle = '#2f7bff'; g.lineWidth = 2; g.strokeRect(-12, -12, 24, 24); g.fillStyle = '#2f7bff'; for (const [x, y] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); } void seed; }
  },
};

// ---------------------------------------------------------------- 8. profile card (camera cropped around the face)
const profileLayout = (W: number, H: number) => {
  const cw = Math.min(W * 0.9, 460);
  const cx = (W - cw) / 2;
  const cy = H * 0.1;
  const ph = Math.min(H * 0.38, cw * 0.95);
  return { cw, cx, cy, photo: { x: cx + 22, y: cy + 80, w: cw - 44, h: ph } as Rect };
};
const profile: Frame = {
  crop: (W, H) => profileLayout(W, H).photo,
  back(g, W, H, t) {
    g.fillStyle = '#ffe3ec'; g.fillRect(0, 0, W, H);
    checker(g, 0, H * 0.9, W, H * 0.1, 12, '#ffe3ec', '#ffd0df');
    const { cw, cx, cy, photo } = profileLayout(W, H);
    const ch = photo.h + 80 + 190;
    g.fillStyle = '#e2502e'; g.fillRect(cx + 10, cy + 10, cw, ch);
    g.fillStyle = '#2f73c9'; g.fillRect(cx, cy, cw, ch);
    g.strokeStyle = '#111'; g.lineWidth = 2.5; g.strokeRect(cx, cy, cw, ch);
    g.fillStyle = '#f6efe6'; g.fillRect(cx, cy, cw, 52); g.strokeRect(cx, cy, cw, 52);
    ['#e2502e', '#f2b33d', '#5cc15c'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(cx + 16 + i * 16, cy + 15, 5, 0, Math.PI * 2); g.fill(); g.stroke(); });
    g.fillStyle = '#fff'; g.fillRect(cx + 70, cy + 6, 70, 18); g.strokeRect(cx + 70, cy + 6, 70, 18);
    g.fillStyle = '#e2502e'; g.fillRect(cx + 150, cy + 6, cw - 166, 18); g.strokeRect(cx + 150, cy + 6, cw - 166, 18);
    rr(g, cx + 30, cy + 30, cw - 60, 16, 8); g.fillStyle = '#fff'; g.fill(); g.stroke();
    g.fillStyle = '#e2502e'; g.fillRect(photo.x - 8, photo.y - 18, photo.w + 16, photo.h + 26);
    g.strokeRect(photo.x - 8, photo.y - 18, photo.w + 16, photo.h + 26);
    g.fillStyle = '#fff'; g.fillRect(photo.x + photo.w / 2 - 34, photo.y - 15, 68, 11);
    g.clearRect(photo.x, photo.y, photo.w, photo.h);
    // field boxes (left blank on purpose)
    const fy = photo.y + photo.h + 20;
    for (let i = 0; i < 3; i++) {
      const y = fy + i * 30;
      g.fillStyle = '#fff'; g.fillRect(cx + 22, y, 62, 20); g.strokeRect(cx + 22, y, 62, 20);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(cx + 94, y + 7, cw * 0.3 - i * 14, 6);
    }
    const px = cx + cw * 0.58, pw = cw * 0.42 - 22;
    checker(g, px, fy, pw, 82, 8, '#fff', '#e6e6e6'); g.strokeRect(px, fy, pw, 82);
    g.fillStyle = '#e2502e'; g.fillRect(px + 8, fy + 12, pw * 0.5, 14);
    g.fillStyle = '#f2b33d'; g.fillRect(px + 8, fy + 50, pw * 0.4, 14);
    for (let i = 0; i < 9; i++) sprite(g, SPR.heart, { r: '#fff', w: '#ffd0df' }, cx + 22 + i * ((cw - 44) / 9), fy + 98, 2.4);
    const ly = fy + 128;
    rr(g, cx + 22, ly, cw - 44, 16, 8); g.fillStyle = '#fff'; g.fill(); g.stroke();
    const prog = (t * 0.15) % 1;
    g.fillStyle = '#111';
    for (let x = 0; x < (cw - 60) * prog; x += 7) g.fillRect(cx + 30 + x, ly + 4, 4, 8);
  },
  front(g, W, H, t) {
    const { photo } = profileLayout(W, H);
    sparkle(g, photo.x + photo.w - 6, photo.y + 6, 14, '#ffd23d');
    arrowCursor(g, photo.x + photo.w * 0.82 + bob(t, 1.4, 8), photo.y + photo.h * 0.78 + bob(t, 1.9, 6), 22);
  },
  sticker(g, kind) {
    sprite(g, SPR.heart, kind === 'heart' ? PAL : { r: '#fff', w: '#ffd0df' }, -10, -10, 3);
  },
};

// ---------------------------------------------------------------- 9. jelly pop (gummy bears stuck on the face)
const JELLY = ['#ff6f91', '#ff9a4d', '#ffd24d', '#6fd86f', '#4fb6ff', '#b07cff', '#ff6fd0'];
function gummy(g: Ctx, x: number, y: number, s: number, col: string, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha *= 0.82; g.fillStyle = col;
  const c = (cx: number, cy: number, r: number) => { g.beginPath(); g.arc(cx * s, cy * s, r * s, 0, Math.PI * 2); g.fill(); };
  c(-0.22, -0.62, 0.12); c(0.22, -0.62, 0.12); c(0, -0.42, 0.3);
  g.beginPath(); g.ellipse(0, 0.1, 0.32 * s, 0.38 * s, 0, 0, Math.PI * 2); g.fill();
  c(-0.36, -0.05, 0.12); c(0.36, -0.05, 0.12); c(-0.2, 0.46, 0.14); c(0.2, 0.46, 0.14);
  g.globalAlpha = 0.85; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-0.1 * s, -0.5 * s, 0.07 * s, 0.04 * s, -0.5, 0, Math.PI * 2); g.fill();
  g.restore();
}
const jelly: Frame = {
  back() {},
  front(g, W, H, t, p) {
    const u = p.r;
    const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
    // spots on the face, in face-local units (x right, y down), rotated with the head
    const spots: [number, number, number][] = [
      [-0.62, 0.32, -0.4], [0.6, 0.38, 0.5], [-0.25, -0.62, 0.2], [0.35, -0.55, -0.3], [0.1, 0.9, 0.1], [-0.8, -0.1, 0.7], [0.82, -0.05, -0.6],
    ];
    spots.forEach(([x, y, rot], i) => {
      const px = p.face.x + (x * c - y * s) * u, py = p.face.y + (x * s + y * c) * u;
      gummy(g, px, py, u * 0.3, JELLY[i % JELLY.length], rot + p.tilt);
    });
    const rnd = seeded(99);
    for (let i = 0; i < 6; i++) {
      const x = rnd() * W, y = H * (0.1 + rnd() * 0.75);
      if (near(p, x, y, 2.2)) continue;
      gummy(g, x, y + bob(t, 2, 4, i), u * (0.35 + rnd() * 0.2), JELLY[(i + 3) % JELLY.length], (rnd() - 0.5) * 1.2);
    }
    for (let i = 0; i < 8; i++) sparkle(g, rnd() * W, rnd() * H * 0.85, 4 + 4 * (0.5 + 0.5 * Math.sin(t * 4 + i)));
  },
  sticker(g, kind, seed) {
    if (kind === 'heart') heartSticker(g, '#ff6f91', 24);
    else gummy(g, 0, 0, 26, JELLY[Math.floor(seed) % JELLY.length], (seed % 1) - 0.5);
  },
};

export const FRAMES: Record<string, Frame> = { game, music, starPunch, desktop, poster, magazine, phone, profile, jelly };
