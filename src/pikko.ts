import * as THREE from 'three';
import { makeGradientEnv } from './env';

export type PikkoMood = 'victory' | 'heart' | 'thumb' | 'fist' | 'palm' | 'swipeL' | 'swipeR' | 'wow' | 'shutter';

const MOOD_TIME: Record<PikkoMood, number> = {
  victory: 1.6, heart: 2.2, thumb: 1.4, fist: 1.2, palm: 1.6, swipeL: 0.9, swipeR: 0.9, wow: 2.2, shutter: 0.8,
};
const SLEEP_AFTER = 9; // seconds without hands

/** Pikko: a small chrome-jelly alien that mirrors the user's gestures. */
export class Pikko {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  private root = new THREE.Group();
  private body: THREE.Mesh;
  private face = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private cheeks: THREE.Mesh[] = [];
  private mouth: THREE.Mesh;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private bulbMat: THREE.MeshStandardMaterial;
  private mood: PikkoMood | null = null;
  private moodAge = 0;
  private idle = 0;
  private time = 0;
  private blink = 0;
  private look = new THREE.Vector2();
  private lookTarget = new THREE.Vector2();
  private blush = 0;
  onSleepChange?: (asleep: boolean) => void;
  private asleep = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene.environment = makeGradientEnv(this.renderer);
    this.camera.position.set(0, 0.15, 6.2);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-2, 3, 4);
    this.scene.add(key);

    const chrome = new THREE.MeshPhysicalMaterial({
      color: 0xf2f4ff, metalness: 1, roughness: 0.12, iridescence: 1,
      iridescenceIOR: 1.7, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 820, clearcoat: 1, envMapIntensity: 1.5,
    });

    this.body = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), chrome);
    this.root.add(this.body);

    // eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120a2a, roughness: 0.2 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.18, 8, 16), eyeMat);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), glint);
      hl.position.set(-0.03, 0.08, 0.09);
      g.add(eye, hl);
      g.position.set(sx * 0.3, 0.12, 0.93);
      this.face.add(g);
      this.eyes.push(g);
    }
    // cheeks
    const cheekMat = new THREE.MeshBasicMaterial({ color: 0xff4fb8, transparent: true, opacity: 0, depthWrite: false });
    for (const sx of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), cheekMat.clone());
      ch.position.set(sx * 0.52, -0.14, 0.86);
      ch.rotation.y = sx * 0.55;
      this.face.add(ch);
      this.cheeks.push(ch);
    }
    // mouth
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 8, 24, Math.PI), eyeMat);
    this.mouth.rotation.z = Math.PI;
    this.mouth.position.set(0, -0.13, 0.98);
    this.face.add(this.mouth);
    this.root.add(this.face);

    // antenna
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5, 12), chrome);
    stem.position.y = 1.18;
    this.bulbMat = new THREE.MeshStandardMaterial({ color: 0xc6ff3d, emissive: 0xc6ff3d, emissiveIntensity: 1.4, roughness: 0.3 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), this.bulbMat);
    bulb.position.y = 1.48;
    this.root.add(stem, bulb);

    // arms (little nubs on pivots)
    for (const [arm, sx] of [[this.armL, -1], [this.armR, 1]] as const) {
      const nub = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.32, 8, 16), chrome);
      nub.position.y = -0.3;
      arm.add(nub);
      arm.position.set(sx * 0.98, -0.05, 0);
      arm.rotation.z = sx * 0.5;
      this.root.add(arm);
    }

    this.scene.add(this.root);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize() {
    const c = this.renderer.domElement;
    this.renderer.setSize(c.clientWidth || 128, c.clientHeight || 128, false);
    this.camera.aspect = (c.clientWidth || 1) / (c.clientHeight || 1);
    this.camera.updateProjectionMatrix();
  }

  setAccent(hex: number) {
    this.bulbMat.color.setHex(hex);
    this.bulbMat.emissive.setHex(hex);
  }

  react(mood: PikkoMood) {
    this.mood = mood;
    this.moodAge = 0;
    this.wake();
  }

  /** Normalized screen position of the user's hand (0..1), or null when no hand is visible. */
  track(pos: { x: number; y: number } | null) {
    if (pos) {
      this.lookTarget.set((pos.x - 0.5) * 2, (0.5 - pos.y) * 2);
      this.wake();
    } else {
      this.lookTarget.set(0, 0);
    }
  }

  private wake() {
    this.idle = 0;
    if (this.asleep) {
      this.asleep = false;
      this.onSleepChange?.(false);
    }
  }

  update(dt: number) {
    this.time += dt;
    this.idle += dt;
    if (!this.asleep && this.idle > SLEEP_AFTER) {
      this.asleep = true;
      this.onSleepChange?.(true);
    }
    const t = this.time;
    this.look.lerp(this.lookTarget, 1 - Math.pow(0.001, dt));

    // defaults
    let y = Math.sin(t * 2.2) * 0.08;
    let sq = 1 + Math.sin(t * 4.4) * 0.025;
    let rotY = this.look.x * 0.45;
    let rotX = -this.look.y * 0.25;
    let rotZ = 0;
    let armL = -0.5 - Math.sin(t * 2.2) * 0.08;
    let armR = 0.5 + Math.sin(t * 2.2) * 0.08;
    let eyeScaleY = 1;
    let blushTarget = 0;
    let mouthScale = 1;
    let spin = 0;

    if (this.asleep) {
      y = Math.sin(t * 1.1) * 0.05 - 0.08;
      sq = 1 + Math.sin(t * 1.1) * 0.04;
      rotY = 0; rotX = 0.18; rotZ = Math.sin(t * 0.55) * 0.12;
      eyeScaleY = 0.12;
      mouthScale = 0.6;
    }

    if (this.mood) {
      this.moodAge += dt;
      const a = this.moodAge;
      const k = Math.min(1, a / 0.18); // ease in
      const hop = Math.abs(Math.sin(a * 7)) * Math.exp(-a * 1.5);
      switch (this.mood) {
        case 'victory':
          y += hop * 0.6; armL = -2.6 * k + Math.sin(a * 16) * 0.15; armR = 2.6 * k - Math.sin(a * 16) * 0.15; mouthScale = 1.5; break;
        case 'heart':
          armL = -0.2 * k - 0.6; armR = 0.2 * k + 0.6; blushTarget = 0.95; eyeScaleY = 0.55; rotZ = Math.sin(a * 5) * 0.15; y += hop * 0.25; break;
        case 'thumb':
          armR = 2.4 * k; y += hop * 0.3; this.eyes[1].scale.y = 0.2; mouthScale = 1.4; break;
        case 'fist':
          rotY = Math.sin(a * 22) * 0.5 * Math.exp(-a * 2); armL = -0.2; armR = 0.2; eyeScaleY = 0.7; break;
        case 'palm':
          armR = 2.2 + Math.sin(a * 12) * 0.5; mouthScale = 1.3; break;
        case 'swipeL':
        case 'swipeR': {
          const dir = this.mood === 'swipeL' ? -1 : 1;
          spin = dir * Math.min(1, a / 0.7) * Math.PI * 2; rotZ = -dir * 0.25 * Math.sin(Math.min(1, a / 0.7) * Math.PI); break;
        }
        case 'wow':
          y += hop * 0.7; spin = Math.min(1, a / 1.2) * Math.PI * 4; armL = -2.8; armR = 2.8; blushTarget = 0.8; mouthScale = 1.8; break;
        case 'shutter':
          sq = 1 - Math.sin(Math.min(1, a / 0.4) * Math.PI) * 0.2; eyeScaleY = 0.15; break;
      }
      if (a > MOOD_TIME[this.mood]) {
        this.mood = null;
        this.eyes[1].scale.y = 1;
      }
    }

    // blink
    this.blink -= dt;
    if (this.blink < -3 - Math.random() * 3) this.blink = 0.14;
    const blinking = this.blink > 0 ? 0.1 : 1;

    this.root.position.y = y;
    this.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.root.rotation.set(rotX, rotY + spin, rotZ);
    this.armL.rotation.z += (armL - this.armL.rotation.z) * Math.min(1, dt * 14);
    this.armR.rotation.z += (armR - this.armR.rotation.z) * Math.min(1, dt * 14);
    this.eyes[0].scale.y = eyeScaleY * blinking;
    if (this.mood !== 'thumb') this.eyes[1].scale.y = eyeScaleY * blinking;
    this.blush += (blushTarget - this.blush) * Math.min(1, dt * 6);
    for (const c of this.cheeks) (c.material as THREE.MeshBasicMaterial).opacity = this.blush;
    this.mouth.scale.setScalar(mouthScale);
    this.bulbMat.emissiveIntensity = this.asleep ? 0.3 : 1.2 + Math.sin(t * 5) * 0.3;

    this.renderer.render(this.scene, this.camera);
  }
}
