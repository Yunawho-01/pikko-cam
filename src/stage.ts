import * as THREE from 'three';
import { fragmentShader, vertexShader } from './filters';
import { Effects } from './effects';
import type { Anchors, Frame, Rect } from './frames';
import { gradeUniform, hexRgb, type FilterDef } from './filters';

/** Full-screen camera feed with the filter shader, plus a 3D effects layer on top. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly effects: Effects;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;
  private texture: THREE.VideoTexture;
  private overlay = document.createElement('canvas');
  private overlayCtx = this.overlay.getContext('2d')!;
  private overlayTex: THREE.CanvasTexture;
  private frame: Frame | null = null;
  private overlayScale = 1;
  private lastOverlay = -1;
  anchors: Anchors = { head: null, feet: null, size: 0 };

  constructor(canvas: HTMLCanvasElement, private video: HTMLVideoElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;

    this.texture = new THREE.VideoTexture(video);
    // Keep the raw camera bytes: the filter shader writes colors straight to the screen.
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.overlayTex = new THREE.CanvasTexture(this.overlay);
    this.overlayTex.colorSpace = THREE.NoColorSpace;
    this.overlayTex.minFilter = THREE.LinearFilter;
    this.overlayTex.generateMipmaps = false;

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uVideo: { value: this.texture },
        uRes: { value: new THREE.Vector2(1, 1) },
        uVidRes: { value: new THREE.Vector2(16, 9) },
        uMirror: { value: 1 },
        uTime: { value: 0 },
        uIntensity: { value: 1 },
        uFilter: { value: 0 },
        uG: { value: gradeUniform() },
        uSh: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        uHi: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        uOverlay: { value: this.overlayTex },
        uHasOverlay: { value: 0 },
        uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      },
    });
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));

    this.effects = new Effects(this.renderer);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Applies a filter: its shader mode, color grade and decoration frame. */
  apply(f: FilterDef) {
    const u = this.material.uniforms;
    u.uFilter.value = f.mode;
    u.uG.value = gradeUniform(f.grade);
    u.uSh.value.set(...hexRgb(f.grade?.shadow));
    u.uHi.value.set(...hexRgb(f.grade?.highlight));
    this.setFrame(f.frame);
  }

  get hasFrame() { return this.frame !== null; }

  /** Switches the decoration frame (or none) and the camera window it uses. */
  private setFrame(frame: Frame | undefined) {
    this.frame = frame ?? null;
    this.material.uniforms.uHasOverlay.value = frame ? 1 : 0;
    this.lastOverlay = -1;
    this.updateRect();
  }

  private updateRect() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r: Rect = this.frame?.rect ? this.frame.rect(w, h) : { x: 0, y: 0, w, h };
    this.material.uniforms.uRect.value.set(r.x / w, r.y / h, r.w / w, r.h / h);
  }
  set intensity(v: number) { this.material.uniforms.uIntensity.value = v; }
  set mirror(m: boolean) { this.material.uniforms.uMirror.value = m ? 1 : 0; }
  get mirrored() { return this.material.uniforms.uMirror.value > 0.5; }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.material.uniforms.uRes.value.copy(size);
    this.effects.resize(w, h);
    this.overlayScale = Math.min(window.devicePixelRatio, 1.5);
    this.overlay.width = Math.round(w * this.overlayScale);
    this.overlay.height = Math.round(h * this.overlayScale);
    this.overlayTex.dispose();
    this.lastOverlay = -1;
    this.updateRect();
  }

  /**
   * Converts a landmark position (normalized to the raw camera frame) to normalized
   * screen coordinates (0..1, top-left origin), accounting for the cover crop and mirroring.
   */
  videoToScreen(x: number, y: number): { x: number; y: number } {
    const res = this.material.uniforms.uRes.value as THREE.Vector2;
    const vid = this.material.uniforms.uVidRes.value as THREE.Vector2;
    const rect = this.material.uniforms.uRect.value as THREE.Vector4;
    const ca = (res.x * rect.z) / (res.y * rect.w);
    const va = vid.x / vid.y;
    const s = ca > va ? { x: 1, y: va / ca } : { x: ca / va, y: 1 };
    if (this.mirrored) x = 1 - x;
    const lx = (x - 0.5) / s.x + 0.5;
    const ly = (y - 0.5) / s.y + 0.5;
    return { x: rect.x + lx * rect.z, y: rect.y + ly * rect.w };
  }

  render(time: number, dt: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    if (this.video.videoWidth) u.uVidRes.value.set(this.video.videoWidth, this.video.videoHeight);
    this.effects.update(dt);
    // redraw the frame decorations at ~30 fps
    if (this.frame && time - this.lastOverlay > 1 / 30) {
      this.lastOverlay = time;
      const g = this.overlayCtx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.overlay.width, this.overlay.height);
      g.setTransform(this.overlayScale, 0, 0, this.overlayScale, 0, 0);
      g.save();
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      this.frame.draw(g, window.innerWidth, window.innerHeight, time, this.anchors);
      g.restore();
      this.overlayTex.needsUpdate = true;
    }
    this.renderer.clear();
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.clearDepth();
    this.effects.render();
  }
}
