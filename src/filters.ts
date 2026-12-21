import { FRAMES, type Frame } from './frames';

/**
 * Color grade, in the same units as common photo-editing apps (-100..100).
 * Values were read from the reference presets and then tuned by eye.
 */
export interface Grade {
  brightness?: number;
  exposure?: number;
  contrast?: number;
  highlights?: number;
  shadows?: number;
  saturation?: number;
  temperature?: number;
  /** negative = magenta / pink, positive = green */
  tint?: number;
  fade?: number;
  grain?: number;
  vignette?: number;
  /** film dust specks, 0..100 */
  dust?: number;
  /** split toning: colors pushed into the shadows and highlights */
  shadow?: string;
  highlight?: string;
}

const GRADE_KEYS: (keyof Grade)[] = ['brightness', 'exposure', 'contrast', 'highlights', 'shadows', 'saturation', 'temperature', 'tint', 'fade', 'grain', 'vignette', 'dust'];
export function gradeUniform(g: Grade = {}): number[] {
  return GRADE_KEYS.map((k) => ((g[k] as number | undefined) ?? 0) / 100);
}
export function hexRgb(hex = '#808080'): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Shader modes. */
export const MODE = { none: 0, grade: 1, poster: 2, mono: 3 } as const;

export interface FilterDef {
  id: string;
  name: string;
  /** Color used for Pikko's antenna and UI accents while this filter is active. */
  accent: number;
  mode: number;
  grade?: Grade;
  frame?: Frame;
}

const GRADES: Record<string, Grade> = {
  mocha: { brightness: 5, exposure: -20, contrast: -25, highlights: -30, shadows: 5, saturation: -45, temperature: 30, tint: -5, fade: 25, grain: 23, vignette: 30, shadow: '#3b2416', highlight: '#ead6bd' },
  garden: { brightness: 5, exposure: -22, contrast: -30, highlights: -35, shadows: 10, saturation: -55, temperature: 12, tint: 12, fade: 35, grain: 21, vignette: 25, shadow: '#2f3324', highlight: '#d9d3bf' },
  goldfish: { brightness: 22, exposure: 0, contrast: -25, highlights: -40, shadows: 15, saturation: -30, temperature: 18, tint: -30, fade: 30, grain: 18, vignette: 25, shadow: '#4a2a26', highlight: '#f4d8d0' },
  gray: { brightness: 5, exposure: -15, contrast: -15, highlights: -25, shadows: 5, saturation: -70, temperature: -12, tint: -4, fade: 30, grain: 15, vignette: 25, shadow: '#2a2d33', highlight: '#e4e4e6' },
  berry: { brightness: 15, exposure: -18, contrast: -25, highlights: -35, shadows: 15, saturation: -5, temperature: 30, tint: -14, fade: 28, grain: 23, vignette: 28, shadow: '#3c1d1a', highlight: '#f0dcc6' },
  pinkCafe: { brightness: 35, exposure: 10, contrast: -45, highlights: -20, shadows: 30, saturation: -35, temperature: 10, tint: -28, fade: 35, grain: 23, vignette: 5, shadow: '#7a5a66', highlight: '#fbe9ef' },
  filmWalk: { brightness: 18, exposure: -10, contrast: -35, highlights: -25, shadows: 15, saturation: -40, temperature: 35, tint: -18, fade: 35, grain: 38, vignette: 18, shadow: '#3a3533', highlight: '#f2dcc6' },
  store: { brightness: -5, exposure: -15, contrast: -35, highlights: -15, shadows: 10, saturation: -35, temperature: -8, tint: 6, fade: 30, grain: 25, vignette: 15, shadow: '#262a2e', highlight: '#e6e8e4' },
  milk: { brightness: 45, exposure: 40, contrast: -15, highlights: -45, shadows: 35, saturation: -30, temperature: 4, tint: -10, fade: 18, grain: 20, vignette: 0, shadow: '#9aa0ae', highlight: '#ffffff' },
  golden: { brightness: 15, exposure: 0, contrast: -25, highlights: -15, shadows: 15, saturation: -15, temperature: 50, tint: 12, fade: 30, grain: 26, vignette: 28, shadow: '#353524', highlight: '#f7dfab' },
  flash: { brightness: 10, exposure: 10, contrast: 18, highlights: -30, shadows: -10, saturation: -25, temperature: 8, tint: 18, fade: 10, grain: 23, vignette: 12, shadow: '#1f2a2a', highlight: '#f4f8f2' },
  seaside: { brightness: 5, exposure: 0, contrast: -12, highlights: 10, shadows: 10, saturation: 0, temperature: 18, tint: -8, fade: 25, grain: 38, vignette: 30, dust: 60, shadow: '#1d2440', highlight: '#f3dfc6' },
  taiyaki: { brightness: 28, exposure: 0, contrast: -35, highlights: -40, shadows: 20, saturation: -40, temperature: 32, tint: -8, fade: 32, grain: 26, vignette: 26, shadow: '#4a3628', highlight: '#efe0cc' },
  // tones for frame filters
  vivid: { saturation: 25, contrast: 8, grain: 8 },
  pastel: { brightness: 20, contrast: -25, saturation: -10, tint: -12, fade: 20, grain: 10 },
};

