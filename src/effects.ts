import * as THREE from 'three';
import { makeGradientEnv } from './env';

const PALETTE = [0xff3ec8, 0xc6ff3d, 0x3de7ff, 0xffffff, 0xffd23d, 0xb48bff];

interface Burst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  life: number;
}

interface Heart {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: number;
  age: number;
  life: number;
  phase: number;
}

function starTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.beginPath();
  // four-point sparkle
  g.moveTo(32, 0);
  g.quadraticCurveTo(36, 28, 64, 32);
  g.quadraticCurveTo(36, 36, 32, 64);
  g.quadraticCurveTo(28, 36, 0, 32);
  g.quadraticCurveTo(28, 28, 32, 0);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function heartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-0.15, -0.7, -1.0, -0.25, -1.0, 0.25);
  s.bezierCurveTo(-1.0, 0.75, -0.45, 0.95, 0, 0.5);
  s.bezierCurveTo(0.45, 0.95, 1.0, 0.75, 1.0, 0.25);
  s.bezierCurveTo(1.0, -0.25, 0.15, -0.7, 0, -0.9);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.28, bevelSize: 0.22, bevelSegments: 8, curveSegments: 24 });
  g.center();
  return g;
}

/** Transparent 3D layer for gesture effects: glitter bursts and jelly hearts. */
export class Effects {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 50);
  private sparkle = starTexture();
  private heartGeo = heartGeometry();
  private bursts: Burst[] = [];
  private hearts: Heart[] = [];
  private viewH = 1;
  private viewW = 1;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.camera.position.z = 6;
    this.scene.environment = makeGradientEnv(renderer);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(2, 3, 5);
    this.scene.add(key);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewH = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.viewW = this.viewH * this.camera.aspect;
  }

  /** Normalized screen coordinates (0..1, top-left) to the z=0 plane. */
  private toWorld(x: number, y: number) {
    return new THREE.Vector3((x - 0.5) * this.viewW, (0.5 - y) * this.viewH, 0);
  }

  get busy() { return this.bursts.length + this.hearts.length > 0; }

  glitter(x: number, y: number, count = 140) {
    const origin = this.toWorld(x, y);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos.set([origin.x, origin.y, origin.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5) * Math.PI;
      const sp = 1.5 + Math.random() * 3.5;
      vel.set([Math.cos(a) * Math.cos(e) * sp, Math.sin(a) * Math.cos(e) * sp + 1.2, Math.sin(e) * sp], i * 3);
      c.setHex(PALETTE[(Math.random() * PALETTE.length) | 0]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.48, map: this.sparkle, vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.bursts.push({ points, velocities: vel, age: 0, life: 1.8 });
  }

  jellyHearts(x: number, y: number, count = 7) {
    const origin = this.toWorld(x, y);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: i % 3 === 2 ? 0xff9be6 : 0xff2fb8, roughness: 0.15, metalness: 0.1,
        clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.7, sheen: 0.5, sheenColor: new THREE.Color(0x9ff6ff),
        emissive: 0x5a0040, emissiveIntensity: 0.4, transparent: true, envMapIntensity: 1.4,
      });
      const mesh = new THREE.Mesh(this.heartGeo, mat);
      mesh.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, Math.random() * 0.5));
      mesh.scale.setScalar(0.001);
      mesh.rotation.z = (Math.random() - 0.5) * 0.6;
      this.scene.add(mesh);
      this.hearts.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.4, (Math.random() - 0.2) * 0.8),
        spin: (Math.random() - 0.5) * 3,
        age: -i * 0.08,
        life: 2.6 + Math.random() * 0.8,
        phase: Math.random() * 10,
      });
    }
  }

  update(dt: number) {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const pos = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let j = 0; j < arr.length; j += 3) {
        b.velocities[j + 1] -= 3.2 * dt; // gravity
        b.velocities[j] *= 0.985;
        b.velocities[j + 2] *= 0.985;
        arr[j] += b.velocities[j] * dt;
        arr[j + 1] += b.velocities[j + 1] * dt;
        arr[j + 2] += b.velocities[j + 2] * dt;
      }
      pos.needsUpdate = true;
      const mat = b.points.material as THREE.PointsMaterial;
      const k = b.age / b.life;
      mat.opacity = 1 - k * k;
      mat.size = 0.48 * (0.7 + 0.3 * Math.sin(b.age * 25));
      if (b.age >= b.life) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        mat.dispose();
        this.bursts.splice(i, 1);
      }
    }

    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.age += dt;
      if (h.age < 0) continue;
      const m = h.mesh;
      h.vel.y += 0.3 * dt;
      m.position.addScaledVector(h.vel, dt);
      m.position.x += Math.sin(h.age * 3 + h.phase) * 0.01;
      m.rotation.y += h.spin * dt;
      // pop in with a jelly overshoot, then wobble
      const pop = Math.min(1, h.age / 0.35);
      const over = 1 + Math.sin(pop * Math.PI) * 0.35;
      const wob = Math.sin(h.age * 9 + h.phase) * 0.06;
      const base = 0.27 * pop * over;
      m.scale.set(base * (1 + wob), base * (1 - wob), base);
      const mat = m.material as THREE.MeshPhysicalMaterial;
      mat.opacity = Math.min(1, (h.life - h.age) / 0.6);
      if (h.age >= h.life) {
        this.scene.remove(m);
        mat.dispose();
        this.hearts.splice(i, 1);
      }
    }
  }

  render() {
    if (this.busy) this.renderer.render(this.scene, this.camera);
  }
}
