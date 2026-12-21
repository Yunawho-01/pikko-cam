import {
  type Ctx, PIXEL, BOLD, SANS, seeded, rr, starPath, sparkle, heartPath, text, label, checker, sprite, arrowCursor, musicNote,
} from './draw';

export interface Pt { x: number; y: number }
export interface Anchors {
  /** Top of the head in CSS px, when a body is visible. */
  head: Pt | null;
  /** Point between the feet in CSS px, when the feet are visible. */
  feet: Pt | null;
  /** Rough body size in CSS px (shoulder width). */
  size: number;
}
export interface Rect { x: number; y: number; w: number; h: number }

/** A "frame filter": decorations drawn over the camera, optionally placing the camera in a smaller window. */
export interface Frame {
  pose?: boolean;
  rect?(W: number, H: number): Rect;
  draw(g: Ctx, W: number, H: number, t: number, a: Anchors): void;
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

// ---------------------------------------------------------------- 1. game character
const game: Frame = {
  pose: true,
  draw(g, W, H, t, a) {
    const s = Math.min(W, H);
    const head = a.head ?? { x: W / 2, y: H * 0.2 };
    const cs = Math.max(26, Math.min(60, (a.size || s * 0.3) * 0.28));
    crystal(g, head.x, head.y - cs * 1.7 + bob(t, 2.2, cs * 0.12), cs, t);
    // nickname tag
    g.font = `700 ${Math.round(cs * 0.36)}px ${PIXEL}`;
    const name = 'pikko_01';
    const tw = g.measureText(name).width;
    const nx = head.x + cs * 0.9;
    const ny = head.y - cs * 0.2;
    g.fillStyle = 'rgba(20,20,30,.55)';
    g.fillRect(nx - 4, ny - cs * 0.3, tw + 8, cs * 0.46);
    text(g, name, nx, ny, g.font, '#fff', 'left', 'middle');
    // ring at the feet
    const feet = a.feet ?? { x: W / 2, y: H * 0.78 };
    spinRing(g, feet.x, feet.y, Math.max(50, (a.size || s * 0.3) * 0.9), t);
    // floating pixel items
    const rnd = seeded(7);
    const keys = Object.keys(SPR) as (keyof typeof SPR)[];
    for (let i = 0; i < 9; i++) {
      const k = keys[i % keys.length];
      const x = (0.06 + rnd() * 0.84) * W;
      const y = (0.14 + rnd() * 0.62) * H;
      if (Math.hypot(x - head.x, y - head.y) < s * 0.18) continue;
      sprite(g, SPR[k], PAL, x, y + bob(t, 2, 5, i), s * 0.008 + 2);
    }
    // XP orbs
    for (let i = 0; i < 14; i++) {
      const x = (0.05 + rnd() * 0.9) * W;
      const y = (0.2 + rnd() * 0.65) * H + bob(t, 3, 3, i);
      g.save();
      g.fillStyle = '#b6ff3d';
      g.shadowColor = '#b6ff3d';
      g.shadowBlur = 10;
      g.beginPath(); g.arc(x, y, 3 + rnd() * 3, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // tiny HUD
    const hx = 14;
    const hy = H * 0.12;
    rr(g, hx, hy, 150, 44, 8); g.fillStyle = 'rgba(15,15,30,.55)'; g.fill();
    text(g, 'Lv.21', hx + 10, hy + 18, `700 13px ${PIXEL}`, '#ffd23d');
    for (let i = 0; i < 5; i++) sprite(g, SPR.heart, PAL, hx + 56 + i * 17, hy + 8, 2);
    g.fillStyle = '#333'; g.fillRect(hx + 10, hy + 28, 130, 7);
    g.fillStyle = '#7dff4a'; g.fillRect(hx + 10, hy + 28, 130 * ((t * 0.08) % 1), 7);
  },
};

// ---------------------------------------------------------------- 2. music player
const music: Frame = {
  draw(g, W, H, t) {
    const s = Math.min(W, H);
    const pw = Math.min(170, s * 0.42);
    const px = 18;
    const py = H * 0.12;
    // player widget
    g.save();
    g.shadowColor = 'rgba(255,100,180,.5)'; g.shadowBlur = 16;
    rr(g, px, py, pw, pw * 1.12, 16); g.fillStyle = '#ffd6ea'; g.fill();
    g.restore();
    g.lineWidth = 2; g.strokeStyle = '#ffffff'; rr(g, px, py, pw, pw * 1.12, 16); g.stroke();
    const ax = px + pw * 0.1, ay = py + pw * 0.1, aw = pw * 0.8, ah = pw * 0.56;
    const grd = g.createLinearGradient(ax, ay, ax + aw, ay + ah);
    grd.addColorStop(0, '#ff8fcf'); grd.addColorStop(1, '#8fd8ff');
    rr(g, ax, ay, aw, ah, 10); g.fillStyle = grd; g.fill();
    heartPath(g, ax + aw / 2, ay + ah / 2, ah * 0.5); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill();
    // title marquee
    g.save();
    g.beginPath(); g.rect(ax, ay + ah + 4, aw, pw * 0.14); g.clip();
    const title = '삐코 - 젤리 러브 ♡ (feat. 유나)   ';
    g.font = `700 ${Math.round(pw * 0.085)}px ${PIXEL}`;
    const tw = g.measureText(title).width;
    const off = (t * 30) % tw;
    for (const k of [0, 1]) text(g, title, ax - off + k * tw, ay + ah + pw * 0.1, g.font, '#b0306f');
    g.restore();
    // progress
    const by = ay + ah + pw * 0.2;
    g.fillStyle = '#fff'; g.fillRect(ax, by, aw, 3);
    const p = (t * 0.03) % 1;
    g.fillStyle = '#ff3ec8'; g.fillRect(ax, by, aw * p, 3);
    g.beginPath(); g.arc(ax + aw * p, by + 1.5, 4, 0, Math.PI * 2); g.fill();
    // buttons
    const cy = by + pw * 0.15;
    const cx = px + pw / 2;
    g.fillStyle = '#b0306f';
    const tri = (x: number, dir: number, sz: number) => { g.beginPath(); g.moveTo(x, cy - sz); g.lineTo(x + dir * sz * 1.2, cy); g.lineTo(x, cy + sz); g.closePath(); g.fill(); };
    tri(cx - pw * 0.24, -1, pw * 0.04); tri(cx - pw * 0.18, -1, pw * 0.04);
    g.fillRect(cx - pw * 0.04, cy - pw * 0.05, pw * 0.03, pw * 0.1); g.fillRect(cx + pw * 0.01, cy - pw * 0.05, pw * 0.03, pw * 0.1);
    tri(cx + pw * 0.18, 1, pw * 0.04); tri(cx + pw * 0.24, 1, pw * 0.04);
    // earphone cable doodle
    g.save();
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 3;
    const sx = px + pw * 0.5, sy = py + pw * 1.12;
    const jx = W * 0.34 + bob(t, 1.2, 4), jy = H * 0.5;
    g.beginPath(); g.moveTo(sx, sy); g.bezierCurveTo(sx - 10, sy + 80, jx - 40, jy - 60, jx, jy); g.stroke();
    const e1 = { x: W * 0.22, y: H * 0.36 }, e2 = { x: W * 0.52, y: H * 0.33 };
    g.beginPath(); g.moveTo(jx, jy); g.bezierCurveTo(jx - 20, jy - 40, e1.x + 20, e1.y + 50, e1.x, e1.y); g.stroke();
    g.beginPath(); g.moveTo(jx, jy); g.bezierCurveTo(jx + 30, jy - 50, e2.x - 10, e2.y + 60, e2.x, e2.y); g.stroke();
    for (const e of [e1, e2]) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(e.x, e.y, 7, 10, 0.3, 0, Math.PI * 2); g.fill(); }
    g.restore();
    // doodles
    musicNote(g, W * 0.12, H * 0.5 + bob(t, 2), 34, '#fff', 2.5);
    musicNote(g, W * 0.82, H * 0.24 + bob(t, 2, 4, 1), 26, '#ff8fcf', 2.5);
    g.save(); g.lineWidth = 2; g.strokeStyle = '#fff';
    starPath(g, W * 0.86, H * 0.6, 26, 11); g.stroke();
    starPath(g, W * 0.86, H * 0.6, 32, 14); g.globalAlpha = 0.5; g.stroke();
    g.restore();
    g.save(); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.85)'; heartPath(g, W * 0.15, H * 0.72, 44); g.stroke(); musicNote(g, W * 0.135, H * 0.73, 18, '#fff', 1.6); g.restore();
    // pink star stickers
    for (const [x, y, r] of [[0.92, 0.12, 9], [0.62, 0.28, 7], [0.7, 0.62, 8]] as const) {
      starPath(g, W * x, H * y + bob(t, 3, 2, x * 9), r, r * 0.45); g.fillStyle = '#ff6fb5'; g.fill();
    }
    // star sticker square
    const qx = W * 0.82, qy = H * 0.4;
    g.save(); g.translate(qx, qy); g.rotate(-0.15);
    g.fillStyle = '#cfe9ff'; g.fillRect(-20, -26, 40, 52);
    starPath(g, 0, 0, 15, 6); g.fillStyle = '#ffb3d9'; g.fill();
    g.restore();
  },
};

// ---------------------------------------------------------------- 3. star punch
const starPunch: Frame = {
  draw(g, W, H, t) {
    const s = Math.min(W, H);
    const holes: [number, number, number, number][] = [
      [W * 0.5, H * 0.47, s * 0.56, -0.12],
      [W * 0.2, H * 0.17, s * 0.15, 0.3],
      [W * 0.82, H * 0.76, s * 0.13, -0.4],
    ];
    // blue sheet with star-shaped holes
    g.save();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#c4e6ff'); bg.addColorStop(1, '#a9d6ff');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // dotted pattern
    g.fillStyle = 'rgba(255,255,255,.45)';
    for (let y = 8; y < H; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < W; x += 16) g.fillRect(x, y, 2, 2);
    g.globalCompositeOperation = 'destination-out';
    for (const [x, y, r, rot] of holes) { starPath(g, x, y, r, r * 0.52, 5, -Math.PI / 2 + rot); g.fill(); }
    g.restore();
    // glowing dotted outlines around holes
    g.save();
    g.setLineDash([2, 6]); g.lineCap = 'round';
    for (const [x, y, r, rot] of holes) {
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowColor = '#fff'; g.shadowBlur = 8;
      starPath(g, x, y, r + 10, (r + 10) * 0.52, 5, -Math.PI / 2 + rot); g.stroke();
    }
    g.restore();
    // star confetti
    const rnd = seeded(31);
    const cols = ['#ff9ccc', '#2a2340', '#ffffff', '#ffc2e0', '#8fb8ff'];
    for (let i = 0; i < 16; i++) {
      const x = rnd() * W, y = rnd() * H;
      const inside = holes.some(([hx, hy, r]) => Math.hypot(x - hx, y - hy) < r * 0.8);
      if (inside) continue;
      const r = 8 + rnd() * 16;
      const col = cols[i % cols.length];
      g.save();
      g.translate(x, y + bob(t, 1.5, 3, i)); g.rotate(rnd() * 2 + Math.sin(t + i) * 0.15);
      if (i % 3 === 0) { starPath(g, 0, 0, r, r * 0.5); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); }
      else {
        starPath(g, 0, 0, r, r * 0.5);
        const sg = g.createLinearGradient(-r, -r, r, r); sg.addColorStop(0, '#fff'); sg.addColorStop(1, col);
        g.fillStyle = sg; g.fill();
      }
      g.restore();
    }
    for (let i = 0; i < 8; i++) sparkle(g, rnd() * W, rnd() * H, 5 + rnd() * 6 * (0.6 + 0.4 * Math.sin(t * 4 + i)));
    // speech bubble
    const bx = W * 0.06, by = H * 0.6;
    g.save();
    g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5;
    g.fillRect(bx, by, 150, 46); g.strokeRect(bx, by, 150, 46);
    text(g, '우리 오늘 뭐 할까?', bx + 10, by + 20, `700 12px ${PIXEL}`, '#222');
    text(g, '같이 사진 찍자!! ▾', bx + 10, by + 37, `700 12px ${PIXEL}`, '#222');
    g.restore();
    // swirl + heart doodles
    g.save(); g.strokeStyle = '#5aa0ff'; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k < 40; k++) { const a = k * 0.35, r = 2 + k * 0.5; const x = W * 0.86 + Math.cos(a) * r, y = H * 0.3 + Math.sin(a) * r; if (k) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    heartPath(g, W * 0.72, H * 0.16, 26); g.stroke();
    g.restore();
    text(g, 'ㅎㅎ(˘ᵕ˘)', W * 0.62, H * 0.3, `700 18px ${PIXEL}`, '#fff');
  },
};

