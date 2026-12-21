/**
 * Frame filters, built the way AR filter makers break a reference down:
 *  - anchors: face mesh points (eyes, cheeks, ears, lips, forehead) and body points (shoulders, chest, feet)
 *  - layers: background plate -> extra camera views (crops, duplicate cut-outs) -> the person (segmentation)
 *    with an optional sticker outline -> foreground props and stickers
 * Every frame set has several looks (A, B, C, D...). The app ships the ones the user picked.
 * All graphics are original drawings; no words or letters.
 */
import { type Ctx, rr, starPath, heartPath, sparkle, sprite, seeded, arrowCursor, musicNote } from './draw';
import {
  type Frame, type Person, type Panel, type Pt, type Rect,
  bob, SPR, PAL, pixelSticker, starSticker, heartSticker, earbud, bar, JELLY, gummy, clamp, assets,
} from './frames';

export interface FrameSet {
  id: string;
  name: string;
  accent: number;
  looks: Frame[];
}

// ---------------------------------------------------------------- shared helpers
const TAU = Math.PI * 2;
// phone-sized unit: in landscape (laptop) the overlay scales with the height like a phone screen would
const unit = (W: number, H: number) => Math.min(W, H * 0.48) / 390;
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** a point on the face, in face units: dx to the person's right on screen, dy down (rotates with the head) */
const onFace = (p: Person, dx: number, dy: number): Pt => {
  const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
  return { x: p.face.x + (dx * c - dy * s) * p.r, y: p.face.y + (dx * s + dy * c) * p.r };
};
const cheek = (p: Person, side: -1 | 1) => onFace(p, side * 0.62, 0.32);
const ground = (p: Person, H: number): Pt => p.feet ?? { x: p.chest.x, y: Math.min(H - 30, p.chest.y + p.r * 5) };
/** region of the full view around the face, sized to the destination's shape */
function faceSrc(p: Person, dest: Rect, zoom = 3): Rect {
  const w = p.r * 2 * zoom;
  const h = (w * dest.h) / dest.w;
  return { x: p.face.x - w / 2, y: p.face.y - h * 0.45, w, h };
}
function partSrc(c: Pt, size: number, dest: Rect): Rect {
  const h = (size * dest.h) / dest.w;
  return { x: c.x - size / 2, y: c.y - h / 2, w: size, h };
}
const FULL = (W: number, H: number): Rect => ({ x: 0, y: 0, w: W, h: H });

function hole(g: Ctx, draw: () => void) {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  draw();
  g.restore();
}
function shadowed(g: Ctx, blur: number, y: number, col: string, draw: () => void) {
  g.save(); g.shadowColor = col; g.shadowBlur = blur; g.shadowOffsetY = y; draw(); g.restore();
}
/** chunky "3D" star sticker: extruded edge, gradient face, gloss */
function star3d(g: Ctx, x: number, y: number, R: number, rot: number, face: string, edge: string) {
  g.save(); g.translate(x, y); g.rotate(rot);
  starPath(g, R * 0.06, R * 0.1, R, R * 0.52); g.fillStyle = edge; g.fill();
  const gr = g.createLinearGradient(-R, -R, R, R);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, face); gr.addColorStop(1, edge);
  starPath(g, 0, 0, R, R * 0.52); g.fillStyle = gr; g.fill();
  g.globalAlpha = 0.75; g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(-R * 0.18, -R * 0.3, R * 0.16, R * 0.07, -0.6, 0, TAU); g.fill();
  g.restore();
}
/** glittery white outline star */
function glitterStar(g: Ctx, x: number, y: number, R: number, rot: number, col = '#ffffff') {
  g.save();
  g.shadowColor = col; g.shadowBlur = R * 0.25;
  starPath(g, x, y, R, R * 0.5, 5, -Math.PI / 2 + rot);
  g.strokeStyle = col; g.lineWidth = Math.max(2, R * 0.16); g.lineJoin = 'round'; g.stroke();
  g.shadowBlur = 0;
  g.setLineDash([1, R * 0.12]); g.lineCap = 'round'; g.lineWidth = Math.max(1.5, R * 0.07); g.strokeStyle = '#cfe8ff';
  starPath(g, x, y, R * 0.8, R * 0.4, 5, -Math.PI / 2 + rot); g.stroke();
  g.restore();
}
function outlineHeart(g: Ctx, x: number, y: number, s: number, col: string, lw: number) {
  heartPath(g, x, y, s); g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke();
}
/** blank "text" lines */
function lines(g: Ctx, x: number, y: number, w: number, n: number, gap: number, col: string, th = 3) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) { rr(g, x, y + i * gap, w * (i === n - 1 ? 0.6 : 1 - (i % 3) * 0.12), th, th / 2); g.fill(); }
}
function orb(g: Ctx, x: number, y: number, r: number, col: string) {
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
function bubble(g: Ctx, x: number, y: number, r: number) {
  g.save();
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r);
  gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.5, 'rgba(200,235,255,.12)'); gr.addColorStop(0.92, 'rgba(160,220,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,.7)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.restore();
}
function pixelSquares(g: Ctx, seed: number, W: number, H: number, n: number, cols: string[], cell: number, avoid?: Person) {
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    const x = Math.floor((rnd() * W) / cell) * cell;
    const y = Math.floor((rnd() * H) / cell) * cell;
    const c = cols[Math.floor(rnd() * cols.length)];
    if (avoid && Math.hypot(x - avoid.face.x, y - avoid.face.y) < avoid.r * 1.6) continue;
    g.fillStyle = c;
    g.fillRect(x, y, cell * (1 + Math.floor(rnd() * 2)), cell);
  }
}

// ---------------------------------------------------------------- GAME (life-sim plumbob, pixel items)
function gem(g: Ctx, x: number, y: number, s: number, t: number, pal: [string, string, string, string], glow: string) {
  const turn = Math.sin(t * 1.6) * 0.5;
  const w = s * 0.42;
  const top = { x, y: y - s * 0.6 }, bot = { x, y: y + s * 0.8 }, l = { x: x - w, y }, r = { x: x + w, y }, m = { x: x + turn * w * 0.8, y: y + s * 0.04 };
  g.save(); g.shadowColor = glow; g.shadowBlur = s * 0.6;
  const faces: [Pt, Pt, Pt, string][] = [[top, l, m, pal[0]], [top, m, r, pal[1]], [bot, l, m, pal[2]], [bot, m, r, pal[3]]];
  for (const [a, b, c, col] of faces) { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); g.fillStyle = col; g.fill(); }
  g.shadowBlur = 0; g.globalAlpha = 0.55; g.strokeStyle = '#ffffff'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(m.x, m.y); g.lineTo(bot.x, bot.y); g.stroke();
  g.restore();
}
const GREEN: [string, string, string, string] = ['#c4ff8a', '#62e23e', '#3dbb2a', '#1f8a1a'];
const PINKG: [string, string, string, string] = ['#ffd0ea', '#ff7fc4', '#ff4fa8', '#c92a7c'];
function floorRing(g: Ctx, x: number, y: number, r: number, t: number, col: string, glow: string) {
  g.save(); g.translate(x, y); g.scale(1, 0.3);
  g.lineWidth = r * 0.14; g.lineCap = 'round'; g.strokeStyle = col; g.shadowColor = glow; g.shadowBlur = 12;
  const rot = t * 1.2;
  for (const off of [0, Math.PI]) {
    const a0 = rot + off + 0.4, a1 = rot + off + Math.PI - 0.4;
    g.beginPath(); g.arc(0, 0, r, a0, a1); g.stroke();
    const hx = Math.cos(a1) * r, hy = Math.sin(a1) * r, tx = -Math.sin(a1), ty = Math.cos(a1);
    g.beginPath();
    g.moveTo(hx + tx * r * 0.3, hy + ty * r * 0.3);
    g.lineTo(hx + Math.cos(a1) * r * 0.22, hy + Math.sin(a1) * r * 0.22);
    g.lineTo(hx - Math.cos(a1) * r * 0.22, hy - Math.sin(a1) * r * 0.22);
    g.closePath(); g.fillStyle = col; g.fill();
  }
  g.restore();
}
const ITEMS = Object.keys(SPR) as (keyof typeof SPR)[];
function scatterItems(g: Ctx, W: number, H: number, t: number, p: Person, n: number, px: number, seed: number) {
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const x = clamp(p.chest.x + side * (p.r * (1.6 + rnd() * 2.4)), 20, W - 20);
    const y = clamp(p.face.y + p.r * (0.5 + rnd() * 6), 80, H - 40);
    const rows = SPR[ITEMS[i % ITEMS.length]];
    g.save(); g.translate(x, y + bob(t, 2, 3, i)); g.rotate((rnd() - 0.5) * 0.8);
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 3; g.shadowOffsetY = 2;
    sprite(g, rows, PAL, -(rows[0].length * px) / 2, -(rows.length * px) / 2, px);
    g.restore();
  }
}
function pixelHearts(g: Ctx, x: number, y: number, n: number, px: number, full = n) {
  for (let i = 0; i < n; i++) {
    g.save(); g.globalAlpha = i < full ? 1 : 0.35;
    sprite(g, SPR.heart, PAL, x + i * px * 8, y, px);
    g.restore();
  }
}
const gameSticker = (pal: [string, string, string, string]): Frame['sticker'] => (g, kind, seed, t) => {
  if (kind === 'heart') sprite(g, SPR.heart, PAL, -10, -10, 3);
  else if (kind === 'victory') gem(g, 0, 0, 16, t + seed, pal, pal[1]);
  else pixelSticker(g, seed);
};

const GAME: FrameSet = {
  id: 'game', name: '게임 캐릭터', accent: 0x7dff4a,
  looks: [
    { // A: plumbob over the head and a spinning ring on the ground
      body: true, face: true, grade: 'soft',
      back: () => {},
      front(g, W, H, t, p) {
        const s = p.r * 0.55;
        gem(g, p.top.x, p.top.y - p.r * 0.75 + bob(t, 2, 5), s, t, GREEN, '#7dff4a');
        const gr = ground(p, H);
        floorRing(g, gr.x, gr.y, Math.max(p.r * 1.6, 60 * unit(W, H)), t, 'rgba(200,245,255,.92)', '#7fe9ff');
      },
      sticker: gameSticker(GREEN),
    },
    { // B: pixel items scattered around, green orbs, health hearts over the head
      body: true, face: true, grade: 'soft',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        scatterItems(g, W, H, t, p, 8, 3.2 * u, 7);
        const rnd = seeded(3);
        for (let i = 0; i < 9; i++) {
          const x = rnd() * W, y = H * 0.25 + rnd() * H * 0.7;
          orb(g, x + bob(t, 1.3, 6, i), y + bob(t, 1.7, 8, i * 2), 7 * u, '#8cff3a');
        }
        pixelHearts(g, p.top.x - 20 * u * 1.4, p.top.y - p.r * 0.45, 5, 2.2 * u, 4);
      },
      sticker: gameSticker(GREEN),
    },
    { // C: plumbob + needs panel + round portrait, like a game HUD
      body: true, face: true, grade: 'soft',
      back(g, W, H, _t, _p) {
        const u = unit(W, H);
        // compact HUD tray in the bottom-left corner
        const k = 0.72, tw = 250 * u * k / 0.72, th = 66 * u, tx = 8 * u, ty = H - th - 64 * u, cy = ty + th / 2;
        g.fillStyle = 'rgba(18,40,90,.78)'; rr(g, tx, ty, tw, th, 14 * u); g.fill();
        g.strokeStyle = 'rgba(160,220,255,.9)'; g.lineWidth = 2; g.stroke();
        const cx = tx + 34 * u;
        g.fillStyle = '#bfe8ff'; g.beginPath(); g.arc(cx, cy, 25 * u, 0, TAU); g.fill();
        gem(g, cx, cy - 2 * u, 19 * u, 0.4, GREEN, '#7dff4a');
        g.strokeStyle = '#7dff4a'; g.lineWidth = 3 * u; g.beginPath(); g.arc(cx, cy, 27 * u, 0, TAU); g.stroke();
        const bx = tx + 70 * u;
        for (let i = 0; i < 4; i++) {
          const y = ty + 8 * u + i * 13.5 * u;
          g.fillStyle = ['#ffd23d', '#3de7ff', '#ff3ec8', '#7dff4a'][i]; g.beginPath(); g.arc(bx, y + 4.5 * u, 3.8 * u, 0, TAU); g.fill();
          const fill = [0.85, 0.6, 0.95, 0.7][i];
          for (let q = 0; q < 10; q++) {
            g.fillStyle = q / 10 < fill ? (fill > 0.65 ? '#62e23e' : '#ffd23d') : 'rgba(255,255,255,.18)';
            g.fillRect(bx + 9 * u + q * 15.5 * u, y + 1 * u, 13 * u, 7.5 * u);
          }
        }
      },
      front(g, W, H, t, p) {
        gem(g, p.top.x, p.top.y - p.r * 0.75 + bob(t, 2, 5), p.r * 0.5, t, GREEN, '#7dff4a');
        const u = unit(W, H);
        pixelHearts(g, 14 * u, 70 * u, 5, 2.4 * u, 5);
        sprite(g, SPR.gem, PAL, W - 40 * u, 68 * u, 3 * u);
        sprite(g, SPR.coin, PAL, W - 70 * u, 70 * u, 3 * u);
      },
      sticker: gameSticker(GREEN),
    },
    { // D: pink plumbob, pink ring, floating pixel hearts
      body: true, face: true, grade: 'pastel',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        gem(g, p.top.x, p.top.y - p.r * 0.75 + bob(t, 2, 5), p.r * 0.55, t, PINKG, '#ff6fd0');
        const gr = ground(p, H);
        floorRing(g, gr.x, gr.y, Math.max(p.r * 1.6, 60 * u), t, 'rgba(255,205,235,.95)', '#ff6fd0');
        for (let i = 0; i < 7; i++) {
          const k = (t * 0.25 + i / 7) % 1;
          const x = p.chest.x + Math.sin(i * 2.3) * p.r * 3.2;
          const y = H * (0.95 - k * 0.8);
          g.save(); g.globalAlpha = Math.sin(k * Math.PI); sprite(g, SPR.heart, PAL, x, y, 2.6 * u); g.restore();
        }
        for (let i = 0; i < 6; i++) orb(g, (i * 97) % W, H * 0.3 + ((i * 151) % (H * 0.6)), 6 * u, '#ff9ad5');
      },
      sticker: gameSticker(PINKG),
    },
  ],
};

// ---------------------------------------------------------------- MUSIC (mini player with wired earphones)
function playerIcons(g: Ctx, cx: number, cy: number, s: number, col: string) {
  g.fillStyle = col;
  const tri = (x: number, dir: number) => { g.beginPath(); g.moveTo(x, cy - s * 0.5); g.lineTo(x + dir * s * 0.7, cy); g.lineTo(x, cy + s * 0.5); g.closePath(); g.fill(); };
  tri(cx - s * 2.2, -1); tri(cx - s * 1.6, -1);
  g.fillRect(cx - s * 0.45, cy - s * 0.55, s * 0.3, s * 1.1); g.fillRect(cx + s * 0.15, cy - s * 0.55, s * 0.3, s * 1.1);
  tri(cx + s * 1.6, 1); tri(cx + s * 2.2, 1);
}
/** cable from a plug down and around to both ears, with a little loop */
function cable(g: Ctx, from: Pt, p: Person, col: string, lw: number, loop = true) {
  const split = { x: p.chest.x, y: p.chest.y + p.r * 1.0 };
  g.save(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = lw + 2; g.lineCap = 'round';
  const path = () => {
    g.beginPath(); g.moveTo(from.x, from.y);
    const lr = p.r * 0.22;
    const mid = { x: Math.min(from.x, split.x) - p.r * 0.5, y: from.y + (split.y - from.y) * 0.55 };
    if (loop) {
      g.bezierCurveTo(from.x, from.y + (mid.y - from.y) * 0.6, mid.x - lr, mid.y - lr * 2, mid.x, mid.y - lr);
      g.arc(mid.x, mid.y, lr, -Math.PI / 2, Math.PI * 1.5 - 0.3, true);
      g.bezierCurveTo(mid.x + lr * 2, mid.y + lr * 2, split.x - p.r, split.y + p.r * 0.6, split.x, split.y);
    } else {
      g.bezierCurveTo(from.x, from.y + (split.y - from.y) * 0.7, split.x - p.r, split.y + p.r * 0.5, split.x, split.y);
    }
    g.moveTo(split.x, split.y); g.bezierCurveTo(split.x - p.r * 0.2, split.y - p.r * 1.2, p.earL.x - p.r * 0.1, p.earL.y + p.r * 1.4, p.earL.x, p.earL.y + p.r * 0.2);
    g.moveTo(split.x, split.y); g.bezierCurveTo(split.x + p.r * 0.2, split.y - p.r * 1.2, p.earR.x + p.r * 0.1, p.earR.y + p.r * 1.4, p.earR.x, p.earR.y + p.r * 0.2);
  };
  path(); g.stroke();
  g.strokeStyle = col; g.lineWidth = lw; path(); g.stroke();
  g.restore();
}
function miniPlayer(g: Ctx, x: number, y: number, w: number, body: string, dark: string) {
  const h = w * 1.05;
  shadowed(g, 10, 4, 'rgba(120,40,70,.35)', () => { g.fillStyle = body; rr(g, x, y, w, h, w * 0.08); g.fill(); });
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; rr(g, x + 3, y + 3, w - 6, h - 6, w * 0.07); g.stroke();
  // screen hole is cut by the caller; progress + controls
  const py = y + w * 0.74;
  g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + w * 0.1, py, w * 0.8, 2);
  g.fillStyle = dark; g.fillRect(x + w * 0.1, py, w * 0.32, 2); g.beginPath(); g.arc(x + w * 0.42, py + 1, 3, 0, TAU); g.fill();
  playerIcons(g, x + w / 2, y + w * 0.9, w * 0.055, dark);
  g.fillStyle = '#fff'; rr(g, x + w / 2 - 5, y + h - 2, 10, 8, 2); g.fill();
  return { screen: { x: x + w * 0.1, y: y + w * 0.1, w: w * 0.8, h: w * 0.56 }, plug: { x: x + w / 2, y: y + h + 6 } };
}
/** glossy white earbud sitting in the ear: rounded head, dark speaker grille, long stem */
function earPod(g: Ctx, x: number, y: number, s: number, side: number, tilt: number) {
  g.save();
  g.translate(x, y); g.rotate(tilt + side * 0.18);
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = s * 0.25; g.shadowOffsetY = s * 0.06;
  // stem
  const sg = g.createLinearGradient(-s * 0.16, 0, s * 0.16, 0);
  sg.addColorStop(0, '#d9dce2'); sg.addColorStop(0.35, '#ffffff'); sg.addColorStop(1, '#c9ccd4');
  g.fillStyle = sg; rr(g, -s * 0.15 + side * s * 0.05, s * 0.15, s * 0.3, s * 1.25, s * 0.15); g.fill();
  // head
  const hg = g.createRadialGradient(-side * s * 0.15, -s * 0.2, s * 0.05, 0, 0, s * 0.62);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.6, '#f1f2f5'); hg.addColorStop(1, '#bfc3cc');
  g.fillStyle = hg; g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.56, 0, 0, TAU); g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  // grille
  g.fillStyle = '#3a3d44'; g.beginPath(); g.ellipse(side * s * 0.18, -s * 0.02, s * 0.13, s * 0.2, side * 0.3, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(side * s * 0.16, -s * 0.08, s * 0.05, s * 0.07, 0, 0, TAU); g.fill();
  // stem tip and gloss
  g.fillStyle = '#9aa0ab'; g.beginPath(); g.ellipse(side * s * 0.05, s * 1.38, s * 0.11, s * 0.05, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(-side * s * 0.2, -s * 0.24, s * 0.12, s * 0.06, -0.6 * side, 0, TAU); g.fill();
  g.fillRect(-s * 0.08 + side * s * 0.05, s * 0.3, s * 0.05, s * 0.9);
  g.restore();
}
function cheekStar(g: Ctx, c: Pt, s: number, col: string, t: number) {
  sparkle(g, c.x, c.y, s * (1 + Math.sin(t * 3) * 0.08), col);
}
const musicSticker = (col: string): Frame['sticker'] => (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, col, 24);
  else if (kind === 'victory') musicNote(g, -8, 6, 22, '#fff', 2.5);
  else starSticker(g, seed, col, 14);
};
function playerRect(W: number, H: number, big = false): Rect {
  const u = unit(W, H);
  const w = (big ? 150 : 118) * u;
  return { x: 14 * u, y: 64 * u, w, h: w * 1.05 };
}

