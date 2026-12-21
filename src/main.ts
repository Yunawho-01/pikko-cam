import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { Camera } from './camera';
import { Stage } from './stage';
import { Pikko, type PikkoMood } from './pikko';
import { HandTracker, PersonTracker, FaceTracker, SegTracker } from './hands';
import { HandViz } from './handviz';
import { buildPerson, applyFaceMesh, defaultPerson, type Person, type Nail } from './frames';
import { nailText, personColors } from './looks';
import { GestureEngine, type Gesture } from './gestures';
import { FILTERS, FILTER_INDEX, FIRST_FRAME } from './filters';
import { captureFrame, download, fileName, share } from './capture';

registerSW({ immediate: true });

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const stageCanvas = $<HTMLCanvasElement>('stage');
const toastEl = $('gesture-toast');
const intensityEl = $('intensity');
const intensityFill = intensityEl.querySelector<HTMLElement>('.fill')!;
const intensityVal = intensityEl.querySelector<HTMLElement>('.val')!;
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tab')];
const countdownEl = $('countdown');
const flashEl = $('flash');
const filtersEl = $('filters');
const galleryBtn = $<HTMLButtonElement>('btn-gallery');
const handsBtn = $<HTMLButtonElement>('btn-hands');
const loading = $('loading');
const loadingText = $('loading-text');
const startBtn = $<HTMLButtonElement>('btn-start');
const textBtn = $<HTMLButtonElement>('btn-text');
const textEdit = $('text-edit');
const textInput = $<HTMLInputElement>('text-input');

const camera = new Camera(video);
const stage = new Stage(stageCanvas, video);
const pikko = new Pikko($<HTMLCanvasElement>('pikko'));
const tracker = new HandTracker();
const people = new PersonTracker();
const faces = new FaceTracker();
const segs = new SegTracker();
const handViz = new HandViz($<HTMLCanvasElement>('handviz'));
const engine = new GestureEngine();

let current = 0;
const intensities = FILTERS.map(() => 1);
let handsOn = true;
let counting = false;
let lastShot: Blob | null = null;
let lastShotUrl = '';

// ---------- UI helpers ----------
let toastTimer = 0;
function toast(msg: string, ms = 1400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), ms);
}

function setFilter(i: number, announce = false) {
  current = (i + FILTERS.length) % FILTERS.length;
  const f = FILTERS[current];
  stage.apply(f);
  stage.intensity = intensities[current];
  if (f.frame && needsBody()) void people.load().catch((e: unknown) => console.error(e));
  if (f.frame?.face) void faces.load().catch((e: unknown) => console.error(e));
  if (needsMask()) void segs.load().catch((e: unknown) => console.error(e));
  else stage.setMask(null, 0, 0);
  textBtn.classList.toggle('hidden', !f.frame?.wantsText);
  if (f.frame?.wantsText && !nailText.value) toast('✏️ 버튼을 눌러 손톱에 넣을 글자를 정해 보세요', 2400);
  pikko.setAccent(FILTERS[current].accent);
  showGroup(current >= FIRST_FRAME ? 'frame' : 'color');
  chips.forEach((el, j) => {
    el.classList.toggle('active', j === current);
    el.setAttribute('aria-pressed', String(j === current));
  });
  chips[current]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  if (announce) toast(f.name);
}

type Group = 'color' | 'frame';
let group: Group | null = null;
function showGroup(g: Group) {
  if (g === group) return;
  group = g;
  tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.group === g)));
  chips.forEach((el, j) => el.classList.toggle('hidden', (j >= FIRST_FRAME) !== (g === 'frame')));
  filtersEl.scrollLeft = 0;
}
tabs.forEach((t) => t.addEventListener('click', () => {
  const g = t.dataset.group as Group;
  showGroup(g);
  // jump into the tab's list only if the current look lives in the other one
  if ((current >= FIRST_FRAME) !== (g === 'frame')) setFilter(g === 'frame' ? FIRST_FRAME : 0);
}));

const chips = FILTERS.map((f, i) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = f.name;
  b.addEventListener('click', () => setFilter(i));
  filtersEl.appendChild(b);
  return b;
});
setFilter(0);

// ---------- your own letters (nail lettering frame) ----------
textInput.value = nailText.value = localStorage.getItem('pikko-nail-text') ?? '';
textBtn.addEventListener('click', () => {
  textEdit.classList.remove('hidden');
  textInput.focus();
  textInput.select();
});
function saveText() {
  nailText.value = textInput.value.trim().slice(0, 10);
  localStorage.setItem('pikko-nail-text', nailText.value);
  textEdit.classList.add('hidden');
}
textInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveText(); });
$('btn-text-ok').addEventListener('click', saveText);