// ---------------------------------------------------------------- 4. retro desktop
function win(g: Ctx, x: number, y: number, w: number, h: number, title: string, accent = '#2f63d8') {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 4;
  g.fillStyle = '#ece9d8'; rr(g, x, y, w, h, 8); g.fill();
  g.restore();
  const tg = g.createLinearGradient(0, y, 0, y + 26);
  tg.addColorStop(0, '#7aa6ff'); tg.addColorStop(0.4, accent); tg.addColorStop(1, '#1d46b8');
  g.fillStyle = tg; rr(g, x, y, w, 26, [8, 8, 0, 0]); g.fill();
  text(g, title, x + 10, y + 17, `700 12px ${SANS}`, '#fff');
  const bx = x + w - 22;
  g.fillStyle = '#e2563a'; rr(g, bx, y + 4, 18, 18, 4); g.fill();
  text(g, '×', bx + 9, y + 18, `700 15px ${SANS}`, '#fff', 'center');
  g.fillStyle = '#4a7cf0'; rr(g, bx - 21, y + 4, 18, 18, 4); g.fill(); g.fillStyle = '#fff'; g.fillRect(bx - 16, y + 15, 8, 2);
}

const desktopRect = (W: number, H: number): Rect => {
  const w = W * 0.84;
  const h = Math.min(H * 0.42, w * 1.05);
  return { x: W * 0.08, y: H * 0.25 + 46, w, h };
};