const MUSIC: FrameSet = {
  id: 'music', name: '뮤직 플레이어', accent: 0xff8fcf,
  looks: [
    { // A: pink player in the corner (showing your face), white wired earphones to your ears, doodles
      body: true, face: true, grade: 'pastel',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const r = playerRect(W, H);
        cable(g, { x: r.x + r.w / 2, y: r.y + r.h + 6 }, p, '#ffffff', 2.6 * u);
        const pl = miniPlayer(g, r.x, r.y, r.w, '#f6c3d3', '#d2557f');
        g.fillStyle = '#ffe3ee'; rr(g, pl.screen.x, pl.screen.y, pl.screen.w, pl.screen.h, 4); g.fill();
        heartSticker(g, '#ff9cc8', 0); g.save(); g.translate(pl.screen.x + pl.screen.w / 2, pl.screen.y + pl.screen.h / 2); heartSticker(g, '#ff8fbf', pl.screen.h * 0.6); g.restore();
        earPod(g, p.earL.x, p.earL.y, p.r * 0.3, -1, p.tilt);
        earPod(g, p.earR.x, p.earR.y, p.r * 0.3, 1, p.tilt);
        cheekStar(g, cheek(p, -1), p.r * 0.16, '#ff7fb6', t);
        cheekStar(g, cheek(p, 1), p.r * 0.16, '#ff7fb6', t + 1);
        musicNote(g, 22 * u, H * 0.4, 30 * u, '#fff', 2.2 * u);
        g.save(); g.lineWidth = 2 * u; g.strokeStyle = '#fff';
        starPath(g, W - 60 * u, H * 0.66, 26 * u, 12 * u); g.stroke();
        starPath(g, W - 60 * u, H * 0.66, 20 * u, 9 * u); g.stroke(); g.restore();
        outlineHeart(g, 50 * u, H * 0.86, 44 * u, 'rgba(255,255,255,.9)', 2 * u);
        g.fillStyle = '#bfe3ff'; g.fillRect(W - 34 * u, H * 0.5, 26 * u, 34 * u); starSticker(g, 0, '#fff', 0);
        g.save(); g.translate(W - 21 * u, H * 0.5 + 17 * u); starSticker(g, 0.3, '#ffffff', 9 * u); g.restore();
      },
      sticker: musicSticker('#ff7fb6'),
    },
    { // B: chunky white player with a click wheel, blue doodles
      body: true, face: true, grade: 'milk',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const x = 20 * u, y = 70 * u, w = 110 * u, h = 170 * u;
        cable(g, { x: x + w / 2, y: y + h + 4 }, p, '#ffffff', 3 * u, false);
        shadowed(g, 12, 5, 'rgba(0,0,40,.3)', () => { const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#dfe5ee'); g.fillStyle = gr; rr(g, x, y, w, h, 16 * u); g.fill(); });
        g.fillStyle = '#20242c'; rr(g, x + 8 * u, y + 8 * u, w - 16 * u, 78 * u, 6 * u); g.fill();
        const ag = g.createLinearGradient(x, y, x + w, y + 80 * u);
        ag.addColorStop(0, '#9fd2ff'); ag.addColorStop(0.5, '#d7c9ff'); ag.addColorStop(1, '#ffc9e6');
        g.fillStyle = ag; g.fillRect(x + 10 * u, y + 10 * u, w - 20 * u, 66 * u);
        for (let k = 0; k < 9; k++) { const bh = (10 + Math.abs(Math.sin(t * 4 + k * 1.3)) * 30) * u; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x + 16 * u + k * 9.5 * u, y + 70 * u - bh, 6 * u, bh); }
        const cx = x + w / 2, cy = y + 128 * u;
        g.fillStyle = '#eef1f6'; g.beginPath(); g.arc(cx, cy, 34 * u, 0, TAU); g.fill();
        g.strokeStyle = '#cfd6e2'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 13 * u, 0, TAU); g.fill(); g.stroke();
        playerIcons(g, cx, cy - 24 * u, 3 * u, '#9aa6b8');
        earPod(g, p.earL.x, p.earL.y, p.r * 0.32, -1, p.tilt);
        earPod(g, p.earR.x, p.earR.y, p.r * 0.32, 1, p.tilt);
        const blue = '#2f6bff';
        musicNote(g, W - 70 * u, H * 0.3 + bob(t, 2, 4), 34 * u, blue, 2.6 * u);
        musicNote(g, 40 * u, H * 0.6 + bob(t, 2, 4, 1), 26 * u, blue, 2.2 * u);
        g.save(); g.strokeStyle = blue; g.lineWidth = 2.4 * u; starPath(g, W - 50 * u, H * 0.75, 22 * u, 10 * u); g.stroke(); g.restore();
        outlineHeart(g, W * 0.2, H * 0.88, 36 * u, blue, 2.4 * u);
        cheekStar(g, cheek(p, -1), p.r * 0.14, '#8fc0ff', t);
        cheekStar(g, cheek(p, 1), p.r * 0.14, '#8fc0ff', t + 1);
      },
      sticker: musicSticker('#6fa8ff'),
    },
    { // C: big pink over-ear headphones on your head, floating notes
      body: true, face: true, grade: 'pastel',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const L = onFace(p, -1.05, 0.05), R = onFace(p, 1.05, 0.05), top = onFace(p, 0, -1.55);
        g.save(); g.lineCap = 'round';
        g.strokeStyle = '#d2557f'; g.lineWidth = p.r * 0.26;
        g.beginPath(); g.moveTo(L.x, L.y); g.quadraticCurveTo(top.x - (R.x - L.x) * 0.05, top.y - p.r * 0.5, R.x, R.y); g.stroke();
        g.strokeStyle = '#ffc2da'; g.lineWidth = p.r * 0.16; g.stroke();
        for (const [c, side] of [[L, -1], [R, 1]] as [Pt, number][]) {
          g.save(); g.translate(c.x, c.y); g.rotate(p.tilt);
          const gr = g.createLinearGradient(-p.r * 0.3, -p.r * 0.5, p.r * 0.3, p.r * 0.5);
          gr.addColorStop(0, '#ffe3ef'); gr.addColorStop(1, '#ff8fbf');
          g.fillStyle = gr; g.beginPath(); g.ellipse(side * p.r * 0.06, 0, p.r * 0.3, p.r * 0.46, 0, 0, TAU); g.fill();
          g.fillStyle = '#fff'; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(side * p.r * 0.02 - p.r * 0.08, -p.r * 0.2, p.r * 0.07, p.r * 0.14, 0.3, 0, TAU); g.fill();
          g.globalAlpha = 1; g.fillStyle = '#fff'; g.beginPath(); g.arc(side * p.r * 0.14, 0, p.r * 0.09, 0, TAU); g.fill();
          g.restore();
        }
        g.restore();
        for (let i = 0; i < 5; i++) {
          const k = (t * 0.2 + i / 5) % 1;
          const side = i % 2 ? 1 : -1;
          const base = side < 0 ? L : R;
          g.save(); g.globalAlpha = Math.sin(k * Math.PI);
          musicNote(g, base.x + side * (p.r * 0.6 + k * p.r * 1.2), base.y - k * p.r * 2.5, 22 * u, i % 3 ? '#ff7fb6' : '#ffffff', 2.4 * u);
          g.restore();
        }
        cheekStar(g, cheek(p, -1), p.r * 0.13, '#ff7fb6', t);
        cheekStar(g, cheek(p, 1), p.r * 0.13, '#ff7fb6', t + 1);
      },
      sticker: musicSticker('#ff7fb6'),
    },
    { // D: spinning disc player at the corner, wired earphones, sparkles
      body: true, face: true, grade: 'milk',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const cx = 70 * u, cy = H - 190 * u, R = 54 * u;
        cable(g, { x: cx + R * 0.7, y: cy - R * 0.7 }, p, '#ffffff', 2.6 * u, false);
        shadowed(g, 12, 4, 'rgba(0,0,40,.3)', () => { g.fillStyle = '#e8ecf3'; g.beginPath(); g.arc(cx, cy, R * 1.12, 0, TAU); g.fill(); });
        g.save(); g.translate(cx, cy); g.rotate(t * 1.5);
        const cg = g.createConicGradient(0, 0, 0);
        ['#ffd6f0', '#c9f2ff', '#e8ffd6', '#fff3c4', '#e0d0ff', '#ffd6f0'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
        g.fillStyle = cg; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(0, 0, R * 0.35, 0, TAU); g.fill();
        g.fillStyle = '#e8ecf3'; g.beginPath(); g.arc(0, 0, R * 0.14, 0, TAU); g.fill();
        g.restore();
        earPod(g, p.earL.x, p.earL.y, p.r * 0.3, -1, p.tilt);
        earPod(g, p.earR.x, p.earR.y, p.r * 0.3, 1, p.tilt);
        for (let i = 0; i < 8; i++) sparkle(g, (i * 131 + 40) % W, 120 * u + ((i * 197) % (H * 0.7)), (6 + (i % 3) * 3) * u * (0.7 + 0.3 * Math.sin(t * 3 + i)), '#ffffff');
        musicNote(g, W - 60 * u, H * 0.25, 30 * u, '#ffffff', 2.2 * u);
      },
      sticker: musicSticker('#9fd8ff'),
    },
  ],
};

// ---------------------------------------------------------------- STAR PUNCH (sky-blue sticker sheet, colored-pencil texture, fixed)
/** colored-pencil fill: hatching clipped to the shape, then a few wobbly outline passes */
function pencil(g: Ctx, shape: () => void, cx: number, cy: number, R: number, col: string, line: string, seed: number) {
  const rnd = seeded(seed);
  g.save();
  shape(); g.clip();
  g.globalAlpha = 0.35; g.fillStyle = col; g.fill();
  g.globalAlpha = 1; g.strokeStyle = col; g.lineCap = 'round';
  for (let d = -R * 2; d < R * 2; d += 2.2) {
    g.globalAlpha = 0.45 + rnd() * 0.5; g.lineWidth = 0.8 + rnd() * 1.1;
    g.beginPath(); g.moveTo(cx + d - R, cy - R + (rnd() - 0.5) * 3); g.lineTo(cx + d + R, cy + R + (rnd() - 0.5) * 3); g.stroke();
  }
  // paper tooth: tiny gaps
  g.globalAlpha = 0.5; g.fillStyle = '#ffffff';
  for (let i = 0; i < R * 2.5; i++) g.fillRect(cx + (rnd() - 0.5) * R * 2, cy + (rnd() - 0.5) * R * 2, 1.2, 1.2);
  g.restore();
  g.save(); g.strokeStyle = line; g.lineJoin = 'round';
  for (let k = 0; k < 2; k++) {
    g.globalAlpha = 0.6; g.lineWidth = 1.2 + k * 0.4;
    g.translate((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6); shape(); g.stroke();
  }
  g.restore();
}
function pencilStar(g: Ctx, x: number, y: number, R: number, rot: number, col: string, line: string, seed: number) {
  pencil(g, () => starPath(g, x, y, R, R * 0.5, 5, -Math.PI / 2 + rot), x, y, R, col, line, seed);
}
function pencilHeart(g: Ctx, x: number, y: number, s: number, col: string, line: string, seed: number) {
  pencil(g, () => heartPath(g, x, y, s), x, y, s * 0.6, col, line, seed);
}
/** white pencil outline star, grainy */
function chalkStar(g: Ctx, x: number, y: number, R: number, rot: number, seed: number) {
  const rnd = seeded(seed);
  g.save(); g.strokeStyle = '#ffffff'; g.lineJoin = 'round';
  for (let k = 0; k < 4; k++) {
    g.globalAlpha = 0.55; g.lineWidth = Math.max(1.5, R * 0.09);
    g.setLineDash([R * 0.25 + rnd() * R * 0.3, R * 0.04 + rnd() * R * 0.05]);
    starPath(g, x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2, R * (1 - k * 0.07), R * 0.5 * (1 - k * 0.07), 5, -Math.PI / 2 + rot); g.stroke();
  }
  g.restore();
}
function stickerSheet(g: Ctx, x: number, y: number, w: number, h: number, bg: string, kind: 'star' | 'heart', seed = 5) {
  g.fillStyle = bg; g.fillRect(x, y, w, h);
  const rnd = seeded(seed);
  const n = Math.round((w * h) / 5200);
  for (let i = 0; i < n; i++) {
    const sx = x + rnd() * w, sy = y + rnd() * h, R = 9 + rnd() * 20, rot = (rnd() - 0.5) * 1.2, pick = rnd();
    if (kind === 'heart') {
      if (pick < 0.55) pencilHeart(g, sx, sy, R * 1.6, ['#ff9cc8', '#f6b3cf', '#d97aa6'][i % 3], '#b0507a', i);
      else if (pick < 0.85) chalkStar(g, sx, sy, R, rot, i);
      else pencilStar(g, sx, sy, R * 0.8, rot, '#9fd2ff', '#5a8fc8', i);
    } else if (pick < 0.32) pencilStar(g, sx, sy, R, rot, '#f2a9c0', '#a0606f', i);
    else if (pick < 0.42) pencilStar(g, sx, sy, R * 0.8, rot, '#3a3438', '#141014', i);
    else if (pick < 0.5) pencilStar(g, sx, sy, R * 0.8, rot, '#c9a08a', '#7a5040', i);
    else if (pick < 0.78) chalkStar(g, sx, sy, R, rot, i);
    else if (pick < 0.9) { g.save(); g.globalAlpha = 0.8; outlineHeart(g, sx, sy, R * 1.3, '#9fd2ff', 2.2); g.restore(); }
    else { g.save(); g.strokeStyle = '#a9d0ff'; g.globalAlpha = 0.8; g.lineWidth = 2; g.beginPath(); for (let a = 0; a < 12; a += 0.3) g.lineTo(sx + Math.cos(a) * a * 1.2, sy + Math.sin(a) * a * 1.2); g.stroke(); g.restore(); }
  }
}
function speechBox(g: Ctx, x: number, y: number, w: number, u: number) {
  const h = w * 0.36;
  shadowed(g, 4, 2, 'rgba(0,0,0,.25)', () => { g.fillStyle = '#fff'; g.fillRect(x, y, w, h); });
  g.strokeStyle = '#444'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  lines(g, x + 8 * u, y + 8 * u, w - 16 * u, 2, 9 * u, '#9aa0aa', 3 * u);
  g.fillStyle = '#444'; g.beginPath(); g.moveTo(x + w - 14 * u, y + h - 8 * u); g.lineTo(x + w - 8 * u, y + h - 8 * u); g.lineTo(x + w - 11 * u, y + h - 4 * u); g.fill();
}
const starSticker2: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') pencilHeart(g, 0, 0, 30, '#ff9cc8', '#b0507a', seed);
  else if (kind === 'victory') chalkStar(g, 0, 0, 16, 0, seed);
  else pencilStar(g, 0, 0, 16, 0, '#f2a9c0', '#a0606f', seed);
};
function starSpots(W: number, H: number) {
  const m = Math.min(W, H);
  return [
    { x: W * 0.5, y: H * 0.36, R: m * 0.36, rot: -Math.PI / 2, z: 2.6, tone: 0 },
    { x: W * 0.24, y: H * 0.74, R: m * 0.22, rot: -Math.PI / 2 - 0.25, z: 2.2, tone: 2 },
    { x: W * 0.76, y: H * 0.72, R: m * 0.2, rot: -Math.PI / 2 + 0.3, z: 2.2, tone: 3 },
  ];
}
const STARS: FrameSet = {
  id: 'starPunch', name: '별 스티커', accent: 0xa9d6ff,
  looks: [
    { // A: pencil sticker sheet on top, photo below, chalky star outlines and a speech box (fixed)
      body: true, grade: 'pastel', popOut: true, static: true,
      back(g, W, H) { stickerSheet(g, 0, 0, W, H * 0.42, '#bfe4f6', 'star'); g.fillStyle = '#111'; g.fillRect(0, H * 0.42, W, 2); },
      front(g, W, H) {
        const u = unit(W, H);
        chalkStar(g, 40 * u, H * 0.6, 26 * u, 0.2, 1);
        chalkStar(g, W - 50 * u, H * 0.52, 30 * u, -0.3, 2);
        chalkStar(g, W * 0.7, H * 0.9, 22 * u, 0.5, 3);
        speechBox(g, 14 * u, H * 0.47, 118 * u, u);
        pencilHeart(g, W * 0.15, H * 0.92, 34 * u, '#ff9cc8', '#b0507a', 4);
        pencilStar(g, W - 36 * u, H * 0.66, 16 * u, 0.2, '#9fd2ff', '#5a8fc8', 5);
      },
      sticker: starSticker2,
    },
    { // B: you pop out of a big star window cut into the sheet (fixed)
      body: true, grade: 'pastel', popOut: true, outline: true, static: true,
      back(g, W, H) {
        stickerSheet(g, 0, 0, W, H, '#bfe4f6', 'star', 9);
        const c = { x: W / 2, y: H * 0.46 };
        const R = Math.min(W, H) * 0.52;
        pencil(g, () => starPath(g, c.x, c.y, R + 10, (R + 10) * 0.55), c.x, c.y, R + 10, '#ffffff', '#9fc4e0', 3);
        hole(g, () => { starPath(g, c.x, c.y, R, R * 0.55); g.fill(); });
      },
      sticker: starSticker2,
    },
    { // C: three star windows, each showing your face (fixed windows)
      body: false, face: true, grade: 'pastel', static: true,
      panels(W, H, p) {
        return starSpots(W, H).map((s) => {
          const d = { x: s.x - s.R, y: s.y - s.R, w: s.R * 2, h: s.R * 2 };
          return { rect: d, src: faceSrc(p, d, s.z), tone: s.tone, inHoles: true };
        });
      },
      back(g, W, H) {
        stickerSheet(g, 0, 0, W, H, '#bfe4f6', 'star', 13);
        starSpots(W, H).forEach((s, i) => {
          pencil(g, () => starPath(g, s.x, s.y, s.R + 7, (s.R + 7) * 0.55, 5, s.rot), s.x, s.y, s.R + 7, '#ffffff', '#9fc4e0', i);
          hole(g, () => { starPath(g, s.x, s.y, s.R, s.R * 0.55, 5, s.rot); g.fill(); });
        });
      },
      sticker: starSticker2,
    },
    { // D: pink pencil-heart sheet version (fixed)
      body: true, grade: 'pastel', popOut: true, static: true,
      back(g, W, H) { stickerSheet(g, 0, 0, W, H * 0.4, '#ffd3e6', 'heart', 21); g.fillStyle = '#fff'; g.fillRect(0, H * 0.4, W, 3); },
      front(g, W, H) {
        const u = unit(W, H);
        pencilHeart(g, 44 * u, H * 0.62, 56 * u, '#ff9cc8', '#b0507a', 7);
        pencilHeart(g, W - 46 * u, H * 0.82, 44 * u, '#ffc0da', '#b0507a', 8);
        chalkStar(g, W - 40 * u, H * 0.5, 24 * u, 0.2, 9);
      },
      sticker: starSticker2,
    },
  ],
};

// ---------------------------------------------------------------- RETRO DESKTOP (media player collage)
function wallpaper(g: Ctx, W: number, H: number) {
  const sky = g.createLinearGradient(0, 0, 0, H * 0.7);
  sky.addColorStop(0, '#2f6fe0'); sky.addColorStop(1, '#a9d4ff');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (const [x, y, s] of [[0.2, 0.12, 1], [0.7, 0.2, 1.3], [0.45, 0.35, 0.8], [0.9, 0.08, 0.9]]) {
    g.beginPath(); g.ellipse(W * x, H * y, 60 * s, 18 * s, 0, 0, TAU); g.ellipse(W * x + 30 * s, H * y - 10 * s, 36 * s, 16 * s, 0, 0, TAU); g.fill();
  }
  const hill = g.createLinearGradient(0, H * 0.65, 0, H);
  hill.addColorStop(0, '#6fd04a'); hill.addColorStop(1, '#2f8a22');
  g.fillStyle = hill; g.beginPath(); g.moveTo(0, H * 0.72); g.bezierCurveTo(W * 0.3, H * 0.6, W * 0.7, H * 0.66, W, H * 0.74); g.lineTo(W, H); g.lineTo(0, H); g.fill();
}
function startMenu(g: Ctx, x: number, y: number, w: number, n: number, u: number) {
  const h = n * 16 * u + 10 * u;
  shadowed(g, 6, 3, 'rgba(0,0,0,.35)', () => { g.fillStyle = '#f4f2ea'; g.fillRect(x, y, w, h); });
  g.fillStyle = '#2f5fd0'; g.fillRect(x, y, 16 * u, h);
  for (let i = 0; i < n; i++) {
    const yy = y + 6 * u + i * 16 * u;
    g.fillStyle = ['#3a7ae8', '#f0b429', '#43a047', '#e0533a', '#8e6cdf'][i % 5]; g.fillRect(x + 22 * u, yy + 2 * u, 9 * u, 9 * u);
    g.fillStyle = '#9a9a92'; g.fillRect(x + 36 * u, yy + 5 * u, (w - 50 * u) * (0.5 + ((i * 37) % 10) / 22), 3 * u);
    if (i % 3 === 0) { g.fillStyle = '#555'; g.beginPath(); g.moveTo(x + w - 9 * u, yy + 3 * u); g.lineTo(x + w - 5 * u, yy + 6.5 * u); g.lineTo(x + w - 9 * u, yy + 10 * u); g.fill(); }
  }
}
function xpWindow(g: Ctx, r: Rect, u: number, controls = true) {
  shadowed(g, 10, 4, 'rgba(0,0,30,.45)', () => { g.fillStyle = '#ece9d8'; rr(g, r.x - 4 * u, r.y - 24 * u, r.w + 8 * u, r.h + 28 * u + (controls ? 30 * u : 0), [8 * u, 8 * u, 3, 3]); g.fill(); });
  bar(g, r.x - 4 * u, r.y - 24 * u, r.w + 8 * u, 22 * u, '#2f63d8');
  g.fillStyle = '#000'; g.fillRect(r.x, r.y, r.w, r.h);
  if (controls) {
    const cy = r.y + r.h + 15 * u;
    g.fillStyle = '#c9d6ea'; g.fillRect(r.x, r.y + r.h + 4 * u, r.w, 3 * u);
    g.fillStyle = '#2f63d8'; g.fillRect(r.x, r.y + r.h + 4 * u, r.w * 0.35, 3 * u);
    const gr = g.createRadialGradient(r.x + 16 * u, cy + 2 * u, 2, r.x + 16 * u, cy + 4 * u, 12 * u);
    gr.addColorStop(0, '#c8e6ff'); gr.addColorStop(1, '#2a5fb8');
    g.fillStyle = gr; g.beginPath(); g.arc(r.x + 16 * u, cy + 4 * u, 10 * u, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(r.x + 13 * u, cy - 1 * u); g.lineTo(r.x + 21 * u, cy + 4 * u); g.lineTo(r.x + 13 * u, cy + 9 * u); g.fill();
    for (let i = 0; i < 4; i++) { g.fillStyle = '#8fa6c8'; g.beginPath(); g.arc(r.x + 40 * u + i * 16 * u, cy + 4 * u, 5 * u, 0, TAU); g.fill(); }
    g.fillStyle = '#62c04a'; for (let i = 0; i < 6; i++) g.fillRect(r.x + r.w - 50 * u + i * 7 * u, cy + 8 * u - i * 1.5 * u, 4 * u, 3 * u + i * 1.5 * u);
  }
}
function deskIcons(g: Ctx, x: number, y: number, u: number) {
  // folder, globe, trash: simple drawn icons
  g.fillStyle = '#f2c94c'; rr(g, x, y, 30 * u, 22 * u, 3 * u); g.fill(); g.fillStyle = '#e0a82e'; rr(g, x, y - 4 * u, 13 * u, 6 * u, 2 * u); g.fill();
  const gy = y + 42 * u;
  const gr = g.createRadialGradient(x + 11 * u, gy + 10 * u, 2, x + 15 * u, gy + 15 * u, 16 * u);
  gr.addColorStop(0, '#bfe8ff'); gr.addColorStop(1, '#1f6fd0'); g.fillStyle = gr; g.beginPath(); g.arc(x + 15 * u, gy + 15 * u, 14 * u, 0, TAU); g.fill();
  g.fillStyle = '#4caf50'; g.beginPath(); g.ellipse(x + 10 * u, gy + 12 * u, 6 * u, 4 * u, 0.5, 0, TAU); g.ellipse(x + 20 * u, gy + 20 * u, 5 * u, 3 * u, 0.3, 0, TAU); g.fill();
}
const deskSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, '#ff5b8a', 24);
  else if (kind === 'victory') { g.save(); g.scale(1.3, 1.3); starSticker(g, seed, '#ffd23d', 13); g.restore(); }
  else arrowCursor(g, -6, -6, 22);
};
function tvRect(W: number, H: number): Rect {
  const w = Math.min(W * 0.86, H * 0.62), h = w * 0.82;
  return { x: (W - w) / 2, y: Math.max(80, H * 0.42 - h / 2), w, h };
}
const DESKTOP: FrameSet = {
  id: 'desktop', name: '레트로 데스크톱', accent: 0x2f7bff,
  looks: [
    { // A: media player window with your face, cut-out copies of you on the sides, menus
      body: true, face: true, grade: 'soft', static: true,
      panels(W, H, p) {
        const v = mainVid(W, H);
        const u = unit(W, H);
        const out: Panel[] = [{ rect: v, src: faceSrc(p, v, 3.6), tone: 0 }];
        out.push({ rect: { x: -W * 0.12, y: H * 0.5, w: W * 0.55, h: H * 0.55 }, src: FULL(W, H), cutout: true, outline: true, tone: 0 });
        out.push({ rect: { x: W * 0.55, y: H * 0.44, w: W * 0.5, h: H * 0.5 }, src: FULL(W, H), cutout: true, outline: true, tone: 0 });
        void u;
        return out;
      },
      back(g, W, H) {
        const u = unit(W, H);
        wallpaper(g, W, H);
        startMenu(g, 4 * u, 70 * u, 96 * u, 9, u);
        startMenu(g, W - 92 * u, H * 0.56, 88 * u, 8, u);
        xpWindow(g, mainVid(W, H), u);
      },
      front(g, W, H, t) { const u = unit(W, H); arrowCursor(g, W * 0.62, H * 0.3, 24 * u); },
      sticker: deskSticker,
    },
    { // B: you lean out of an old CRT TV on the desktop
      body: true, face: true, grade: 'soft', static: true, popOut: true,
      back(g, W, H, t, p) {
        const u = unit(W, H);
        wallpaper(g, W, H);
        deskIcons(g, 12 * u, 90 * u, u);
        const s = tvRect(W, H);
        const pad = s.w * 0.08;
        shadowed(g, 16, 6, 'rgba(0,0,0,.45)', () => {
          const gr = g.createLinearGradient(s.x, s.y, s.x, s.y + s.h);
          gr.addColorStop(0, '#c9ccb6'); gr.addColorStop(1, '#8e927c');
          g.fillStyle = gr; rr(g, s.x - pad, s.y - pad, s.w + pad * 2, s.h + pad * 2.6, pad); g.fill();
        });
        g.fillStyle = '#6b6f5e'; rr(g, s.x - 4, s.y - 4, s.w + 8, s.h + 8, pad * 0.6); g.fill();
        hole(g, () => { rr(g, s.x, s.y, s.w, s.h, pad * 0.5); g.fill(); });
        const ky = s.y + s.h + pad * 0.85;
        for (const kx of [s.x + pad, s.x + s.w - pad]) { g.fillStyle = '#3d4035'; g.beginPath(); g.arc(kx, ky, pad * 0.4, 0, TAU); g.fill(); }
        g.fillStyle = '#3d4035'; g.fillRect(s.x + s.w * 0.35, ky - pad * 0.12, s.w * 0.3, pad * 0.25);
        for (const [x, y, r] of [[0.85, 0.2, 22], [0.1, 0.62, 18], [0.88, 0.8, 26]]) bubble(g, W * x, H * y, r * u);
        for (const [x, y, r] of [[0.08, 0.92, 26], [0.9, 0.55, 14], [0.5, 0.08, 12]]) { g.save(); g.translate(W * x, H * y); starSticker(g, x, '#ffe23d', r * u); g.restore(); }
      },
      front(g, W, H, t) { const u = unit(W, H); arrowCursor(g, W * 0.7, H * 0.7, 26 * u); },
      sticker: deskSticker,
    },
    { // C: four player windows, each a different color
      body: true, face: true, grade: 'soft', static: true,
      panels(W, H, p) {
        return quadWins(W, H).map((r, i) => ({ rect: r, src: faceSrc(p, r, [3.5, 2.4, 3, 2][i]), tone: [0, 3, 2, 1][i] }));
      },
      back(g, W, H) { const u = unit(W, H); wallpaper(g, W, H); for (const r of quadWins(W, H)) xpWindow(g, r, u, false); },
      front(g, W, H, t) { const u = unit(W, H); arrowCursor(g, W * 0.55, H * 0.55, 24 * u); },
      sticker: deskSticker,
    },
    { // D: your camera inside one desktop window, you pop out over the title bar; taskbar below
      body: true, face: true, grade: 'soft', static: true, popOut: true,
      back(g, W, H, _t, p) {
        const u = unit(W, H);
        wallpaper(g, W, H);
        const s = tvRect(W, H);
        xpWindow(g, s, u);
        hole(g, () => { g.fillRect(s.x, s.y, s.w, s.h); });
        startMenu(g, 6 * u, H - 210 * u, 110 * u, 10, u);
        g.fillStyle = '#245edb'; g.fillRect(0, H - 34 * u, W, 34 * u);
        g.fillStyle = '#3c9a2e'; rr(g, 0, H - 34 * u, 70 * u, 34 * u, [0, 14 * u, 14 * u, 0]); g.fill();
        g.fillStyle = '#0f8fe0'; g.fillRect(W - 80 * u, H - 34 * u, 80 * u, 34 * u);
      },
      sticker: deskSticker,
    },
  ],
};
function mainVid(W: number, H: number): Rect {
  const u = unit(W, H);
  const w = Math.min(W * 0.66, 320 * u);
  return { x: (W - w) / 2 + 20 * u, y: 96 * u, w, h: w * 0.78 };
}
function quadWins(W: number, H: number): Rect[] {
  const u = unit(W, H);
  const w = (W - 44 * u) / 2, h = w * 1.15;
  const y0 = H * 0.14;
  return [0, 1, 2, 3].map((i) => ({ x: 14 * u + (i % 2) * (w + 16 * u), y: y0 + Math.floor(i / 2) * (h + 64 * u), w, h }));
}

