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
  bob, SPR, PAL, pixelSticker, starSticker, heartSticker, earbud, bar, JELLY, gummy, clamp,
} from './frames';

export interface FrameSet {
  id: string;
  name: string;
  accent: number;
  looks: Frame[];
}

// ---------------------------------------------------------------- shared helpers
const TAU = Math.PI * 2;
const unit = (W: number, H: number) => Math.min(W, H) / 390;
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
      panels(W, H, p) {
        const u = unit(W, H);
        const d = { x: 16 * u, y: H - 150 * u, w: 74 * u, h: 74 * u };
        return [{ rect: d, src: faceSrc(p, d, 1.7), tone: 4, inHoles: true }];
      },
      back(g, W, H, _t, _p) {
        const u = unit(W, H);
        // HUD tray
        g.fillStyle = 'rgba(18,40,90,.78)'; rr(g, 8 * u, H - 160 * u, W - 16 * u, 94 * u, 18 * u); g.fill();
        g.strokeStyle = 'rgba(160,220,255,.9)'; g.lineWidth = 2; g.stroke();
        hole(g, () => { g.beginPath(); g.arc(53 * u, H - 113 * u, 35 * u, 0, TAU); g.fill(); });
        g.strokeStyle = '#7dff4a'; g.lineWidth = 4 * u; g.beginPath(); g.arc(53 * u, H - 113 * u, 37 * u, 0, TAU); g.stroke();
        // needs meters
        const bx = 104 * u;
        for (let i = 0; i < 4; i++) {
          const y = H - 146 * u + i * 19 * u;
          g.fillStyle = ['#ffd23d', '#3de7ff', '#ff3ec8', '#7dff4a'][i]; g.beginPath(); g.arc(bx, y + 6 * u, 5 * u, 0, TAU); g.fill();
          const fill = [0.85, 0.6, 0.95, 0.7][i];
          for (let k = 0; k < 10; k++) {
            g.fillStyle = k / 10 < fill ? (fill > 0.65 ? '#62e23e' : '#ffd23d') : 'rgba(255,255,255,.18)';
            g.fillRect(bx + 12 * u + k * 13 * u, y + 1 * u, 11 * u, 10 * u);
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
      panels(W, H, p) {
        const r = playerRect(W, H);
        const d = { x: r.x + r.w * 0.1, y: r.y + r.w * 0.1, w: r.w * 0.8, h: r.w * 0.56 };
        return [{ rect: d, src: faceSrc(p, d, 2.4), tone: 0 }];
      },
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const r = playerRect(W, H);
        cable(g, { x: r.x + r.w / 2, y: r.y + r.h + 6 }, p, '#ffffff', 2.6 * u);
        const pl = miniPlayer(g, r.x, r.y, r.w, '#f6c3d3', '#d2557f');
        hole(g, () => { rr(g, pl.screen.x, pl.screen.y, pl.screen.w, pl.screen.h, 4); g.fill(); });
        earbud(g, p.earL.x, p.earL.y, p.r * 0.22, -1);
        earbud(g, p.earR.x, p.earR.y, p.r * 0.22, 1);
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
      panels(W, H, p) {
        const u = unit(W, H);
        const d = { x: 30 * u, y: 80 * u, w: 90 * u, h: 66 * u };
        return [{ rect: d, src: faceSrc(p, d, 2.4), tone: 0, inHoles: false }];
      },
      back: () => {},
      front(g, W, H, t, p) {
        const u = unit(W, H);
        const x = 20 * u, y = 70 * u, w = 110 * u, h = 170 * u;
        cable(g, { x: x + w / 2, y: y + h + 4 }, p, '#ffffff', 3 * u, false);
        shadowed(g, 12, 5, 'rgba(0,0,40,.3)', () => { const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#dfe5ee'); g.fillStyle = gr; rr(g, x, y, w, h, 16 * u); g.fill(); });
        g.fillStyle = '#20242c'; rr(g, x + 8 * u, y + 8 * u, w - 16 * u, 78 * u, 6 * u); g.fill();
        hole(g, () => { g.fillRect(x + 10 * u, y + 10 * u, w - 20 * u, 66 * u); });
        const cx = x + w / 2, cy = y + 128 * u;
        g.fillStyle = '#eef1f6'; g.beginPath(); g.arc(cx, cy, 34 * u, 0, TAU); g.fill();
        g.strokeStyle = '#cfd6e2'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 13 * u, 0, TAU); g.fill(); g.stroke();
        playerIcons(g, cx, cy - 24 * u, 3 * u, '#9aa6b8');
        earbud(g, p.earL.x, p.earL.y, p.r * 0.24, -1);
        earbud(g, p.earR.x, p.earR.y, p.r * 0.24, 1);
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
        earbud(g, p.earL.x, p.earL.y, p.r * 0.22, -1);
        earbud(g, p.earR.x, p.earR.y, p.r * 0.22, 1);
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
function keyboard(g: Ctx, W: number, H: number, u: number) {
  const top = H - 190 * u;
  g.fillStyle = 'rgba(214,218,226,.72)'; g.fillRect(0, top, W, 190 * u);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, top, W, 1.5);
  const rows = [10, 9, 7];
  const kw = (W - 22 * u) / 10;
  rows.forEach((n, j) => {
    const x0 = (W - n * kw) / 2;
    for (let i = 0; i < n; i++) frost(g, x0 + i * kw + 3 * u, top + 10 * u + j * 44 * u, kw - 6 * u, 36 * u, 5 * u, 0.6);
  });
  g.fillStyle = '#fff'; rr(g, W * 0.27, top + 142 * u, W * 0.46, 36 * u, 5 * u); g.fill();
  g.fillStyle = '#b4bac6'; rr(g, 8 * u, top + 142 * u, W * 0.22, 36 * u, 5 * u); g.fill(); rr(g, W * 0.75, top + 142 * u, W * 0.22, 36 * u, 5 * u); g.fill();
}
function statusBar(g: Ctx, W: number, u: number, col: string) {
  g.fillStyle = col;
  rr(g, 22 * u, 16 * u, 30 * u, 8 * u, 4 * u); g.fill();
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
const phoneSticker: Frame['sticker'] = (g, kind, seed) => {
  if (kind === 'heart') heartSticker(g, '#ff4f7b', 26);
  else if (kind === 'victory') { appIcon(g, -14, -14, 28, '#9fd2ff', '#2f8bff'); }
  else starSticker(g, seed, '#2f8bff', 14);
};
function cardRect(W: number, H: number): Rect {
  const w = Math.min(W * 0.72, (H - 330) / 1.25), h = w * 1.25;
  return { x: (W - w) / 2 + W * 0.04, y: 100, w, h };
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
        g.fillStyle = '#1b1d22'; rr(g, 20 * u, 60 * u, 110 * u, 22 * u, 6 * u); g.fill();
        g.fillStyle = '#c7cbd4';
        for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) { g.beginPath(); g.arc(30 * u + c * ((W - 60 * u) / 6), 120 * u + r * 70 * u, 4 * u, 0, TAU); g.fill(); }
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
        const ky = H - 190 * u;
        g.fillStyle = '#2f8bff'; rr(g, 30 * u, ky - 40 * u, W * 0.55, 30 * u, 6 * u); g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)'; rr(g, 40 * u, ky - 30 * u, W * 0.4, 9 * u, 4 * u); g.fill();
        g.fillStyle = '#2b2d33'; rr(g, 30 * u, ky - 82 * u, 132 * u, 32 * u, 8 * u); g.fill();
        g.fillStyle = '#8e939e'; rr(g, 42 * u, ky - 70 * u, 40 * u, 8 * u, 4 * u); g.fill(); rr(g, 98 * u, ky - 70 * u, 50 * u, 8 * u, 4 * u); g.fill();
        g.fillStyle = '#5c6070'; g.fillRect(90 * u, ky - 78 * u, 1, 24 * u);
      },
      sticker: phoneSticker,
    },
    { // B: camera roll grid, every tile is you
      body: true, face: true, grade: 'milk', static: true,
      panels(W, H, p) {
        return grid(W, H).map((r, i) => ({ rect: r, src: i === 4 ? FULL(W, H) : faceSrc(p, r, [2.2, 3.5, 2.8, 4.5, 0, 2, 3, 2.6][i]), tone: [0, 4, 0, 3, 0, 2, 0, 1][i], cutout: i === 4 }));
      },
      back(g, W, H) {
        const u = unit(W, H);
        g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        statusBar(g, W, u, '#1b1d22');
        g.fillStyle = '#1b1d22'; rr(g, 16 * u, 52 * u, 90 * u, 20 * u, 6 * u); g.fill();
        g.fillStyle = '#2f8bff'; g.beginPath(); g.arc(W - 30 * u, 62 * u, 12 * u, 0, TAU); g.fill();
        const gs = grid(W, H);
        g.fillStyle = '#f0f2f6'; g.fillRect(gs[4].x, gs[4].y, gs[4].w, gs[4].h);
        g.fillStyle = 'rgba(250,250,252,.95)'; g.fillRect(0, H - 70 * u, W, 70 * u);
        for (let i = 0; i < 4; i++) { g.fillStyle = i === 0 ? '#2f8bff' : '#b8bdc8'; rr(g, W * (0.12 + i * 0.22), H - 52 * u, 26 * u, 22 * u, 6 * u); g.fill(); }
      },
      front(g, W, H) {
        const u = unit(W, H);
        const r = grid(W, H)[3];
        g.strokeStyle = '#2f8bff'; g.lineWidth = 3 * u; g.strokeRect(r.x + 1.5 * u, r.y + 1.5 * u, r.w - 3 * u, r.h - 3 * u);
        g.fillStyle = '#2f8bff'; g.beginPath(); g.arc(r.x + r.w - 14 * u, r.y + r.h - 14 * u, 9 * u, 0, TAU); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(r.x + r.w - 18 * u, r.y + r.h - 14 * u); g.lineTo(r.x + r.w - 15 * u, r.y + r.h - 11 * u); g.lineTo(r.x + r.w - 10 * u, r.y + r.h - 18 * u); g.stroke();
      },
      sticker: phoneSticker,
    },
    { // C: home screen with app icons behind you (depth effect) and a glassy dock
      body: true, face: true, grade: 'milk', static: true, popOut: true,
      back(g, W, H) {
        const u = unit(W, H);
        statusBar(g, W, u, '#ffffff');
        const s = 58 * u, gap = (W - 4 * s) / 5;
        const pal = [['#ffd6e8', '#ff7fb6'], ['#c9f2ff', '#3aa8ff'], ['#e3ffd6', '#5fd45a'], ['#fff1c4', '#ffb43a'], ['#e6dcff', '#8f6cff'], ['#ffffff', '#c9d3e6']];
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
          const k = (r * 4 + c) % pal.length;
          appIcon(g, gap + c * (s + gap), 70 * u + r * (s + 34 * u), s, pal[k][0], pal[k][1]);
        }
        frost(g, 12 * u, H - 110 * u, W - 24 * u, 92 * u, 30 * u, 0.25);
        for (let c = 0; c < 4; c++) appIcon(g, gap + c * (s + gap), H - 94 * u, s, pal[c][0], pal[c][1]);
      },
      sticker: phoneSticker,
    },
    { // D: chat screen, your photo sent as a message, round avatar on top
      body: true, face: true, grade: 'milk', static: true,
      panels(W, H, p) {
        const u = unit(W, H);
        const av = { x: W / 2 - 26 * u, y: 46 * u, w: 52 * u, h: 52 * u };
        const ph = { x: W * 0.36, y: H * 0.36, w: W * 0.58, h: W * 0.58 * 1.25 };
        return [{ rect: av, src: faceSrc(p, av, 1.5), tone: 0, inHoles: true }, { rect: ph, src: faceSrc(p, ph, 3.6), tone: 0, inHoles: true }];
      },
      back(g, W, H) {
        const u = unit(W, H);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        frost(g, 0, 0, W, 128 * u, 0, 0.7);
        statusBar(g, W, u, '#1b1d22');
        hole(g, () => { g.beginPath(); g.arc(W / 2, 72 * u, 26 * u, 0, TAU); g.fill(); });
        g.fillStyle = '#1b1d22'; rr(g, W / 2 - 24 * u, 104 * u, 48 * u, 8 * u, 4 * u); g.fill();
        const bub = (x: number, y: number, w: number, h: number, me: boolean) => {
          g.fillStyle = me ? '#2f8bff' : '#e9e9ee'; rr(g, x, y, w, h, 18 * u); g.fill();
          lines(g, x + 14 * u, y + 13 * u, w - 28 * u, Math.max(1, Math.round((h - 20 * u) / (12 * u))), 12 * u, me ? 'rgba(255,255,255,.75)' : '#b7b9c2', 4 * u);
        };
        bub(14 * u, 150 * u, W * 0.55, 40 * u, false);
        bub(14 * u, 198 * u, W * 0.4, 40 * u, false);
        bub(W * 0.42, 252 * u, W * 0.52, 40 * u, true);
        const ph = { x: W * 0.36, y: H * 0.36, w: W * 0.58, h: W * 0.58 * 1.25 };
        hole(g, () => { rr(g, ph.x, ph.y, ph.w, ph.h, 18 * u); g.fill(); });
        bub(14 * u, ph.y + ph.h + 14 * u, W * 0.5, 40 * u, false);
        g.fillStyle = '#f4f5f8'; g.fillRect(0, H - 64 * u, W, 64 * u);
        g.strokeStyle = '#c9ccd4'; g.lineWidth = 1.5; rr(g, 54 * u, H - 50 * u, W - 70 * u, 34 * u, 17 * u); g.stroke();
        g.fillStyle = '#c9ccd4'; g.beginPath(); g.arc(30 * u, H - 33 * u, 14 * u, 0, TAU); g.fill();
      },
      front(g, W, H) {
        const u = unit(W, H);
        g.save(); g.translate(W * 0.36 + 6 * u, H * 0.36 + W * 0.58 * 1.25 - 4 * u); heartSticker(g, '#ff4f7b', 26 * u); g.restore();
      },
      sticker: phoneSticker,
    },
  ],
};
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
function posterInset(W: number, H: number): Rect {
  const u = unit(W, H);
  return { x: W - 128 * u, y: H - 250 * u, w: 108 * u, h: 140 * u };
}
const POSTER: FrameSet = {
  id: 'poster', name: '아이돌 포스터', accent: 0x4fa8ff,
  looks: [
    { // A: blue poster, giant pink star behind you, pixel squares, glass cube, small photo card
      body: true, face: true, mode: 2, popOut: true, static: true,
      panels(W, H, p) { const r = posterInset(W, H); return [{ rect: r, src: faceSrc(p, r, 3), tone: 4 }]; },
      back(g, W, H) {
        const u = unit(W, H);
        const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#4f8cff'); bg.addColorStop(0.6, '#2a4fd0'); bg.addColorStop(1, '#8ec8ff');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        halftoneDots(g, 0, H * 0.55, W, H * 0.45, 'rgba(255,170,220,.55)', 9 * u);
        const R = W * 0.62, cx = W * 0.5, cy = H * 0.42;
        g.save(); g.shadowColor = '#ffffff'; g.shadowBlur = 20;
        starPath(g, cx, cy, R, R * 0.5, 5, -Math.PI / 2 + 0.15);
        const sg = g.createLinearGradient(0, cy - R, 0, cy + R); sg.addColorStop(0, '#ffc6ea'); sg.addColorStop(1, '#ff6fbf');
        g.fillStyle = sg; g.fill(); g.lineWidth = 6 * u; g.strokeStyle = '#ffffff'; g.stroke(); g.restore();
        pixelSquares(g, 11, W, H, 40, ['#ffffff', '#ffffff', '#ff7fc8', '#1f35c8'], 10 * u);
        const r = posterInset(W, H);
        g.fillStyle = '#fff'; g.fillRect(r.x - 5 * u, r.y - 5 * u, r.w + 10 * u, r.h + 10 * u);
        orbitRing(g, cx, H * 0.26, W * 0.36, '#ff7fd0');
      },
      front(g, W, H) {
        const u = unit(W, H);
        ribbon(g, 16 * u, H - 120 * u, W * 0.6, '#3a7bff', '#ff7fc8');
        glassCube(g, 52 * u, H * 0.62, 46 * u);
        glassStar(g, W - 46 * u, 110 * u, 26 * u, 0.2);
        for (let i = 0; i < 5; i++) sparkle(g, (i * 113 + 30) % W, 90 * u + ((i * 173) % (H * 0.6)), (8 + (i % 2) * 6) * u, '#ffffff');
        const r = posterInset(W, H);
        g.fillStyle = '#ff5fae'; g.fillRect(r.x - 5 * u, r.y + r.h + 5 * u, r.w + 10 * u, 6 * u);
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
  const w = p.r * k * 1.25 * (f === 'eyes' ? 1.5 : f === 'mouth' ? 1.0 : 0.75);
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
      panels(W, H) { return [0, 1, 2, 3].map((i) => ({ rect: { x: (i % 2) * W / 2 + 2, y: Math.floor(i / 2) * H / 2 + 2, w: W / 2 - 4, h: H / 2 - 4 }, src: FULL(W, H), tone: [2, 3, 5, 1][i] })); },
      back(g, W, H) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); hole(g, () => { for (let i = 0; i < 4; i++) g.fillRect((i % 2) * W / 2 + 2, Math.floor(i / 2) * H / 2 + 2, W / 2 - 4, H / 2 - 4); }); },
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
    { // D: big glossy jelly drops floating around your head + small gummies on the cheeks
      face: true, body: false, grade: 'pastel',
      back: () => {},
      front(g, W, H, t, p) {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + t * 0.3;
          const c = { x: p.face.x + Math.cos(a) * p.r * 2.1, y: p.face.y + Math.sin(a) * p.r * 2.2 };
          const r = p.r * (0.22 + (i % 3) * 0.08);
          const gr = g.createRadialGradient(c.x - r * 0.3, c.y - r * 0.3, r * 0.1, c.x, c.y, r);
          gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, JELLY[i]); gr.addColorStop(1, JELLY[i]);
          g.save(); g.globalAlpha = 0.8; g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, TAU); g.fill(); g.restore();
        }
        jellyBear(g, cheek(p, -1), p.r * 0.3, '#ff6f91', p.tilt - 0.3);
        jellyBear(g, cheek(p, 1), p.r * 0.3, '#ffd24d', p.tilt + 0.3);
        void W; void H;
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
  if (avatar) hole(g, () => { g.beginPath(); g.arc(avatar.x, avatar.y, avatar.r, 0, TAU); g.fill(); });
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
    const a = snsAvatar(W, H);
    const d = { x: a.x - a.r, y: a.y - a.r, w: a.r * 2, h: a.r * 2 };
    const out: Panel[] = [{ rect: d, src: faceSrc(p, d, 1.4), tone: 4, inHoles: true }];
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
    snsLook('#ffffff', SNS_BLUE, true), // A: as the reference
    snsLook('#2343ff', '#ffffff', true), // B: cobalt page
    snsLook('#f3f0ea', '#111111', false), // C: paper, black accents
    { // D: minimal: your camera in black & white with one profile window and tags
      body: true, face: true, mode: 3,
      panels(W, H, p) { const a = snsAvatar(W, H); const d = { x: a.x - a.r, y: a.y - a.r, w: a.r * 2, h: a.r * 2 }; return [{ rect: d, src: faceSrc(p, d, 1.4), tone: 4, inHoles: true }]; },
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

export const FRAME_SETS: FrameSet[] = [GAME, MUSIC, STARS, DESKTOP, PHONE, POSTER, MAGAZINE, NAILS, TREND, JELLYSET, SNS];
