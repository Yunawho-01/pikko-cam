import * as THREE from 'three';
import { fragmentShader, vertexShader } from './filters';
import { Effects } from './effects';

/** Full-screen camera feed with the filter shader, plus a 3D effects layer on top. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly effects: Effects;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;
  private texture: THREE.VideoTexture;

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
      },
    });
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));

    this.effects = new Effects(this.renderer);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  set filter(i: number) { this.material.uniforms.uFilter.value = i; }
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
  }

  /**
   * Converts a landmark position (normalized to the raw camera frame) to normalized
   * screen coordinates (0..1, top-left origin), accounting for the cover crop and mirroring.
   */
  videoToScreen(x: number, y: number): { x: number; y: number } {
    const res = this.material.uniforms.uRes.value as THREE.Vector2;
    const vid = this.material.uniforms.uVidRes.value as THREE.Vector2;
    const ca = res.x / res.y;
    const va = vid.x / vid.y;
    const s = ca > va ? { x: 1, y: va / ca } : { x: ca / va, y: 1 };
    if (this.mirrored) x = 1 - x;
    return { x: (x - 0.5) / s.x + 0.5, y: (y - 0.5) / s.y + 0.5 };
  }

  render(time: number, dt: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    if (this.video.videoWidth) u.uVidRes.value.set(this.video.videoWidth, this.video.videoHeight);
    this.effects.update(dt);
    this.renderer.clear();
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.clearDepth();
    this.effects.render();
  }
}