// ---------------------------------------------------------------- PHONE (calendar / camera roll / home screen / chat)
const KB_H = 150;
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function keyboard(g: Ctx, W: number, H: number, u: number) {
  const top = H - KB_H * u;
  g.fillStyle = 'rgba(214,218,226,.72)'; g.fillRect(0, top, W, KB_H * u);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, top, W, 1.5);
  const rows = [10, 9, 7];
  const kw = Math.min((W - 22 * u) / 10, 40 * u), kx = (W - kw * 10) / 2;
  rows.forEach((n, j) => {
    const x0 = (W - n * kw) / 2;
    for (let i = 0; i < n; i++) {
      frost(g, x0 + i * kw + 3 * u, top + 8 * u + j * 34 * u, kw - 6 * u, 28 * u, 5 * u, 0.6);
      uiText(g, KEYS[j][i], x0 + i * kw + kw / 2, top + 22 * u + j * 34 * u, 15 * u, '#1b1d22', 'center', 400);
    }
  });
  const ky = top + 112 * u, side = kw * 2.2;
  g.fillStyle = '#fff'; rr(g, kx + side + 6 * u, ky, kw * 10 - side * 2 - 12 * u, 28 * u, 5 * u); g.fill();
  g.fillStyle = '#b4bac6'; rr(g, kx + 3 * u, ky, side, 28 * u, 5 * u); g.fill(); rr(g, kx + kw * 10 - side - 3 * u, ky, side, 28 * u, 5 * u); g.fill();
  uiText(g, 'space', W / 2, ky + 14 * u, 13 * u, '#1b1d22', 'center', 400);
  uiText(g, '123', kx + 3 * u + side / 2, ky + 14 * u, 13 * u, '#1b1d22', 'center', 400);
  uiText(g, 'return', kx + kw * 10 - side / 2 - 3 * u, ky + 14 * u, 13 * u, '#1b1d22', 'center', 400);
}
function statusBar(g: Ctx, W: number, u: number, col: string) {
  uiText(g, '9:41', 36 * u, 20 * u, 14 * u, col, 'center', 600);
  g.fillStyle = col;
  for (let i = 0; i < 4; i++) g.fillRect(W - 86 * u + i * 6 * u, 24 * u - i * 3 * u, 4 * u, 3 * u + i * 3 * u);
  g.strokeStyle = col; g.lineWidth = 1.5; rr(g, W - 52 * u, 14 * u, 26 * u, 12 * u, 3 * u); g.stroke();
  g.fillRect(W - 50 * u, 16 * u, 18 * u, 8 * u);
}
function selectionBox(g: Ctx, a: Pt, b: Pt, tilt: number, u: number) {
  g.save();
  const c = lerp(a, b, 0.5);
  g.translate(c.x, c.y); g.rotate(tilt);
  const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  g.strokeStyle = '#2f8bff'; g.lineWidth = 1.6 * u; g.strokeRect(-w / 2, -h / 2, w, h);
  g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, h / 2); g.globalAlpha = 0.35; g.stroke(); g.globalAlpha = 1;
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) { g.fillStyle = '#2f8bff'; g.beginPath(); g.arc((x * w) / 2, (y * h) / 2, 4 * u, 0, TAU); g.fill(); }
  g.restore();
}
function folderIcon(g: Ctx, x: number, y: number, s: number) {
  g.fillStyle = '#8fd0f5'; rr(g, x, y - s * 0.12, s * 0.45, s * 0.2, s * 0.05); g.fill();
  const gr = g.createLinearGradient(x, y, x, y + s * 0.75); gr.addColorStop(0, '#bfe6ff'); gr.addColorStop(1, '#6cbcf0');
  g.fillStyle = gr; rr(g, x, y, s, s * 0.75, s * 0.08); g.fill();
}
function appIcon(g: Ctx, x: number, y: number, s: number, a: string, b: string) {
  const gr = g.createLinearGradient(x, y, x + s, y + s); gr.addColorStop(0, a); gr.addColorStop(1, b);
  shadowed(g, 6, 2, 'rgba(0,0,0,.2)', () => { g.fillStyle = gr; rr(g, x, y, s, s, s * 0.24); g.fill(); });
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.18, 0, TAU); g.fill();
}
/** simple, generic glyphs for the app icons (no real logos) */
function appGlyph(g: Ctx, k: number, x: number, y: number, s: number) {
  const c = { x: x + s / 2, y: y + s / 2 };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  switch (k) {
    case 0: g.fillStyle = '#ff3b30'; g.font = `600 ${s * 0.16}px system-ui`; g.textAlign = 'center'; g.fillText('월요일', c.x, y + s * 0.26); g.fillStyle = '#1b1d22'; g.font = `300 ${s * 0.46}px system-ui`; g.fillText('21', c.x, y + s * 0.78); break;
    case 1: ['#ff9500', '#ffcc00', '#34c759', '#5ac8fa', '#007aff', '#af52de', '#ff2d55', '#ff3b30'].forEach((col, i) => { g.save(); g.translate(c.x, c.y); g.rotate((i / 8) * TAU); g.globalAlpha = 0.85; g.fillStyle = col; g.beginPath(); g.ellipse(0, -s * 0.17, s * 0.08, s * 0.17, 0, 0, TAU); g.fill(); g.restore(); }); break;
    case 2: g.fillStyle = '#1c1c1e'; rr(g, x + s * 0.18, y + s * 0.32, s * 0.64, s * 0.42, s * 0.08); g.fill(); g.fillStyle = '#8e8e93'; g.beginPath(); g.arc(c.x, c.y + s * 0.03, s * 0.13, 0, TAU); g.fill(); g.fillStyle = '#1c1c1e'; g.beginPath(); g.arc(c.x, c.y + s * 0.03, s * 0.08, 0, TAU); g.fill(); break;
    case 3: g.strokeStyle = '#fff'; g.lineWidth = s * 0.05; rr(g, x + s * 0.2, y + s * 0.3, s * 0.6, s * 0.4, s * 0.05); g.stroke(); g.beginPath(); g.moveTo(x + s * 0.22, y + s * 0.33); g.lineTo(c.x, c.y + s * 0.04); g.lineTo(x + s * 0.78, y + s * 0.33); g.stroke(); break;
    case 4: case 5: g.strokeStyle = k === 4 ? 'rgba(160,130,0,.5)' : '#c7c7cc'; g.lineWidth = s * 0.03; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + s * (k === 5 ? 0.4 : 0.2), y + s * (0.38 + i * 0.13)); g.lineTo(x + s * 0.8, y + s * (0.38 + i * 0.13)); g.stroke(); } if (k === 5) ['#ff3b30', '#007aff', '#ff9500'].forEach((col, i) => { g.strokeStyle = col; g.lineWidth = s * 0.035; g.beginPath(); g.arc(x + s * 0.25, y + s * (0.38 + i * 0.13), s * 0.04, 0, TAU); g.stroke(); }); else { g.fillStyle = '#ffd60a'; g.fillRect(x, y, s, s * 0.2); } break;
    case 6: g.fillStyle = '#fff'; g.beginPath(); g.arc(c.x, c.y, s * 0.36, 0, TAU); g.fill(); g.strokeStyle = '#000'; g.lineWidth = s * 0.04; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x, c.y - s * 0.24); g.moveTo(c.x, c.y); g.lineTo(c.x + s * 0.16, c.y + s * 0.06); g.stroke(); break;
    case 7: g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y + s * 0.65); g.lineTo(x + s, y + s * 0.35); g.lineTo(x + s, y + s * 0.5); g.lineTo(x, y + s * 0.8); g.fill(); g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(x + s * 0.62, y + s * 0.36, s * 0.1, 0, TAU); g.fill(); break;
    case 8: case 23: g.fillStyle = '#fff'; g.beginPath(); g.arc(x + s * 0.4, y + s * 0.68, s * 0.09, 0, TAU); g.fill(); g.fillRect(x + s * 0.46, y + s * 0.26, s * 0.05, s * 0.44); g.beginPath(); g.moveTo(x + s * 0.46, y + s * 0.26); g.lineTo(x + s * 0.7, y + s * 0.32); g.lineTo(x + s * 0.7, y + s * 0.4); g.lineTo(x + s * 0.51, y + s * 0.34); g.fill(); break;
    case 9: g.strokeStyle = '#3a3a3c'; g.lineWidth = s * 0.07; g.beginPath(); g.arc(c.x, c.y, s * 0.22, 0, TAU); g.stroke(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.beginPath(); g.moveTo(c.x + Math.cos(a) * s * 0.26, c.y + Math.sin(a) * s * 0.26); g.lineTo(c.x + Math.cos(a) * s * 0.34, c.y + Math.sin(a) * s * 0.34); g.stroke(); } break;
    case 10: for (let i = 0; i < 9; i++) { g.fillStyle = i % 3 === 2 ? '#ff9500' : '#a5a5aa'; g.beginPath(); g.arc(x + s * (0.28 + (i % 3) * 0.22), y + s * (0.3 + Math.floor(i / 3) * 0.2), s * 0.075, 0, TAU); g.fill(); } break;
    case 11: g.fillStyle = '#1a8cff'; rr(g, x + s * 0.2, y + s * 0.34, s * 0.6, s * 0.4, s * 0.06); g.fill(); rr(g, x + s * 0.2, y + s * 0.28, s * 0.26, s * 0.1, s * 0.03); g.fill(); break;
    case 20: g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + s * 0.34, y + s * 0.24); g.quadraticCurveTo(x + s * 0.3, y + s * 0.55, x + s * 0.62, y + s * 0.76); g.lineTo(x + s * 0.74, y + s * 0.62); g.lineTo(x + s * 0.6, y + s * 0.54); g.lineTo(x + s * 0.5, y + s * 0.6); g.quadraticCurveTo(x + s * 0.42, y + s * 0.5, x + s * 0.44, y + s * 0.38); g.lineTo(x + s * 0.5, y + s * 0.3); g.closePath(); g.fill(); break;
    case 21: g.strokeStyle = '#fff'; g.lineWidth = s * 0.04; g.beginPath(); g.arc(c.x, c.y, s * 0.3, 0, TAU); g.stroke(); g.fillStyle = '#ff3b30'; g.beginPath(); g.moveTo(c.x, c.y - s * 0.22); g.lineTo(c.x + s * 0.06, c.y); g.lineTo(c.x - s * 0.06, c.y); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(c.x, c.y + s * 0.22); g.lineTo(c.x + s * 0.06, c.y); g.lineTo(c.x - s * 0.06, c.y); g.fill(); break;
    case 22: g.fillStyle = '#34c759'; g.beginPath(); g.ellipse(c.x, c.y - s * 0.02, s * 0.3, s * 0.25, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(c.x - s * 0.16, c.y + s * 0.14); g.lineTo(c.x - s * 0.22, c.y + s * 0.3); g.lineTo(c.x - s * 0.02, c.y + s * 0.2); g.fill(); break;
  }
  g.restore();
}
const phoneSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, '#ff4f7b', 26);
  else if (kind === 'victory') { appIcon(g, -14, -14, 28, '#9fd2ff', '#2f8bff'); }
  else starSticker(g, seed, '#2f8bff', 14);
};
function cardRect(W: number, H: number): Rect {
  const u = unit(W, H);
  const y = 92 * u, h = H - KB_H * u - y - 8 * u, w = Math.min(W * 0.84, h / 1.25);
  return { x: (W - w) / 2 + Math.min(W * 0.04, 16 * u), y, w, h: w * 1.25 };
}
/** frosted glass panel over whatever is behind it */
function frost(g: Ctx, x: number, y: number, w: number, h: number, r: number, a = 0.28) {
  g.save();
  rr(g, x, y, w, h, r); g.fillStyle = `rgba(255,255,255,${a})`; g.fill();
  g.clip();
  const hl = g.createLinearGradient(x, y, x, y + h);
  hl.addColorStop(0, 'rgba(255,255,255,.55)'); hl.addColorStop(0.5, 'rgba(255,255,255,.05)'); hl.addColorStop(1, 'rgba(255,255,255,.2)');
  g.fillStyle = hl; g.fillRect(x, y, w, h);
  g.restore();
  g.save(); rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.2; g.stroke(); g.restore();
}
const PHONE: FrameSet = {
  id: 'phone', name: '폰 화면', accent: 0x2f7bff,
  looks: [
    { // A: calendar screen, you in a card, blue selection box, glass keyboard and copy menu
      body: false, face: false, grade: 'milk', static: true,
      back(g, W, H) {
        const u = unit(W, H);
        g.fillStyle = 'rgba(238,240,244,.86)'; g.fillRect(0, 0, W, H);
        statusBar(g, W, u, '#1b1d22');
        uiText(g, '12월', 20 * u, 70 * u, 30 * u, '#1b1d22', 'left', 800);
        const cw = (W - 60 * u) / 6;
        'SMTWTFS'.split('').forEach((d, c) => uiText(g, d, 30 * u + c * cw, 98 * u, 10 * u, '#9a9ea8', 'center', 500));
        for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) { const n = r * 7 + c - 1; if (n >= 1 && n <= 31) uiText(g, String(n), 30 * u + c * cw, 124 * u + r * 62 * u, 17 * u, n === 21 ? '#ff3b30' : '#2a2c33', 'center', 500); }
        const c = cardRect(W, H);
        shadowed(g, 18, 6, 'rgba(0,0,0,.22)', () => { g.fillStyle = '#fff'; rr(g, c.x - 4, c.y - 4, c.w + 8, c.h + 8, 22 * u); g.fill(); });
        hole(g, () => { rr(g, c.x, c.y, c.w, c.h, 18 * u); g.fill(); });
        g.fillStyle = 'rgba(255,255,255,.55)'; rr(g, c.x + 10 * u, c.y + 10 * u, 34 * u, 10 * u, 5 * u); g.fill();
        keyboard(g, W, H, u);
      },
      front(g, W, H) {
        const u = unit(W, H);
        const c = cardRect(W, H);
        selectionBox(g, { x: c.x + c.w * 0.18, y: c.y + c.h * 0.12 }, { x: c.x + c.w * 0.92, y: c.y + c.h * 0.62 }, 0.06, u);
        folderIcon(g, 14 * u, c.y + c.h * 0.2, 54 * u);
        frost(g, W - 150 * u, 54 * u, 136 * u, 34 * u, 17 * u, 0.35);
        frost(g, W - 120 * u, c.y + c.h * 0.08, 100 * u, 46 * u, 14 * u, 0.3);
        lines(g, W - 108 * u, c.y + c.h * 0.08 + 12 * u, 70 * u, 2, 12 * u, 'rgba(255,255,255,.9)', 4 * u);
        const ky = H - KB_H * u;
        g.fillStyle = '#2f8bff'; rr(g, 30 * u, ky - 40 * u, W * 0.55, 30 * u, 6 * u); g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)'; rr(g, 40 * u, ky - 30 * u, W * 0.4, 9 * u, 4 * u); g.fill();
        g.fillStyle = '#2b2d33'; rr(g, 30 * u, ky - 82 * u, 132 * u, 32 * u, 8 * u); g.fill();
        uiText(g, '복사하기', 60 * u, ky - 66 * u, 12 * u, '#f2f2f7', 'center', 500); uiText(g, '공유...', 126 * u, ky - 66 * u, 12 * u, '#f2f2f7', 'center', 500);
        g.fillStyle = '#5c6070'; g.fillRect(90 * u, ky - 78 * u, 1, 24 * u);
      },
      sticker: phoneSticker,
    },
    { // B: photos library like a real phone: you are the big live tile, the rest are other (non-person) photos
      body: true, face: true, grade: 'milk', static: true,
      panels(W, H) { const r = rollTiles(W, H).live; return [{ rect: r, src: coverSrc(W, H, r), tone: 0 }]; },
      back(g, W, H) {
        const u = unit(W, H);
        const { tiles, live, top, cols } = rollTiles(W, H);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        tiles.forEach((r, i) => fakePhoto(g, r, i));
        g.fillStyle = '#000'; g.fillRect(live.x, live.y, live.w, live.h);
        hole(g, () => g.fillRect(live.x, live.y, live.w, live.h));
        // durations and favorites like the real grid
        for (const i of [2, 7, 11]) if (tiles[i]) uiText(g, ['0:12', '0:07', '1:03'][i % 3], tiles[i].x + tiles[i].w - 6 * u, tiles[i].y + tiles[i].h - 10 * u, 11 * u, '#ffffff', 'right', 600);
        // header fade + title
        const hg = g.createLinearGradient(0, 0, 0, top + 30 * u); hg.addColorStop(0, 'rgba(255,255,255,1)'); hg.addColorStop(0.7, 'rgba(255,255,255,.92)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = hg; g.fillRect(0, 0, W, top + 30 * u);
        statusBar(g, W, u, '#000000');
        uiText(g, '보관함', 18 * u, 62 * u, 32 * u, '#000', 'left', 800);
        uiText(g, '2026년 12월 21일', 18 * u, 90 * u, 13 * u, '#8a8a8e', 'left', 600);
        g.fillStyle = 'rgba(120,120,128,.16)'; rr(g, W - 76 * u, 50 * u, 60 * u, 28 * u, 14 * u); g.fill();
        uiText(g, '선택', W - 46 * u, 64 * u, 14 * u, '#007aff', 'center', 600);
        void cols;
        // segmented control (years / months / days / all)
        const sw = Math.min(W - 40 * u, 330 * u), sx = (W - sw) / 2, sy = H - 128 * u;
        shadowed(g, 12, 2, 'rgba(0,0,0,.18)', () => { g.fillStyle = 'rgba(250,250,252,.9)'; rr(g, sx, sy, sw, 34 * u, 17 * u); g.fill(); });
        g.fillStyle = 'rgba(120,120,128,.22)'; rr(g, sx + sw * 0.75 - 2 * u, sy + 3 * u, sw * 0.25, 28 * u, 14 * u); g.fill();
        ['년', '월', '일', '모든 사진'].forEach((t, k) => uiText(g, t, sx + sw * (0.125 + k * 0.25), sy + 17 * u, 13 * u, '#000', 'center', k === 3 ? 700 : 500));
        // tab bar
        g.fillStyle = 'rgba(249,249,251,.96)'; g.fillRect(0, H - 82 * u, W, 82 * u); g.fillStyle = '#d6d6da'; g.fillRect(0, H - 82 * u, W, 1);
        const tw = Math.min(W, 420 * u), tx = (W - tw) / 2;
        ['보관함', 'For You', '앨범', '검색'].forEach((t, k) => {
          const x = tx + tw * (0.125 + k * 0.25), on = k === 0, col = on ? '#007aff' : '#8a8a8e';
          g.fillStyle = col; rr(g, x - 11 * u, H - 72 * u, 22 * u, 18 * u, 4 * u); g.fill();
          g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(x + 4 * u, H - 67 * u, 3 * u, 0, TAU); g.fill();
          uiText(g, t, x, H - 44 * u, 10 * u, col, 'center', 600);
        });
        g.fillStyle = '#000'; rr(g, W / 2 - 67 * u, H - 13 * u, 134 * u, 5 * u, 3 * u); g.fill();
      },
      front(g, W, H) {
        const u = unit(W, H);
        const { live } = rollTiles(W, H);
        g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, live.x + 6 * u, live.y + live.h - 26 * u, 22 * u, 20 * u, 4 * u); g.fill();
        heartPath(g, live.x + 17 * u, live.y + live.h - 16 * u, 12 * u); g.fillStyle = '#ffffff'; g.fill();
      },
      sticker: phoneSticker,
    },
    { // C: home screen like a real phone: widgets, labelled app icons, page dots, search pill, dock; you stand in front
      body: true, face: true, grade: 'milk', static: true, popOut: true,
      back(g, W, H) {
        const u = unit(W, H);
        statusBar(g, W, u, '#ffffff');
        const cols = 4, s = 60 * u, colW = Math.min(W, 400 * u) / cols, x0 = (W - colW * cols) / 2;
        const cx = (c: number) => x0 + colW * c + (colW - s) / 2;
        // two widgets on top: clock and weather
        const wy = 56 * u, ws = colW * 2 - (colW - s);
        const glassW = (x: number, y: number, w: number, h: number) => { shadowed(g, 14, 4, 'rgba(0,0,0,.18)', () => { g.fillStyle = 'rgba(255,255,255,.32)'; rr(g, x, y, w, h, 22 * u); g.fill(); }); frost(g, x, y, w, h, 22 * u, 0.12); };
        glassW(cx(0), wy, ws, ws);
        const cc = { x: cx(0) + ws / 2, y: wy + ws / 2 }, cr = ws * 0.38;
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cc.x, cc.y, cr, 0, TAU); g.fill();
        g.strokeStyle = '#1b1d22'; g.lineCap = 'round';
        for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(cc.x + Math.cos(a) * cr * 0.82, cc.y + Math.sin(a) * cr * 0.82); g.lineTo(cc.x + Math.cos(a) * cr * 0.92, cc.y + Math.sin(a) * cr * 0.92); g.stroke(); }
        g.lineWidth = 3 * u; g.beginPath(); g.moveTo(cc.x, cc.y); g.lineTo(cc.x + Math.cos(-2.2) * cr * 0.5, cc.y + Math.sin(-2.2) * cr * 0.5); g.stroke();
        g.lineWidth = 2 * u; g.beginPath(); g.moveTo(cc.x, cc.y); g.lineTo(cc.x + Math.cos(-0.5) * cr * 0.72, cc.y + Math.sin(-0.5) * cr * 0.72); g.stroke();
        g.strokeStyle = '#ff9500'; g.lineWidth = 1 * u; g.beginPath(); g.moveTo(cc.x, cc.y); g.lineTo(cc.x + Math.cos(1.2) * cr * 0.8, cc.y + Math.sin(1.2) * cr * 0.8); g.stroke();
        uiText(g, '시계', cc.x, wy + ws + 12 * u, 11 * u, '#ffffff', 'center', 500);
        const wx = cx(2);
        glassW(wx, wy, ws, ws);
        uiText(g, '서울', wx + 14 * u, wy + 20 * u, 13 * u, '#ffffff', 'left', 700);
        uiText(g, '3°', wx + 12 * u, wy + 52 * u, 38 * u, '#ffffff', 'left', 300);
        g.fillStyle = '#ffd23d'; g.beginPath(); g.arc(wx + 24 * u, wy + ws - 34 * u, 8 * u, 0, TAU); g.fill();
        uiText(g, '대체로 맑음', wx + 14 * u, wy + ws - 16 * u, 11 * u, '#ffffff', 'left', 600);
        uiText(g, '날씨', wx + ws / 2, wy + ws + 12 * u, 11 * u, '#ffffff', 'center', 500);
        // app grid with labels
        const apps: [string, string, string][] = [['캘린더', '#ffffff', '#f2f2f2'], ['사진', '#ffffff', '#f4f4f4'], ['카메라', '#d8d8dc', '#8e8e93'], ['메일', '#5ac8fa', '#007aff'], ['메모', '#fff3b0', '#ffd60a'], ['미리 알림', '#ffffff', '#ececec'], ['시계', '#2c2c2e', '#000000'], ['지도', '#d6f5c8', '#8bd17c'], ['음악', '#ff6482', '#ff2d55'], ['설정', '#c7c7cc', '#8e8e93'], ['계산기', '#3a3a3c', '#1c1c1e'], ['파일', '#e5f1ff', '#bcdcff']];
        const gy = wy + ws + 34 * u, rowH = s + 30 * u;
        apps.forEach(([name, a, b], k) => {
          const c = k % cols, r = Math.floor(k / cols), x = cx(c), y = gy + r * rowH;
          if (y + s > H - 150 * u) return;
          const gr = g.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, a); gr.addColorStop(1, b);
          shadowed(g, 6, 2, 'rgba(0,0,0,.18)', () => { g.fillStyle = gr; rr(g, x, y, s, s, s * 0.23); g.fill(); });
          appGlyph(g, k, x, y, s);
          uiText(g, name, x + s / 2, y + s + 12 * u, 11 * u, '#ffffff', 'center', 500);
        });
        // search pill + dock
        g.fillStyle = 'rgba(255,255,255,.28)'; rr(g, W / 2 - 38 * u, H - 136 * u, 76 * u, 26 * u, 13 * u); g.fill();
        uiText(g, '검색', W / 2 + 6 * u, H - 123 * u, 12 * u, '#ffffff', 'center', 600);
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(W / 2 - 18 * u, H - 124 * u, 4.5 * u, 0, TAU); g.stroke();
        const dw = Math.min(W - 24 * u, 380 * u);
        frost(g, (W - dw) / 2, H - 104 * u, dw, 88 * u, 32 * u, 0.25);
        const dock: [string, string][] = [['#65e66a', '#28c840'], ['#7ad1ff', '#1a8cff'], ['#ffffff', '#e6e6e6'], ['#ff6482', '#ff2d55']];
        dock.forEach(([a, b], k) => {
          const x = (W - dw) / 2 + (dw / 4) * k + (dw / 4 - s) / 2, y = H - 90 * u;
          const gr = g.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, a); gr.addColorStop(1, b);
          g.fillStyle = gr; rr(g, x, y, s, s, s * 0.23); g.fill();
          appGlyph(g, 20 + k, x, y, s);
        });
        g.fillStyle = '#ffffff'; rr(g, W / 2 - 67 * u, H - 10 * u, 134 * u, 5 * u, 3 * u); g.fill();
      },
      sticker: phoneSticker,
    },
    { // D: a real-looking messages screen: header with avatar, bubbles with tails, your photo sent as a message
      body: true, face: true, grade: 'milk', static: true,
      panels(W, H, p) { const ph = chatPhoto(W, H); return [{ rect: ph, src: faceSrc(p, ph, 3.2), tone: 0, inHoles: true }]; },
      back(g, W, H) {
        const u = unit(W, H);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        // header
        g.fillStyle = 'rgba(246,246,248,.96)'; g.fillRect(0, 0, W, 118 * u); g.fillStyle = '#d8d8dc'; g.fillRect(0, 118 * u, W, 1);
        statusBar(g, W, u, '#000000');
        g.strokeStyle = '#007aff'; g.lineWidth = 3 * u; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(24 * u, 62 * u); g.lineTo(15 * u, 72 * u); g.lineTo(24 * u, 82 * u); g.stroke();
        g.fillStyle = '#007aff'; rr(g, 30 * u, 62 * u, 26 * u, 20 * u, 10 * u); g.fill(); uiText(g, '12', 43 * u, 72.5 * u, 12 * u, '#ffffff', 'center', 700);
        const av = g.createLinearGradient(0, 48 * u, 0, 92 * u); av.addColorStop(0, '#a9aeb8'); av.addColorStop(1, '#868b95');
        g.fillStyle = av; g.beginPath(); g.arc(W / 2, 70 * u, 22 * u, 0, TAU); g.fill();
        uiText(g, 'PK', W / 2, 71 * u, 16 * u, '#ffffff', 'center', 600);
        uiText(g, '삐코 ›', W / 2, 104 * u, 11 * u, '#000000', 'center', 500);
        g.strokeStyle = '#007aff'; g.lineWidth = 2 * u; rr(g, W - 46 * u, 63 * u, 20 * u, 14 * u, 3 * u); g.stroke();
        g.beginPath(); g.moveTo(W - 26 * u, 70 * u); g.lineTo(W - 18 * u, 65 * u); g.lineTo(W - 18 * u, 75 * u); g.closePath(); g.stroke();
        // conversation
        const ph = chatPhoto(W, H);
        let y = 138 * u;
        uiText(g, 'iMessage', W / 2, y, 10.5 * u, '#8e8e93', 'center', 600); y += 15 * u;
        uiText(g, '오늘 오후 6:02', W / 2, y, 10.5 * u, '#8e8e93', 'center', 400); y += 16 * u;
        const msgs: [string, boolean][] = [['오늘 찍은 사진 보내줘!', false], ['필터 뭐 썼어? 궁금해', false], ['잠깐만 방금 찍은 거 ㅎㅎ', true]];
        for (const [t, me] of msgs) { y = chatBubble(g, W, y, t, me, u) + 4 * u; }
        void ph;
        hole(g, () => { rr(g, ph.x, ph.y, ph.w, ph.h, 18 * u); g.fill(); });
        uiText(g, '읽음 오후 6:03', W - 16 * u, ph.y + ph.h + 12 * u, 10.5 * u, '#8e8e93', 'right', 500);
        if (ph.y + ph.h + 30 * u < H - 110 * u) chatBubble(g, W, ph.y + ph.h + 26 * u, '헐 완전 잘 나왔다', false, u);
        // input bar
        g.fillStyle = 'rgba(255,255,255,.96)'; g.fillRect(0, H - 70 * u, W, 70 * u);
        g.fillStyle = '#e9e9eb'; g.beginPath(); g.arc(26 * u, H - 44 * u, 15 * u, 0, TAU); g.fill();
        g.strokeStyle = '#7c7c80'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(26 * u, H - 51 * u); g.lineTo(26 * u, H - 37 * u); g.moveTo(19 * u, H - 44 * u); g.lineTo(33 * u, H - 44 * u); g.stroke();
        g.strokeStyle = '#c7c7cc'; g.lineWidth = 1.2 * u; rr(g, 50 * u, H - 60 * u, W - 64 * u, 32 * u, 16 * u); g.stroke();
        uiText(g, 'iMessage', 64 * u, H - 43.5 * u, 15 * u, '#b8b8bd', 'left', 400);
        g.strokeStyle = '#b8b8bd'; g.lineWidth = 2 * u; rr(g, W - 36 * u, H - 52 * u, 8 * u, 13 * u, 4 * u); g.stroke();
        g.beginPath(); g.arc(W - 32 * u, H - 43 * u, 7 * u, 0.1, Math.PI - 0.1); g.stroke();
        g.fillStyle = '#000'; rr(g, W / 2 - 67 * u, H - 10 * u, 134 * u, 5 * u, 3 * u); g.fill();
      },
      front(g, W, H) {
        const u = unit(W, H);
        const ph = chatPhoto(W, H);
        // a tapback heart on the photo
        g.save(); shadowed(g, 6, 1, 'rgba(0,0,0,.18)', () => { g.fillStyle = '#e9e9eb'; g.beginPath(); g.arc(ph.x + 4 * u, ph.y + 4 * u, 16 * u, 0, TAU); g.fill(); });
        heartPath(g, ph.x + 4 * u, ph.y + 3 * u, 16 * u); g.fillStyle = '#ff2d55'; g.fill(); g.restore();
      },
      sticker: phoneSticker,
    },
  ],
};
/** on a wide (laptop) screen, phone layouts live in a centred phone-shaped column instead of stretching */
function phoneColumn(f: Frame, veilCol: string | null): Frame {
  const col = (W: number, H: number) => { const pw = Math.min(W, H * 0.6); return { pw, ox: (W - pw) / 2 }; };
  return {
    ...f,
    panels: f.panels ? (W, H, p) => { const { pw, ox } = col(W, H); return f.panels!(pw, H, p).map((q) => ({ ...q, rect: { ...q.rect, x: q.rect.x + ox } })); } : undefined,
    back(g, W, H, t, p) {
      const { pw, ox } = col(W, H);
      if (ox > 0 && veilCol) { g.fillStyle = veilCol; g.fillRect(0, 0, ox, H); g.fillRect(ox + pw, 0, W - ox - pw, H); }
      g.save(); g.translate(ox, 0); g.beginPath(); g.rect(0, 0, pw, H); g.clip(); f.back(g, pw, H, t, p); g.restore();
    },
    front: f.front ? (g, W, H, t, p) => { const { pw, ox } = col(W, H); g.save(); g.translate(ox, 0); f.front!(g, pw, H, t, p); g.restore(); } : undefined,
  };
}
PHONE.looks = PHONE.looks.map((f, i) => phoneColumn(f, i === 2 ? null : 'rgba(236,238,243,.7)'));
/** photo grid: 3 (or more on wide screens) square columns, 1px gaps; the live tile is 2x2 */
function rollTiles(W: number, H: number) {
  const u = unit(W, H);
  const cols = Math.max(3, Math.round(W / (130 * u))), gap = 1.5, s = (W - gap * (cols - 1)) / cols, top = 104 * u;
  const tiles: Rect[] = []; let live: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const lr = 1, lc = Math.max(0, Math.floor(cols / 2) - 1);
  for (let r = 0; top + r * (s + gap) < H; r++) for (let c = 0; c < cols; c++) {
    const inLive = r >= lr && r < lr + 2 && c >= lc && c < lc + 2;
    if (inLive) { if (r === lr && c === lc) live = { x: c * (s + gap), y: top + r * (s + gap), w: s * 2 + gap, h: s * 2 + gap }; continue; }
    tiles.push({ x: c * (s + gap), y: top + r * (s + gap), w: s, h: s });
  }
  return { tiles, live, top, cols };
}
/** crop of the camera that fills rect r with the same aspect */
function coverSrc(W: number, H: number, r: Rect): Rect {
  const a = r.w / r.h; let w = W, h = W / a; if (h > H) { h = H; w = H * a; }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
/** soft abstract "photo" (sky, sea, food, flowers) with no people in it */
function fakePhoto(g: Ctx, r: Rect, i: number) {
  const pals = [['#bfe0ff', '#f6f1ff', '#ffd9c2'], ['#7fb8e6', '#cfe8f7', '#f4e2c6'], ['#ffd1dc', '#fff4e6', '#f7b267'], ['#c8e6c9', '#f1f8e9', '#a5d6a7'], ['#2c3e66', '#6c7fb3', '#f2c6a0'], ['#ffe0b2', '#ffccbc', '#d7ccc8'], ['#e1bee7', '#f8bbd0', '#fce4ec'], ['#b2ebf2', '#e0f7fa', '#80deea']];
  const p = pals[(i * 5 + 3) % pals.length], rnd = seeded(i + 11);
  const gr = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h); gr.addColorStop(0, p[0]); gr.addColorStop(0.6, p[1]); gr.addColorStop(1, p[2]);
  g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, r.h);
  g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
  const kind = i % 4;
  if (kind === 0) { g.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(r.x + rnd() * r.w, r.y + rnd() * r.h * 0.5, r.w * 0.22, r.h * 0.08, 0, 0, TAU); g.fill(); } }
  else if (kind === 1) { g.fillStyle = 'rgba(40,90,140,.35)'; g.fillRect(r.x, r.y + r.h * 0.62, r.w, r.h * 0.38); }
  else if (kind === 2) { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(r.x + r.w * 0.5, r.y + r.h * 0.55, r.w * 0.3, 0, TAU); g.fill(); g.fillStyle = p[2]; g.beginPath(); g.arc(r.x + r.w * 0.5, r.y + r.h * 0.55, r.w * 0.18, 0, TAU); g.fill(); }
  else { for (let k = 0; k < 5; k++) { g.fillStyle = ['#ff8fab', '#ffd166', '#ffffff'][k % 3]; const x = r.x + rnd() * r.w, y = r.y + r.h * 0.4 + rnd() * r.h * 0.6; for (let q = 0; q < 5; q++) { g.beginPath(); g.arc(x + Math.cos(q * 1.26) * r.w * 0.05, y + Math.sin(q * 1.26) * r.w * 0.05, r.w * 0.045, 0, TAU); g.fill(); } } }
  g.restore();
}
function chatPhoto(W: number, H: number): Rect {
  const u = unit(W, H);
  const y = 300 * u, h = Math.min(H - y - 140 * u, W * 0.68 * 1.3), w = h / 1.3;
  return { x: W - w - 14 * u, y, w, h };
}
/** one message bubble with its tail; returns the y under it */
function chatBubble(g: Ctx, W: number, y: number, text: string, me: boolean, u: number) {
  const fs = 15 * u, pad = 12 * u, h = 34 * u;
  g.font = UI_FONT.replace('700', '400').replace('{s}', String(Math.round(fs)));
  const w = Math.min(W * 0.72, g.measureText(text).width + pad * 2);
  const x = me ? W - 14 * u - w : 14 * u;
  g.fillStyle = me ? '#0a84ff' : '#e9e9eb';
  rr(g, x, y, w, h, 17 * u); g.fill();
  // tail
  g.beginPath();
  if (me) { g.moveTo(x + w - 10 * u, y + h - 12 * u); g.quadraticCurveTo(x + w, y + h, x + w + 6 * u, y + h); g.quadraticCurveTo(x + w - 6 * u, y + h + 1 * u, x + w - 18 * u, y + h - 4 * u); }
  else { g.moveTo(x + 10 * u, y + h - 12 * u); g.quadraticCurveTo(x, y + h, x - 6 * u, y + h); g.quadraticCurveTo(x + 6 * u, y + h + 1 * u, x + 18 * u, y + h - 4 * u); }
  g.fill();
  uiText(g, text, x + pad, y + h / 2 + 0.5 * u, fs, me ? '#ffffff' : '#000000', 'left', 400);
  return y + h + 6 * u;
}
function grid(W: number, H: number): Rect[] {
  const u = unit(W, H);
  const gap = 3 * u, s = (W - gap * 2) / 3, y0 = 90 * u;
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: (i % 3) * (s + gap), y: y0 + Math.floor(i / 3) * (s * 1.3 + gap), w: s, h: s * 1.3 }));
}

