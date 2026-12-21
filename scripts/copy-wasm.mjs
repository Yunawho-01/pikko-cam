// Copies the MediaPipe wasm runtime into public/ so the app works offline.
import { mkdirSync, copyFileSync } from 'node:fs';

const src = 'node_modules/@mediapipe/tasks-vision/wasm';
const dest = 'public/wasm';
mkdirSync(dest, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(`${src}/${f}`, `${dest}/${f}`);
}
console.log('MediaPipe wasm copied to public/wasm');