const desktop: Frame = {
  rect: desktopRect,
  draw(g, W, H, t) {
    // wallpaper: sky + hill
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#2f7bff'); sky.addColorStop(0.6, '#9fd0ff');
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
    // main player window around the camera
    const r = desktopRect(W, H);
    win(g, r.x - 6, r.y - 46, r.w + 12, r.h + 92, 'Pikko Player');
    g.fillStyle = '#ece9d8';
    text(g, 'File   View   Play   Tools   Help', r.x + 4, r.y - 8, `12px ${SANS}`, '#222');
    g.clearRect(r.x, r.y, r.w, r.h);
    const cy = r.y + r.h + 22;
    const bg = g.createLinearGradient(0, cy - 14, 0, cy + 14); bg.addColorStop(0, '#5b7fd6'); bg.addColorStop(1, '#2a4aa5');
    g.fillStyle = bg; rr(g, r.x, cy - 14, r.w, 28, 14); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r.x + 16, cy, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a4aa5'; g.beginPath(); g.moveTo(r.x + 13, cy - 5); g.lineTo(r.x + 20, cy); g.lineTo(r.x + 13, cy + 5); g.fill();
    g.fillStyle = '#9fb7ef'; g.fillRect(r.x + 36, cy - 2, r.w - 50, 4);
    g.fillStyle = '#7dff4a'; g.fillRect(r.x + 36, cy - 2, (r.w - 50) * ((t * 0.05) % 1), 4);
    // 404 title
    g.save(); g.translate(W * 0.06, H * 0.2); g.rotate(-0.06);
    g.font = `italic 900 ${Math.round(Math.min(W, H) * 0.2)}px ${SANS}`;
    g.lineWidth = 6; g.strokeStyle = '#1a1a1a'; g.strokeText('404', 0, 0);
    g.fillStyle = '#fff23a'; g.fillText('404', 0, 0);
    g.restore();
    rr(g, W * 0.48, H * 0.13, 150, 24, 12); g.fillStyle = '#9be33a'; g.fill();
    text(g, '⚠ not found in the system.', W * 0.48 + 10, H * 0.13 + 16, `700 11px ${SANS}`, '#1a3a0a');
    // error dialog
    const ex = W * 0.5, ey = r.y + r.h + 58;
    win(g, ex, ey, W * 0.46, 70, 'Pikko Error', '#d84a2f');
    text(g, '2026, the new era.', ex + 12, ey + 46, `12px ${SANS}`, '#222');
    g.fillStyle = '#fff'; g.strokeStyle = '#888'; g.fillRect(ex + W * 0.46 - 46, ey + 36, 36, 20); g.strokeRect(ex + W * 0.46 - 46, ey + 36, 36, 20);
    text(g, 'OK', ex + W * 0.46 - 28, ey + 50, `11px ${SANS}`, '#222', 'center');
    // start-menu list
    const mx = 10, my = r.y + r.h + 58;
    g.fillStyle = '#ece9d8'; g.fillRect(mx, my, W * 0.38, 92);
    g.fillStyle = '#2f63d8'; g.fillRect(mx, my, 14, 92);
    ['Programs ▸', 'Documents ▸', 'Settings ▸', 'Run...'].forEach((s, i) => {
      g.fillStyle = ['#ffd23d', '#7aa6ff', '#9be33a', '#ff8fcf'][i]; g.fillRect(mx + 20, my + 8 + i * 21, 11, 11);
      text(g, s, mx + 38, my + 18 + i * 21, `11px ${SANS}`, '#222');
    });
    arrowCursor(g, W * 0.62 + bob(t, 1.3, 10), r.y + r.h * 0.8 + bob(t, 1.7, 8), 22);
    for (let i = 0; i < 5; i++) { starPath(g, rnd() * W, rnd() * H * 0.9, 9, 4); g.fillStyle = '#ffe23a'; g.fill(); }
  },
};