// ---------------------------------------------------------------- IDOL POSTER (pink / blue, stars, pixels, clear glass; fixed)
/** clear glass: faint fill, bright rim, a diagonal shine */
function glass(g: Ctx, shape: () => void, x: number, y: number, w: number, h: number, tint = 'rgba(200,230,255,.16)') {
  g.save();
  shape(); g.fillStyle = tint; g.fill();
  g.clip();
  const hl = g.createLinearGradient(x, y, x, y + h);
  hl.addColorStop(0, 'rgba(255,255,255,.55)'); hl.addColorStop(0.45, 'rgba(255,255,255,.06)'); hl.addColorStop(1, 'rgba(255,255,255,.18)');
  g.fillStyle = hl; g.fillRect(x, y, w, h);
  g.globalAlpha = 0.45; g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(x + w * 0.15, y + h); g.lineTo(x + w * 0.4, y); g.lineTo(x + w * 0.5, y); g.lineTo(x + w * 0.25, y + h); g.fill();
  g.restore();
  g.save(); shape(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke(); g.restore();
}
function glassCube(g: Ctx, x: number, y: number, s: number) {
  const top = [[x, y - s * 0.5], [x + s * 0.6, y - s * 0.2], [x, y + s * 0.1], [x - s * 0.6, y - s * 0.2]];
  const left = [[x - s * 0.6, y - s * 0.2], [x, y + s * 0.1], [x, y + s * 0.8], [x - s * 0.6, y + s * 0.5]];
  const right = [[x + s * 0.6, y - s * 0.2], [x, y + s * 0.1], [x, y + s * 0.8], [x + s * 0.6, y + s * 0.5]];
  const poly = (pts: number[][]) => () => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); };
  glass(g, poly(left), x - s * 0.6, y - s * 0.2, s * 0.6, s, 'rgba(90,170,255,.28)');
  glass(g, poly(right), x, y - s * 0.2, s * 0.6, s, 'rgba(60,130,240,.32)');
  glass(g, poly(top), x - s * 0.6, y - s * 0.5, s * 1.2, s * 0.6, 'rgba(200,235,255,.4)');
}
function glassStar(g: Ctx, x: number, y: number, R: number, rot: number) {
  glass(g, () => starPath(g, x, y, R, R * 0.5, 5, -Math.PI / 2 + rot), x - R, y - R, R * 2, R * 2, 'rgba(210,235,255,.22)');
}
function glassBubble(g: Ctx, x: number, y: number, r: number) { glass(g, () => { g.beginPath(); g.arc(x, y, r, 0, TAU); }, x - r, y - r, r * 2, r * 2); }
function ribbon(g: Ctx, x: number, y: number, w: number, a: string, b: string) {
  const gr = g.createLinearGradient(x, y, x + w, y);
  gr.addColorStop(0, a); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, b);
  g.save(); g.strokeStyle = gr; g.lineCap = 'round'; g.lineWidth = w * 0.06; g.shadowColor = 'rgba(0,0,80,.35)'; g.shadowBlur = 6;
  g.beginPath(); g.moveTo(x, y + w * 0.1); g.bezierCurveTo(x + w * 0.3, y - w * 0.2, x + w * 0.45, y + w * 0.3, x + w * 0.65, y); g.bezierCurveTo(x + w * 0.8, y - w * 0.2, x + w * 0.9, y + w * 0.12, x + w, y - w * 0.05); g.stroke();
  g.restore();
}
function halftoneDots(g: Ctx, x: number, y: number, w: number, h: number, col: string, step: number) {
  g.fillStyle = col;
  for (let yy = 0; yy < h; yy += step) for (let xx = 0; xx < w; xx += step) {
    const k = 1 - yy / h;
    g.beginPath(); g.arc(x + xx + ((yy / step) % 2) * step * 0.5, y + yy, step * 0.38 * k + 0.3, 0, TAU); g.fill();
  }
}
function orbitRing(g: Ctx, x: number, y: number, r: number, col: string) {
  g.save(); g.translate(x, y); g.rotate(-0.35); g.scale(1, 0.3);
  g.strokeStyle = col; g.lineWidth = r * 0.06; g.shadowColor = col; g.shadowBlur = 10;
  g.beginPath(); g.arc(0, 0, r, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  g.restore();
}
const posterSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, '#ff7fc8', 26);
  else if (kind === 'victory') glassStar(g, 0, 0, 16, seed % 1);
  else { g.fillStyle = ['#ffffff', '#ff7fc8', '#4fa8ff'][Math.floor(seed) % 3]; g.fillRect(-6, -6, 12, 12); }
};
/** pointillist fill: many small dots of a few soft colors inside a shape */
function stipple(g: Ctx, shape: () => void, x: number, y: number, w: number, h: number, cols: string[], u: number) {
  const rnd = seeded(77);
  g.save(); shape(); g.clip();
  const n = Math.round((w * h) / (14 * u * u));
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.55 + rnd() * 0.45;
    g.beginPath(); g.arc(x + rnd() * w, y + rnd() * h, (0.8 + rnd() * 1.6) * u, 0, TAU); g.fill();
  }
  g.restore();
}
function posterInset(W: number, H: number): Rect {
  const u = unit(W, H);
  return { x: W - 128 * u, y: H - 250 * u, w: 108 * u, h: 140 * u };
}
const POSTER: FrameSet = {
  id: 'poster', name: '아이돌 포스터', accent: 0x4fa8ff,
  looks: [
    { // A: blue poster, giant pink star behind you, pixel squares, glass cube, small photo card
      body: true, face: true, mode: 2, popOut: true, static: true,
      back(g, W, H) {
        const u = unit(W, H);
        const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#8fb4ff'); bg.addColorStop(0.6, '#5f86e8'); bg.addColorStop(1, '#bcd8ff');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        halftoneDots(g, 0, H * 0.6, W, H * 0.4, 'rgba(255,220,236,.45)', 9 * u);
        const R = W * 0.62, cx = W * 0.5, cy = H * 0.42;
        const star = () => starPath(g, cx, cy, R, R * 0.5, 5, -Math.PI / 2 + 0.15);
        g.save(); g.shadowColor = '#ffffff'; g.shadowBlur = 16; star(); g.fillStyle = '#fdeaf3'; g.fill(); g.restore();
        stipple(g, star, cx - R, cy - R, R * 2, R * 2, ['#f6b8d2', '#c9d8ff', '#ffffff', '#e9a6c6'], u);
        star(); g.lineWidth = 5 * u; g.strokeStyle = '#ffffff'; g.stroke();
        pixelSquares(g, 11, W, H, 34, ['#ffffff', '#ffffff', '#f7c3da', '#5f7fe0'], 10 * u);
        orbitRing(g, cx, H * 0.26, W * 0.36, '#ff7fd0');
      },
      front(g, W, H) {
        const u = unit(W, H);
        ribbon(g, 16 * u, H - 120 * u, W * 0.6, '#7fa6ff', '#f7a8cc');
        glassCube(g, 52 * u, H * 0.62, 46 * u);
        glassStar(g, W - 46 * u, 110 * u, 26 * u, 0.2);
        for (let i = 0; i < 5; i++) sparkle(g, (i * 113 + 30) % W, 90 * u + ((i * 173) % (H * 0.6)), (8 + (i % 2) * 6) * u, '#ffffff');
      },
      sticker: posterSticker,
    },
    { // B: sky poster, clouds, white stars, glass bubbles, outlined cut-out
      body: true, mode: 2, popOut: true, outline: true, static: true,
      back(g, W, H) {
        const u = unit(W, H);
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#6fb7ff'); bg.addColorStop(1, '#d9efff');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < 6; i++) { const x = (i * 97) % W, y = H * (0.15 + (i % 3) * 0.3); g.beginPath(); g.ellipse(x, y, 70 * u, 22 * u, 0, 0, TAU); g.ellipse(x + 34 * u, y - 14 * u, 40 * u, 20 * u, 0, 0, TAU); g.fill(); }
        for (let i = 0; i < 9; i++) { g.save(); g.translate((i * 151 + 20) % W, (i * 89 + 60) % H); g.rotate(i); starSticker(g, i, '#ffffff', (10 + (i % 3) * 8) * u); g.restore(); }
        pixelSquares(g, 4, W, H, 20, ['#ffffff', '#4fa8ff'], 9 * u);
      },
      front(g, W, H) {
        const u = unit(W, H);
        for (const [x, y, r] of [[0.12, 0.3, 26], [0.86, 0.5, 34], [0.2, 0.86, 22], [0.8, 0.14, 16]]) glassBubble(g, W * x, H * y, r * u);
        for (let i = 0; i < 4; i++) sparkle(g, (i * 157 + 50) % W, H * (0.2 + i * 0.18), 12 * u, '#fff');
      },
      sticker: posterSticker,
    },
    { // C: holographic photocard frame with a glass edge
      body: true, mode: 2, popOut: true, static: true,
      back(g, W, H) {
        const u = unit(W, H);
        const cg = g.createLinearGradient(0, 0, W, H);
        ['#ffd6f0', '#c9f2ff', '#e8ffd6', '#fff3c4', '#e0d0ff', '#ffd6f0'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
        g.fillStyle = cg; g.fillRect(0, 0, W, H);
        const m = 22 * u;
        hole(g, () => { rr(g, m, 70 * u, W - m * 2, H - 180 * u, 22 * u); g.fill(); });
        for (let i = 0; i < 14; i++) sparkle(g, (i * 71) % W, i % 2 ? 40 * u : H - 60 * u + (i % 3) * 14 * u, 6 * u, '#ffffff');
        for (const [x, y] of [[m + 14 * u, 84 * u], [W - m - 14 * u, 84 * u]]) { g.save(); g.translate(x, y); starSticker(g, 0, '#ffffff', 10 * u); g.restore(); }
      },
      front(g, W, H) {
        const u = unit(W, H);
        const m = 22 * u;
        glass(g, () => { rr(g, m, 70 * u, W - m * 2, H - 180 * u, 22 * u); g.lineWidth = 10 * u; }, m, 70 * u, W - m * 2, 40 * u, 'rgba(255,255,255,0)');
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3 * u; rr(g, m, 70 * u, W - m * 2, H - 180 * u, 22 * u); g.stroke();
        glassStar(g, W - 60 * u, H - 150 * u, 30 * u, -0.2);
      },
      sticker: posterSticker,
    },
    { // D: pink checker poster, big blue star, glass bubbles
      body: true, mode: 2, popOut: true, outline: true, static: true,
      back(g, W, H) {
        const u = unit(W, H);
        const c = 26 * u;
        for (let y = 0; y < H; y += c) for (let x = 0; x < W; x += c) { g.fillStyle = (x / c + y / c) % 2 < 1 ? '#ffd0e8' : '#ffb3d9'; g.fillRect(x, y, c, c); }
        const R = W * 0.58;
        starPath(g, W / 2, H * 0.44, R, R * 0.5, 5, -Math.PI / 2 - 0.12);
        g.fillStyle = '#3a6bff'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 6 * u; g.stroke();
        pixelSquares(g, 8, W, H, 30, ['#ffffff', '#3a6bff', '#ff5fae'], 10 * u);
      },
      front(g, W, H) {
        const u = unit(W, H);
        glassCube(g, W - 56 * u, H * 0.7, 40 * u);
        glassBubble(g, 46 * u, H * 0.3, 26 * u);
        for (let i = 0; i < 5; i++) sparkle(g, (i * 113 + 30) % W, H * (0.15 + i * 0.17), 12 * u, '#fff');
      },
      sticker: posterSticker,
    },
  ],
};

// ---------------------------------------------------------------- MAGAZINE (black & white TV look, two color squares on your features)
function tape(g: Ctx, x: number, y: number, w: number, rot: number, col: string) {
  g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = col; g.globalAlpha *= 0.85; g.fillRect(-w / 2, -w * 0.15, w, w * 0.3); g.restore();
}
const COBALT = '#1f35ff';
const magSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, COBALT, 24);
  else if (kind === 'victory') starSticker(g, seed, COBALT, 15);
  else { g.fillStyle = '#ffe14d'; g.fillRect(-9, -9, 18, 18); }
};
type Feature = 'eyeL' | 'eyeR' | 'nose' | 'mouth' | 'browL' | 'browR' | 'eyes';
const FEATURES: Feature[] = ['eyeL', 'eyeR', 'nose', 'mouth', 'eyes'];
/** the two squares picked at random each time the filter is chosen */
let picks: { f: Feature; k: number; dx: number; dy: number }[] = [];
function pickFeatures() {
  const pool = [...FEATURES];
  picks = [0, 1].map(() => {
    let f = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    // don't pair both eyes with the eye-pair square
    if (f === 'eyes') FEATURES.filter((x) => x.startsWith('eye')).forEach((x) => { const i = pool.indexOf(x); if (i >= 0) pool.splice(i, 1); });
    if (f.startsWith('eye') && f !== 'eyes') { const i = pool.indexOf('eyes'); if (i >= 0) pool.splice(i, 1); }
    f ??= 'mouth';
    return { f, k: 0.85 + Math.random() * 0.5, dx: (Math.random() - 0.5) * 0.25, dy: (Math.random() - 0.5) * 0.2 };
  });
}
function featureRect(p: Person, f: Feature, k: number, dx: number, dy: number): Rect {
  const c = f === 'eyes' ? lerp(p.eyeL, p.eyeR, 0.5)
    : f === 'browL' ? onFace(p, -0.38, -0.42) : f === 'browR' ? onFace(p, 0.38, -0.42)
    : p[f];
  const w = p.r * k * 1.55 * (f === 'eyes' ? 1.4 : f === 'mouth' ? 1.0 : 0.8);
  const h = f === 'eyes' ? w * 0.42 : w * (f === 'mouth' ? 0.62 : 0.7);
  return { x: c.x - w / 2 + dx * p.r, y: c.y - h / 2 + dy * p.r, w, h };
}
const colorSquares = (p: Person): Panel[] => {
  if (!picks.length) pickFeatures();
  return picks.map(({ f, k, dx, dy }) => { const r = featureRect(p, f, k, dx, dy); return { rect: r, src: r, tone: 4 }; });
};
const squares = (p: Person) => picks.map(({ f, k, dx, dy }) => featureRect(p, f, k, dx, dy));
const magLook = (decor: (g: Ctx, W: number, H: number, p: Person, sq: Rect[]) => void, under?: (g: Ctx, sq: Rect[]) => void): Frame => ({
  face: true, body: false, mode: 4, onApply: pickFeatures,
  panels: (_W, _H, p) => colorSquares(p),
  back(g, _W, _H, _t, p) { if (under) under(g, squares(p)); },
  front(g, W, H, _t, p) { decor(g, W, H, p, squares(p)); },
  sticker: magSticker,
});
const MAGAZINE: FrameSet = {
  id: 'magazine', name: '잡지 콜라주', accent: 0x1f35ff,
  looks: [
    magLook((g, W, H, _p, sq) => { // A: thin cobalt boxes with little tabs, as the reference
      const u = unit(W, H);
      g.strokeStyle = COBALT; g.lineWidth = 1.6 * u;
      sq.forEach((r, i) => { g.strokeRect(r.x, r.y, r.w, r.h); g.fillStyle = i ? '#f2d54a' : COBALT; g.fillRect(i ? r.x + r.w - 26 * u : r.x, r.y + r.h, 26 * u, 9 * u); });
    }),
    magLook((g, W, H, _p, sq) => { // B: thick white photo borders
      const u = unit(W, H);
      g.strokeStyle = '#ffffff'; g.lineWidth = 5 * u;
      sq.forEach((r) => g.strokeRect(r.x - 2.5 * u, r.y - 2.5 * u, r.w + 5 * u, r.h + 5 * u));
    }),
    magLook((g, W, H, _p, sq) => { // C: cobalt drop blocks behind the squares
      const u = unit(W, H);
      g.strokeStyle = '#111'; g.lineWidth = 1.2 * u; sq.forEach((r) => g.strokeRect(r.x, r.y, r.w, r.h)); void W; void H;
    }, (g, sq) => { sq.forEach((r, i) => { g.fillStyle = i ? '#f2d54a' : COBALT; g.fillRect(r.x + r.w * 0.12, r.y + r.h * 0.18, r.w, r.h); }); }),
    magLook((g, W, H, _p, sq) => { // D: taped-on squares with yellow lines
      const u = unit(W, H);
      g.strokeStyle = '#f2d54a'; g.lineWidth = 2 * u;
      sq.forEach((r, i) => { g.strokeRect(r.x, r.y, r.w, r.h); tape(g, r.x + (i ? r.w : 0), r.y, Math.max(26 * u, r.w * 0.4), i ? 0.6 : -0.6, '#f2ecd8'); });
    }),
  ],
};