const color = (id: string, name: string, accent: number): FilterDef => ({ id, name, accent, mode: MODE.grade, grade: GRADES[id] });

export const FILTERS: FilterDef[] = [
  { id: 'clear', name: '원본', accent: 0xc6ff3d, mode: MODE.none },
  color('mocha', '모카', 0xc89a6a),
  color('garden', '정원', 0x9bb08a),
  color('goldfish', '금붕어', 0xff9a8a),
  color('gray', '그레이 무드', 0xb8bcc6),
  color('berry', '딸기잼', 0xff4d6d),
  color('pinkCafe', '핑크 카페', 0xffb6d5),
  color('filmWalk', '필름 산책', 0xffc27a),
  color('store', '편의점', 0x9fb4c8),
  color('milk', '화이트 밀크', 0xf4f1ff),
  color('golden', '골든 아워', 0xffcf4d),
  color('flash', '플래시', 0xd8ffe6),
  color('seaside', '바닷가', 0x5aa0ff),
  color('taiyaki', '붕어빵', 0xe8b57a),
  // frame filters
  { id: 'game', name: '게임 캐릭터', accent: 0x7dff4a, mode: MODE.grade, grade: GRADES.vivid, frame: FRAMES.game },
  { id: 'music', name: '뮤직 플레이어', accent: 0xff8fcf, mode: MODE.grade, grade: GRADES.pastel, frame: FRAMES.music },
  { id: 'starPunch', name: '별 펀칭', accent: 0xa9d6ff, mode: MODE.grade, grade: GRADES.pastel, frame: FRAMES.starPunch },
  { id: 'desktop', name: '레트로 데스크톱', accent: 0x2f7bff, mode: MODE.grade, grade: GRADES.vivid, frame: FRAMES.desktop },
  { id: 'poster', name: '아이돌 포스터', accent: 0x4fa8ff, mode: MODE.poster, frame: FRAMES.poster },
  { id: 'magazine', name: '잡지 콜라주', accent: 0x1f35ff, mode: MODE.mono, frame: FRAMES.magazine },
  { id: 'phone', name: '폰 화면', accent: 0x2f7bff, mode: MODE.grade, grade: GRADES.milk, frame: FRAMES.phone },
  { id: 'profile', name: '프로필 카드', accent: 0xe2502e, mode: MODE.grade, grade: GRADES.vivid, frame: FRAMES.profile },
  { id: 'jelly', name: '젤리 팝', accent: 0xff6fd0, mode: MODE.grade, grade: GRADES.pastel, frame: FRAMES.jelly },
];

export const FIRST_FRAME = FILTERS.findIndex((f) => f.frame);
export const FILTER_INDEX = Object.fromEntries(FILTERS.map((f, i) => [f.id, i])) as Record<string, number>;

export const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
precision highp float;
uniform sampler2D uVideo;
uniform vec2 uRes;
uniform vec2 uVidRes;
uniform float uMirror;
uniform float uTime;
uniform float uIntensity;
uniform int uFilter;
uniform float uG[12];
uniform vec3 uSh;
uniform vec3 uHi;
uniform sampler2D uOverlay;
uniform float uHasOverlay;
uniform vec4 uRect; // camera window on screen: x, y (top-left), w, h, all 0..1
varying vec2 vUv;
vec2 gRes; // pixel size of the camera window

