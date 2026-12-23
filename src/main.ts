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
  if (document.querySelector<HTMLDialogElement>("#pikkoEdit")?.open) { requestAnimationFrame(loop); return; }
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

import { FilesetResolver as StudioFiles, ImageSegmenter as StudioSegmenter } from '@mediapipe/tasks-vision';
function installStudio(){
 const names=['공유 앨범','어안 두 컷','포커스 포스터','도시 날씨','데스크톱','숲속 날씨','뮤직 팝업','가든 앨범','여행 동선','딸기 다이어리','오려낸 별','라이프 모드'];
 const captions=['My picks','<3','SHINE','Taipei 26° / Seoul 28° / Ottawa 14° / Daejeon 29° / Suwon 27°','just late / THOUGHTS. / 486.','Hong Kong 30° / Seoul 22° / Ottawa 15° / Daejeon 24° / Suwon 23°','On repeat / My playlist / Stay a little longer','Today / 8:15 PM','Place to go / Coffee stop / Safari / Old town / 1h 26m','just me / a little more love / you look beautiful','Little star','오늘의 나 / 휴식하기'];
 const city=['배경','첫째','둘째','셋째','넷째','다섯째'];
 const labels=[['중앙','왼쪽','오른쪽','썸네일'],['위','아래'],['흑백 배경','컬러 컷'],city,['주인공'],city,['플레이어','배경'],['메인','미니 1','미니 2','미니 3','정원 배경'],['배경','경유지 1','경유지 2','경유지 3'],['왼쪽','배경','카드 1','카드 2','디카'],['위 인물','아래 실루엣'],['메인','프로필']];
 const counts=labels.map(x=>x.length), sizes=[[720,960],[720,960],[720,900],[720,1240],[720,1080],[720,1280],[720,960],[720,720],[720,720],[1200,680],[720,960],[720,900]];
 const dialog=document.createElement('dialog');dialog.id='pikkoEdit';
 dialog.innerHTML=`<style>
 #pikkoEdit{margin:0;padding:0;border:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#141416;color:white;font:14px system-ui;box-sizing:border-box;overscroll-behavior:contain}
 #pikkoEdit[open]{display:flex;flex-direction:column;padding:max(12px,env(safe-area-inset-top)) 14px max(14px,env(safe-area-inset-bottom));gap:10px;overflow:auto}
 #pikkoEdit *{box-sizing:border-box}#pikkoEdit .peRow{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;max-width:800px;margin:0 auto;flex-shrink:0}
 #pikkoEdit button,.peOpen{font:600 14px system-ui;border:none;border-radius:22px;background:#303033;color:white;padding:10px 14px;white-space:nowrap;cursor:pointer}
 .peOpen{font-size:13px;background:#c6ff3d;color:#1e2414;padding:7px 13px}.peFallback{margin-top:14px}
 #pikkoEdit button[aria-pressed=true],#pikkoEdit #peSave{background:#c6ff3d;color:#17200b}
 #pikkoEdit .peStrip{overflow-x:auto;scrollbar-width:none;justify-content:flex-start;padding:2px 0;touch-action:pan-x}
 #pikkoEdit #peBox{display:grid;place-items:center;min-height:180px;flex:1;grid-template-rows:minmax(0,1fr);background:#0b0b0d;border-radius:14px;overflow:hidden}
 #peLive{width:100%;height:100%;object-fit:contain}#peCanvas{width:100%;height:100%;object-fit:contain;touch-action:none;cursor:move}
 #pikkoEdit input[type=text]{background:#242428;color:#fff;border:1px solid #45454a;width:100%;padding:9px 12px;font:16px system-ui;border-radius:9px;user-select:text;-webkit-user-select:text}
 #peZoom{flex:1;min-width:50px;accent-color:#c6ff3d}#peHint{color:#c3c3c6;font:12px system-ui;text-align:center;margin:0}
 #pikkoEdit #peSlots button{padding:7px 11px;font-size:12px}#pikkoEdit button:disabled{opacity:.5}
 </style><div class="peRow"><button id="peBack">닫기</button><strong>프레임 편집</strong><button id="peSave">저장</button></div>
 <div class="peRow peStrip" id="peList"></div><div id="peBox"><canvas id="peLive" hidden></canvas><canvas id="peCanvas"></canvas></div>
 <p id="peHint" role="status"></p><div class="peRow peStrip" id="peSlots"></div>
 <div class="peRow"><button id="pePick">사진 추가</button><button id="peSnap">카메라</button><button id="peLast">최근 사진</button><input type="file" accept="image/*" multiple id="peFiles" hidden></div>
 <div class="peRow"><label for="peZoom">확대</label><input id="peZoom" type="range" min="0.6" max="3" value="1" step=".01"><button id="peReset">위치 초기화</button></div>
 <div class="peRow"><input id="peText" type="text" aria-label="슬래시로 문구 구분" maxlength="130" placeholder="문구를 / 로 구분해 입력"></div>`;
 document.body.append(dialog);
 const get=<T extends HTMLElement=HTMLButtonElement>(id:string)=>dialog.querySelector<T>('#pe'+id)!;
 const cv=get<HTMLCanvasElement>('Canvas'),zoom=get<HTMLInputElement>('Zoom'),field=get<HTMLInputElement>('Text'),files=get<HTMLInputElement>('Files'),hint=get('Hint');
 const g=cv.getContext('2d')!, C=(w:number,h:number)=>Object.assign(document.createElement('canvas'),{width:Math.round(w),height:Math.round(h)});
 type Shot={img:HTMLCanvasElement;cut?:HTMLCanvasElement;mask?:HTMLCanvasElement;failed?:boolean};
 type Pos={x:number;y:number;z:number};
 let liveView=false,raf=0;const liveCanvas=get<HTMLCanvasElement>('Live');
 const drafts=new Map<number,{shots:Shot[],poses:Pos[],slot:number}>();
 let mode=1,slot=0,shots:Shot[]=[],poses:Pos[]=[],busy=false,model:Promise<StudioSegmenter>|undefined;
 const reset=()=>({x:0,y:0,z:1}),source=(i:number)=>shots[i],pos=(i:number)=>poses[i]??=reset();
 const needs=(i:number)=>mode===11?true:[1,5,7,8].includes(mode)?i===0:[4,6].includes(mode)&&i>0;
 async function cut(s:Shot){
  if(s.cut||s.failed)return;
  try{
   model??=StudioFiles.forVisionTasks(import.meta.env.BASE_URL+'wasm').then(fs=>StudioSegmenter.createFromOptions(fs,{baseOptions:{modelAssetPath:import.meta.env.BASE_URL+'models/selfie_segmenter.tflite',delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false}));
   const m=await model,r=m.segment(s.img);
   try{const mask=r.confidenceMasks!.at(-1)!,d=mask.getAsFloat32Array(),a=C(mask.width,mask.height),ctx=a.getContext('2d')!,buf=ctx.createImageData(a.width,a.height);let n=0;
   for(let j=0;j<d.length;j++){buf.data[4*j+3]=(d[j]-.28)*550;if(d[j]>.55)n++}if(n<d.length*.006){s.failed=true;return}
   ctx.putImageData(buf,0,0);s.mask=a;const b=C(s.img.width,s.img.height),bg=b.getContext('2d')!;bg.drawImage(s.img,0,0);bg.globalCompositeOperation='destination-in';bg.drawImage(a,0,0,b.width,b.height);s.cut=b;
   }finally{r.close()}
  }catch{model=undefined;s.failed=true}
 }
 function preview(on:boolean){
 liveView=on;cancelAnimationFrame(raf);liveCanvas.hidden=!on;cv.hidden=on;
 get('Snap').textContent=on?'● 촬영':'카메라';get('Last').textContent=on?'취소':'최근 사진';
 get('Last').disabled=!on&&!lastShot;get('Save').disabled=on||!complete();zoom.disabled=on;get('Reset').disabled=on;
 if(!on)return;
 const draw=()=>{if(!liveView||!dialog.open)return;
 const w=video.videoWidth,h=video.videoHeight;
 if(w&&h){const q=Math.min(1,960/Math.max(w,h));if(liveCanvas.width!==Math.round(w*q)||liveCanvas.height!==Math.round(h*q)){liveCanvas.width=Math.round(w*q);liveCanvas.height=Math.round(h*q)}
 const ctx=liveCanvas.getContext('2d')!;ctx.setTransform(camera.facing==='user'?-1:1,0,0,1,camera.facing==='user'?liveCanvas.width:0,0);ctx.drawImage(video,0,0,liveCanvas.width,liveCanvas.height)}
 raf=requestAnimationFrame(draw)};draw()
 }
 const complete=()=>labels[mode-1].every((_,i)=>!!shots[i]);
 function advance(){let n=labels[mode-1].findIndex((_,i)=>!shots[i]);if(n>=0)slot=n;zoom.min=needs(slot)&&mode!==11?'0.6':'1';zoom.value=String(pos(slot).z)}
 function row(){const scroll=get('Slots').scrollLeft;get('Slots').replaceChildren();for(let i=0;i<counts[mode-1];i++){let b=document.createElement('button');b.textContent=labels[mode-1][i]+(shots[i]?' ✓':'');b.setAttribute('aria-pressed',String(i===slot));b.onclick=()=>{slot=i;hint.textContent=labels[mode-1][slot]+' · '+(shots[slot]?'다시 촬영하거나 사진을 교체할 수 있어요':'이 칸에 넣을 사진을 촬영하세요');zoom.min=needs(i)&&mode!==11?"0.6":"1";zoom.value=String(pos(i).z);row();get('Pick').textContent=shots[i]?'사진 교체':'사진 추가'};get('Slots').append(b)}
 get('Pick').textContent=shots[slot]?'사진 교체':'사진 추가';get('Slots').scrollLeft=scroll;get('Last').disabled=!liveView&&!lastShot;const active=get('Slots').children[slot] as HTMLElement;if(active) active.scrollIntoView({inline:'nearest',block:'nearest'});get('Snap').disabled=video.readyState<2}
 async function refresh(){
  const token=++version;row();paint();get('Save').disabled=true;
  let list=[...new Set(Array.from({length:counts[mode-1]},(_,i)=>needs(i)?source(i):undefined).filter((s):s is Shot=>!!s))];
  if(list.some(s=>!s.cut&&!s.failed))hint.textContent='기기에서 인물을 분리하고 있어요…';
  for(const s of list){await cut(s);if(token!==version)return}
  paint();get('Save').disabled=liveView||!complete();const filled=labels[mode-1].filter((_,j)=>shots[j]).length;
  hint.textContent=filled+' / '+counts[mode-1]+'장 · '+(!complete()?labels[mode-1][slot]+' 사진을 찍거나 선택하세요':list.some(s=>s.failed)?'인물이 감지되지 않은 컷은 원본으로 표시돼요':'칸별 드래그로 위치 조정 · 문구는 / 로 구분');
  }
 let version=0;
 function select(k:number){preview(false);drafts.set(mode,{shots,poses,slot});mode=k;const old=drafts.get(k);slot=old?.slot??0;poses=old?.poses??[];shots=old?.shots??[];zoom.min=needs(slot)&&mode!==11?"0.6":"1";zoom.value=String(pos(slot).z);field.value=captions[k-1];Array.from(get('List').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(k===i+1)));void refresh()}
 names.forEach((n,i)=>{let b=document.createElement('button');b.textContent=String(i+1).padStart(2,'0')+' '+n;b.onclick=()=>select(i+1);get('List').append(b)});
 field.oninput=()=>{captions[mode-1]=field.value;paint()};zoom.oninput=()=>{pos(slot).z=+zoom.value;paint()};get('Reset').onclick=()=>{poses[slot]=reset();zoom.value='1';paint()};
 let drag:number[]|undefined;cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,pos(slot).x,pos(slot).y]};cv.onlostpointercapture=()=>{drag=undefined};
 cv.onpointermove=e=>{if(!drag)return;const a=pos(slot),k=Math.min(cv.clientWidth/cv.width,cv.clientHeight/cv.height)*2;a.x=drag[2]+(e.clientX-drag[0])/k;a.y=drag[3]+(e.clientY-drag[1])/k;paint()};
 function put(im:HTMLImageElement|HTMLVideoElement,i:number){const live=im instanceof HTMLVideoElement,w=live?im.videoWidth:im.naturalWidth,h=live?im.videoHeight:im.naturalHeight;if(!w||!h)throw Error();let q=Math.min(1,1440/Math.max(w,h)),a=C(w*q,h*q),ctx=a.getContext('2d')!;if(live&&camera.facing==='user'){ctx.translate(a.width,0);ctx.scale(-1,1)}ctx.drawImage(im,0,0,a.width,a.height);shots[i]={img:a};poses[i]=reset();zoom.value='1'}
 async function add(blobs:Blob[]){if(busy||!blobs.length)return;busy=true;preview(false);const k=mode,first=slot;get("Save").disabled=true;let error=false;
 try{for(let i=0;i<Math.min(blobs.length,counts[k-1]-first);i++){let url=URL.createObjectURL(blobs[i]);try{let img=new Image();img.src=url;await img.decode();if(!dialog.open||mode!==k)return;put(img,first+i)}catch{error=true}finally{URL.revokeObjectURL(url)}}advance();await refresh();if(error)hint.textContent='일부 사진을 열지 못했어요. JPG 또는 PNG를 선택하세요.'}finally{busy=false}}
 files.onchange=()=>{void add(Array.from(files.files||[]));files.value=''};get('Pick').onclick=()=>{if(liveView)preview(false);files.click()};
 get('Last').onclick=()=>{if(liveView){preview(false);void refresh()}else if(lastShot)void add([lastShot])};
 get('Snap').onclick=()=>{if(video.readyState<2||busy)return;
 if(!liveView){preview(true);hint.textContent=labels[mode-1][slot]+' · 구도를 맞춘 후 촬영을 눌러주세요';return}
 put(video,slot);preview(false);advance();void refresh()};
 dialog.addEventListener('close',()=>{preview(false);version++});
  get('Save').onclick=()=>{if(liveView||!complete()||busy)return;const k=mode;cv.toBlob(b=>{if(b){download(b,'PIKKO-'+k+'-'+Date.now()+'.png');hint.textContent='PNG 저장을 요청했어요.'}else hint.textContent='저장 실패 · 다시 시도하세요.'},'image/png')};
 get('Back').onclick=()=>dialog.close();
 const open=()=>{dialog.showModal();row();if(!cv.width||!get('List').querySelector('[aria-pressed=true]'))select(mode);else void refresh();};
 for(const parent of [document.querySelector('.tabs')!,loading]){const b=document.createElement('button');b.className='peOpen'+(parent===loading?' peFallback':'');b.textContent=parent===loading?'사진으로 프레임 편집':'프레임 편집';b.onclick=open;parent.append(b)}
 video.addEventListener('loadeddata',()=>{if(dialog.open)row()});
 function paint(){
 const [W,H]=sizes[mode-1];if(cv.width!==W*2||cv.height!==H*2){cv.width=W*2;cv.height=H*2}g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,W,H);
 const white='#fff',black='#15151a',blue='#145bea',cyan='#b9e8fa',cream='#fffdf6',pink='#fc679c',gray='#f3f3f4',mono='grayscale(1) contrast(1.18)',ts=captions[mode-1].split('/').map(t=>t.trim());
 const rect=(x:number,y:number,w:number,h:number,c:string,r=0)=>{g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=c;g.fill()};
 const txt=(s:string,x:number,y:number,size:number,c=black,max=W,wt=600,font='Arial')=>{g.fillStyle=c;g.font=wt+' '+size+'px '+font;g.fillText(s||'',x,y,max)};
 const circle=(x:number,y:number,r:number,c:string)=>{g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill()};
 const line=(pts:number[],c:string,w=2)=>{g.beginPath();g.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);g.strokeStyle=c;g.lineWidth=w;g.stroke()};
 const star=(x:number,y:number,r:number,c:string,ang=0)=>{g.beginPath();for(let j=0;j<10;j++){let a=ang+j*Math.PI/5-1.57,q=r*(j%2?.43:1);g.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}g.closePath();g.fillStyle=c;g.fill()};
 const shadow=(f:()=>void)=>{g.save();g.shadowColor='#1115';g.shadowBlur=30;g.shadowOffsetY=9;f();g.restore()};
 const tilt=(x:number,y:number,a:number,f:()=>void)=>{g.save();g.translate(x,y);g.rotate(a);f();g.restore()};
 const photo=(i:number,x:number,y:number,w:number,h:number,r=0,filter='none',cutout=false,fac=1,offset=0)=>{
 const s=source(i),im=(cutout&&s?.cut)||s?.img;g.save();g.beginPath();g.roundRect(x,y,w,h,r);g.clip();
 if(im){let p=pos(i),q=Math.max(w/im.width,h/im.height)*(cutout&&s?.cut?p.z:Math.max(1,p.z))*fac,dx=cutout&&s?.cut?p.x:Math.min((im.width*q-w)/2,Math.max(-(im.width*q-w)/2,p.x)),dy=cutout&&s?.cut?p.y:Math.min((im.height*q-h)/2,Math.max(-(im.height*q-h)/2,p.y+offset));g.filter=filter;g.drawImage(im,x+(w-im.width*q)/2+dx,y+(h-im.height*q)/2+dy,im.width*q,im.height*q)}
 else{rect(x,y,w,h,'#a09fa9');circle(x+w/2,y+h*.42,Math.min(w,h)*.16,'#ceced4');circle(x+w/2,y+h,Math.min(w,h)*.39,'#ceced4');txt(String(i+1),x+w*.45,y+h*.5,Math.min(w,h)*.18,'#575660')}g.restore()};
 const grain=(alpha:number)=>{g.save();g.globalAlpha=alpha;let seed=934;for(let j=0;j<25000;j++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;g.fillStyle=seed&32?white:black;g.fillRect((seed%8192)/8192*W,(seed>>>14)/262144*H,1.6,1.6)}g.restore()};
 rect(0,0,W,H,gray);
 if(mode===1){
 shadow(()=>photo(3,42,44,114,114,24));txt('4 photos',183,83,32);txt(ts[0],184,129,24,black,370,400);circle(646,68,39,white);txt('×',632,81,42);
 photo(1,-70,202,220,518,42,'none',false,1.5);if(source(0)?.cut){g.save();g.beginPath();g.roundRect(165,202,390,518,44);g.clip();photo(0,140,37,440,834,0,'blur(12px) brightness(.78)');g.restore()}else photo(0,165,202,390,518,44);photo(2,570,202,220,518,42,'none',false,1.85);
 ['Share','Notes','Mail','Chat'].forEach((s,i)=>{let x=44+i*170;shadow(()=>rect(x,757,120,120,['#4179eb','#f5bc4a','#35a4ed','#30ba81'][i],34));txt(['↗','✎','✉','☏'][i],x+29,842,68,white);txt(s,x+28,916,24,black,102,500)});
 if(source(0)?.cut)shadow(()=>photo(0,140,37,440,834,8,'none',true))
 }
 if(mode===2){
 rect(0,0,W,H,white);
 for(let i=0;i<2;i++){
 const w=i?590:532,h=i?437:398,x=(W-w)/2,y=i?480:36;
 const buf=C(w*2,h*2),bg=buf.getContext('2d')!;rect(x,y,w,h,'#100e0d');photo(i,x,y,w,h,0,'sepia(.12) saturate(.88)');bg.drawImage(cv,x*2,y*2,w*2,h*2,0,0,w*2,h*2);
 let o=bg.getImageData(0,0,w*2,h*2),d=o.data,b=new Uint8ClampedArray(d);
 for(let v=0;v<h*2;v++)for(let u=0;u<w*2;u++){let dx=(u-w)/w,dy=(v-h)/w,r2=dx*dx+dy*dy,k=.68+.32*r2,a=4*(v*w*2+u),src=4*(Math.min(2*h-1,Math.max(0,Math.round(h+(v-h)*k)))*2*w+Math.min(2*w-1,Math.max(0,Math.round(w+(u-w)*k)))),l=Math.max(.045,Math.min(1,(1.17-r2)*7));for(let c=0;c<3;c++)d[a+c]=b[src+c]*l}
 g.putImageData(o,x*2,y*2);
 if(!i)for(const [a,b] of [[85,73],[290,65],[418,112],[74,188],[378,203],[168,332],[426,310]])txt(ts[0],x+a,y+b,36,pink,89,900);
 else for(const [a,b] of [[256,378],[535,392],[490,58]]){circle(x+a-23,y+b-20,13,black);circle(x+a+23,y+b-20,13,black);circle(x+a,y+b,30,white);circle(x+a-12,y+b,7,black);circle(x+a+12,y+b,7,black);circle(x+a,y+b+9,4,black)}
 }}
 if(mode===3){
 photo(0,0,0,W,H,0,mono+' blur(3px)',false,1.22);rect(0,0,W,H,'#0003');
 let path=[440,50,535,198,416,495,207,367,440,50];g.save();line(path,'#69b7fa',4);g.clip();photo(1,191,40,369,466,0,'saturate(.83)');g.restore();line(path,'#69b7fa');for(let j=0;j<8;j+=2)rect(path[j]-5,path[j+1]-5,10,10,white);
 grain(.12);txt('YOUR',142,464,53,white,150,400,'Georgia');txt('STYLE',142,511,53,white,150,400,'Georgia');txt('✦',483,528,74,white);g.save();g.translate(196,820);g.scale(1,2.42);txt(ts[0],0,0,163,white,354,900,'Impact, Arial');g.restore();txt('BE YOUR OWN MUSE    /    PIKKO STUDIO',181,858,15,white,415);
 }
 if(mode===4||mode===6){
 const forest=mode===6;photo(0,-10,-10,W+20,H+20,0,forest?'blur(9px) saturate(.7)':'saturate(.54)');if(forest){rect(0,0,W,H,'#718a6666');grain(.24);for(let i=0;i<19;i++)star((i*179)%720,(i*83)%1270,16+i%3*9,['#ffdbecaa','#fff9','#c2e3ff99'][i%3],i)}
 for(let i=0;i<5;i++){
 let y=(forest?113:170)+i*(forest?212:195),x=78+(i%2)*15,w=563,h=160;
 let grad=g.createLinearGradient(x,y,x+w,y+h);grad.addColorStop(0,['#8597a7','#7694ae','#303756','#8697a3','#526d88'][i]);grad.addColorStop(1,['#c4cdd2','#c6d1db','#5f6889','#c3d2dc','#bdc9d2'][i]);g.beginPath();g.roundRect(x,y,w,h,33);g.fillStyle=grad;g.fill();
 const words=(ts[i]||'').split(' '),temp=words.at(-1)?.includes('°')?words.pop():'';txt(words.join(' '),x+18,y+49,32,white,171,850);txt(['14:33','15:12','02:15','15:34','15:38'][i],x+19,y+80,19,white);txt(temp||'',x+423,y+78,69,white,128,400);txt(['Cloudy','Rain','Clear','Breeze','Sunny'][i],x+20,y+138,19,white);txt('H '+(30-i)+'°  L '+(21-i)+'°',x+421,y+137,17,white,132);
 let pop=source(i+1)?.cut;photo(i+1,x+163,y-(pop?92:0),244,pop?252:160,pop?0:25,'none',true);
 txt((forest?['🍮','🍪','🍕','🍓','🍟']:['⚡','🫧','🐾','✨','⭐'])[i],x-45,y+130,61);txt((forest?['🦅','🐢','🧸','🦊','🐶']:['🧸','🐢','🐈‍⬛','🦊','🐶'])[i],x+w-58,y+49,65)
 }}
 if(mode===5){
 rect(0,0,W,H,'#f7f6fa');rect(221,8,287,29,'#ddd',16);rect(369,10,135,25,white,13);txt('Off                 On',270,28,14);
 txt(ts[0],32,122,73,black,630,400);const sel=(x:number,y:number,w:number,h:number,t:string)=>{rect(x,y,w,h,'#c2defa');rect(x,y,4,h,blue);rect(x+w,y,4,h,blue);circle(x,y-10,12,blue);circle(x+w,y+h+12,12,blue);txt(t,x+9,y+h*.86,h,'#142d4f',w-20,900)};
 sel(86,163,491,79,ts[1]);photo(0,57,265,354,643,12,'none',true);
 ['songs','pins','photos','lemonade'].forEach((s,i)=>tilt([368,548,398,544][i],[348,449,601,736][i],[-.18,.21,.08,-.2][i],()=>{rect(0,-9,50,23,'#33caff',6);rect(0,0,111,73,'#1596f9',9);rect(7,5,96,3,white);txt(s,8,99,23,black,100,400)}));
 rect(312,786,181,48,'#ddd',22);rect(308,843,191,47,blue,23);sel(32,925,349,99,ts[2]);txt('@pikko.studio',510,86,23);tilt(16,366,-.08,()=>{rect(0,0,132,158,'#e4e7efea',12);['Cut','Edit','Paste','More'].forEach((s,i)=>txt(s,15,30+i*36,18))})
 }
 if(mode===7){
 photo(1,-18,-18,756,996,0,'blur(17px) brightness(.47)');tilt(45,519,-.55,()=>{
 g.transform(.95,.12,.235,.87,0,0);shadow(()=>rect(0,0,438,564,'#24262cd9',38));if(source(0)?.cut){g.save();g.beginPath();g.roundRect(18,18,402,298,25);g.clip();photo(0,18,-108,402,424,0,'blur(12px) brightness(.7)');g.restore()}else photo(0,18,18,402,298,25);
 if(source(0)?.cut)photo(0,18,-108,402,424,22,'none',true);
 txt(ts[0],25,356,27,white,366);txt(ts[1],25,384,20,'#ccc',350);rect(26,407,380,4,'#888',3);rect(26,407,155,4,white);circle(181,409,7,white);txt('1:27',25,438,15,white);txt('−3:22',357,438,15,white);txt('◀◀       Ⅱ       ▶▶',79,486,34,white,294);rect(55,520,316,4,white);circle(273,522,9,white)});
 tilt(117,92,-.16,()=>{g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(290,-65,332,289);g.quadraticCurveTo(240,98,0,184);g.fillStyle='#1e1c21cf';g.fill();txt(ts[0],27,43,23,white,161);txt(ts[1],27,67,16,'#ccc',140);txt(ts[2],23,112,24,white,232);txt('♫  PIKKO FM',22,156,15,white)})
 }
 if(mode===8){
 photo(4,0,0,W,H,0,'saturate(.85)');rect(0,0,W,H,'#fff6');shadow(()=>rect(86,116,550,544,white,29));photo(source(0)?.cut?4:0,86,174,550,431,0,'saturate(1.2)');if(source(0)?.cut){rect(86,174,550,431,'#a0b94f55');photo(0,86,174,550,431,0,'none',true)}
 const leaves=(x:number,y:number,w:number,h:number,n:number)=>{for(let i=0;i<n;i++){let a=i*2.4,r=Math.sqrt(i/n);g.beginPath();g.ellipse(x+Math.sin(a)*w*r,y+Math.cos(a)*h*r,6+i%8,4+i%4,a,0,7);g.fillStyle=['#335321','#607d22','#91ab40','#314b21','#799738'][i%5];g.fill()}};
 line([145,716,140,647,161,569,140,526,158,446],'#4b3923',12);line([146,650,186,596,241,573],'#58452b',7);
 for(const [x,y,w] of [[100,598,92],[208,574,80],[180,516,70],[143,458,57],[199,628,91]])leaves(x,y,w,18,130);
 for(let j=0;j<9;j++)leaves(j*19,11+Math.sin(j*.55)*50,42,43,75);
 line([722,728,684,553,694,408,674,280],'#493824',17);leaves(694,134,108,200,730);leaves(699,301,51,104,205);
 txt(ts[0],305,144,24,black,235);txt(ts[1],315,166,16,black,200);txt('♡',340,647,41,'#5097ac');
 for(let j=0;j<3;j++){let x=382+100*j;rect(x-3,185,95,94,white);photo(j+1,x,188,89,88)}
 shadow(()=>rect(61,271,62,330,white,26));['⌂','✎','♧','⌕','···'].forEach((a,i)=>txt(a,78,312+62*i,29));rect(72,333,149,37,black,19);txt('My profile',102,357,17,white);
 rect(486,587,218,87,'#26282a',20);txt('✉',502,644,45,white);txt('unread mail',559,630,19,white);txt('19 messages',559,652,13,'#aaa')
 }
 if(mode===9){
 photo(0,0,0,W,H);shadow(()=>rect(27,23,666,66,white,32));txt('⌕',50,69,43,blue);txt(ts[0],108,66,29,'#595960',485,400);circle(651,56,23,blue);txt('↗',639,65,26,white);
 let route=[139,175,279,213,327,267,425,209,540,238,397,270,385,353,439,420,402,478,302,511];line(route,white,10);line(route,blue,6);rect(430,449,148,47,blue,12);txt(ts[4],442,481,22,white,124);
 [[139,175,65,211,177,134],[540,238,465,269,508,165],[302,511,225,547,33,458]].forEach(([x,y,u,v,a,b],j)=>{circle(x,y,19,white);circle(x,y,15,j?'#db493c':blue);if(j)line([x-9,y+10,x,y+27,x+9,y+10],'#db493c',6);shadow(()=>rect(a,b,191,43,white,4));txt(ts[j+1],a+10,b+29,22,black,170,500,'Georgia');shadow(()=>rect(u-3,v-3,146,146,white));photo(j+1,u,v,140,140);rect(u,v+109,140,31,'#0006');txt('★',u+5,v+132,22,'#ffdb38');txt(['4.9','4.5','4.7'][j],u+31,v+132,17,white)})
 }
 if(mode===10){
 rect(0,0,W,H,white);photo(0,58,45,546,522,0,'sepia(.08)');photo(1,604,45,540,595,0,'saturate(.85)');
 txt('♥',72,615,39,'#ef3550');txt('33    ♡   3    ↗',122,611,25);txt('◌ ◌ ◌',338,611,17,blue);
 shadow(()=>rect(684,130,395,403,white,24));circle(723,170,24,'#ebb2bd');txt(ts[0],762,177,24,black,278);txt(ts[1],704,224,20,black,332);photo(2,703,254,177,213,13);photo(3,884,254,177,213,13);txt('♡     ↗     ✧',710,506,25);
 rect(90,398,272,45,white,22);txt(ts[2],105,428,18,black,243);tilt(449,545,-.06,()=>{rect(0,0,319,33,'#f6c5d8');txt(ts[1],10,24,23,black,295,400,'Georgia')});
 tilt(938,525,-.22,()=>{rect(0,0,166,98,'#b2b2aa',12);rect(8,9,105,81,black,4);photo(4,12,13,97,73);circle(138,55,19,'#64635e');circle(138,55,13,'#ddd')});
 ['🍓','⭐','🍒','🍓','⭐','🧸','🥐','🍓','🍓'].forEach((a,j)=>txt(a,[527,400,561,611,198,832,1002,539,622][j],[270,129,399,468,347,592,128,516,259][j],j===5?81:51))
 }
 if(mode===11){
 rect(0,0,W,480,cyan);photo(1,0,480,W,480,0,mono);
 const s=source(1);if(s?.mask){const a=C(1440,960),ctx=a.getContext('2d')!,p=pos(1),q=Math.max(720/s.img.width,480/s.img.height)*Math.max(1,p.z),ww=s.img.width*q,hh=s.img.height*q;ctx.drawImage(s.mask,720-ww+2*Math.max((720-ww)/2,Math.min((ww-720)/2,p.x)),480-hh+2*Math.max((480-hh)/2,Math.min((hh-480)/2,p.y)),ww*2,hh*2);ctx.globalCompositeOperation='source-in';ctx.fillStyle=cyan;ctx.fillRect(0,0,1440,960);g.drawImage(a,0,480,720,480)}
 photo(0,168,44,382,376,15,mono,true);
 for(const [x,y,r] of [[130,241,49],[218,122,40],[208,349,35],[524,285,38],[591,129,33],[405,424,47],[561,367,25]]){g.save();star(x,y,r,'#858585',.12);g.clip();photo(0,x-r,y-r,r*2,r*2,0,mono,false,1.55);g.restore();star(x,y+480,r,cyan,.12)}
 txt(ts[0],437,447,25,black,247,400,'Georgia');tilt(569,56,-.15,()=>{rect(0,0,72,72,white);txt('✳',6,59,65)});grain(.15);line([358,0,358,H],'#1112',3);line([361,0,361,H],'#fff6',2)
 }
 if(mode===12){
 photo(0,0,0,W,H);let x=410,y=167;shadow(()=>{g.beginPath();g.moveTo(x,y-61);g.lineTo(x+37,y-4);g.lineTo(x+5,y+57);g.lineTo(x-38,y);g.closePath();g.fillStyle='#ffcf24';g.fill()});line([x-35,y,x,y-11,x+34,y-4],'#fff299',6);line([x,y-54,x+6,y-10,x+4,y+47],'#fef58a',4);txt('✦',433,137,28,white);
 shadow(()=>rect(23,496,232,93,'#fffef4f5',19));txt(ts[1],44,535,23,'#275575',191);txt('＋ 10   ✧   MY DAY',44,566,16,'#587f84');
 circle(117,781,103,'#ffd880');g.save();g.beginPath();g.arc(117,781,94,0,7);g.clip();photo(1,21,684,192,192,0,'contrast(1.18)',false,1.5);g.restore();rect(49,848,151,36,'#ffb237',17);txt(ts[0],62,874,21,black,124);
 shadow(()=>rect(336,626,364,244,'#fffef5f5',25));txt('LIFE  •  오늘의 상태',356,663,19,'#234558');['에너지','기분','집중','휴식','친밀도','행운'].forEach((t,i)=>{let a=356+i%2*168,b=698+Math.floor(i/2)*62;txt(t,a,b,16,'#465668');rect(a,b+10,144,14,'#d6d9d9',7);rect(a,b+10,[108,135,80,54,115,126][i],14,[2,3].includes(i)?'#f1bf36':'#49b57f',7)})
 }
 }
}
installStudio();