// the shutter is Pikko's face: it blinks when a photo is taken
const shutterBtn = $<HTMLButtonElement>('btn-shutter');
function blink() {
  shutterBtn.classList.remove('blink');
  void shutterBtn.offsetWidth;
  shutterBtn.classList.add('blink');
}

// ---------- capture ----------
async function shoot() {
  stage.render(performance.now() / 1000, 0);
  const blob = await captureFrame(stageCanvas);
  flashEl.classList.remove('go');
  void flashEl.offsetWidth;
  flashEl.classList.add('go');
  pikko.react('shutter');
  blink();
  lastShot = blob;
  if (lastShotUrl) URL.revokeObjectURL(lastShotUrl);
  lastShotUrl = URL.createObjectURL(blob);
  galleryBtn.style.backgroundImage = `url(${lastShotUrl})`;
}

async function countdownShoot() {
  if (counting) return;
  counting = true;
  for (const n of [3, 2, 1]) {
    countdownEl.textContent = String(n);
    countdownEl.classList.remove('tick');
    void countdownEl.offsetWidth;
    countdownEl.classList.add('tick');
    await new Promise((r) => setTimeout(r, 900));
  }
  countdownEl.classList.remove('tick');
  await shoot();
  counting = false;
}

shutterBtn.addEventListener('click', () => void shoot());

const preview = $('preview');
galleryBtn.addEventListener('click', () => {
  if (!lastShot) return toast('아직 찍은 사진이 없어요');
  $<HTMLImageElement>('preview-img').src = lastShotUrl;
  preview.classList.remove('hidden');
});
$('btn-close').addEventListener('click', () => preview.classList.add('hidden'));
$('btn-save').addEventListener('click', () => {
  if (lastShot) download(lastShot, fileName());
  toast('저장했어요');
});
const shareBtn = $<HTMLButtonElement>('btn-share');
if (!('share' in navigator)) shareBtn.classList.add('hidden');
shareBtn.addEventListener('click', async () => {
  if (lastShot && !(await share(lastShot, fileName()))) toast('이 기기에서는 공유를 지원하지 않아요');
});

const help = $('help');
$('btn-help').addEventListener('click', () => help.classList.remove('hidden'));
$('btn-help-close').addEventListener('click', () => help.classList.add('hidden'));

$('btn-flip').addEventListener('click', async () => {
  try {
    if (!(await camera.flip())) return toast('카메라가 하나뿐이에요');
    stage.mirror = engine.mirror = camera.facing === 'user';
  } catch {
    toast('카메라를 바꾸지 못했어요');
  }
});

handsBtn.addEventListener('click', () => {
  handsOn = !handsOn;
  handsBtn.classList.toggle('on', handsOn);
  handsBtn.setAttribute('aria-pressed', String(handsOn));
  toast(handsOn ? '손동작 인식 켬' : '손동작 인식 끔');
  if (!handsOn) { intensityEl.classList.remove('show'); pikko.track(null); handViz.set(null, (x, y) => ({ x, y })); }
});

// ---------- gestures ----------
const GESTURE_TEXT: Record<Gesture, string> = {
  victory: '반짝이', heart: '젤리 하트', palm: '랜덤 필터', thumb: '3초 뒤 촬영',
  fist: '원본', loveyou: '숨은 동작 찾음', swipeL: '다음 필터', swipeR: '이전 필터',
};
const GESTURE_MOOD: Record<Gesture, PikkoMood> = {
  victory: 'victory', heart: 'heart', palm: 'palm', thumb: 'thumb', fist: 'fist', loveyou: 'wow', swipeL: 'swipeL', swipeR: 'swipeR',
};

function onGesture(g: Gesture, raw: { x: number; y: number }) {
  const at = stage.videoToScreen(raw.x, raw.y);
  const px = { x: at.x * window.innerWidth, y: at.y * window.innerHeight };
  toast(GESTURE_TEXT[g]);
  pikko.react(GESTURE_MOOD[g]);
  handViz.pulse();
  const frame = stage.hasFrame;
  switch (g) {
    case 'victory':
      if (frame) stage.pop(px.x, px.y, 'victory');
      else stage.effects.glitter(at.x, at.y);
      break;
    case 'heart':
      if (frame) stage.pop(px.x, px.y, 'heart');
      else stage.effects.jellyHearts(at.x, at.y);
      break;
    case 'palm': {
      // random color filter; on a frame, a random other frame
      const [from, to] = frame ? [FIRST_FRAME, FILTERS.length] : [1, FIRST_FRAME];
      let next = current;
      while (next === current) next = from + Math.floor(Math.random() * (to - from));
      setFilter(next, true);
      break;
    }
    case 'thumb': void countdownShoot(); break;
    case 'fist': setFilter(FILTER_INDEX.clear); break;
    case 'swipeL': setFilter(current + 1, true); break;
    case 'swipeR': setFilter(current - 1, true); break;
    case 'loveyou':
      if (frame) stage.pop(px.x, px.y, 'wow');
      else {
        stage.effects.glitter(at.x, at.y, 220);
        stage.effects.jellyHearts(at.x, at.y, 10);
      }
      break;
  }
}

