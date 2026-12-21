import * as THREE from 'three';
import { fragmentShader, vertexShader, gradeUniform, hexRgb, type FilterDef } from './filters';
import { Effects } from './effects';
import { type Frame, type Person, type Nail, defaultPerson, assets } from './frames';

const PAPERS = ['#fff4d6', '#ffd6e6', '#d6ecff', '#e2ffd6', '#efe0ff', '#fff0b8', '#ffe0cc', '#ffffff', '#cfe9e4'];
let lastPaper = '';
function randomPaper() {
  let c = lastPaper;
  while (c === lastPaper) c = PAPERS[Math.floor(Math.random() * PAPERS.length)];
  return (lastPaper = c);
}

interface Pop { x: number; y: number; born: number; kind: 'victory' | 'heart' | 'wow'; seed: number }

class Layer {
  canvas = document.createElement('canvas');
  ctx = this.canvas.getContext('2d')!;
  tex = new THREE.CanvasTexture(this.canvas);
  constructor() {
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
  }
  resize(w: number, h: number) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.tex.dispose();
  }
  begin(scale: number) {
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.save();
    return g;
  }
  end() {
    this.ctx.restore();
    this.tex.needsUpdate = true;
  }
}

/** Full-screen camera with the color filter, frame layers around the person, and a 3D effects layer. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly effects: Effects;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;
  private back = new Layer();
  private front = new Layer();
  private maskTex: THREE.DataTexture | null = null;
  private frame: Frame | null = null;
  private layerScale = 1;
  private lastDraw = -1;
  private pops: Pop[] = [];
  person: Person = defaultPerson(1, 1);
  /** fingernails from the hand tracker, in screen px */
  nails: Nail[] = [];
  private backDrawn = false;
  private assetVer = -1;
  private popsShown = false;
  /** Face center and size in camera coords, used to crop the camera into a frame's photo slot. */
  private focus = { x: 0.5, y: 0.4, w: 0.25 };

  constructor(canvas: HTMLCanvasElement, private video: HTMLVideoElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;

    const videoTex = new THREE.VideoTexture(video);
    videoTex.colorSpace = THREE.NoColorSpace; // the shader writes camera bytes straight to the screen
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.generateMipmaps = false;

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uVideo: { value: videoTex },
        uRes: { value: new THREE.Vector2(1, 1) },
        uVidRes: { value: new THREE.Vector2(16, 9) },
        uMirror: { value: 1 },
        uTime: { value: 0 },
        uIntensity: { value: 1 },
        uFilter: { value: 0 },
        uG: { value: gradeUniform() },
        uSh: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        uHi: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        uBack: { value: this.back.tex },
        uFront: { value: this.front.tex },
        uHasFrame: { value: 0 },
        uMask: { value: null },
        uHasMask: { value: 0 },
        uPop: { value: 0 },
        uOutline: { value: 0 },
        uOutCol: { value: new THREE.Vector3(1, 1, 1) },
        uOutW: { value: 7 },
        uOutPaper: { value: 0 },
        uRect: { value: new THREE.Vector4(0, 0, 0, 0) },
        uCropC: { value: new THREE.Vector2(0.5, 0.5) },
        uCropS: { value: new THREE.Vector2(1, 1) },
        uPanels: { value: 0 },
        uPRect: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
        uPSrc: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
        uPOpt: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
      },
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));

    this.effects = new Effects(this.renderer);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private get u() { return this.material.uniforms; }
  set intensity(v: number) { this.u.uIntensity.value = v; }
  set mirror(m: boolean) { this.u.uMirror.value = m ? 1 : 0; }
  get mirrored() { return this.u.uMirror.value > 0.5; }
  get hasFrame() { return this.frame !== null; }

  /** Applies a filter: its shader mode, color grade and decoration frame. */
  apply(f: FilterDef) {
    const u = this.u;
    u.uFilter.value = f.mode;
    u.uG.value = gradeUniform(f.grade);
    u.uSh.value.set(...hexRgb(f.grade?.shadow));
    u.uHi.value.set(...hexRgb(f.grade?.highlight));
    this.frame = f.frame ?? null;
    u.uHasFrame.value = this.frame ? 1 : 0;
    u.uPop.value = this.frame?.popOut ? 1 : 0;
    u.uOutline.value = this.frame?.outline ? 1 : 0;
    this.frame?.onApply?.();
    const oc = this.frame?.outlineColor ?? '#ffffff';
    u.uOutCol.value.set(...hexRgb(oc === 'random' ? randomPaper() : oc));
    u.uOutW.value = (this.frame?.outlineWidth ?? 7) * this.renderer.getPixelRatio();
    u.uOutPaper.value = this.frame?.outlinePaper ? 1 : 0;
    this.pops = [];
    this.lastDraw = -1;
    this.backDrawn = false;
    u.uPanels.value = 0;
  }

  private updatePanels(W: number, H: number) {
    const list = this.frame?.panels?.(W, H, this.person) ?? [];
    const u = this.u;
    u.uPanels.value = Math.min(12, list.length);
    list.slice(0, 12).forEach((p, i) => {
      // keep the source inside the camera view, so panels never show empty bars
      const s = { ...p.src };
      if (s.w > W) { s.h *= W / s.w; s.w = W; }
      if (s.h > H) { s.w *= H / s.h; s.h = H; }
      s.x = Math.min(Math.max(s.x, 0), W - s.w);
      s.y = Math.min(Math.max(s.y, 0), H - s.h);
      p = { ...p, src: s };
      u.uPRect.value[i].set(p.rect.x / W, p.rect.y / H, p.rect.w / W, p.rect.h / H);
      u.uPSrc.value[i].set(p.src.x / W, p.src.y / H, p.src.w / W, p.src.h / H);
      u.uPOpt.value[i].set(p.tone ?? 0, p.cutout ? 1 : 0, p.alpha ?? 1, (p.inHoles ? 1 : 0) + (p.outline ? 2 : 0) + (p.outsideHoles ? 4 : 0));
    });
  }

  /** New person data from the body tracker (or null when nobody is in view). */
  setPerson(p: Person | null, mask: Uint8Array | null, mw: number, mh: number, focus: { x: number; y: number; w: number } | null) {
    this.person = p ?? defaultPerson(window.innerWidth, window.innerHeight);
    if (focus) {
      const k = 0.3;
      this.focus.x += (focus.x - this.focus.x) * k;
      this.focus.y += (focus.y - this.focus.y) * k;
      this.focus.w += (focus.w - this.focus.w) * k;
    }
    void mask; void mw; void mh;
  }

  /** Person cut-out mask (bytes, camera orientation). */
  setMask(mask: Uint8Array | null, mw: number, mh: number) {
    if (mask) {
      if (!this.maskTex || this.maskTex.image.width !== mw || this.maskTex.image.height !== mh) {
        this.maskTex?.dispose();
        this.maskTex = new THREE.DataTexture(mask, mw, mh, THREE.RedFormat, THREE.UnsignedByteType);
        this.maskTex.unpackAlignment = 1;
        this.maskTex.minFilter = THREE.LinearFilter;
        this.maskTex.magFilter = THREE.LinearFilter;
        this.u.uMask.value = this.maskTex;
      } else {
        (this.maskTex.image as { data: Uint8Array }).data = mask;
      }
      this.maskTex.needsUpdate = true;
      this.u.uHasMask.value = 1;
    } else {
      this.u.uHasMask.value = 0;
    }
  }

  /** A themed sticker burst at a screen position (CSS px), used for gestures on frame filters. */
  pop(x: number, y: number, kind: Pop['kind']) {
    const now = performance.now() / 1000;
    const n = kind === 'wow' ? 10 : 6;
    for (let i = 0; i < n; i++) this.pops.push({ x, y, born: now + i * 0.04, kind, seed: Math.random() * 1000 });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.u.uRes.value.copy(size);
    this.effects.resize(w, h);
    this.layerScale = Math.min(window.devicePixelRatio, 1.5);
    this.back.resize(Math.round(w * this.layerScale), Math.round(h * this.layerScale));
    this.front.resize(Math.round(w * this.layerScale), Math.round(h * this.layerScale));
    this.lastDraw = -1;
    this.backDrawn = false;
  }

  /** Camera coords (0..1, as MediaPipe returns them) to screen CSS px. */
  camToScreen(x: number, y: number): { x: number; y: number } {
    const res = this.u.uRes.value as THREE.Vector2;
    const vid = this.u.uVidRes.value as THREE.Vector2;
    const ca = res.x / res.y;
    const va = vid.x / vid.y;
    const s = ca > va ? { x: 1, y: va / ca } : { x: ca / va, y: 1 };
    if (this.mirrored) x = 1 - x;
    return { x: ((x - 0.5) / s.x + 0.5) * window.innerWidth, y: ((y - 0.5) / s.y + 0.5) * window.innerHeight };
  }

  /** Kept for the effects layer, which works in 0..1 screen units. */
  videoToScreen(x: number, y: number) {
    const p = this.camToScreen(x, y);
    return { x: p.x / window.innerWidth, y: p.y / window.innerHeight };
  }

  private updateCrop() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const r = this.frame?.crop?.(W, H);
    if (!r) {
      this.u.uRect.value.set(0, 0, 0, 0);
      return;
    }
    this.u.uRect.value.set(r.x / W, r.y / H, r.w / W, r.h / H);
    const vid = this.u.uVidRes.value as THREE.Vector2;
    // the face takes ~38% of the slot width; spans are in camera units
    let sx = Math.min(1, Math.max(0.15, this.focus.w / 0.38));
    let sy = sx * (r.h / r.w) * (vid.x / vid.y);
    if (sy > 1) { sx /= sy; sy = 1; }
    const cx = Math.min(1 - sx / 2, Math.max(sx / 2, this.focus.x));
    const cy = Math.min(1 - sy / 2, Math.max(sy / 2, this.focus.y + sy * 0.08));
    this.u.uCropC.value.set(cx, cy);
    this.u.uCropS.value.set(sx, sy);
  }

  render(time: number, dt: number) {
    const u = this.u;
    u.uTime.value = time;
    if (this.video.videoWidth) u.uVidRes.value.set(this.video.videoWidth, this.video.videoHeight);
    this.effects.update(dt);
    if (this.frame) {
      this.updateCrop();
      if (time - this.lastDraw > 1 / 30) {
        this.lastDraw = time;
        const W = window.innerWidth;
        const H = window.innerHeight;
        const p = { ...this.person, nails: this.nails };
        this.updatePanels(W, H);
        if (assets.version !== this.assetVer) { this.assetVer = assets.version; this.backDrawn = false; }
        const still = this.frame.static === true;
        if (!still || !this.backDrawn) {
          this.frame.back(this.back.begin(this.layerScale), W, H, time, p);
          this.back.end();
        }
        if (!still || !this.backDrawn || this.pops.length || this.popsShown) {
          const g = this.front.begin(this.layerScale);
          this.frame.front?.(g, W, H, time, p);
          this.drawPops(g, time);
          this.front.end();
          this.popsShown = this.pops.length > 0;
        }
        this.backDrawn = true;
      }
    }
    this.renderer.clear();
    this.renderer.render(this.scene, this.cam);
    this.renderer.clearDepth();
    this.effects.render();
  }

  private drawPops(g: CanvasRenderingContext2D, now: number) {
    if (!this.frame) return;
    const life = 1.3;
    this.pops = this.pops.filter((p) => now - p.born < life);
    for (const p of this.pops) {
      const a = now - p.born;
      if (a < 0) continue;
      const k = a / life;
      const ang = (p.seed % 6.28) - Math.PI / 2;
      const dist = (40 + (p.seed % 50)) * Math.min(1, a * 3);
      const x = p.x + Math.cos(ang) * dist;
      const y = p.y + Math.sin(ang) * dist * 0.8 - a * 40;
      const scale = Math.min(1, a / 0.15) * (1 + 0.25 * Math.sin(Math.min(1, a / 0.3) * Math.PI));
      g.save();
      g.globalAlpha = 1 - k * k;
      g.translate(x, y);
      g.rotate(Math.sin(p.seed + a * 3) * 0.3);
      g.scale(scale, scale);
      this.frame.sticker(g, p.kind, p.seed, now);
      g.restore();
    }
  }
}