vec2 coverScale() {
  float ca = gRes.x / gRes.y;
  float va = uVidRes.x / max(uVidRes.y, 1.0);
  return ca > va ? vec2(1.0, va / ca) : vec2(ca / va, 1.0);
}
vec2 toVideo(vec2 uv) {
  uv = (uv - 0.5) * coverScale() + 0.5;
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  return uv;
}
vec3 tex(vec2 uv) { return texture2D(uVideo, toVideo(uv)).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Photo-app style color grade. uG = brightness, exposure, contrast, highlights, shadows,
// saturation, temperature, tint, fade, grain, vignette, dust (each -1..1).
vec3 grade(vec2 uv, vec3 c) {
  vec3 o = c * pow(2.0, uG[1] * 0.7);
  o = pow(max(o, 0.0), vec3(1.0 - uG[0] * 0.4));
  o = (o - 0.5) * (1.0 + uG[2] * 0.7) + 0.5;
  float l = luma(o);
  o += uG[3] * 0.25 * smoothstep(0.45, 1.0, l);
  o += uG[4] * 0.22 * (1.0 - smoothstep(0.0, 0.55, l));
  o = mix(vec3(luma(o)), o, 1.0 + uG[5]);
  o += vec3(uG[6] * 0.16, uG[6] * 0.04, -uG[6] * 0.16);
  o += vec3(-uG[7] * 0.05, uG[7] * 0.09, -uG[7] * 0.05);
  // split toning: blend toward the shadow / highlight colors by luminance
  if (distance(uSh, uHi) > 0.01) {
    l = clamp(luma(o), 0.0, 1.0);
    vec3 toned = mix(uSh, uHi, smoothstep(0.0, 1.0, l));
    o = mix(o, o * 0.4 + toned * 0.6 + (l - luma(toned)) * 0.5, 0.7);
  }
  o = o * (1.0 - uG[8] * 0.22) + uG[8] * 0.1;
  vec2 d = uv - 0.5;
  o *= 1.0 - uG[10] * 0.9 * dot(d, d) * 1.6;
  float t = floor(uTime * 24.0);
  o += (hash(floor(uv * gRes * 0.7) + t * 7.13) - 0.5) * uG[9] * 0.22;
  if (uG[11] > 0.0) {
    vec2 cell = floor(uv * gRes / 3.0);
    float sp = hash(cell + floor(uTime * 6.0) * 3.1);
    if (sp > 1.0 - uG[11] * 0.0025) o = mix(o, hash(cell) > 0.5 ? vec3(0.95) : vec3(0.08), 0.8);
  }
  return o;
}

// idol poster: pink-blue duotone with a fine halftone
vec3 fPoster(vec2 uv, vec3 c) {
  float l = luma(c);
  vec3 o = mix(vec3(0.16, 0.24, 0.85), vec3(1.0, 0.78, 0.93), smoothstep(0.05, 0.85, l));
  o = mix(o, mix(vec3(l), c, 1.2), 0.35);
  vec2 g = fract(uv * gRes / 5.0) - 0.5;
  float r = (1.0 - l) * 0.5;
  o *= 1.0 - smoothstep(r, r - 0.1, length(g)) * 0.18;
  return o;
}

// black & white magazine halftone
vec3 fMono(vec2 uv, vec3 c) {
  float l = smoothstep(0.08, 0.9, luma(c));
  vec2 rot = mat2(0.707, -0.707, 0.707, 0.707) * (uv * gRes);
  vec2 g = fract(rot / 4.5) - 0.5;
  float r = sqrt(1.0 - l) * 0.62;
  float ink = smoothstep(r, r - 0.12, length(g));
  float v = mix(mix(1.0, 0.06, ink), l, 0.35);
  return vec3(v);
}

void main() {
  float sy = 1.0 - vUv.y;
  vec2 local = vec2((vUv.x - uRect.x) / uRect.z, (sy - uRect.y) / uRect.w);
  gRes = uRes * uRect.zw;
  vec4 ov = uHasOverlay > 0.5 ? texture2D(uOverlay, vUv) : vec4(0.0);
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) {
    gl_FragColor = vec4(ov.rgb * ov.a, 1.0);
    return;
  }
  vec2 uv = vec2(local.x, 1.0 - local.y);
  vec3 c = tex(uv);
  vec3 o = c;
  if (uFilter == 1) o = grade(uv, c);
  else if (uFilter == 2) o = fPoster(uv, c);
  else if (uFilter == 3) o = fMono(uv, c);
  vec3 col = clamp(mix(c, o, uIntensity), 0.0, 1.0);
  gl_FragColor = vec4(mix(col, ov.rgb, ov.a), 1.0);
}
`;