// ---------------------------------------------------------------- 5. idol poster
const poster: Frame = {
  draw(g, W, H, t) {
    const s = Math.min(W, H);
    // checker panels in the corners
    const corner = (pts: Pt[]) => {
      g.save(); g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.clip();
      checker(g, 0, 0, W, H, 9, '#ff6fc0', '#ffd0ec'); g.restore();
    };
    corner([{ x: 0, y: H * 0.42 }, { x: W * 0.28, y: H * 0.55 }, { x: 0, y: H * 0.7 }]);
    corner([{ x: W, y: H * 0.05 }, { x: W * 0.72, y: 0 }, { x: W, y: 0 }]);
    corner([{ x: W * 0.62, y: H }, { x: W, y: H * 0.8 }, { x: W, y: H }]);
    // big star outline frame
    g.save();
    g.lineJoin = 'round';
    starPath(g, W * 0.5, H * 0.44, s * 0.62, s * 0.3, 5, -Math.PI / 2 - 0.15);
    g.lineWidth = 10; g.strokeStyle = '#4fa8ff'; g.stroke();
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
    // pixel glitch blocks
    const rnd = seeded(12);
    for (let i = 0; i < 18; i++) {
      const on = Math.sin(t * 3 + i * 1.7) > -0.3;
      if (!on) continue;
      const x = W * (0.6 + rnd() * 0.38), y = H * (0.05 + rnd() * 0.25), z = 6 + rnd() * 12;
      g.fillStyle = i % 4 ? '#fff' : '#4fa8ff'; g.fillRect(x, y, z, z);
    }
    sparkle(g, W * 0.3, H * 0.3, 16 + bob(t, 4, 3));
    sparkle(g, W * 0.75, H * 0.55, 12 + bob(t, 4, 3, 2));
    // ring doodle
    g.save(); g.strokeStyle = '#ff3ec8'; g.lineWidth = 3; g.beginPath(); g.ellipse(W * 0.22, H * 0.12, 46, 16, -0.3, 0, Math.PI * 2); g.stroke(); g.restore();
    // script name on a banner
    g.save(); g.translate(W * 0.08, H * 0.6); g.rotate(-0.1);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -38); g.lineTo(W * 0.62, -46); g.lineTo(W * 0.66, 12); g.lineTo(6, 18); g.closePath(); g.fill();
    g.font = `italic 700 ${Math.round(s * 0.13)}px Georgia, 'Times New Roman', serif`;
    g.fillStyle = '#ff3ec8'; g.fillText('Pikko', 18, 4);
    g.lineWidth = 1.5; g.strokeStyle = '#4fa8ff'; g.strokeText('Pikko', 18, 4);
    g.restore();
    label(g, 'Pikko Cam', W * 0.18, H * 0.645, 12, '#ff6fc0', '#fff');
    label(g, 'The Chase', W * 0.06, H * 0.36, 11, '#fff', '#111');
    label(g, 'Lemonpink..', W * 0.62, H * 0.2, 11, '#fff', '#111');
    // bottom caption bar
    const by = H * 0.72;
    g.fillStyle = '#ff3ec8'; g.fillRect(W * 0.04, by, W * 0.66, 30);
    text(g, '"PIKKO CAM" is the debut single of', W * 0.06, by + 13, `700 10px ${SANS}`, '#fff');
    text(g, 'Hearts & Stars, out now.', W * 0.06, by + 25, `700 10px ${SANS}`, '#fff');
    g.fillStyle = '#1f7ae0'; g.fillRect(W * 0.72, by, W * 0.22, 30);
    text(g, 'Since', W * 0.83, by + 13, `700 10px ${SANS}`, '#fff', 'center');
    text(g, String(today().y), W * 0.83, by + 26, `700 12px ${SANS}`, '#fff', 'center');
  },
};