// ---------------------------------------------------------------- NAILS (black & white, letters on your fingernails)
/** the letters shown on the nails; set from the app's text button */
export const nailText = { value: '' };
const NAIL_FONT = "900 {s}px 'Arial Black', 'Black Han Sans', system-ui, sans-serif";
const ROUND_FONT = "800 {s}px ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Varela Round', 'Jua', system-ui, sans-serif";
function nailLetters(g: Ctx, p: Person, paint: string | null, ink: string, outline: string | null, font = NAIL_FONT) {
  const nails = [...(p.nails ?? [])].sort((a, b) => a.x - b.x);
  const chars = [...nailText.value.replace(/\s+/g, '')];
  nails.forEach((n, i) => {
    g.save(); g.translate(n.x, n.y); g.rotate(n.a + Math.PI / 2);
    if (paint) { g.fillStyle = paint; g.globalAlpha = 0.92; g.beginPath(); g.ellipse(0, 0, n.s * 0.42, n.s * 0.52, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
    const ch = chars.length ? chars[i % chars.length] : '';
    if (ch) {
      g.font = font.replace('{s}', String(Math.round(n.s * 0.62)));
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (outline) { g.lineWidth = n.s * 0.12; g.strokeStyle = outline; g.lineJoin = 'round'; g.strokeText(ch, 0, n.s * 0.03); }
      g.fillStyle = ink; g.fillText(ch, 0, n.s * 0.03);
    } else {
      starPath(g, 0, 0, n.s * 0.26, n.s * 0.12); g.fillStyle = ink; g.fill();
    }
    g.restore();
  });
}
const nailStars = (g: Ctx, W: number, H: number, col: string) => {
  const u = unit(W, H);
  for (const [x, y, s, r] of [[0.1, 0.42, 18, -0.2], [0.86, 0.28, 24, 0.2], [0.82, 0.6, 14, 0.1], [0.2, 0.15, 12, 0.3]]) { g.save(); g.translate(W * x, H * y); g.rotate(r); starSticker(g, 0, col, s * u); g.restore(); }
};
const nailLook = (mode: number, paint: string | null, ink: string, outline: string | null, star: string, font = NAIL_FONT): Frame => ({
  body: false, face: false, hands: true, mode, wantsText: true,
  back: () => {},
  front(g, W, H, _t, p) { nailStars(g, W, H, star); nailLetters(g, p, paint, ink, outline, font); },
  sticker: (g, kind, seed) => (kind === 'heart' ? heartSticker(g, star, 24) : starSticker(g, seed, star, 15)),
});
const NAILS: FrameSet = {
  id: 'nails', name: '손톱 레터링', accent: 0x1f35ff,
  looks: [
    nailLook(5, '#f4f6ff', COBALT, null, COBALT), // A: white nails, cobalt letters, cobalt stars (as the reference)
    nailLook(5, null, '#ff8fc4', '#ffffff', '#ff8fc4'), // B: pink letters with a white edge, no paint
    nailLook(5, '#ffe14d', '#111111', null, '#ffe14d'), // C: yellow nails, black letters
    nailLook(3, COBALT, '#ffffff', null, '#ffffff'), // D: halftone, cobalt nails, white letters
    nailLook(5, null, COBALT, null, COBALT, ROUND_FONT), // E: round letters straight on the nail, no paint, no edge
  ],
};

// ---------------------------------------------------------------- TREND (duotone copies, you outlined with a paper frame in a random color)
function bigShapes(g: Ctx, W: number, H: number, col: string) {
  g.save(); g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = W * 0.16;
  g.beginPath(); g.arc(W * 0.12, H * 0.06, W * 0.22, 0.2, Math.PI * 1.1); g.stroke();
  g.beginPath(); g.moveTo(W * 0.42, -20); g.lineTo(W * 0.42, H * 0.22); g.stroke();
  g.beginPath(); g.arc(W * 0.8, H * 0.12, W * 0.18, Math.PI * 0.8, Math.PI * 2.4); g.stroke();
  g.restore();
}
function paperGrain(g: Ctx, W: number, H: number) {
  const rnd = seeded(31);
  g.save(); g.globalAlpha = 0.06; g.fillStyle = '#000';
  for (let i = 0; i < (W * H) / 90; i++) g.fillRect(rnd() * W, rnd() * H, 1, 1);
  g.restore();
}
function trendCopies(W: number, H: number, tone: number): Panel[] {
  return [
    { rect: { x: -W * 0.25, y: H * 0.42, w: W * 0.7, h: H * 0.7 }, src: FULL(W, H), cutout: true, tone },
    { rect: { x: W * 0.55, y: H * 0.3, w: W * 0.6, h: H * 0.6 }, src: FULL(W, H), cutout: true, tone },
    { rect: { x: -W * 0.1, y: H * 0.05, w: W * 0.45, h: H * 0.45 }, src: FULL(W, H), cutout: true, tone, alpha: 0.85 },
  ];
}
const trendSticker = (col: string): Frame['sticker'] => (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, col, 26);
  else if (kind === 'victory') sparkle(g, 0, 0, 14, '#ffffff');
  else starSticker(g, seed, col, 14);
};
const PAPER: Partial<Frame> = { popOut: true, outline: true, outlineColor: 'random', outlinePaper: true, outlineWidth: 16 };
const trendLook = (bg: string, shape: string, tone: number): Frame => ({
  body: true, grade: 'soft', ...PAPER, static: true,
  panels: (W, H) => trendCopies(W, H, tone),
  back(g, W, H) { g.fillStyle = bg; g.fillRect(0, 0, W, H); bigShapes(g, W, H, shape); paperGrain(g, W, H); },
  sticker: trendSticker(shape),
});
const TREND: FrameSet = {
  id: 'trend', name: '트렌드 콜라주', accent: 0xff8fb8,
  looks: [
    trendLook('#f4bccb', '#7a1430', 2), // A: pink, as the reference
    trendLook('#5a0f22', '#f59ab8', 5), // B: burgundy
    trendLook('#c4e2f6', '#1d3a8a', 3), // C: baby blue
    { // D: 2x2 pop-art grid behind you
      body: true, grade: 'soft', ...PAPER, static: true,
      back(g, W, H) {
        const u = unit(W, H);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        const cols = [['#f6a9c3', '#fbd3e1'], ['#7f9cf0', '#c9d6ff'], ['#8a2140', '#f59ab8'], ['#3a3a3a', '#d8d8d8']];
        for (let i = 0; i < 4; i++) {
          const x = (i % 2) * W / 2 + 2, y = Math.floor(i / 2) * H / 2 + 2, w = W / 2 - 4, h = H / 2 - 4;
          g.fillStyle = cols[i][0]; g.fillRect(x, y, w, h);
          g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); halftoneDots(g, x, y, w, h, cols[i][1], 11 * u); g.restore();
        }
        paperGrain(g, W, H);
      },
      sticker: trendSticker('#ff6fa8'),
    },
  ],
};

// ---------------------------------------------------------------- JELLY (gummies stuck on your face)
function jellyBear(g: Ctx, c: Pt, s: number, col: string, rot: number) {
  gummy(g, c.x, c.y, s, col, rot);
  g.save(); g.translate(c.x, c.y); g.rotate(rot); g.globalAlpha = 0.9; g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(-0.12 * s, 0.02 * s, 0.05 * s, 0.1 * s, 0.2, 0, TAU); g.fill();
  g.restore();
}
function jellyHeart(g: Ctx, c: Pt, s: number, col: string, rot: number) {
  g.save(); g.translate(c.x, c.y); g.rotate(rot); g.globalAlpha *= 0.85;
  heartPath(g, 0, 0, s); const gr = g.createRadialGradient(-s * 0.15, -s * 0.15, s * 0.05, 0, 0, s * 0.6); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, col);
  g.fillStyle = gr; g.fill();
  g.globalAlpha = 0.9; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-s * 0.2, -s * 0.16, s * 0.08, s * 0.05, -0.6, 0, TAU); g.fill();
  g.restore();
}
function worm(g: Ctx, a: Pt, b: Pt, w: number, c1: string, c2: string) {
  const mid = { x: (a.x + b.x) / 2 + (b.y - a.y) * 0.25, y: (a.y + b.y) / 2 - (b.x - a.x) * 0.25 };
  g.save(); g.lineCap = 'round'; g.globalAlpha *= 0.9;
  g.lineWidth = w; g.strokeStyle = c1; g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mid.x, mid.y, b.x, b.y); g.stroke();
  g.lineWidth = w * 0.5; g.strokeStyle = c2; g.stroke();
  g.lineWidth = w * 0.12; g.strokeStyle = 'rgba(255,255,255,.8)'; g.setLineDash([2, w * 0.5]); g.stroke();
  g.restore();
}
const FACE_SPOTS: [number, number, number][] = [[-0.62, 0.3, 0.3], [-0.38, 0.52, 0.22], [0.64, 0.28, 0.3], [0.42, 0.58, 0.2], [0.12, -0.72, 0.26], [-0.3, -0.62, 0.2], [0.05, 0.05, 0.16]];
const jellySticker: Frame['sticker'] = (g, kind, seed) => {
  const col = JELLY[Math.floor(seed) % JELLY.length];
  if (kind === 'heart') jellyHeart(g, { x: 0, y: 0 }, 26, col, 0);
  else gummy(g, 0, 0, 26, col, seed % 1);
};
const JELLY_POP = ['#ff2f6d', '#ff8a00', '#ffd400', '#3ddc5a', '#1fb6ff', '#8f5bff', '#ff4fd0', '#00d1b2'];
function mix(hex: string, to: string, k: number) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
function jellyPath(g: Ctx, kind: string, s: number) {
  g.beginPath();
  if (kind === 'bear') {
    const c = (x: number, y: number, r: number) => { g.moveTo(x * s + r * s, y * s); g.arc(x * s, y * s, r * s, 0, TAU); };
    c(-0.24, -0.66, 0.14); c(0.24, -0.66, 0.14); c(0, -0.42, 0.32); g.moveTo(0.34 * s, 0.1 * s); g.ellipse(0, 0.1 * s, 0.34 * s, 0.4 * s, 0, 0, TAU);
    c(-0.38, -0.04, 0.13); c(0.38, -0.04, 0.13); c(-0.21, 0.48, 0.15); c(0.21, 0.48, 0.15);
  } else if (kind === 'heart') { heartPath(g, 0, 0, s * 1.1); return; }
  else if (kind === 'star') { starPath(g, 0, 0, s * 0.62, s * 0.32, 5); return; }
  else if (kind === 'ring') { g.arc(0, 0, s * 0.5, 0, TAU); g.moveTo(s * 0.22, 0); g.arc(0, 0, s * 0.22, 0, TAU, true); }
  else { g.moveTo(0, -s * 0.6); g.bezierCurveTo(s * 0.45, -s * 0.1, s * 0.45, s * 0.45, 0, s * 0.45); g.bezierCurveTo(-s * 0.45, s * 0.45, -s * 0.45, -s * 0.1, 0, -s * 0.6); }
}
/** a glossy, translucent gummy: soft drop shadow, lit center, darker rim, wet highlights */
function jelly(g: Ctx, kind: string, c: Pt, s: number, col: string, rot: number) {
  g.save(); g.translate(c.x, c.y); g.rotate(rot);
  jellyPath(g, kind, s);
  g.save(); g.shadowColor = mix(col, '#000000', 0.55).replace('rgb', 'rgba').replace(')', ',.35)'); g.shadowBlur = s * 0.18; g.shadowOffsetY = s * 0.08;
  const gr = g.createRadialGradient(-s * 0.12, -s * 0.18, s * 0.05, 0, 0, s * 0.75);
  gr.addColorStop(0, mix(col, '#ffffff', 0.55)); gr.addColorStop(0.45, col); gr.addColorStop(1, mix(col, '#000000', 0.25));
  g.globalAlpha = 0.88; g.fillStyle = gr; g.fill('evenodd'); g.restore();
  g.save(); jellyPath(g, kind, s); g.clip('evenodd');
  g.lineWidth = s * 0.12; g.strokeStyle = mix(col, '#000000', 0.3).replace('rgb', 'rgba').replace(')', ',.45)'); jellyPath(g, kind, s); g.stroke();
  g.globalCompositeOperation = 'screen';
  const rim = g.createRadialGradient(s * 0.2, s * 0.35, 0, s * 0.2, s * 0.35, s * 0.5); rim.addColorStop(0, mix(col, '#ffffff', 0.7)); rim.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rim; g.globalAlpha = 0.55; g.fillRect(-s, -s, s * 2, s * 2);
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.ellipse(-s * 0.16, -s * 0.36, s * 0.13, s * 0.06, -0.6, 0, TAU); g.fill();
  g.beginPath(); g.arc(s * 0.02, -s * 0.44, s * 0.035, 0, TAU); g.fill();
  g.globalAlpha = 0.5; g.beginPath(); g.ellipse(s * 0.2, s * 0.28, s * 0.06, s * 0.03, -0.6, 0, TAU); g.fill();
  g.restore();
}
const JELLYSET: FrameSet = {
  id: 'jelly', name: '젤리 팝', accent: 0xff6fd0,
  looks: [
    { // A: gummy bears stuck on cheeks, forehead and nose
      face: true, body: false, grade: 'pastel',
      back: () => {},
      front(g, _W, _H, _t, p) {
        FACE_SPOTS.forEach(([dx, dy, s], i) => jellyBear(g, onFace(p, dx, dy), p.r * s * 1.8, JELLY[(i * 3) % JELLY.length], p.tilt + (i % 2 ? 0.4 : -0.3)));
      },
      sticker: jellySticker,
    },
    { // B: glossy jelly hearts under the eyes and on the cheeks
      face: true, body: false, grade: 'pastel',
      back: () => {},
      front(g, _W, _H, t, p) {
        const spots: [number, number, number][] = [[-0.6, 0.32, 0.34], [0.6, 0.32, 0.34], [-0.3, 0.22, 0.16], [0.3, 0.22, 0.16], [0.82, -0.2, 0.18], [-0.85, -0.15, 0.14]];
        spots.forEach(([dx, dy, s], i) => jellyHeart(g, onFace(p, dx, dy), p.r * s * 1.5 * (1 + Math.sin(t * 3 + i) * 0.04), ['#ff6f91', '#ff9ad5', '#ff4f7b'][i % 3], p.tilt + (i % 2 ? 0.25 : -0.25)));
        for (const [dx, dy] of [[-0.45, 0.05], [0.5, 0.0], [0.0, 0.35]]) { const c = onFace(p, dx, dy); sparkle(g, c.x, c.y, p.r * 0.06, '#ffffff'); }
      },
      sticker: jellySticker,
    },
    { // C: sour gummy worms around the face
      face: true, body: false, grade: 'pastel',
      back: () => {},
      front(g, _W, _H, _t, p) {
        const w = p.r * 0.22;
        worm(g, onFace(p, -1.0, -0.5), onFace(p, -0.6, 0.6), w, '#ff6f91', '#ffd24d');
        worm(g, onFace(p, 1.0, -0.4), onFace(p, 0.7, 0.7), w, '#6fd86f', '#4fb6ff');
        worm(g, onFace(p, -0.4, -0.95), onFace(p, 0.5, -0.9), w, '#b07cff', '#ff9ad5');
        jellyBear(g, onFace(p, -0.4, 0.45), p.r * 0.22, '#ffd24d', p.tilt);
        jellyBear(g, onFace(p, 0.45, 0.45), p.r * 0.22, '#4fb6ff', p.tilt);
      },
      sticker: jellySticker,
    },
    { // D: kitsch candy jelly: glossy translucent gummies stuck on the face, freckles, big jelly shapes in the corners
      face: true, body: false, grade: 'pastel',
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        // freckles across the nose and cheeks
        const rnd = seeded(9);
        g.fillStyle = 'rgba(150,80,50,.28)';
        for (let k = 0; k < 26; k++) { const c = onFace(p, (rnd() - 0.5) * 1.3, 0.1 + rnd() * 0.32); g.beginPath(); g.arc(c.x, c.y, p.r * (0.012 + rnd() * 0.012), 0, TAU); g.fill(); }
        // gummies on the face
        const spots: [string, number, number, number, number][] = [
          ['bear', -0.62, 0.34, 0.34, -0.35], ['bear', 0.66, 0.3, 0.3, 0.3], ['heart', -0.3, 0.12, 0.18, -0.2], ['ring', 0.28, -0.62, 0.2, 0],
          ['star', -0.42, -0.58, 0.17, 0.2], ['bear', 0.08, 0.86, 0.2, 0.15], ['heart', 0.42, 0.62, 0.15, 0.3], ['drop', 0.02, 0.18, 0.09, 0],
        ];
        spots.forEach(([k, dx, dy, sz, rot], i) => jelly(g, k, onFace(p, dx, dy), p.r * sz * 1.6, JELLY_POP[i % JELLY_POP.length], p.tilt + rot));
        // big jelly shapes bobbing in the corners
        const big: [string, number, number, number][] = [['heart', 0.12, 0.16, 58], ['star', 0.88, 0.12, 50], ['bear', 0.9, 0.84, 64], ['ring', 0.1, 0.86, 44], ['drop', 0.84, 0.46, 26], ['star', 0.16, 0.52, 24]];
        big.forEach(([k, x, y, sz], i) => jelly(g, k, { x: W * x, y: H * y + bob(t, 1.4, 6 * u, i) }, sz * u, JELLY_POP[(i * 3 + 1) % JELLY_POP.length], Math.sin(t * 0.8 + i) * 0.15));
        for (let k = 0; k < 6; k++) { const c = { x: W * ((k * 0.37 + 0.1) % 1), y: H * ((k * 0.53 + 0.2) % 1) }; sparkle(g, c.x, c.y, (7 + (k % 3) * 3) * u * (0.8 + 0.2 * Math.sin(t * 3 + k)), '#ffffff'); }
      },
      sticker: jellySticker,
    },
  ],
};

