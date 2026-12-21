import * as THREE from 'three';

/** A vivid pink / aqua / lime gradient environment so chrome surfaces reflect Y2K colors. */
export function makeGradientEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 48, 24);
  const colors: number[] = [];
  const top = new THREE.Color(0x3de7ff);
  const mid = new THREE.Color(0xffffff);
  const low = new THREE.Color(0xff3ec8);
  const floor = new THREE.Color(0x2a1060);
  const pos = geo.getAttribute('position');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    const x = pos.getX(i) / 10;
    if (y > 0.15) c.copy(mid).lerp(top, Math.min(1, (y - 0.15) / 0.6));
    else if (y > -0.2) c.copy(low).lerp(mid, (y + 0.2) / 0.35);
    else c.copy(floor).lerp(low, Math.max(0, (y + 1) / 0.8));
    if (x > 0.6 && y > -0.1 && y < 0.4) c.lerp(new THREE.Color(0xc6ff3d), 0.6);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  geo.dispose();
  return env;
}