const zzz = $('zzz');
pikko.onSleepChange = (asleep) => zzz.classList.toggle('show', asleep);

// ---------- person tracking for frame filters ----------
/** the body model is needed for shoulders/feet and for the person mask (cut-outs, outlines) */
function needsBody() {
  return FILTERS[current].frame?.body === true;
}
function needsMask() {
  const fr = FILTERS[current].frame;
  return !!fr && (!!fr.popOut || !!fr.mask);
}
let bodyP: Person | null = null;
let faceLm: { x: number; y: number }[] | null = null;
let faceAt = 0;
let shown: Person | null = null;

/** eases the new person toward the shown one, so props don't jitter */
function smooth(next: Person): Person {
  if (!shown || !shown.present || !next.present) return (shown = next);
  const k = Math.min(1, Math.max(0.35, Math.hypot(next.face.x - shown.face.x, next.face.y - shown.face.y) / (next.r * 0.6)));
  const mix = (a: unknown, b: unknown): unknown => {
    if (b && typeof b === 'object' && 'x' in b && a && typeof a === 'object' && 'x' in a) {
      const o = { ...(b as Record<string, number>) };
      for (const key of Object.keys(o)) if (typeof o[key] === 'number') o[key] = (a as Record<string, number>)[key] + (o[key] - (a as Record<string, number>)[key]) * k;
      return o;
    }
    if (typeof b === 'number' && typeof a === 'number') return a + (b - a) * k;
    return b;
  };
  const out = { ...next } as Record<string, unknown>;
  for (const key of Object.keys(out)) out[key] = mix((shown as unknown as Record<string, unknown>)[key], out[key]);
  return (shown = out as unknown as Person);
}

function publishPerson(now: number) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  let p = bodyP;
  if (faceLm && now - faceAt < 400) p = applyFaceMesh(p ?? defaultPerson(W, H), faceLm, (x, y) => stage.camToScreen(x, y));
  stage.person = p ? smooth(p) : defaultPerson(W, H);
  if (!p) shown = null;
}

function updateBody(now: number) {
  const r = people.detect(video, now);
  if (r === undefined) return;
  if (!r) {
    bodyP = null;
    stage.setPerson(null, null, 0, 0, null);
  } else {
    bodyP = buildPerson(r.landmarks, (x, y) => stage.camToScreen(x, y), window.innerWidth, window.innerHeight);
    const lm = r.landmarks;
    const focus = { x: (lm[7].x + lm[8].x) / 2, y: (lm[2].y + lm[5].y + lm[9].y + lm[10].y) / 4, w: Math.max(0.05, Math.abs(lm[7].x - lm[8].x) * 1.2) };
    stage.setPerson(bodyP, r.mask, r.maskW, r.maskH, focus);
  }
  publishPerson(now);
}

// colors of hair, skin and clothes, for the little cartoon in the personality-card frame
const sampleCanvas = document.createElement('canvas');
sampleCanvas.width = sampleCanvas.height = 48;
const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;
let lastSample = 0;
function sampleColors(now: number) {
  if (!faceLm || now - lastSample < 800 || video.readyState < 2) return;
  lastSample = now;
  sampleCtx.drawImage(video, 0, 0, 48, 48);
  const img = sampleCtx.getImageData(0, 0, 48, 48).data;
  const at = (x: number, y: number) => {
    const cx = Math.max(1, Math.min(46, Math.round(x * 47))), cy = Math.max(1, Math.min(46, Math.round(y * 47)));
    let r = 0, g = 0, b = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = ((cy + dy) * 48 + cx + dx) * 4; r += img[i]; g += img[i + 1]; b += img[i + 2]; }
    return `rgb(${Math.round(r / 9)},${Math.round(g / 9)},${Math.round(b / 9)})`;
  };
  const f = faceLm;
  const h = f[152].y - f[10].y;
  personColors.hat = at(f[10].x, f[10].y - h * 0.2);
  personColors.hair = at(f[234].x - (f[454].x - f[234].x) * 0.06, f[234].y + h * 0.12);
  personColors.skin = at((f[50].x + f[280].x) / 2, (f[50].y + f[280].y) / 2);
  personColors.top = at(f[152].x, Math.min(0.98, f[152].y + h * 0.6));
  personColors.bottom = at(f[152].x, Math.min(0.99, f[152].y + h * 1.8));
}