// ---------------------------------------------------------------- SNS (black & white cut-outs with profile windows)
function snsWindow(g: Ctx, r: Rect, u: number, accent: string, avatar?: { x: number; y: number; r: number }) {
  shadowed(g, 6, 3, 'rgba(0,0,0,.2)', () => { g.fillStyle = '#fff'; g.fillRect(r.x, r.y, r.w, r.h); });
  g.strokeStyle = accent; g.lineWidth = 1.5 * u; g.strokeRect(r.x, r.y, r.w, r.h);
  g.fillStyle = accent; g.fillRect(r.x, r.y, r.w, 14 * u);
  g.fillStyle = '#fff'; g.fillRect(r.x + r.w - 12 * u, r.y + 3 * u, 8 * u, 8 * u);
  if (avatar) {
    g.fillStyle = '#e6e9ff'; g.beginPath(); g.arc(avatar.x, avatar.y, avatar.r, 0, TAU); g.fill();
    g.fillStyle = accent === '#ffffff' ? '#9aa6ff' : accent; g.beginPath(); g.arc(avatar.x, avatar.y - avatar.r * 0.2, avatar.r * 0.35, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(avatar.x, avatar.y + avatar.r * 0.65, avatar.r * 0.6, avatar.r * 0.4, 0, Math.PI, 0); g.fill();
  }
  const tx = avatar ? avatar.x + avatar.r + 10 * u : r.x + 10 * u;
  for (let i = 0; i < 3; i++) { g.fillStyle = '#222'; g.fillRect(tx + i * 26 * u, r.y + 26 * u, 14 * u, 5 * u); g.fillStyle = '#9aa'; g.fillRect(tx + i * 26 * u, r.y + 35 * u, 18 * u, 3 * u); }
  lines(g, r.x + 10 * u, r.y + r.h - 30 * u, r.w - 20 * u, 2, 9 * u, '#aab', 3 * u);
}
function bangBox(g: Ctx, x: number, y: number, s: number, col: string) {
  g.fillStyle = col; g.fillRect(x, y, s, s);
  g.fillStyle = '#fff';
  for (let i = 0; i < 3; i++) { g.fillRect(x + s * (0.22 + i * 0.22), y + s * 0.18, s * 0.1, s * 0.45); g.fillRect(x + s * (0.22 + i * 0.22), y + s * 0.7, s * 0.1, s * 0.1); }
}
function trashBin(g: Ctx, x: number, y: number, s: number) {
  g.save();
  const gr = g.createLinearGradient(x, y, x + s, y); gr.addColorStop(0, 'rgba(170,200,230,.6)'); gr.addColorStop(0.5, 'rgba(240,250,255,.9)'); gr.addColorStop(1, 'rgba(150,180,215,.6)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y); g.lineTo(x + s * 0.88, y + s * 1.2); g.lineTo(x + s * 0.12, y + s * 1.2); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(90,120,160,.7)'; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.ellipse(x + s / 2, y, s / 2, s * 0.12, 0, 0, TAU); g.fillStyle = 'rgba(210,230,250,.9)'; g.fill(); g.stroke();
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x + s * (0.12 + i * 0.19), y + s * 0.15); g.lineTo(x + s * (0.15 + i * 0.175), y + s * 1.1); g.stroke(); }
  g.restore();
}
function tag(g: Ctx, x: number, y: number, w: number, col: string, u: number) {
  g.fillStyle = col; g.fillRect(x, y, w, 16 * u);
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + 6 * u, y + 6 * u, w - 12 * u, 4 * u);
}
const SNS_BLUE = '#2343ff';
const snsSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, SNS_BLUE, 24);
  else if (kind === 'victory') bangBox(g, -11, -11, 22, SNS_BLUE);
  else starSticker(g, seed, SNS_BLUE, 14);
};
function snsAvatar(W: number, H: number) { const u = unit(W, H); return { x: 40 * u, y: 112 * u, r: 20 * u }; }
const snsLook = (bg: string, accent: string, copies: boolean): Frame => ({
  body: true, face: true, mode: 3, popOut: true, outline: true, outlineColor: bg === '#ffffff' ? '#111111' : '#ffffff',
  panels(W, H, p) {
    const out: Panel[] = [];
    void p;
    if (copies) out.push({ rect: { x: -W * 0.08, y: H * 0.5, w: W * 0.5, h: H * 0.5 }, src: FULL(W, H), cutout: true, tone: 1, outline: true });
    return out;
  },
  back(g, W, H, _t, p) {
    const u = unit(W, H);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const a = snsAvatar(W, H);
    const win = { x: 12 * u, y: 84 * u, w: 196 * u, h: 104 * u };
    // connecting lines to you
    g.strokeStyle = accent; g.lineWidth = 1.4 * u;
    g.beginPath(); g.moveTo(win.x + win.w, win.y + 40 * u); g.lineTo(p.face.x - p.r, p.face.y); g.moveTo(W - 70 * u, H * 0.62); g.lineTo(p.chest.x + p.r, p.chest.y); g.stroke();
    snsWindow(g, win, u, accent, a);
    snsWindow(g, { x: W - 150 * u, y: H * 0.62, w: 138 * u, h: 80 * u }, u, accent);
    tag(g, W - 120 * u, 74 * u, 90 * u, accent, u);
    tag(g, 20 * u, H * 0.5, 70 * u, accent, u);
    bangBox(g, W - 46 * u, 120 * u, 26 * u, accent);
    bangBox(g, 24 * u, H - 120 * u, 22 * u, accent);
    trashBin(g, W - 64 * u, H - 110 * u, 40 * u);
  },
  sticker: snsSticker,
});
const SNS: FrameSet = {
  id: 'sns', name: 'SNS 스토리', accent: 0x2343ff,
  looks: [
    snsLook('#ffffff', SNS_BLUE, false), // A: as the reference
    snsLook('#2343ff', '#ffffff', false), // B: cobalt page
    snsLook('#f3f0ea', '#111111', false), // C: paper, black accents
    { // D: minimal: your camera in black & white with one profile window and tags
      body: true, face: true, mode: 3,
      back(g, W, H) {
        const u = unit(W, H);
        const a = snsAvatar(W, H);
        snsWindow(g, { x: 12 * u, y: 84 * u, w: 196 * u, h: 104 * u }, u, SNS_BLUE, a);
        bangBox(g, W - 46 * u, 120 * u, 26 * u, SNS_BLUE);
      },
      front(g, W, H, _t, p) {
        const u = unit(W, H);
        g.strokeStyle = SNS_BLUE; g.lineWidth = 2 * u;
        g.strokeRect(p.face.x - p.r * 1.3, p.top.y, p.r * 2.6, p.r * 3);
        tag(g, p.face.x - p.r * 1.3, p.top.y - 16 * u, 80 * u, SNS_BLUE, u);
        trashBin(g, W - 64 * u, H - 110 * u, 40 * u);
      },
      sticker: snsSticker,
    },
  ],
};

// ================================================================ NEW SETS (third reference batch)
const PALE = '#c4f1ff';
/** paint the whole back layer faintly, so "outside the holes" panels (blur) know where to draw */
const veil = (g: Ctx, W: number, H: number, a = 0.02) => { g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(0, 0, W, H); };
const blurAround = (W: number, H: number): Panel => ({ rect: FULL(W, H), src: FULL(W, H), tone: 8, outsideHoles: true });
const simpleSticker = (col: string): Frame['sticker'] => (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, col, 24);
  else if (kind === 'victory') sparkle(g, 0, 0, 14, '#ffffff');
  else starSticker(g, seed, col, 14);
};

// ---- 1. bubble punch: bubbles over the top half, a pale sheet with round holes below
const BUBBLES: FrameSet = {
  id: 'bubbles', name: '버블 펀칭', accent: 0x8fe3ff,
  looks: [{
    static: true, grade: 'milk',
    back(g, W, H) {
      const u = unit(W, H);
      const rnd = seeded(41), area = Math.max(1, (W / u / 390) * (H / u / 844)), n = Math.round(64 * area);
      g.fillStyle = 'rgba(214,240,248,.94)';
      for (let i = 0; i < n; i++) { const r = (4 + rnd() * 13) * u; g.beginPath(); g.arc(rnd() * W, rnd() * H * 0.5, r, 0, TAU); g.fill(); }
      g.fillRect(0, H * 0.5, W, H * 0.5);
      hole(g, () => { const r2 = seeded(42); for (let i = 0; i < n; i++) { const r = (4 + r2() * 14) * u; g.beginPath(); g.arc(r2() * W, H * 0.5 + r + r2() * (H * 0.5 - 2 * r), r, 0, TAU); g.fill(); } });
    },
    sticker: simpleSticker('#8fe3ff'),
  }],
};

// ---- 2. scrapbook collage on a transparency checker, deep red frame below
function checkerBg(g: Ctx, x: number, y: number, w: number, h: number, c: number) {
  for (let yy = 0; yy < h; yy += c) for (let xx = 0; xx < w; xx += c) { g.fillStyle = ((xx + yy) / c) % 2 < 1 ? '#ffffff' : '#d9d9d9'; g.fillRect(x + xx, y + yy, c, c); }
}
function moss(g: Ctx, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#3f5f1f'; g.fillRect(x, y, w, h);
  const rnd = seeded(5);
  for (let i = 0; i < 160; i++) { g.fillStyle = ['#7fae2f', '#a9cf45', '#5f8a26', '#c6e06a'][i % 4]; g.beginPath(); g.arc(x + rnd() * w, y + rnd() * h, 2 + rnd() * 5, 0, TAU); g.fill(); }
}
function flameBlock(g: Ctx, x: number, y: number, w: number, h: number) {
  const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#ff3b2f'); gr.addColorStop(0.6, '#ff9a1f'); gr.addColorStop(1, '#ffd23d');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = '#2f6bff'; g.beginPath(); g.moveTo(x + w * 0.2, y + h * 0.85); g.bezierCurveTo(x + w * 0.1, y + h * 0.3, x + w * 0.5, y + h * 0.5, x + w * 0.55, y + h * 0.15); g.bezierCurveTo(x + w * 0.9, y + h * 0.35, x + w * 0.8, y + h * 0.7, x + w * 0.75, y + h * 0.85); g.closePath(); g.fill();
}
const COLLAGE: FrameSet = {
  id: 'collage', name: '스크랩 콜라주', accent: 0x2f6bff,
  looks: [{
    static: true, grade: 'soft',
    back(g, W, H) {
      const u = unit(W, H);
      const split = H * 0.52;
      checkerBg(g, 0, 0, W, split, 22 * u);
      flameBlock(g, 30 * u, 26 * u, 100 * u, 120 * u);
      moss(g, 12 * u, 120 * u, 64 * u, 80 * u);
      g.fillStyle = '#fff200'; g.fillRect(12 * u, split - 150 * u, 100 * u, 110 * u);
      lines(g, 22 * u, split - 136 * u, 70 * u, 4, 18 * u, '#111111', 9 * u);
      g.fillStyle = '#e9e9e9'; g.fillRect(W - 120 * u, 70 * u, 110 * u, 130 * u);
      g.strokeStyle = '#222'; g.lineWidth = 1.2; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(W - 112 * u + i * 12 * u, 78 * u); g.lineTo(W - 100 * u + i * 9 * u, 190 * u); g.stroke(); }
      g.fillStyle = '#c9c94a'; g.fillRect(W - 130 * u, split - 160 * u, 120 * u, 120 * u);
      const card = { x: W * 0.22, y: 52 * u, w: W * 0.56, h: split - 120 * u };
      g.fillStyle = '#ffffff'; g.fillRect(card.x - 3, card.y - 3, card.w + 6, card.h + 6);
      hole(g, () => g.fillRect(card.x, card.y, card.w, card.h));
      g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(W * 0.3, card.y + card.h); g.lineTo(W * 0.16, split - 20 * u); g.lineTo(W * 0.62, split - 20 * u); g.closePath(); g.stroke();
      g.fillStyle = '#7a0a10'; g.fillRect(0, split, W, H - split);
      hole(g, () => g.fillRect(14 * u, split + 26 * u, W - 28 * u, H - split - 90 * u));
      g.fillStyle = '#ffd400'; g.fillRect(W - 52 * u, split + 70 * u, 30 * u, 40 * u);
    },
    front(g, W, H) {
      const u = unit(W, H);
      const split = H * 0.52;
      g.strokeStyle = '#2f6bff'; g.lineWidth = 3 * u;
      for (const [x, y, w, h] of [[0.2, 0.2, 0.22, 0.07], [0.55, 0.15, 0.24, 0.07], [0.86, 0.26, 0.2, 0.08], [0.36, 0.62, 0.42, 0.08], [0.74, 0.8, 0.2, 0.05], [-0.02, 0.92, 0.1, 0.1]] as number[][]) g.strokeRect(W * x, H * y, W * w, H * h);
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1; g.strokeRect(W * 0.36, 90 * u, W * 0.3, W * 0.3);
      void split;
    },
    sticker: simpleSticker('#2f6bff'),
  }],
};

// ---- 3. eyeglasses: a clear lens follows your face, everything else soft and blurred
function lemon(g: Ctx, x: number, y: number, r: number, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = '#ffd23d'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI); g.fill();
  g.fillStyle = '#fff3a8'; g.beginPath(); g.arc(0, 0, r * 0.86, 0, Math.PI); g.fill();
  g.strokeStyle = '#ffd23d'; g.lineWidth = r * 0.06;
  for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); g.stroke(); }
  g.restore();
}
/** a real pair of glasses lying diagonally: lens 1 around your face, lens 2 lower right */
function specs(W: number, H: number, _p?: Person) {
  // the glasses stay put, like in the reference; you move into the lens
  const R = Math.min(W * 0.27, H * 0.17), a = 0.72;
  const l1 = { x: W * 0.42, y: H * 0.3 };
  const d = R * 2.55;
  const l2 = { x: l1.x + Math.cos(a) * d, y: l1.y + Math.sin(a) * d };
  return { l1, l2, R, a };
}
function lensShape(g: Ctx, c: Pt, R: number, a: number) { g.moveTo(c.x + Math.cos(a) * R * 1.02, c.y + Math.sin(a) * R * 1.02); g.ellipse(c.x, c.y, R * 1.02, R * 0.9, a, 0, TAU); }
function drawSpecs(g: Ctx, sp: ReturnType<typeof specs>, u: number) {
  const { l1, l2, R, a } = sp;
  const rim = R * 0.085;
  const frameGrad = (c: Pt) => { const gr = g.createLinearGradient(c.x - R, c.y - R, c.x + R, c.y + R); gr.addColorStop(0, '#3a3a3e'); gr.addColorStop(0.35, '#0c0c0e'); gr.addColorStop(0.7, '#1c1c20'); gr.addColorStop(1, '#050506'); return gr; };
  g.save();
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 14 * u; g.shadowOffsetX = 4 * u; g.shadowOffsetY = 8 * u;
  // temples (arms), folded out past the top lens
  const ca = Math.cos(a), sa = Math.sin(a);
  const hinge = { x: l1.x - ca * R * 1.0 - sa * -R * 0.15, y: l1.y - sa * R * 1.0 + ca * -R * 0.15 };
  g.strokeStyle = '#111114'; g.lineCap = 'round';
  g.lineWidth = rim * 0.9; g.beginPath(); g.moveTo(hinge.x, hinge.y); g.quadraticCurveTo(hinge.x - ca * R * 0.4 + sa * R * 0.9, hinge.y - sa * R * 0.4 - ca * R * 0.9, hinge.x - ca * R * 0.2 + sa * R * 2.1, hinge.y - sa * R * 0.2 - ca * R * 2.1); g.stroke();
  const hinge2 = { x: l2.x + ca * R * 1.0 + sa * R * 0.15, y: l2.y + sa * R * 1.0 - ca * R * 0.15 };
  g.beginPath(); g.moveTo(hinge2.x, hinge2.y); g.quadraticCurveTo(hinge2.x + ca * R * 0.9, hinge2.y + sa * R * 0.9 - R * 0.3, hinge2.x + ca * R * 1.8 + sa * R * 0.4, hinge2.y + sa * R * 1.8 - R * 0.2); g.stroke();
  // rims
  for (const c of [l1, l2]) { g.strokeStyle = frameGrad(c); g.lineWidth = rim; g.beginPath(); lensShape(g, c, R, a); g.stroke(); }
  // bridge (keyhole curve) between the lenses
  const m = lerp(l1, l2, 0.5), bx = -sa, by = ca;
  g.strokeStyle = '#0e0e10'; g.lineWidth = rim * 0.85; g.beginPath();
  g.moveTo(m.x - ca * R * 0.3 - bx * R * 0.35, m.y - sa * R * 0.3 - by * R * 0.35);
  g.quadraticCurveTo(m.x - bx * R * 0.6, m.y - by * R * 0.6, m.x + ca * R * 0.3 - bx * R * 0.35, m.y + sa * R * 0.3 - by * R * 0.35); g.stroke();
  g.restore();
  // hinge studs + glints on the rims
  g.fillStyle = '#c9c9cf'; for (const h of [hinge, hinge2]) { g.beginPath(); g.arc(h.x, h.y, rim * 0.3, 0, TAU); g.fill(); }
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = rim * 0.18;
  for (const c of [l1, l2]) { g.beginPath(); g.ellipse(c.x, c.y, R * 1.02, R * 0.9, a, Math.PI * 1.1, Math.PI * 1.45); g.stroke(); }
  // nose pads
  for (const sd of [-1, 1]) { const c = { x: m.x + sd * ca * R * 0.42 + bx * R * 0.05, y: m.y + sd * sa * R * 0.42 + by * R * 0.05 }; g.fillStyle = 'rgba(235,240,245,.55)'; g.strokeStyle = 'rgba(160,170,180,.7)'; g.lineWidth = 1; g.beginPath(); g.ellipse(c.x, c.y, R * 0.07, R * 0.12, a, 0, TAU); g.fill(); g.stroke(); }
  // glass reflections inside each lens
  for (const c of [l1, l2]) {
    g.save(); g.beginPath(); lensShape(g, c, R * 0.96, a); g.clip();
    g.translate(c.x, c.y); g.rotate(a - 0.9);
    const gr = g.createLinearGradient(-R, 0, R, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,.18)'); gr.addColorStop(0.55, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-R, -R * 1.2, R * 2, R * 2.4);
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-R * 0.62, -R * 1.2, R * 0.12, R * 2.4);
    g.restore();
  }
}
const GLASSES: FrameSet = {
  id: 'glasses', name: '안경 렌즈', accent: 0x9fd2ff,
  looks: [{
    static: true, grade: 'milk',
    panels: (W, H) => [blurAround(W, H)],
    back(g, W, H, _t, p) {
      veil(g, W, H, 0.1);
      const sp = specs(W, H, p);
      hole(g, () => { for (const c of [sp.l1, sp.l2]) { g.beginPath(); lensShape(g, c, sp.R * 0.97, sp.a); g.fill(); } });
    },
    front(g, W, H, _t, p) {
      const u = unit(W, H);
      const sp = specs(W, H, p);
      g.save(); g.beginPath(); g.rect(0, 0, W, H); lensShape(g, sp.l1, sp.R, sp.a); lensShape(g, sp.l2, sp.R, sp.a); g.clip('evenodd');
      g.fillStyle = 'rgba(140,215,90,.72)'; g.beginPath(); g.arc(sp.l1.x - sp.R * 0.6, sp.l1.y + sp.R * 0.2, sp.R * 1.25, 0, TAU); g.fill(); g.restore();
      drawSpecs(g, sp, u);
      lemon(g, W * 0.84, H * 0.86, 46 * u, 0.5);
      lemon(g, W * 0.95, H * 0.62, 30 * u, -0.4);
    },
    sticker: simpleSticker('#ffd23d'),
  }],
};

// ---- 4. nine tiles, each a different art effect, over a blurred background
function grid9(W: number, H: number) {
  const s = Math.min(W * 0.9, H * 0.6), x0 = (W - s) / 2, y0 = Math.max(70, H * 0.42 - s / 2), c = s / 3;
  return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ x: x0 + (i % 3) * c + ((i * 7) % 5 - 2), y: y0 + Math.floor(i / 3) * c + ((i * 3) % 5 - 2), w: c, h: c }));
}
const GRID9: FrameSet = {
  id: 'grid9', name: '아트 타일', accent: 0x3f5fff,
  looks: [{
    static: true, grade: 'soft',
    panels(W, H) {
      const tones = [6, 0, 4, 7, 0, 6, 9, 10, 3];
      return [blurAround(W, H), ...grid9(W, H).map((r, i) => ({ rect: r, src: r, tone: tones[i] }))];
    },
    back(g, W, H) {
      veil(g, W, H, 0.05);
      const gs = grid9(W, H);
      hole(g, () => gs.forEach((r) => g.fillRect(r.x, r.y, r.w, r.h)));
    },
    front(g, W, H) {
      const gs = grid9(W, H);
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
      gs.forEach((r) => g.strokeRect(r.x, r.y, r.w, r.h));
      void W; void H;
    },
    sticker: simpleSticker('#3f5fff'),
  }],
};