// ---------------------------------------------------------------- 6. magazine collage
const BLUE = '#1f35ff';
const magazine: Frame = {
  draw(g, W, H, t) {
    const s = Math.min(W, H);
    g.save(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = `900 ${Math.round(s * 0.09)}px ${SANS}`; g.fillStyle = BLUE;
    g.fillText('BACK & FORTH?', W * 0.05, H * 0.15);
    g.font = `italic 700 ${Math.round(s * 0.07)}px Georgia, serif`; g.fillText('Pikko', W * 0.42, H * 0.21);
    g.restore();
    // framed boxes
    g.save(); g.strokeStyle = BLUE; g.lineWidth = 2;
    g.strokeRect(W * 0.08, H * 0.3, W * 0.36, H * 0.14);
    g.strokeRect(W * 0.55, H * 0.48, W * 0.36, H * 0.12);
    g.beginPath(); g.moveTo(W * 0.44, H * 0.37); g.lineTo(W * 0.55, H * 0.54); g.stroke();
    g.restore();
    label(g, 'Mood', W * 0.08, H * 0.44, 11, BLUE, '#fff');
    label(g, 'Star', W * 0.55, H * 0.6, 11, BLUE, '#fff');
    const d = today();
    label(g, `${d.m}.${d.d}.${d.y}`, W * 0.66, H * 0.33, 11, BLUE, '#fff');
    label(g, 'OH WOW', W * 0.7, H * 0.08, 13, BLUE, '#fff', BOLD);
    for (const [x, y] of [[0.88, 0.4], [0.12, 0.62]]) {
      g.fillStyle = BLUE; g.fillRect(W * x - 14, H * y - 14, 28, 28);
      text(g, '!!!', W * x, H * y + 5, `900 14px ${SANS}`, '#fff', 'center');
    }
    // translucent yellow tape
    g.save(); g.globalAlpha = 0.55; g.fillStyle = '#ffe23a';
    g.translate(W * 0.68, H * 0.42); g.rotate(0.2); g.fillRect(0, 0, 70, 22); g.restore();
    // stars
    const rnd = seeded(5);
    for (let i = 0; i < 7; i++) {
      starPath(g, rnd() * W, H * (0.25 + rnd() * 0.5), 7 + rnd() * 9, 4 + rnd() * 2, 5, t * 0.3 + i);
      g.fillStyle = BLUE; g.fill();
    }
    // scribbles
    g.save(); g.strokeStyle = BLUE; g.lineWidth = 2; g.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      g.beginPath();
      const ox = W * (0.15 + k * 0.5), oy = H * (0.66 + k * 0.04);
      for (let i = 0; i < 18; i++) {
        const x = ox + i * 6 + Math.sin(i * 1.7 + t) * 10, y = oy + Math.cos(i * 2.3) * 14;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    g.restore();
    g.save(); g.translate(W * 0.05, H * 0.7); g.rotate(-0.04);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = `italic 900 ${Math.round(s * 0.065)}px ${SANS}`;
    g.fillStyle = '#fff'; g.fillRect(-6, -s * 0.07, g.measureText("I'M ENOUGH AS I AM.").width + 14, s * 0.13);
    g.fillStyle = BLUE;
    g.fillText("I'M ENOUGH AS I AM.", 0, 0);
    g.font = `700 ${Math.round(s * 0.03)}px ${SANS}`; g.fillText('and that is the whole point.', 4, s * 0.05);
    g.restore();
  },
};

// ---------------------------------------------------------------- 7. phone UI
const phoneRect = (W: number, H: number): Rect => ({ x: W * 0.14, y: H * 0.2, w: W * 0.6, h: H * 0.38 });
const phone: Frame = {
  rect: phoneRect,
  draw(g, W, H, t) {
    g.fillStyle = '#eef2f8'; g.fillRect(0, 0, W, H);
    const d = today();
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    text(g, `‹ ${d.y}`, 16, H * 0.08, `16px ${SANS}`, '#2f7bff');
    text(g, months[d.m - 1], 16, H * 0.13, `800 26px ${SANS}`, '#111');
    const cw = W / 7;
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((c, i) => text(g, c, cw * i + cw / 2, H * 0.165, `11px ${SANS}`, '#888', 'center'));
    for (let i = 0; i < 35; i++) {
      const x = cw * (i % 7) + cw / 2, y = H * 0.21 + Math.floor(i / 7) * H * 0.1;
      g.fillStyle = '#d4dbe6'; g.fillRect(cw * (i % 7) + 4, y - H * 0.03, cw - 8, 1);
      const n = i - 1;
      if (n >= 1 && n <= 31) text(g, String(n), x, y, `15px ${SANS}`, n === d.d ? '#ff3b30' : '#333', 'center');
    }
    // floating pill buttons
    for (const [y, a, b] of [[0.1, 'Personal', 'Get Started'], [0.16, 'Work', 'Get Started']] as const) {
      rr(g, W * 0.62, H * y, W * 0.34, 34, 17); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
      text(g, a, W * 0.66, H * y + 15, `700 11px ${SANS}`, '#555'); text(g, b, W * 0.66, H * y + 27, `10px ${SANS}`, '#999');
    }
    // photo card
    const r = phoneRect(W, H);
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 20; g.shadowOffsetY = 8;
    rr(g, r.x - 6, r.y - 22, r.w + 12, r.h + 28, 14); g.fillStyle = '#f7f7f9'; g.fill(); g.restore();
    for (let i = 0; i < 3; i++) { g.fillStyle = '#bbb'; g.beginPath(); g.arc(r.x + 8 + i * 10, r.y - 11, 3, 0, Math.PI * 2); g.fill(); }
    g.clearRect(r.x, r.y, r.w, r.h);
    // selection box
    g.save(); g.translate(r.x + r.w * 0.55, r.y + r.h * 0.35); g.rotate(0.12 + Math.sin(t) * 0.02);
    g.strokeStyle = '#2f7bff'; g.lineWidth = 2; const bw = r.w * 0.75, bh = r.h * 0.6;
    g.strokeRect(-bw / 2, -bh / 2, bw, bh);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) { g.fillStyle = '#2f7bff'; g.beginPath(); g.arc((x * bw) / 2, (y * bh) / 2, 5, 0, Math.PI * 2); g.fill(); }
    g.restore();
    // folder icon
    const fx = 10, fy = r.y + r.h * 0.15;
    g.fillStyle = '#8fc6ff'; rr(g, fx, fy, 46, 34, 5); g.fill(); g.fillStyle = '#6fb2f5'; rr(g, fx, fy - 6, 20, 10, 3); g.fill();
    // keyboard
    const ky = H * 0.68;
    g.fillStyle = '#d1d5db'; g.fillRect(0, ky, W, H - ky);
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const kw = (W - 22) / 10, kh = (H - ky) / 5.2;
    rows.forEach((row, j) => {
      const ox = (W - row.length * kw) / 2;
      for (let i = 0; i < row.length; i++) {
        const x = ox + i * kw + 3, y = ky + 10 + j * (kh + 8);
        g.fillStyle = '#fff'; rr(g, x, y, kw - 6, kh, 5); g.fill();
        text(g, row[i], x + (kw - 6) / 2, y + kh * 0.68, `${Math.round(kh * 0.5)}px ${SANS}`, '#111', 'center');
      }
    });
    g.fillStyle = '#fff'; rr(g, W * 0.26, ky + 10 + 3 * (kh + 8), W * 0.48, kh, 5); g.fill();
    text(g, 'space', W * 0.5, ky + 10 + 3 * (kh + 8) + kh * 0.66, `${Math.round(kh * 0.4)}px ${SANS}`, '#111', 'center');
    // selected text + menu
    const sy = ky - 30;
    g.font = `20px ${SANS}`; const st = 'pikko from seoul'; const stw = g.measureText(st).width;
    g.fillStyle = 'rgba(47,123,255,.3)'; g.fillRect(W * 0.12, sy - 18, stw + 8, 26);
    text(g, st, W * 0.12 + 4, sy, g.font, '#1340a0');
    for (const x of [W * 0.12, W * 0.12 + stw + 8]) { g.fillStyle = '#2f7bff'; g.fillRect(x - 1, sy - 20, 2, 30); g.beginPath(); g.arc(x, x === W * 0.12 ? sy - 22 : sy + 12, 5, 0, Math.PI * 2); g.fill(); }
    rr(g, W * 0.12, sy - 62, 120, 32, 8); g.fillStyle = '#2b2b2e'; g.fill();
    text(g, 'Copy', W * 0.12 + 14, sy - 41, `13px ${SANS}`, '#fff'); g.fillStyle = '#555'; g.fillRect(W * 0.12 + 52, sy - 58, 1, 24);
    text(g, 'Share...', W * 0.12 + 62, sy - 41, `13px ${SANS}`, '#fff');
  },
};

// ---------------------------------------------------------------- 8. profile card
const profileLayout = (W: number, H: number) => {
  const cw = Math.min(W * 0.9, 460);
  const cx = (W - cw) / 2;
  const cy = H * 0.12;
  const ph = Math.min(H * 0.36, cw * 0.95);
  return { cw, cx, cy, photo: { x: cx + 22, y: cy + 96, w: cw - 44, h: ph } as Rect };
};
const profile: Frame = {
  rect: (W, H) => profileLayout(W, H).photo,
  draw(g, W, H, t) {
    g.fillStyle = '#ffe3ec'; g.fillRect(0, 0, W, H);
    checker(g, 0, H * 0.9, W, H * 0.1, 12, '#ffe3ec', '#ffd0df');
    const { cw, cx, cy, photo } = profileLayout(W, H);
    const ch = photo.h + 96 + 210;
    g.fillStyle = '#e2502e'; g.fillRect(cx + 10, cy + 10, cw, ch);
    g.fillStyle = '#2f73c9'; g.fillRect(cx, cy, cw, ch);
    g.strokeStyle = '#111'; g.lineWidth = 2.5; g.strokeRect(cx, cy, cw, ch);
    // top bar
    g.fillStyle = '#f6efe6'; g.fillRect(cx, cy, cw, 60); g.strokeRect(cx, cy, cw, 60);
    ['#e2502e', '#f2b33d', '#5cc15c'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(cx + 16 + i * 16, cy + 16, 5, 0, Math.PI * 2); g.fill(); g.stroke(); });
    g.fillStyle = '#fff'; g.fillRect(cx + 70, cy + 6, 80, 20); g.strokeRect(cx + 70, cy + 6, 80, 20);
    text(g, 'PIKKO', cx + 110, cy + 20, `700 12px ${PIXEL}`, '#111', 'center');
    g.fillStyle = '#e2502e'; g.fillRect(cx + 160, cy + 6, cw - 176, 20); g.strokeRect(cx + 160, cy + 6, cw - 176, 20);
    text(g, '🔍 LOOKING FOR ATTENTION !!!', cx + 168, cy + 20, `700 10px ${PIXEL}`, '#fff');
    rr(g, cx + 30, cy + 34, cw - 60, 20, 10); g.fillStyle = '#fff'; g.fill(); g.stroke();
    text(g, 'https://www.pikkocam.com', cx + 42, cy + 48, `700 10px ${PIXEL}`, '#111');
    // photo frame
    g.fillStyle = '#e2502e'; g.fillRect(photo.x - 8, photo.y - 26, photo.w + 16, photo.h + 34);
    g.strokeRect(photo.x - 8, photo.y - 26, photo.w + 16, photo.h + 34);
    g.fillStyle = '#fff'; g.fillRect(photo.x + photo.w / 2 - 40, photo.y - 22, 80, 18);
    text(g, '삐코', photo.x + photo.w / 2, photo.y - 9, `700 12px ${PIXEL}`, '#111', 'center');
    g.clearRect(photo.x, photo.y, photo.w, photo.h);
    sparkle(g, photo.x + photo.w - 6, photo.y + 6, 14, '#ffd23d');
    // fields
    const fy = photo.y + photo.h + 22;
    const d = today();
    const fields: [string, string][] = [['NAME', 'PIKKO'], ['MBTI', 'ENFP'], ['BIRTH', `${d.y}${String(d.m).padStart(2, '0')}${String(d.d).padStart(2, '0')}`]];
    fields.forEach(([k, v], i) => {
      const y = fy + i * 34;
      g.fillStyle = '#fff'; g.fillRect(cx + 22, y, 70, 22); g.strokeRect(cx + 22, y, 70, 22);
      text(g, k, cx + 57, y + 15, `700 11px ${PIXEL}`, '#111', 'center');
      text(g, v, cx + 102, y + 16, `700 14px ${PIXEL}`, '#fff');
    });
    // stats panel
    const px = cx + cw * 0.55, pw = cw * 0.45 - 22;
    checker(g, px, fy, pw, 96, 8, '#fff', '#e6e6e6'); g.strokeRect(px, fy, pw, 96);
    text(g, 'STAR SIGN', px + 8, fy + 20, `700 10px ${PIXEL}`, '#111'); label(g, '★ STAR', px + 8, fy + 26, 9, '#e2502e', '#fff', PIXEL);
    text(g, 'HEIGHT', px + 8, fy + 64, `700 10px ${PIXEL}`, '#111'); label(g, '120CM', px + 8, fy + 70, 9, '#f2b33d', '#111', PIXEL);
    // hearts row
    for (let i = 0; i < 9; i++) sprite(g, SPR.heart, { r: '#fff', w: '#ffd0df' }, cx + 22 + i * ((cw - 44) / 9), fy + 108, 2.4);
    // loading bar
    const ly = fy + 140;
    rr(g, cx + 22, ly, cw - 44, 18, 9); g.fillStyle = '#fff'; g.fill(); g.stroke();
    const p = (t * 0.15) % 1;
    g.fillStyle = '#111';
    for (let x = 0; x < (cw - 90) * p; x += 7) g.fillRect(cx + 80 + x, ly + 5, 4, 8);
    text(g, 'Loading...', cx + 30, ly + 13, `700 9px ${PIXEL}`, '#111');
    arrowCursor(g, photo.x + photo.w * 0.82 + bob(t, 1.4, 8), photo.y + photo.h * 0.72 + bob(t, 1.9, 6), 22);
  },
};

