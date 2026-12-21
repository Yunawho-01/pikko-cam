import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { Camera } from './camera';
import { Stage } from './stage';
import { Pikko, type PikkoMood } from './pikko';
import { HandTracker, PoseTracker } from './hands';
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
const countdownEl = $('countdown');
const flashEl = $('flash');
const filtersEl = $('filters');
const galleryBtn = $<HTMLButtonElement>('btn-gallery');
const handsBtn = $<HTMLButtonElement>('btn-hands');
const loading = $('loading');
const loadingText = $('loading-text');
const startBtn = $<HTMLButtonElement>('btn-start');

const camera = new Camera(video);
const stage = new Stage(stageCanvas, video);
const pikko = new Pikko($<HTMLCanvasElement>('pikko'));
const tracker = new HandTracker();
const pose = new PoseTracker();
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
  if (f.frame?.pose) void pose.load().catch((e) => console.error(e));
  pikko.setAccent(FILTERS[current].accent);
  const chips = filtersEl.querySelectorAll('.chip');
  chips.forEach((el, j) => el.classList.toggle('active', j === current));
  chips[current]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  if (announce) toast(`✦ ${FILTERS[current].name} ✦`);
}

FILTERS.forEach((f, i) => {
  if (i === FIRST_FRAME) {
    const sep = document.createElement('span');
    sep.className = 'chip-sep';
    sep.textContent = '✦ 프레임';
    filtersEl.appendChild(sep);
  }
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = f.name;
  b.addEventListener('click', () => setFilter(i));
  filtersEl.appendChild(b);
});
setFilter(0);

// ---------- capture ----------
async function shoot() {
  stage.render(performance.now() / 1000, 0);
  const blob = await captureFrame(stageCanvas);
  flashEl.classList.remove('go');
  void flashEl.offsetWidth;
  flashEl.classList.add('go');
  pikko.react('shutter');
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

$('btn-shutter').addEventListener('click', () => void shoot());

const preview = $('preview');
galleryBtn.addEventListener('click', () => {
  if (!lastShot) return toast('아직 찍은 사진이 없어요');
  $<HTMLImageElement>('preview-img').src = lastShotUrl;
  preview.classList.remove('hidden');
});
$('btn-close').addEventListener('click', () => preview.classList.add('hidden'));
$('btn-save').addEventListener('click', () => {
  if (lastShot) download(lastShot, fileName());
  toast('저장했어요!');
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
  toast(handsOn ? '손동작 인식 ON' : '손동작 인식 OFF');
  if (!handsOn) { intensityEl.classList.remove('show'); pikko.track(null); }
});

// ---------- gestures ----------
const GESTURE_TEXT: Record<Gesture, string> = {
  victory: '✌️ 반짝반짝!', heart: '🫶 젤리 하트!', palm: '🖐️ 랜덤 색감!', thumb: '👍 3초 뒤 찰칵!',
  fist: '✊ 원본으로', loveyou: '🤟 숨은 동작 발견!', swipeL: '👋 다음 필터', swipeR: '👋 이전 필터',
};
const GESTURE_MOOD: Record<Gesture, PikkoMood> = {
  victory: 'victory', heart: 'heart', palm: 'palm', thumb: 'thumb', fist: 'fist', loveyou: 'wow', swipeL: 'swipeL', swipeR: 'swipeR',
};

function onGesture(g: Gesture, raw: { x: number; y: number }) {
  const at = stage.videoToScreen(raw.x, raw.y);
  toast(GESTURE_TEXT[g]);
  pikko.react(GESTURE_MOOD[g]);
  switch (g) {
    case 'victory': stage.effects.glitter(at.x, at.y); break;
    case 'heart': stage.effects.jellyHearts(at.x, at.y); break;
    case 'palm': {
      let next = current;
      while (next === current) next = 1 + Math.floor(Math.random() * (FIRST_FRAME - 1));
      setFilter(next, true);
      break;
    }
    case 'thumb': void countdownShoot(); break;
    case 'fist': setFilter(FILTER_INDEX.clear); break;
    case 'swipeL': setFilter(current + 1, true); break;
    case 'swipeR': setFilter(current - 1, true); break;
    case 'loveyou':
      stage.effects.glitter(at.x, at.y, 220);
      stage.effects.jellyHearts(at.x, at.y, 10);
      break;
  }
}

const zzz = $('zzz');
pikko.onSleepChange = (asleep) => zzz.classList.toggle('show', asleep);

// ---------- body anchors for the game frame ----------
type P = { x: number; y: number };
const smooth = (prev: P | null, next: P | null): P | null => {
  if (!next) return null;
  if (!prev) return next;
  return { x: prev.x + (next.x - prev.x) * 0.35, y: prev.y + (next.y - prev.y) * 0.35 };
};
function updateAnchors(body: ReturnType<PoseTracker['detect']>) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const px = (p: P | null) => {
    if (!p) return null;
    const s = stage.videoToScreen(p.x, p.y);
    return { x: s.x * W, y: s.y * H };
  };
  const a = stage.anchors;
  if (!body) {
    a.head = null;
    a.feet = null;
    return;
  }
  a.head = smooth(a.head, px(body.head));
  a.feet = smooth(a.feet, px(body.feet));
  const width = Math.abs(stage.videoToScreen(body.shoulder, 0).x - stage.videoToScreen(0, 0).x) * W;
  a.size = a.size ? a.size + (width - a.size) * 0.3 : width;
}

// ---------- main loop ----------
let last = performance.now();
function loop(nowMs: number) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;

  if (handsOn && tracker.ready) {
    const hands = tracker.detect(video, nowMs);
    if (hands) {
      const u = engine.update(hands, nowMs);
      u.events.forEach((e) => onGesture(e.gesture, e.at));
      pikko.track(u.hand ? stage.videoToScreen(u.hand.x, u.hand.y) : null);
      if (u.pinch !== null) {
        intensities[current] = u.pinch;
        stage.intensity = u.pinch;
        intensityFill.style.height = `${Math.round(u.pinch * 100)}%`;
        intensityEl.classList.add('show');
      } else {
        intensityEl.classList.remove('show');
      }
    }
  }

  if (FILTERS[current].frame?.pose) {
    const body = pose.detect(video, nowMs);
    if (body !== undefined) updateAnchors(body);
  }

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
    toast('✋ 손을 보여주면 삐코가 따라 해요!', 2600);
  } catch (err) {
    console.error(err);
    toast('손동작 인식을 불러오지 못했어요', 2600);
    handsOn = false;
    handsBtn.classList.remove('on');
  }
}

startBtn.addEventListener('click', () => {
  startBtn.classList.add('hidden');
  void boot();
});
void boot();

// Dev-only hook for trying gestures without a camera hand: __pikko.gesture('heart')
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__pikko = { gesture: (g: Gesture) => onGesture(g, { x: 0.5, y: 0.55 }) };
}