// ---- 5. personality labels fanning out from your head + a little cartoon of you
/** colors sampled from the camera (hair, skin, top), updated by the app */
export const personColors = { hair: '#2a1d1a', skin: '#f2c9ad', top: '#f4d3e6', bottom: '#2c2c34', hat: '#2a1d1a' };
let chibiPose = 0;
function rgbOf(c: string): number[] {
  if (c.startsWith('#')) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  return (c.match(/\d+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number);
}
/** k > 0 lightens toward white, k < 0 darkens toward black */
function tone(c: string, k: number) {
  const [r, g, b] = rgbOf(c), t = k > 0 ? 255 : 0, a = Math.abs(k);
  return `rgb(${Math.round(r + (t - r) * a)},${Math.round(g + (t - g) * a)},${Math.round(b + (t - b) * a)})`;
}
const cdist = (a: string, b: string) => { const x = rgbOf(a), y = rgbOf(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
/** soft 3D look: lit from the upper left, darker rim, glossy hotspot */
function ball(g: Ctx, x: number, y: number, rx: number, ry: number, col: string, gloss = 0.25) {
  const gr = g.createRadialGradient(x - rx * 0.35, y - ry * 0.4, Math.min(rx, ry) * 0.05, x, y, Math.max(rx, ry) * 1.05);
  gr.addColorStop(0, tone(col, 0.35)); gr.addColorStop(0.55, col); gr.addColorStop(1, tone(col, -0.35));
  g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  if (gloss) { g.fillStyle = `rgba(255,255,255,${gloss})`; g.beginPath(); g.ellipse(x - rx * 0.35, y - ry * 0.45, rx * 0.28, ry * 0.16, -0.5, 0, TAU); g.fill(); }
}
function capsule(g: Ctx, x1: number, y1: number, x2: number, y2: number, w: number, col: string) {
  const ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
  g.save(); g.translate(x1, y1); g.rotate(ang);
  const gr = g.createLinearGradient(0, -w / 2, 0, w / 2); gr.addColorStop(0, tone(col, 0.3)); gr.addColorStop(0.5, col); gr.addColorStop(1, tone(col, -0.35));
  g.fillStyle = gr; rr(g, -w / 2, -w / 2, len + w, w, w / 2); g.fill();
  g.restore();
}
/** a little 3D-rendered vinyl-toy version of the person, using colours sampled from the camera */
function chibi(g: Ctx, x: number, y: number, s: number, pose: number, c: typeof personColors) {
  g.save(); g.translate(x, y);
  const P = [
    [[-0.5, 0.38], [0.5, -0.3], [-0.16, 0.98], [0.18, 0.98], 0],
    [[-0.46, 0.48], [0.42, -0.36], [-0.3, 0.95], [0.3, 0.98], 0.08],
    [[-0.56, -0.22], [0.56, -0.22], [-0.3, 0.86], [0.3, 0.86], 0],
    [[-0.52, 0.12], [0.55, 0.34], [-0.42, 0.9], [0.38, 0.98], -0.12],
    [[-0.3, 0.5], [0.72, 0.08], [-0.16, 0.98], [0.18, 0.98], 0.04],
  ][pose % 5] as [number[], number[], number[], number[], number];
  // ground shadow
  const sh = g.createRadialGradient(0, s * 1.02, 0, 0, s * 1.02, s * 0.45); sh.addColorStop(0, 'rgba(0,0,0,.28)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(0, s * 1.02, s * 0.45, s * 0.1, 0, 0, TAU); g.fill();
  g.rotate(P[4]);
  // legs + shoes
  capsule(g, -0.11 * s, 0.6 * s, P[2][0] * s, P[2][1] * s - 0.04 * s, s * 0.12, c.skin);
  capsule(g, 0.11 * s, 0.6 * s, P[3][0] * s, P[3][1] * s - 0.04 * s, s * 0.12, c.skin);
  for (const q of [P[2], P[3]]) ball(g, q[0] * s, q[1] * s, s * 0.1, s * 0.065, '#4a3a3a', 0.35);
  // skirt/pants + top as rounded volumes
  const bot = g.createLinearGradient(-s * 0.3, 0, s * 0.3, 0); bot.addColorStop(0, tone(c.bottom, 0.25)); bot.addColorStop(0.5, c.bottom); bot.addColorStop(1, tone(c.bottom, -0.35));
  g.fillStyle = bot; g.beginPath(); g.moveTo(-s * 0.22, s * 0.45); g.lineTo(s * 0.22, s * 0.45); g.quadraticCurveTo(s * 0.32, s * 0.6, s * 0.3, s * 0.68); g.quadraticCurveTo(0, s * 0.74, -s * 0.3, s * 0.68); g.quadraticCurveTo(-s * 0.32, s * 0.6, -s * 0.22, s * 0.45); g.fill();
  capsule(g, -0.19 * s, 0.27 * s, P[0][0] * s, P[0][1] * s, s * 0.11, c.top);
  capsule(g, 0.19 * s, 0.27 * s, P[1][0] * s, P[1][1] * s, s * 0.11, c.top);
  for (const q of [P[0], P[1]]) ball(g, q[0] * s, q[1] * s, s * 0.065, s * 0.065, c.skin, 0.2);
  const top = g.createLinearGradient(-s * 0.26, 0, s * 0.26, 0); top.addColorStop(0, tone(c.top, 0.3)); top.addColorStop(0.45, c.top); top.addColorStop(1, tone(c.top, -0.3));
  g.fillStyle = top; rr(g, -s * 0.24, s * 0.18, s * 0.48, s * 0.32, s * 0.13); g.fill();
  g.fillStyle = 'rgba(255,255,255,.22)'; rr(g, -s * 0.17, s * 0.22, s * 0.1, s * 0.2, s * 0.05); g.fill();
  // back hair volume
  ball(g, 0, -s * 0.12, s * 0.47, s * 0.5, c.hair, 0);
  capsule(g, -0.36 * s, -0.1 * s, -0.38 * s, 0.25 * s, s * 0.2, c.hair); capsule(g, 0.36 * s, -0.1 * s, 0.38 * s, 0.25 * s, s * 0.2, c.hair);
  // neck + face sphere
  capsule(g, 0, 0.12 * s, 0, 0.2 * s, s * 0.1, tone(c.skin, -0.08));
  ball(g, 0, -s * 0.1, s * 0.37, s * 0.34, tone(c.skin, 0.12), 0.18);
  // eyes: big glossy
  for (const ex of [-0.14, 0.14]) {
    const ix = ex * s, iy = -s * 0.06;
    const ir = g.createLinearGradient(0, iy - s * 0.08, 0, iy + s * 0.08); ir.addColorStop(0, '#1a1010'); ir.addColorStop(1, '#6a4030');
    g.fillStyle = ir; g.beginPath(); g.ellipse(ix, iy, s * 0.065, s * 0.085, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(ix - s * 0.02, iy - s * 0.035, s * 0.024, 0, TAU); g.fill(); g.beginPath(); g.arc(ix + s * 0.02, iy + s * 0.03, s * 0.011, 0, TAU); g.fill();
  }
  g.fillStyle = 'rgba(255,110,130,.35)'; for (const ex of [-0.23, 0.23]) { g.beginPath(); g.ellipse(ex * s, s * 0.04, s * 0.06, s * 0.03, 0, 0, TAU); g.fill(); }
  g.strokeStyle = '#8a3a40'; g.lineWidth = s * 0.018; g.lineCap = 'round'; g.beginPath(); g.arc(0, s * 0.06, s * 0.03, 0.2, Math.PI - 0.2); g.stroke();
  // bangs with a shine band
  const bang = g.createLinearGradient(0, -s * 0.48, 0, -s * 0.12); bang.addColorStop(0, tone(c.hair, 0.2)); bang.addColorStop(1, tone(c.hair, -0.2));
  g.fillStyle = bang; g.beginPath(); g.moveTo(-s * 0.4, -s * 0.1); g.quadraticCurveTo(-s * 0.36, -s * 0.5, 0, -s * 0.5); g.quadraticCurveTo(s * 0.36, -s * 0.5, s * 0.4, -s * 0.1);
  g.quadraticCurveTo(s * 0.26, -s * 0.2, s * 0.18, -s * 0.15); g.quadraticCurveTo(s * 0.08, -s * 0.22, 0, -s * 0.16); g.quadraticCurveTo(-s * 0.1, -s * 0.22, -s * 0.2, -s * 0.15); g.quadraticCurveTo(-s * 0.28, -s * 0.2, -s * 0.4, -s * 0.1); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = s * 0.03; g.beginPath(); g.arc(0, -s * 0.12, s * 0.3, Math.PI * 1.2, Math.PI * 1.55); g.stroke();
  // a cap if the colour above the forehead isn't hair or skin
  if (cdist(c.hat, c.hair) > 70 && cdist(c.hat, c.skin) > 50) {
    const capG = g.createRadialGradient(-s * 0.12, -s * 0.5, s * 0.02, 0, -s * 0.36, s * 0.45); capG.addColorStop(0, tone(c.hat, 0.35)); capG.addColorStop(0.6, c.hat); capG.addColorStop(1, tone(c.hat, -0.3));
    g.fillStyle = capG; g.beginPath(); g.ellipse(0, -s * 0.3, s * 0.41, s * 0.3, 0, Math.PI, 0); g.fill();
    g.fillStyle = tone(c.hat, -0.12); g.beginPath(); g.ellipse(s * 0.05, -s * 0.3, s * 0.5, s * 0.08, -0.05, 0, Math.PI); g.fill();
    g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.ellipse(-s * 0.15, -s * 0.48, s * 0.1, s * 0.05, -0.4, 0, TAU); g.fill();
  }
  g.restore();
}
const TRAIT_WORDS = ['겁쟁이', '칭찬에 약함', '리듬 타며 걷기', '화나면 울어요', '귀엽게 걷기', '잠꼬대 장인', '패셔니스타', '셀카 장인', '낯가림 심함', '밤샘 전문', '노래방 마이크 독점', '길치', '웃음 많음', '카페 투어러', '고양이 집사', '디저트 배 따로', '계획형', '즉흥 여행러', '플레이리스트 부자', '사진 보정 장인', '애교 만렙', '눈물 많음', '산책 러버', '꾸안꾸'];
const TRAIT_TYPES = ['열정적', '엉뚱함', '다정함', '로맨틱', '느긋함', '호기심', '자유로움', '꼼꼼함'];
const TRAIT_DESC = ['감성이 풍부하고 다정해요.\n예쁜 걸 보면 지나치지 못해요.', '새로운 걸 좋아하고\n친구들 사이 분위기 메이커예요.', '조용하지만 속이 깊어요.\n좋아하는 건 끝까지 파요.', '즉흥적이고 유쾌해요.\n오늘의 기분이 제일 중요해요.', '꼼꼼하고 센스 있어요.\n작은 것도 잘 챙겨줘요.'];
let traitPick = { words: TRAIT_WORDS.slice(0, 7), types: TRAIT_TYPES.slice(0, 3), desc: TRAIT_DESC[0] };
function pickTraits() {
  const sh = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);
  traitPick = { words: sh(TRAIT_WORDS).slice(0, 7), types: sh(TRAIT_TYPES).slice(0, 3), desc: TRAIT_DESC[Math.floor(Math.random() * TRAIT_DESC.length)] };
}
function traitPill(g: Ctx, x: number, y: number, rot: number, u: number, label: string) {
  g.save(); g.translate(x, y); g.rotate(rot);
  const h = 30 * u;
  g.font = UI_FONT.replace('700', '800').replace('{s}', String(Math.round(13 * u)));
  const w = g.measureText(label).width + h * 1.5;
  shadowed(g, 6, 2, 'rgba(0,0,0,.25)', () => { g.fillStyle = '#fff4d6'; rr(g, 0, -h / 2, w, h, h / 2); g.fill(); });
  g.strokeStyle = '#3b2a10'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(h * 0.55, 0, h * 0.22, 0, TAU); g.stroke();
  g.fillStyle = '#3b2a10'; g.beginPath(); g.arc(h * 0.55, 0, h * 0.08, 0, TAU); g.fill();
  uiText(g, label, h, 1 * u, 13 * u, '#2b2116', 'left', 800);
  g.restore();
}
const TRAITS: FrameSet = {
  id: 'traits', name: '성격 카드', accent: 0x7fe0e0,
  looks: [{
    face: true, grade: 'soft', onApply: () => { chibiPose = Math.floor(Math.random() * 5); pickTraits(); },
    back: () => {},
    front(g, W, H, _t, p) {
      const u = unit(W, H);
      // info card with random traits
      const cx = 14 * u, cy = 60 * u, cw = 190 * u, ch = 140 * u;
      shadowed(g, 8, 3, 'rgba(0,0,0,.25)', () => { g.fillStyle = '#fff8ea'; rr(g, cx, cy, cw, ch, 24 * u); g.fill(); });
      g.fillStyle = '#f0a020'; rr(g, cx + cw / 2 - 40 * u, cy + 8 * u, 80 * u, 20 * u, 10 * u); g.fill();
      uiText(g, '성향', cx + cw / 2, cy + 18.5 * u, 12 * u, '#ffffff', 'center', 800);
      traitPick.types.forEach((t, k) => {
        g.font = UI_FONT.replace('{s}', String(Math.round(11 * u))); const tw = g.measureText(t).width + 16 * u;
        const px = cx + 12 * u, py = cy + 40 * u + k * 22 * u;
        g.fillStyle = '#f0a020'; rr(g, px, py, tw, 18 * u, 9 * u); g.fill();
        uiText(g, t, px + tw / 2, py + 9.5 * u, 11 * u, '#ffffff', 'center', 700);
      });
      traitPick.desc.split('\n').forEach((l, k) => uiText(g, l, cx + 80 * u, cy + 52 * u + k * 17 * u, 10.5 * u, '#3b2a10', 'left', 600));
      g.fillStyle = '#fbe3b8'; rr(g, cx + 10 * u, cy + ch - 34 * u, cw - 20 * u, 26 * u, 13 * u); g.fill();
      uiText(g, '오늘의 무드 · ' + traitPick.words[0], cx + cw / 2, cy + ch - 21 * u, 11 * u, '#7a5a20', 'center', 700);
      // pills fanning out from the head
      const o = { x: p.face.x + p.r * 0.6, y: p.top.y };
      for (let i = 0; i < 7; i++) {
        const a = -1.35 + i * 0.32;
        const d = p.r * 1.4 + i * 4 * u;
        traitPill(g, o.x + Math.cos(a) * d, o.y + Math.sin(a) * d + p.r * 0.6, a * 0.9, u, traitPick.words[i]);
      }
      for (const [x, y, s] of [[0.15, 0.3, 14], [0.1, 0.38, 10], [0.88, 0.22, 12], [0.9, 0.75, 30], [0.75, 0.88, 40], [0.22, 0.86, 10]] as number[][]) star3d(g, W * x, H * y, s * u, 0.1, '#7fe0e0', '#3aa8a8');
      chibi(g, Math.max(W * 0.16, 70 * u), H - 150 * u, 100 * u, chibiPose, personColors);
      for (let i = 0; i < 4; i++) { g.save(); g.translate(W * 0.08 + i * 14 * u, H * 0.9 + (i % 2) * 16 * u); starSticker(g, i, '#ffd23d', (7 + i * 2) * u); g.restore(); }
    },
    sticker: (g, kind, seed) => (kind === 'heart' ? heartSticker(g, '#7fe0e0', 24) : star3d(g, 0, 0, 14, seed % 1, '#7fe0e0', '#3aa8a8')),
  }],
};

// ---- 6. photo long-press menu: your photo as a card over a dark blurred screen
const PM_A = 736 / 1308, PM_CARD: [number, number, number, number] = [126 / 736, 156 / 1308, 632 / 736, 670 / 1308];
const PHOTOMENU: FrameSet = {
  id: 'photoMenu', name: '사진 메뉴', accent: 0x9a9aa2,
  looks: [{
    static: true, grade: 'milk',
    panels(W, H) { const r = sub(refPlace(W, H, PM_A), ...PM_CARD); return [{ rect: r, src: coverSrc(W, H, r), tone: 1, inHoles: true }]; },
    back(g, W, H) { drawRef(g, W, H, 'photomenu', PM_A); },
    sticker: simpleSticker('#ffffff'),
  }],
};

// ---- 7. music widget with a cable, white line-art headphones on your head, dotted doodles
function dotPath(g: Ctx, pts: Pt[], gap: number, r: number) {
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], d = Math.hypot(b.x - a.x, b.y - a.y);
    for (let k = 0; k < d; k += gap) { g.beginPath(); g.arc(a.x + ((b.x - a.x) * k) / d, a.y + ((b.y - a.y) * k) / d, r, 0, TAU); g.fill(); }
  }
}
const WG_A = 736 / 920;
const WIDGET: FrameSet = {
  id: 'widget', name: '뮤직 위젯', accent: 0x222222,
  looks: [{
    face: true, body: false, grade: 'soft',
    back: () => {},
    front(g, W, H, _t, p) {
      // the original widget, cable, stars, doodles, photo frame and plush sticker, as they are in the reference
      drawRef(g, W, H, 'widget', WG_A, false);
      refImg('widget');
      // line-art headphones that follow your head: band over the crown, cups on the ears
      const L = onFace(p, -1.12, -0.2), R = onFace(p, 1.12, -0.2), top = onFace(p, 0, -1.95);
      const cw = p.r * 0.3, chh = p.r * 0.46;
      g.save(); g.lineCap = 'round';
      const band = () => { g.beginPath(); g.moveTo(L.x, L.y - chh * 0.6); g.bezierCurveTo(L.x - p.r * 0.1, top.y, R.x + p.r * 0.1, top.y, R.x, R.y - chh * 0.6); g.stroke(); };
      g.strokeStyle = '#1a1a1a'; g.lineWidth = p.r * 0.13; band();
      g.strokeStyle = '#ffffff'; g.lineWidth = p.r * 0.085; band();
      for (const c of [L, R]) {
        g.save(); g.translate(c.x, c.y); g.rotate(p.tilt);
        g.fillStyle = '#ffffff'; g.strokeStyle = '#1a1a1a'; g.lineWidth = p.r * 0.025;
        g.beginPath(); g.ellipse(0, 0, cw, chh, 0, 0, TAU); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(0, 0, cw * 0.62, chh * 0.7, 0, 0, TAU); g.stroke();
        g.restore();
      }
      g.restore();
    },
    sticker: simpleSticker('#ffffff'),
  }],
};

// ---- 8. compact digital camera: you pop out of its screen, the scene behind fades
function camRect(W: number, H: number) {
  const w = W * 0.9, h = w * 0.62;
  return { x: (W - w) / 2, y: H * 0.42, w, h };
}
function butterfly(g: Ctx, x: number, y: number, s: number, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot);
  const gr = g.createLinearGradient(-s, -s, s, s); gr.addColorStop(0, '#b8e070'); gr.addColorStop(1, '#3f7a28');
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(-s * 0.45, -s * 0.2, s * 0.5, s * 0.32, -0.5, 0, TAU); g.ellipse(s * 0.45, -s * 0.2, s * 0.5, s * 0.32, 0.5, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(-s * 0.3, s * 0.25, s * 0.3, s * 0.22, 0.4, 0, TAU); g.ellipse(s * 0.3, s * 0.25, s * 0.3, s * 0.22, -0.4, 0, TAU); g.fill();
  g.fillStyle = '#2a3a1a'; g.fillRect(-s * 0.04, -s * 0.4, s * 0.08, s * 0.8);
  g.restore();
}
function gingham(g: Ctx, x: number, y: number, s: number) {
  g.save(); g.translate(x, y); g.rotate(-0.3);
  const loop = (dir: number) => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(dir * s, -s * 0.8, dir * s * 1.2, s * 0.4, 0, 0); g.fill(); };
  const pat = g.createPattern((() => { const c = document.createElement('canvas'); c.width = c.height = 8; const q = c.getContext('2d')!; q.fillStyle = '#f4f8ec'; q.fillRect(0, 0, 8, 8); q.fillStyle = 'rgba(60,110,40,.55)'; q.fillRect(0, 0, 4, 8); q.fillRect(0, 0, 8, 4); return c; })(), 'repeat')!;
  g.fillStyle = pat; loop(-1); loop(1);
  g.beginPath(); g.moveTo(-s * 0.1, 0); g.lineTo(-s * 0.5, s * 1.1); g.lineTo(-s * 0.2, s * 1.0); g.lineTo(0, s * 0.1); g.lineTo(s * 0.3, s * 1.1); g.lineTo(s * 0.55, s); g.lineTo(s * 0.1, 0); g.fill();
  g.fillStyle = '#4f7a30'; g.beginPath(); g.arc(0, 0, s * 0.16, 0, TAU); g.fill();
  g.restore();
}
const DIGICAM: FrameSet = {
  id: 'digicam', name: '디카 화면', accent: 0xc0c4cc,
  looks: [{
    static: true, grade: 'milk', popOut: true,
    back(g, W, H) {
      const u = unit(W, H);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, W, H);
      const c = camRect(W, H);
      shadowed(g, 18, 8, 'rgba(0,0,0,.35)', () => {
        const gr = g.createLinearGradient(c.x, c.y, c.x, c.y + c.h); gr.addColorStop(0, '#f4f5f7'); gr.addColorStop(0.5, '#c9ccd2'); gr.addColorStop(1, '#e6e8ec');
        g.fillStyle = gr; rr(g, c.x, c.y, c.w, c.h, 18 * u); g.fill();
      });
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; rr(g, c.x + 3, c.y + 3, c.w - 6, c.h - 6, 16 * u); g.stroke();
      const sw = c.w * 0.6, sh = c.h * 0.74, sx = c.x + c.w * 0.06, sy = c.y + c.h * 0.13;
      g.fillStyle = '#1a1a1c'; rr(g, sx - 6 * u, sy - 6 * u, sw + 12 * u, sh + 12 * u, 8 * u); g.fill();
      hole(g, () => g.fillRect(sx, sy, sw, sh));
      const bx = c.x + c.w * 0.72;
      g.fillStyle = '#b8bcc4'; rr(g, bx, sy, 22 * u, 60 * u, 6 * u); g.fill();
      g.fillStyle = '#e8eaee'; rr(g, bx + 4 * u, sy + 8 * u, 14 * u, 22 * u, 4 * u); g.fill();
      const dial = { x: c.x + c.w * 0.86, y: sy + 24 * u };
      g.fillStyle = '#d9dce2'; g.beginPath(); g.arc(dial.x, dial.y, 26 * u, 0, TAU); g.fill(); g.strokeStyle = '#9aa0a8'; g.stroke();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.fillStyle = '#7a8088'; g.fillRect(dial.x + Math.cos(a) * 20 * u - 1, dial.y + Math.sin(a) * 20 * u - 1, 2, 2); }
      for (let i = 0; i < 6; i++) { g.fillStyle = '#3a3a3e'; g.beginPath(); g.arc(c.x + c.w * 0.82 + (i % 3) * 8 * u, sy + 70 * u + Math.floor(i / 3) * 8 * u, 2 * u, 0, TAU); g.fill(); }
      const pad = { x: c.x + c.w * 0.85, y: c.y + c.h * 0.66 };
      g.fillStyle = '#c4c8ce'; g.beginPath(); g.arc(pad.x, pad.y, 30 * u, 0, TAU); g.fill();
      g.fillStyle = '#eef0f3'; g.beginPath(); g.arc(pad.x, pad.y, 13 * u, 0, TAU); g.fill();
      g.fillStyle = '#d04040'; rr(g, bx, c.y + c.h * 0.6, 16 * u, 10 * u, 3 * u); g.fill();
    },
    front(g, W, H) {
      const u = unit(W, H);
      const c = camRect(W, H);
      gingham(g, c.x + c.w * 0.78, c.y - 6 * u, 34 * u);
      butterfly(g, W * 0.78, H * 0.18, 28 * u, 0.3);
      butterfly(g, W * 0.5, H * 0.26, 22 * u, -0.5);
      g.strokeStyle = '#ffffff'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(c.x + 40 * u, c.y + c.h + 10 * u); g.quadraticCurveTo(c.x + 50 * u, c.y + c.h + 40 * u, c.x + 80 * u, c.y + c.h + 46 * u); g.stroke();
      g.beginPath(); g.moveTo(c.x + 70 * u, c.y + c.h + 38 * u); g.lineTo(c.x + 80 * u, c.y + c.h + 46 * u); g.lineTo(c.x + 70 * u, c.y + c.h + 52 * u); g.stroke();
    },
    sticker: (g, kind, seed) => (kind === 'heart' ? heartSticker(g, '#9fd070', 24) : butterfly(g, 0, 0, 16, seed % 1)),
  }],
};