// ---------------------------------------------------------------- 9. jelly pop
const JELLY = ['#ff6f91', '#ff9a4d', '#ffd24d', '#6fd86f', '#4fb6ff', '#b07cff', '#ff6fd0'];
function jellyWord(g: Ctx, word: string, cx: number, y: number, size: number, t: number, start: number) {
  g.font = `400 ${size}px ${BOLD}`;
  const widths = [...word].map((c) => g.measureText(c).width * 0.92);
  let x = cx - widths.reduce((a, b) => a + b, 0) / 2;
  [...word].forEach((c, i) => {
    const col = JELLY[(start + i) % JELLY.length];
    const dy = Math.sin(t * 3 + i * 0.9) * size * 0.04;
    const sq = 1 + Math.sin(t * 3 + i * 0.9 + 1) * 0.04;
    g.save();
    g.translate(x + widths[i] / 2, y + dy);
    g.scale(1 / sq, sq);
    g.rotate(Math.sin(i * 2.1) * 0.08);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.18)'; g.shadowBlur = size * 0.12; g.shadowOffsetY = size * 0.05;
    g.lineJoin = 'round'; g.lineWidth = size * 0.16; g.strokeStyle = col; g.strokeText(c, 0, 0);
    g.shadowColor = 'transparent';
    const grd = g.createLinearGradient(0, -size / 2, 0, size / 2);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.35, col); grd.addColorStop(1, col);
    g.fillStyle = grd; g.fillText(c, 0, 0);
    g.globalAlpha = 0.7; g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(-widths[i] * 0.18, -size * 0.22, size * 0.08, size * 0.04, -0.6, 0, Math.PI * 2); g.fill();
    g.restore();
    x += widths[i];
  });
}
function gummy(g: Ctx, x: number, y: number, s: number, col: string, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = 0.85; g.fillStyle = col;
  const c = (cx: number, cy: number, r: number) => { g.beginPath(); g.arc(cx * s, cy * s, r * s, 0, Math.PI * 2); g.fill(); };
  c(-0.22, -0.62, 0.12); c(0.22, -0.62, 0.12); c(0, -0.42, 0.3);
  g.beginPath(); g.ellipse(0, 0.1, 0.32 * s, 0.38 * s, 0, 0, Math.PI * 2); g.fill();
  c(-0.36, -0.05, 0.12); c(0.36, -0.05, 0.12); c(-0.2, 0.46, 0.14); c(0.2, 0.46, 0.14);
  g.globalAlpha = 0.8; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-0.1 * s, -0.5 * s, 0.07 * s, 0.04 * s, -0.5, 0, Math.PI * 2); g.fill();
  g.restore();
}
const jelly: Frame = {
  draw(g, W, H, t) {
    const s = Math.min(W, H);
    jellyWord(g, 'JELLY', W / 2, H * 0.13, s * 0.2, t, 0);
    jellyWord(g, 'POP', W / 2, H * 0.24, s * 0.2, t, 3);
    g.save(); g.font = `700 ${Math.round(s * 0.03)}px ${SANS}`; g.fillStyle = '#ff5fa8'; g.textAlign = 'center';
    g.letterSpacing = '3px'; g.fillText('PLAYFUL SPARKLE FOR A BRIGHTER YOU', W / 2, H * 0.31); g.restore();
    const rnd = seeded(99);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * W, y = H * (0.36 + rnd() * 0.42);
      gummy(g, x, y + bob(t, 2, 4, i), 22 + rnd() * 16, JELLY[i % JELLY.length], (rnd() - 0.5) * 1.2);
    }
    for (let i = 0; i < 10; i++) sparkle(g, rnd() * W, rnd() * H * 0.85, 4 + 5 * (0.5 + 0.5 * Math.sin(t * 4 + i)));
  },
};

export const FRAMES: Record<string, Frame> = { game, music, starPunch, desktop, poster, magazine, phone, profile, jelly };
