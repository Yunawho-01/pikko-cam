import * as THREE from 'three';
import { makeGradientEnv } from './env';

export type PikkoMood = 'victory' | 'heart' | 'thumb' | 'fist' | 'palm' | 'swipeL' | 'swipeR' | 'wow' | 'shutter';

const MOOD_TIME: Record<PikkoMood, number> = {
  victory: 1.6, heart: 2.2, thumb: 1.4, fist: 1.2, palm: 1.6, swipeL: 0.9, swipeR: 0.9, wow: 2.2, shutter: 0.8,
};
const SLEEP_AFTER = 9; // seconds without hands

/** Pikko: a soft clay bunny with droopy ears tied up in a gingham bow. It mirrors the user's gestures. */
function gingham(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(31,111,255,.55)';
  for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 8, 64); g.fillRect(0, i, 64, 8); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export class Pikko {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  private root = new THREE.Group();
  private body: THREE.Group;
  private face = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private cheeks: THREE.Mesh[] = [];
  private mouth: THREE.Group;
  /** the droopy ears do what arms would do */
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private bow = new THREE.Group();
  private bulbMat: THREE.MeshPhysicalMaterial;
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
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.environment = makeGradientEnv(this.renderer);
    this.camera.position.set(0, 0.1, 8.2);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dcef, 1.1));
    const key = new THREE.DirectionalLight(0xfff6ea, 2.0);
    key.position.set(-2.5, 3, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 1.2);
    rim.position.set(3, 1, -3);
    this.scene.add(rim);

    // matte clay with a faint satin sheen
    const clay = new THREE.MeshPhysicalMaterial({ color: 0xf4eee2, roughness: 0.62, sheen: 0.6, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5, clearcoat: 0.08, envMapIntensity: 0.6 });
    const blue = new THREE.MeshPhysicalMaterial({ color: 0x0050ff, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.35 });
    this.bulbMat = blue;
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff5a00, roughness: 0.4, clearcoat: 0.4, envMapIntensity: 0.3, transparent: true, opacity: 0.92 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x141018, roughness: 0.15 });

    // head (a soft, slightly wide dumpling) and a small round body with a blue belly
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), clay);
    head.scale.set(1.06, 0.94, 0.96);
    this.root.add(head);
    this.body = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 32), clay);
    torso.scale.set(1, 1.08, 0.95);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), blue);
    belly.scale.set(1, 1.15, 0.28); belly.position.set(0, -0.05, 0.42);
    this.body.add(torso, belly);
    for (const sx of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), blue);
      foot.scale.set(1.1, 0.75, 1.2); foot.position.set(sx * 0.22, -0.52, 0.12);
      this.body.add(foot);
    }
    this.body.position.y = -1.32;
    this.root.add(this.body);

    // eyes: small glossy beads with a catchlight
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), ink);
      eye.scale.set(1, 1.1, 0.6);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), glint);
      hl.position.set(-0.025, 0.035, 0.05);
      g.add(eye, hl);
      g.position.set(sx * 0.4, 0.0, 0.9);
      this.face.add(g);
      this.eyes.push(g);
      // worried little brows
      const brow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 16, Math.PI * 0.55), ink);
      brow.position.set(sx * 0.4, 0.24, 0.92);
      brow.rotation.z = Math.PI / 2 - Math.PI * 0.275 + sx * -0.35;
      if (sx < 0) brow.rotation.y = Math.PI;
      this.face.add(brow);
    }
    // cheeks (always a soft orange, brighter when blushing)
    for (const sx of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), orange.clone());
      ch.scale.set(1.2, 0.7, 0.2);
      ch.position.set(sx * 0.58, -0.2, 0.78);
      ch.rotation.y = sx * 0.6;
      this.face.add(ch);
      this.cheeks.push(ch);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), orange);
    nose.scale.set(1.3, 0.8, 0.7); nose.position.set(0, -0.12, 0.95);
    this.face.add(nose);
    // mouth: a tiny "w"
    this.mouth = new THREE.Group();
    for (const sx of [-1, 1]) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12, Math.PI), ink);
      arc.rotation.z = Math.PI; arc.position.set(sx * 0.04, 0, 0);
      this.mouth.add(arc);
    }
    this.mouth.position.set(0, -0.24, 0.94);
    this.face.add(this.mouth);
    this.root.add(this.face);

    // bow: two loops (cream outside, blue inside) tied with a gingham knot
    for (const sx of [-1, 1]) {
      const loop = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 20, 40), clay);
      outer.scale.set(1.2, 0.8, 0.7);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.38, 32), blue);
      inner.scale.set(1.15, 0.72, 1); inner.position.z = 0.02;
      loop.add(inner, outer);
      loop.position.set(sx * 0.6, 0.08, 0);
      loop.rotation.set(-0.25, sx * 0.3, sx * 0.3);
      this.bow.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), new THREE.MeshStandardMaterial({ map: gingham(), roughness: 0.85 }));
    knot.scale.set(1.15, 1.0, 0.9); knot.position.z = 0.12;
    this.bow.add(knot);
    this.bow.position.set(0, 0.98, 0.0);
    this.root.add(this.bow);

    // droopy ears hanging from under the bow
    for (const [ear, sx] of [[this.armL, -1], [this.armR, 1]] as const) {
      const lobe = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.0, 10, 24), clay);
      lobe.scale.set(1, 1, 0.45);
      lobe.position.y = -0.62;
      ear.add(lobe);
      ear.position.set(sx * 0.72, 0.78, -0.1);
      ear.rotation.z = sx * 1.1;
      this.root.add(ear);
    }

    this.root.position.y = 0.3;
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

  setAccent(_hex: number) {
    // the bunny keeps its own blue; filters don't recolour it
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
    let armL = -1.25 - Math.sin(t * 2.2) * 0.06;
    let armR = 1.25 + Math.sin(t * 2.2) * 0.06;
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

    this.root.position.y = 0.3 + y;
    this.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.root.rotation.set(rotX, rotY + spin, rotZ);
    this.armL.rotation.z += (armL - this.armL.rotation.z) * Math.min(1, dt * 14);
    this.armR.rotation.z += (armR - this.armR.rotation.z) * Math.min(1, dt * 14);
    this.eyes[0].scale.y = eyeScaleY * blinking;
    if (this.mood !== 'thumb') this.eyes[1].scale.y = eyeScaleY * blinking;
    this.blush += (blushTarget - this.blush) * Math.min(1, dt * 6);
    for (const c of this.cheeks) { const m = c.material as THREE.MeshPhysicalMaterial; m.opacity = 0.75 + this.blush * 0.25; c.scale.set(1.2 + this.blush * 0.3, 0.7 + this.blush * 0.2, 0.2); }
    this.mouth.scale.setScalar(mouthScale);
    this.bow.rotation.z = Math.sin(t * 2.2) * 0.05;

    this.renderer.render(this.scene, this.camera);
  }
}