function updateFace(now: number) {
  const r = faces.detect(video, now);
  if (r === undefined) return;
  faceLm = r;
  faceAt = now;
  if (FILTERS[current].frame && FILTERS[current].id.startsWith('traits')) sampleColors(now);
  publishPerson(now);
}

const TIPS = [4, 8, 12, 16, 20];
function nailsOf(hands: { landmarks: { x: number; y: number }[] }[]): Nail[] {
  const out: Nail[] = [];
  for (const h of hands) {
    for (const t of TIPS) {
      const tip = stage.camToScreen(h.landmarks[t].x, h.landmarks[t].y);
      const dip = stage.camToScreen(h.landmarks[t - 1].x, h.landmarks[t - 1].y);
      const len = Math.hypot(tip.x - dip.x, tip.y - dip.y);
      out.push({ x: tip.x + (dip.x - tip.x) * 0.38, y: tip.y + (dip.y - tip.y) * 0.38, a: Math.atan2(tip.y - dip.y, tip.x - dip.x), s: len * (t === 4 ? 1.05 : 0.95) });
    }
  }
  return out;
}

// ---------- main loop ----------
let last = performance.now();
let tick = 0;
let devHand = false; // dev hook: keep a fake hand on screen
let devNails: Nail[] | null = null;
function loop(nowMs: number) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;

  // one tracker per animation frame, taking turns, so a frame never waits on two models
  tick++;
  const fr = FILTERS[current].frame;
  const turns: ('hand' | 'body' | 'face' | 'seg')[] = [];
  if ((handsOn || fr?.hands) && tracker.ready) turns.push('hand');
  if (fr && needsBody()) turns.push('body');
  if (fr && needsMask()) turns.push('seg');
  if (fr?.face) turns.push('face');
  if (fr?.hands && tracker.ready) turns.push('hand'); // nail letters follow fingers closely
  const turn = turns.length ? turns[tick % turns.length] : null;
  if (turn === 'body') updateBody(nowMs);
  else if (turn === 'face') updateFace(nowMs);
  else if (turn === 'seg') { const m = segs.detect(video, nowMs); if (m) stage.setMask(m, segs.w, segs.h); }
  else if (turn === 'hand') {
    const hands = tracker.detect(video, nowMs);
    if (hands) {
      stage.nails = devNails ?? (fr?.hands ? nailsOf(hands) : []);
      if (handsOn) {
        const u = engine.update(hands, nowMs);
        if (!devHand) handViz.set(hands[0]?.landmarks ?? null, (x, y) => stage.camToScreen(x, y));
        u.events.forEach((e) => onGesture(e.gesture, e.at));
        pikko.track(u.hand ? stage.videoToScreen(u.hand.x, u.hand.y) : null);
        if (u.pinch !== null) {
          intensities[current] = u.pinch;
          stage.intensity = u.pinch;
          intensityFill.style.height = `${Math.round(u.pinch * 100)}%`;
          intensityVal.textContent = String(Math.round(u.pinch * 100));
          intensityEl.classList.add('show');
        } else {
          intensityEl.classList.remove('show');
        }
      }
    }
  }
  handViz.draw(dt, handsOn);

  stage.render(nowMs / 1000, dt);
  pikko.update(dt);
  requestAnimationFrame(loop);
}

// ---------- boot ----------
async function boot() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    loadingText.textContent = '이 주소에서는 카메라를 쓸 수 없어요. https 주소로 열어주세요.';
    return;
  }
  try {
    loadingText.textContent = '삐코가 카메라를 켜는 중…';
    await camera.start('user');
    stage.mirror = engine.mirror = true;
  } catch (err) {
    console.error(err);
    loadingText.innerHTML = '카메라 권한이 필요해요.<br>브라우저 설정에서 카메라를 허용한 뒤 다시 눌러주세요.';
    startBtn.classList.remove('hidden');
    return;
  }
  loading.classList.add('hidden');
  requestAnimationFrame(loop);

  try {
    await tracker.init();
    toast('손을 보여주면 삐코가 따라 해요', 2600);
  } catch (err) {
    console.error(err);
    toast('손동작 인식을 불러오지 못했어요', 2600);
    handsOn = false;
    handsBtn.classList.remove('on');
    handsBtn.setAttribute('aria-pressed', 'false');
  }
}

startBtn.addEventListener('click', () => {
  startBtn.classList.add('hidden');
  void boot();
});
void boot();

// Dev-only hook for trying gestures without a camera hand: __pikko.gesture('heart')
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__pikko = {
    gesture: (g: Gesture) => onGesture(g, { x: 0.5, y: 0.55 }),
    nails: (n: Nail[], text: string) => { devNails = n; stage.nails = n; nailText.value = text; },
    hand: (lm: { x: number; y: number; z: number; visibility: number }[]) => { devHand = true; handViz.set(lm, (x, y) => stage.camToScreen(x, y)); },
  };
}