// ---- 9. chat long-press: reaction bar, your photo as the message, action menu
function reactIcons(g: Ctx, x: number, y: number, s: number) {
  const gap = s * 1.45;
  // lips
  g.fillStyle = '#e0202a'; g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.28, 0, 0, TAU); g.fill(); g.fillStyle = '#8a0f15'; g.fillRect(x - s * 0.4, y - 1, s * 0.8, 2);
  // cloud
  let cx = x + gap; g.fillStyle = '#ffffff'; g.strokeStyle = '#333'; g.lineWidth = 1.3;
  g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.moveTo(cx + Math.cos(a) * s * 0.3 + s * 0.18, cy(a)); g.arc(cx + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.2, s * 0.18, 0, TAU); } g.fill(); g.stroke();
  function cy(a: number) { return y + Math.sin(a) * s * 0.2; }
  // 8-ball
  cx += gap; g.fillStyle = '#111'; g.beginPath(); g.arc(cx, y, s * 0.45, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, y, s * 0.2, 0, TAU); g.fill();
  // cherries
  cx += gap; g.strokeStyle = '#3a7a20'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - s * 0.2, y + s * 0.1); g.quadraticCurveTo(cx, y - s * 0.5, cx + s * 0.1, y - s * 0.45); g.moveTo(cx + s * 0.2, y + s * 0.1); g.quadraticCurveTo(cx + s * 0.1, y - s * 0.3, cx + s * 0.1, y - s * 0.45); g.stroke();
  g.fillStyle = '#d0102a'; g.beginPath(); g.arc(cx - s * 0.2, y + s * 0.2, s * 0.2, 0, TAU); g.arc(cx + s * 0.2, y + s * 0.2, s * 0.2, 0, TAU); g.fill();
  // clapper
  cx += gap; g.fillStyle = '#1a1a1a'; g.fillRect(cx - s * 0.4, y - s * 0.15, s * 0.8, s * 0.5); g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(cx - s * 0.4 + i * s * 0.22, y - s * 0.35, s * 0.1, s * 0.16);
  // envelope
  cx += gap; g.fillStyle = '#f4f4f6'; g.fillRect(cx - s * 0.42, y - s * 0.28, s * 0.84, s * 0.56); g.strokeStyle = '#aaa'; g.beginPath(); g.moveTo(cx - s * 0.42, y - s * 0.28); g.lineTo(cx, y + s * 0.05); g.lineTo(cx + s * 0.42, y - s * 0.28); g.stroke();
  // plus
  cx += gap; g.strokeStyle = '#999'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - s * 0.3, y); g.lineTo(cx + s * 0.3, y); g.moveTo(cx, y - s * 0.3); g.lineTo(cx, y + s * 0.3); g.stroke();
}
const CHAT_A = 736 / 1270, CHAT_SLOT: [number, number, number, number] = [0.534, 0.301, 0.976, 0.639];
const CHAT: FrameSet = {
  id: 'chatReact', name: '메시지 반응', accent: 0xff3b6b,
  looks: [{
    static: true, grade: 'milk', mask: true,
    // the whole picture, cut out around you, laid into the message slot
    panels(W, H, p) {
      const slot = sub(refPlace(W, H, CHAT_A), ...CHAT_SLOT);
      // the whole person (head to the bottom of the picture), fitted into the slot
      const top = Math.max(0, p.top.y - p.r * 0.5), h = H - top, a = slot.w / slot.h;
      let w = h * a, sh = h; if (w > W) { w = W; sh = W / a; }
      const src = { x: clamp(p.chest.x - w / 2, 0, W - w), y: top, w, h: sh };
      return [{ rect: slot, src, tone: 0, cutout: true }];
    },
    back(g, W, H) {
      const u = unit(W, H);
      const r = drawRef(g, W, H, 'chat', CHAT_A);
      const slot = sub(r, ...CHAT_SLOT);
      g.fillStyle = '#ececf0'; rr(g, slot.x, slot.y, slot.w, slot.h, 18 * u); g.fill();
    },
    sticker: (g, kind, seed) => (kind === 'heart' ? heartSticker(g, '#e0202a', 26) : reactIcons(g, 0, 0, 0 * seed + 10)),
  }],
};

// ---------------------------------------------------------------- reference images used as-is (screen templates)
const refImgs: Record<string, HTMLImageElement> = {};
function refImg(name: string) {
  let im = refImgs[name];
  if (!im) { im = refImgs[name] = new Image(); im.onload = () => { assets.version++; }; im.src = `${import.meta.env.BASE_URL}refs/${name}.png`; }
  return im.complete && im.naturalWidth ? im : null;
}
/** where the template sits on screen: fitted whole ("contain"), centred */
function refPlace(W: number, H: number, aspect: number): Rect {
  let w = W, h = W / aspect; if (h > H) { h = H; w = H * aspect; }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
/** draw the template; the leftover margins get a blurred, stretched copy so nothing looks cut */
function drawRef(g: Ctx, W: number, H: number, name: string, aspect: number, fill = true): Rect {
  const r = refPlace(W, H, aspect), im = refImg(name);
  if (!im) return r;
  if (fill && (r.w < W - 1 || r.h < H - 1)) {
    g.save(); g.filter = 'blur(28px)'; const k = Math.max(W / r.w, H / r.h) * 1.15; g.drawImage(im, (W - r.w * k) / 2, (H - r.h * k) / 2, r.w * k, r.h * k); g.restore();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fillRect(r.x, r.y, r.w, r.h); g.restore();
  }
  g.drawImage(im, r.x, r.y, r.w, r.h);
  return r;
}
const sub = (r: Rect, x0: number, y0: number, x1: number, y1: number): Rect => ({ x: r.x + r.w * x0, y: r.y + r.h * y0, w: r.w * (x1 - x0), h: r.h * (y1 - y0) });
/** the whole camera picture fitted inside rect r ("contain") */
function containSrc(W: number, H: number, r: Rect): { rect: Rect; src: Rect } {
  const a = W / H; let w = r.w, h = r.w / a; if (h > r.h) { h = r.h; w = r.h * a; }
  return { rect: { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }, src: FULL(W, H) };
}

// ---- 10. photo app "for you": a big rounded memory card
const FY_A = 735 / 980, FY_SLOT: [number, number, number, number] = [0.111, 0.193, 0.893, 0.793];
const FORYOU: FrameSet = {
  id: 'forYou', name: '추억 카드', accent: 0x2f8bff,
  looks: [{
    static: true, grade: 'milk',
    panels(W, H) { const r = sub(refPlace(W, H, FY_A), ...FY_SLOT); return [{ rect: r, src: coverSrc(W, H, r), tone: 0, inHoles: true }]; },
    back(g, W, H) { drawRef(g, W, H, 'foryou', FY_A); },
    sticker: simpleSticker('#2f8bff'),
  }],
};

// ---- 11. cream star bands, diagonal-line photo texture, cute stickers
const CUTESTAR: FrameSet = {
  id: 'cuteStar', name: '크림 스타', accent: 0xf6e7a8,
  looks: [{
    static: true, grade: 'milk',
    back(g, W, H) {
      const u = unit(W, H);
      const band = (y: number, h: number) => {
        g.fillStyle = '#fbf3d0'; g.fillRect(0, y, W, h);
        for (let yy = y + 18 * u; yy < y + h; yy += 40 * u) for (let xx = ((yy / (40 * u)) % 2) * 26 * u + 14 * u; xx < W; xx += 52 * u) { g.save(); g.translate(xx, yy); starSticker(g, 0, '#e8d9a0', 9 * u); g.restore(); }
      };
      band(0, H * 0.13); band(H * 0.87, H * 0.13);
      g.save(); g.beginPath(); g.rect(0, H * 0.13, W, H * 0.74); g.clip();
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1.2;
      for (let d = -H; d < W + H; d += 5) { g.beginPath(); g.moveTo(d, H * 0.13); g.lineTo(d - H, H * 0.13 + H); g.stroke(); }
      g.restore();
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, H * 0.5 - 1, W, 2);
    },
    front(g, W, H) {
      const u = unit(W, H);
      for (const [x, y, s] of [[0.28, 0.2, 22], [0.93, 0.36, 14], [0.36, 0.48, 18], [0.16, 0.76, 14], [0.7, 0.8, 16], [0.92, 0.7, 18]] as number[][]) { g.save(); g.translate(W * x, H * y); starSticker(g, 0, '#ffffff', s * u); g.restore(); }
      // heart frame (empty) and paw square
      g.save(); g.translate(W * 0.17, H * 0.53); heartPath(g, 0, 0, 120 * u); g.fillStyle = 'rgba(255,248,214,.85)'; g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 6 * u; g.stroke();
      g.strokeStyle = '#f3e6a0'; g.lineWidth = 2 * u; heartPath(g, 0, 0, 104 * u); g.stroke(); starSticker(g, 0, '#f7d76a', 14 * u); g.restore();
      g.fillStyle = '#fff6c4'; rr(g, W * 0.1, H * 0.44, 60 * u, 24 * u, 10 * u); g.fill(); g.fillStyle = '#e0c860'; rr(g, W * 0.1 + 10 * u, H * 0.44 + 9 * u, 40 * u, 6 * u, 3 * u); g.fill();
      const px = W - 120 * u, py = H * 0.82;
      g.fillStyle = '#ffe66d'; g.fillRect(px, py, 56 * u, 56 * u);
      halftoneDots(g, px, py, 56 * u, 56 * u, 'rgba(200,160,40,.3)', 6 * u);
      g.fillStyle = '#6a4a2a';
      for (const [x, y] of [[px + 18 * u, py + 20 * u], [px + 38 * u, py + 40 * u]]) { g.beginPath(); g.ellipse(x, y + 4 * u, 6 * u, 5 * u, 0, 0, TAU); g.fill(); for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x - 6 * u + k * 6 * u, y - 4 * u, 2.4 * u, 0, TAU); g.fill(); } }
      g.fillStyle = '#ffffff'; g.strokeStyle = '#e8e8e8'; rr(g, W - 70 * u, 14 * u, 56 * u, 56 * u, 6 * u); g.fill(); g.stroke();
      sparkle(g, W - 42 * u, 42 * u, 12 * u, '#e8c860');
      g.fillStyle = 'rgba(255,255,255,.9)'; rr(g, 30 * u, H - 64 * u, 150 * u, 34 * u, 8 * u); g.fill();
      g.strokeStyle = '#999'; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(40 * u, H - 47 * u); g.lineTo(64 * u, H - 47 * u); g.stroke();
      for (const x of [38, 66]) { g.beginPath(); g.arc(x * u, H - 50 * u, 3 * u, 0, TAU); g.arc(x * u, H - 44 * u, 3 * u, 0, TAU); g.stroke(); }
      lines(g, 76 * u, H - 51 * u, 90 * u, 1, 8, '#9a9aa0', 6 * u);
    },
    sticker: simpleSticker('#f7d76a'),
  }],
};

// ---- 12. life-sim build screen: pie menu pills around you, toolbar, needs panel
const UI_FONT = "700 {s}px system-ui, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
function uiText(g: Ctx, txt: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left', weight = 700) {
  g.font = UI_FONT.replace('700', String(weight)).replace('{s}', String(Math.round(size))); g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(txt, x, y);
}
function piePill(g: Ctx, x: number, y: number, w: number, u: number, icon: string, label = '') {
  const h = 28 * u;
  const gr = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#d6e2f0');
  shadowed(g, 5, 2, 'rgba(0,30,80,.35)', () => { g.fillStyle = gr; rr(g, x, y - h / 2, w, h, h / 2); g.fill(); });
  g.strokeStyle = 'rgba(120,150,190,.8)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = icon; g.beginPath(); g.arc(x + h * 0.55, y, h * 0.32, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x + h * 0.5, y - h * 0.1, h * 0.12, 0, TAU); g.fill();
  if (label) uiText(g, label, x + h * 1.05, y + 0.5 * u, 12.5 * u, '#23406e');
  else { g.fillStyle = '#23406e'; rr(g, x + h, y - 3.5 * u, w - h * 1.4, 7 * u, 3.5 * u); g.fill(); }
}
const PIE_LABELS = ['대화하기', '칭찬하기', '셀카 찍기', '포옹하기', '춤추기', '노래 부르기', '농담하기', '하이파이브', '같이 걷기', '꽃 선물하기', '고백하기', '응원하기'];
const NEEDS = ['배고픔', '활력', '위생', '재미', '사교', '기분'];
let pieSeed = 1;
const GAME_E: Frame = {
  face: true, body: true, grade: 'soft',
  onApply() { pieSeed = (Math.random() * 1000) | 0; },
  back: () => {},
  front(g, W, H, t, p) {
    const u = unit(W, H);
    gem(g, p.top.x, p.top.y - p.r * 0.7 + bob(t, 2, 4), p.r * 0.5, t, GREEN, '#7dff4a');
    const icons = ['#ff7fb6', '#ffd23d', '#7dff4a', '#3de7ff', '#ff8a3d', '#b07cff', '#ff5b5b', '#7fc4ff'];
    const rnd = seeded(pieSeed), labels = [...PIE_LABELS].sort(() => rnd() - 0.5);
    g.save();
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      g.font = UI_FONT.replace('{s}', String(Math.round(12.5 * u)));
      const w = g.measureText(labels[i]).width + 28 * u * 1.5;
      const x = side < 0 ? Math.max(6 * u, p.face.x - p.r * 1.3 - w - row * 6 * u) : Math.min(W - w - 6 * u, p.face.x + p.r * 1.3 + row * 6 * u);
      piePill(g, x, p.face.y - p.r * 0.6 + row * 36 * u, w, u, icons[i], labels[i]);
    }
    // toolbar
    for (let i = 0; i < 3; i++) { const x = W - 130 * u + i * 40 * u, y = 34 * u; const gr = g.createRadialGradient(x - 5 * u, y - 5 * u, 2, x, y, 18 * u); gr.addColorStop(0, '#e8eef8'); gr.addColorStop(1, '#8aa0c0'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 17 * u, 0, TAU); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(x - 6 * u, y - 6 * u, 12 * u, 12 * u); }
    // needs panel with labels
    const pw = 200 * u, ph = 116 * u, nx = W - pw - 10 * u, ny = H - ph - 54 * u;
    shadowed(g, 6, 2, 'rgba(0,0,0,.25)', () => { g.fillStyle = 'rgba(232,240,250,.95)'; rr(g, nx, ny, pw, ph, 8 * u); g.fill(); });
    g.strokeStyle = 'rgba(120,150,190,.8)'; g.lineWidth = 1; rr(g, nx, ny, pw, ph, 8 * u); g.stroke();
    uiText(g, '욕구', nx + 10 * u, ny + 12 * u, 11 * u, '#23406e', 'left', 800);
    const lv = [0.8, 0.55, 0.9, 0.7, 0.6, 0.85];
    for (let i = 0; i < 6; i++) {
      const x = nx + 8 * u + (i % 2) * 96 * u, y = ny + 24 * u + Math.floor(i / 2) * 30 * u;
      uiText(g, NEEDS[i], x + 2 * u, y + 6 * u, 10 * u, '#23406e', 'left', 600);
      g.fillStyle = '#c8d2de'; rr(g, x, y + 13 * u, 84 * u, 9 * u, 4.5 * u); g.fill();
      const gr = g.createLinearGradient(0, y + 13 * u, 0, y + 22 * u); gr.addColorStop(0, lv[i] > 0.6 ? '#9be870' : '#ffd86a'); gr.addColorStop(1, lv[i] > 0.6 ? '#4fae3a' : '#e0a020');
      g.fillStyle = gr; rr(g, x, y + 13 * u, 84 * u * lv[i], 9 * u, 4.5 * u); g.fill();
    }
    // play controls and a little empty portrait slot
    g.fillStyle = 'rgba(40,60,90,.85)'; rr(g, W / 2 - 60 * u, H - 40 * u, 120 * u, 26 * u, 13 * u); g.fill();
    playerIcons(g, W / 2, H - 27 * u, 4 * u, '#9fe870');
    g.restore();
  },
  sticker: gameSticker(GREEN),
};

// ---- 13. laptop desktop: windows, chat bubbles, calendar, dock; you in the middle window
function bubbleBlank(g: Ctx, x: number, y: number, w: number, dark: boolean, u: number) {
  const h = 34 * u;
  g.fillStyle = dark ? '#2a2a2e' : '#3a8bff'; rr(g, x, y, w, h, h / 2); g.fill();
  lines(g, x + 12 * u, y + 13 * u, w - 24 * u, 1, 8, 'rgba(255,255,255,.85)', 7 * u);
}
const MACDESK: FrameSet = {
  id: 'laptop', name: '노트북 화면', accent: 0x3a8bff,
  looks: [{
    static: true, grade: 'soft',
    back(g, W, H) {
      const u = unit(W, H);
      g.fillStyle = '#fbf6e6'; g.fillRect(0, 0, W, H);
      for (const [x, y, c] of [[0.6, 0.1, '#c9a06a'], [0.3, 0.92, '#7ac08a'], [0.85, 0.55, '#c9a06a']] as [number, number, string][]) { g.save(); g.translate(W * x, H * y); starSticker(g, 0, c, 10 * u); g.restore(); }
      for (const [x, y] of [[0.92, 0.06], [0.04, 0.28], [0.55, 0.78]]) folderIcon(g, W * x - 18 * u, H * y, 36 * u);
      g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, 0, W, 22 * u); lines(g, 30 * u, 8 * u, 120 * u, 1, 8, '#555', 5 * u);
      // dark music window
      g.fillStyle = '#121212'; rr(g, 6 * u, 40 * u, W * 0.62, H * 0.34, 10 * u); g.fill();
      for (let i = 0; i < 5; i++) { g.fillStyle = ['#7a5cff', '#e8e8e8', '#ffd23d', '#ff5b5b', '#3a8bff'][i]; rr(g, 14 * u, 80 * u + i * 34 * u, 24 * u, 24 * u, 4 * u); g.fill(); }
      for (let i = 0; i < 6; i++) { g.fillStyle = '#2a2a2a'; rr(g, 50 * u, 80 * u + i * 30 * u, W * 0.35, 22 * u, 4 * u); g.fill(); }
      // middle window with you
      const m = { x: W * 0.14, y: H * 0.2, w: W * 0.76, h: H * 0.36 };
      shadowed(g, 14, 4, 'rgba(0,0,0,.3)', () => { g.fillStyle = '#f2f2f4'; rr(g, m.x, m.y - 26 * u, m.w, m.h + 26 * u, 10 * u); g.fill(); });
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(m.x + 14 * u + i * 14 * u, m.y - 13 * u, 4.5 * u, 0, TAU); g.fill(); });
      g.fillStyle = '#e2e2e6'; rr(g, m.x + m.w * 0.3, m.y - 20 * u, m.w * 0.45, 14 * u, 4 * u); g.fill();
      hole(g, () => g.fillRect(m.x, m.y, m.w, m.h));
      // calendar widget
      const c = { x: -10 * u, y: H * 0.6, w: W * 0.5, h: H * 0.2 };
      g.fillStyle = '#ffffff'; rr(g, c.x, c.y, c.w, c.h, 12 * u); g.fill();
      for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) { const x = c.x + 22 * u + k * (c.w - 30 * u) / 7, y = c.y + 26 * u + r * (c.h - 34 * u) / 5; g.fillStyle = r === 3 && k === 6 ? '#3a8bff' : '#cfcfd4'; g.beginPath(); g.arc(x, y, (r === 3 && k === 6 ? 8 : 3) * u, 0, TAU); g.fill(); }
      // chat panel
      const ch = { x: W * 0.56, y: H * 0.6, w: W * 0.46, h: H * 0.26 };
      g.fillStyle = '#ffffff'; rr(g, ch.x, ch.y, ch.w, ch.h, 12 * u); g.fill();
      for (let i = 0; i < 5; i++) { const me = i % 2 === 0; g.fillStyle = me ? '#3a8bff' : '#e9e9ee'; rr(g, me ? ch.x + ch.w * 0.4 : ch.x + 10 * u, ch.y + 14 * u + i * 30 * u, ch.w * 0.5, 22 * u, 11 * u); g.fill(); }
      // color picker
      g.fillStyle = '#ffffff'; rr(g, W * 0.7, 28 * u, W * 0.28, 90 * u, 10 * u); g.fill();
      checkerBg(g, W * 0.72, 44 * u, W * 0.22, 12 * u, 4 * u);
      ['#000', '#3a8bff', '#28c840', '#febc2e', '#ff5f57', '#b07cff'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(W * 0.74 + (i % 3) * 22 * u, 76 * u + Math.floor(i / 3) * 22 * u, 7 * u, 0, TAU); g.fill(); });
      // dock
      frost(g, W * 0.08, H - 62 * u, W * 0.84, 52 * u, 14 * u, 0.5);
      const cols = [['#5ac8fa', '#007aff'], ['#ff9500', '#ff2d55'], ['#34c759', '#30d158'], ['#ffffff', '#d1d1d6'], ['#af52de', '#5856d6'], ['#ffcc00', '#ff9500'], ['#ff3b30', '#ff2d55']];
      cols.forEach((c2, i) => appIcon(g, W * 0.11 + i * (W * 0.78 / 7), H - 56 * u, 38 * u, c2[0], c2[1]));
    },
    front(g, W, H) {
      const u = unit(W, H);
      bubbleBlank(g, W * 0.08, H * 0.24, W * 0.46, false, u);
      bubbleBlank(g, W * 0.6, H * 0.3, W * 0.38, true, u);
      bubbleBlank(g, W * 0.1, H * 0.42, W * 0.36, false, u);
      bubbleBlank(g, W * 0.7, H * 0.5, W * 0.22, true, u);
      g.fillStyle = '#ffffff'; rr(g, W * 0.5, H * 0.535, W * 0.36, 24 * u, 6 * u); g.fill();
      lines(g, W * 0.52, H * 0.535 + 9 * u, W * 0.3, 1, 8, '#9a9aa0', 5 * u);
    },
    sticker: simpleSticker('#3a8bff'),
  }],
};

// ---- 14. tablet home screen: map, music widget, notifications, photo cards, dock
function mapCard(g: Ctx, x: number, y: number, w: number, h: number, u: number) {
  g.save(); rr(g, x, y, w, h, 18 * u); g.clip();
  g.fillStyle = '#efe9dc'; g.fillRect(x, y, w, h);
  g.fillStyle = '#c8e6b0'; for (const [a, b, r] of [[0.2, 0.3, 40], [0.8, 0.2, 30], [0.6, 0.8, 46]]) { g.beginPath(); g.ellipse(x + w * a, y + h * b, r * u, r * 0.6 * u, 0.3, 0, TAU); g.fill(); }
  g.strokeStyle = '#8fc6f0'; g.lineWidth = 26 * u; g.beginPath(); g.moveTo(x - 10, y + h * 0.6); g.bezierCurveTo(x + w * 0.3, y + h * 0.4, x + w * 0.5, y + h * 0.85, x + w + 10, y + h * 0.65); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 4 * u;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + w * (i / 6), y); g.lineTo(x + w * ((i + 1.5) / 6), y + h); g.stroke(); }
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x, y + h * (i / 4) + 20 * u); g.lineTo(x + w, y + h * (i / 4)); g.stroke(); }
  for (const [a, b, c] of [[0.3, 0.25, '#f2a640'], [0.7, 0.5, '#5aa8ff'], [0.45, 0.72, '#5aa8ff']] as [number, number, string][]) { g.fillStyle = c; g.beginPath(); g.arc(x + w * a, y + h * b, 9 * u, 0, TAU); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  g.restore();
}
function notif(g: Ctx, x: number, y: number, w: number, u: number, icon: string) {
  g.fillStyle = 'rgba(12,12,14,.92)'; rr(g, x, y, w, 56 * u, 8 * u); g.fill();
  g.fillStyle = icon; rr(g, x + 10 * u, y + 10 * u, 16 * u, 16 * u, 4 * u); g.fill();
  lines(g, x + 34 * u, y + 14 * u, w - 50 * u, 3, 12 * u, '#e9e9ee', 5 * u);
}
const TB_A = 736 / 514, TB_PHOTO: [number, number, number, number] = [167 / 736, 219 / 514, 357 / 736, 402 / 514];
const TABLET: FrameSet = {
  id: 'tablet', name: '태블릿 홈', accent: 0xa8c68f,
  looks: [{
    static: true, grade: 'milk',
    panels(W, H) { const r = sub(refPlace(W, H, TB_A), ...TB_PHOTO); return [{ rect: r, src: coverSrc(W, H, r), tone: 0, inHoles: true }]; },
    back(g, W, H) { drawRef(g, W, H, 'tablet', TB_A); },
    sticker: simpleSticker('#ffffff'),
  }],
};

GAME.looks.push(GAME_E);

export const FRAME_SETS: FrameSet[] = [GAME, MUSIC, STARS, DESKTOP, PHONE, POSTER, MAGAZINE, NAILS, TREND, JELLYSET, SNS,
  BUBBLES, COLLAGE, GLASSES, GRID9, TRAITS, PHOTOMENU, WIDGET, DIGICAM, CHAT, FORYOU, CUTESTAR, MACDESK, TABLET];
