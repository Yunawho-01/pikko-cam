import { type Frame } from './frames';
import { FRAME_SETS } from './looks';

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
export const MODE = { none: 0, grade: 1, poster: 2, mono: 3, tv: 4, gray: 5 } as const;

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
  soft: { brightness: 8, contrast: -8, saturation: -5, fade: 8, grain: 8 },
  pastel: { brightness: 20, contrast: -25, saturation: -10, tint: -12, fade: 20, grain: 10 },
};

/** which look of each frame set the app ships (set id -> look index); filled in from the user's picks */
const CHOSEN: Record<string, number[]> = {
  game: [2, 4], music: [1], starPunch: [1], desktop: [3], phone: [0, 2, 3], poster: [0, 1],
  magazine: [0, 2], nails: [0, 1, 2, 3, 4], trend: [3], jelly: [3], sns: [1, 3],
  bubbles: [0], collage: [0], glasses: [0], grid9: [0], traits: [0], photoMenu: [0], widget: [0],
  digicam: [0], chatReact: [0], forYou: [0], cuteStar: [0], laptop: [0], tablet: [0],
};

function frameFilter(id: string, name: string, accent: number, f: Frame): FilterDef {
  const mode = f.mode ?? MODE.grade;
  return { id, name, accent, mode, grade: mode === MODE.grade ? GRADES[f.grade ?? 'soft'] : undefined, frame: f };
}
function frameFilters(): FilterDef[] {
  // ?looks=all lists every look (A, B, C, ...) of every frame set, for reviewing mockups
  const all = typeof location !== 'undefined' && new URLSearchParams(location.search).get('looks') === 'all';
  return FRAME_SETS.flatMap((s) =>
    all
      ? s.looks.map((f, i) => frameFilter(`${s.id}-${i}`, `${s.name} ${String.fromCharCode(65 + i)}`, s.accent, f))
      : (CHOSEN[s.id] ?? []).map((li, k, arr) =>
          frameFilter(arr.length > 1 ? `${s.id}-${k + 1}` : s.id, arr.length > 1 ? `${s.name} ${k + 1}` : s.name, s.accent, s.looks[li])),
  );
}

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
  { id: 'pk13', name: 'Sun Orchard', accent: 0xeac1ad, mode: 13 },
  { id: 'pk14', name: 'Blue Hour', accent: 0xb3a9ba, mode: 14 },
  { id: 'pk15', name: 'Lemon Flash', accent: 0xebe6bb, mode: 15 },
  { id: 'pk16', name: 'Amber 90', accent: 0xf2cc8e, mode: 16 },
  { id: 'pk17', name: 'Pearl Blush', accent: 0xead6cd, mode: 17 },
  { id: 'pk18', name: 'Rose Veil', accent: 0xf1dfdb, mode: 18 },
  { id: 'pk19', name: 'Night Bloom', accent: 0xedcacc, mode: 19 },
  ...frameFilters(),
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
uniform sampler2D uBack;
uniform sampler2D uFront;
uniform float uHasFrame;
uniform sampler2D uMask;
uniform float uHasMask;
uniform float uPop;      // draw the person in front of the back layer
uniform float uOutline;  // white sticker outline around the person
uniform vec4 uRect;      // crop window on screen: x, y (top-left), w, h, 0..1 (w = 0: no crop)
uniform vec2 uCropC;     // crop center in camera coords (0..1, top-left)
uniform vec2 uCropS;     // crop span in camera coords
// panels: extra views of the camera (face crops, duplicate cut-outs), drawn between the back layer and the person
uniform int uPanels;
uniform vec4 uPRect[12];  // destination on screen: x, y (top-left), w, h, 0..1
uniform vec4 uPSrc[12];   // source region of the full view: x, y (top-left), w, h, 0..1
uniform vec4 uPOpt[12];   // tone, cut-out, alpha, flags (1 = only inside holes of the back layer, 2 = sticker outline)
uniform vec3 uOutCol;    // sticker outline color
uniform float uOutW;     // outline width in px
uniform float uOutPaper; // paper texture on the outline
varying vec2 vUv;
vec2 gRes; // pixel size of the screen

// screen uv (bottom-left origin) -> camera coords (top-left origin, unmirrored)
vec2 camFull(vec2 uv) {
  float ca = uRes.x / uRes.y;
  float va = uVidRes.x / max(uVidRes.y, 1.0);
  vec2 sc = ca > va ? vec2(1.0, va / ca) : vec2(ca / va, 1.0);
  vec2 p = (vec2(uv.x, 1.0 - uv.y) - 0.5) * sc + 0.5;
  if (uMirror > 0.5) p.x = 1.0 - p.x;
  return p;
}
vec3 camRaw(vec2 cam) { return texture2D(uVideo, vec2(cam.x, 1.0 - cam.y)).rgb; }
// base camera look: a little brighter, crisper, colors kept natural
vec3 camColor(vec2 cam) {
  vec3 c = camRaw(cam);
  vec2 t = 1.0 / max(uVidRes, vec2(1.0));
  vec3 blur = (camRaw(cam + vec2(t.x, 0.0)) + camRaw(cam - vec2(t.x, 0.0)) + camRaw(cam + vec2(0.0, t.y)) + camRaw(cam - vec2(0.0, t.y))) * 0.25;
  c += (c - blur) * 0.55;                       // unsharp mask
  c = clamp(c, 0.0, 1.0);
  c = pow(c, vec3(0.9));                         // lift mid-tones
  c = c * 1.03 + 0.012;                          // slightly brighter
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 0.97);                     // keep color gentle
  return clamp(c, 0.0, 1.0);
}
vec3 camBlur(vec2 cam) {
  vec2 t = 14.0 / max(uVidRes, vec2(1.0));
  vec3 a = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float an = float(i) * 0.7854;
    a += camRaw(cam + vec2(cos(an), sin(an)) * t) + camRaw(cam + vec2(cos(an + 0.39), sin(an + 0.39)) * t * 0.5);
  }
  return a / 16.0;
}
float personAt(vec2 cam) { return texture2D(uMask, cam).r; }
float personSoft(vec2 cam) {
  vec2 d = vec2(1.6 / 256.0);
  return (texture2D(uMask, cam).r * 4.0 + texture2D(uMask, cam + vec2(d.x, 0.0)).r + texture2D(uMask, cam - vec2(d.x, 0.0)).r
    + texture2D(uMask, cam + vec2(0.0, d.y)).r + texture2D(uMask, cam - vec2(0.0, d.y)).r) / 8.0;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Photo-app style color grade. uG = brightness, exposure, contrast, highlights, shadows,
// saturation, temperature, tint, fade, grain, vignette, dust (each -1..1).
vec3 grade(vec2 uv, vec3 c) {
  // Applied at roughly half the strength of the source presets, so colors stay clear and airy.
  vec3 o = c * pow(2.0, uG[1] * 0.45);
  o = pow(max(o, 0.0), vec3(1.0 - uG[0] * 0.3));
  o = (o - 0.5) * (1.0 + uG[2] * 0.4) + 0.5;
  float l = luma(o);
  o += uG[3] * 0.15 * smoothstep(0.5, 1.0, l);
  o += uG[4] * 0.15 * (1.0 - smoothstep(0.0, 0.55, l));
  o = mix(vec3(luma(o)), o, 1.0 + uG[5] * 0.5);
  o += vec3(uG[6] * 0.08, uG[6] * 0.02, -uG[6] * 0.08);
  o += vec3(-uG[7] * 0.03, uG[7] * 0.05, -uG[7] * 0.03);
  if (distance(uSh, uHi) > 0.01) {
    l = clamp(luma(o), 0.0, 1.0);
    vec3 toned = mix(uSh, uHi, smoothstep(0.0, 1.0, l));
    o = mix(o, o * 0.5 + toned * 0.5 + (l - luma(toned)) * 0.5, 0.3);
  }
  // clean, slightly lifted whites
  o = mix(o, vec3(1.0), smoothstep(0.75, 1.0, luma(o)) * 0.08);
  o = o * (1.0 - uG[8] * 0.12) + uG[8] * 0.07;
  vec2 d = uv - 0.5;
  o *= 1.0 - uG[10] * 0.45 * dot(d, d) * 1.6;
  float t = floor(uTime * 24.0);
  o += (hash(floor(uv * gRes * 0.7) + t * 7.13) - 0.5) * uG[9] * 0.1;
  if (uG[11] > 0.0) {
    vec2 cell = floor(uv * gRes / 3.0);
    float sp = hash(cell + floor(uTime * 6.0) * 3.1);
    if (sp > 1.0 - uG[11] * 0.0015) o = mix(o, hash(cell) > 0.5 ? vec3(0.95) : vec3(0.15), 0.6);
  }
  return o;
}

// idol poster: pink-blue duotone with a fine halftone
vec3 fPoster(vec2 uv, vec3 c) {
  // soft pink-blue poster tone: mostly the real colors, a light duotone wash, fine halftone
  float l = luma(c);
  vec3 tone = mix(vec3(0.36, 0.46, 0.92), vec3(1.0, 0.9, 0.95), smoothstep(0.05, 0.9, l));
  vec3 o = mix(c, tone * (0.6 + 0.4 * l) + c * 0.4, 0.22);
  vec2 g = fract(uv * gRes / 4.0) - 0.5;
  float r = (1.0 - l) * 0.45;
  o *= 1.0 - smoothstep(r, r - 0.1, length(g)) * 0.06;
  return clamp(o, 0.0, 1.0);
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

// black & white TV: contrasty gray, scanlines, moving noise, rolling band
vec3 fTV(vec2 uv, vec3 c) {
  float l = smoothstep(0.04, 0.92, luma(c));
  float y = uv.y * gRes.y;
  l *= 0.82 + 0.18 * step(1.0, mod(y, 3.0));
  float t = floor(uTime * 24.0);
  l += (hash(floor(uv * gRes * 0.5) + t * 3.7) - 0.5) * 0.16;
  l += 0.05 * smoothstep(0.0, 0.04, abs(fract(uv.y * 0.6 - uTime * 0.12) - 0.5) - 0.46);
  vec2 d = uv - 0.5;
  l *= 1.0 - dot(d, d) * 0.7;
  return vec3(l);
}
vec3 paperCol(vec2 uv) {
  vec2 px = uv * gRes;
  float fib = hash(floor(px * vec2(0.5, 0.12))) * 0.5 + hash(floor(px * 0.7)) * 0.5;
  return uOutCol * (0.9 + 0.12 * fib) + (hash(floor(px / 3.0)) - 0.5) * 0.03;
}
vec3 duo(vec3 c, vec3 dark, vec3 light) {
  return mix(dark, light, smoothstep(0.05, 0.95, luma(c)));
}
vec3 panelTone(int tone, vec2 uv, vec2 pc);
const float pkFX=1.0;

vec3 pkLook(vec2 uv, vec3 c, int k) {
 float y=dot(c,vec3(.25,.65,.10));
 float skin=smoothstep(.008,.12,c.r-c.b)*smoothstep(-.025,.06,c.r-c.g)*(1.0-smoothstep(.22,.53,c.r-c.g));
 float green=smoothstep(.01,.21,c.g-max(c.b,c.r*.88));
 float t=min(y*5.,4.99999);
 vec3 a=vec3(0.),b=a,d=a,e=a,f=a,h=a;
 float sat=1.,soft=0.,glow=0.,vig=0.,grain=0.;
 if(k==13){a=vec3(0.086275,0.086275,0.015686);b=vec3(0.298039,0.270588,0.098039);d=vec3(0.592157,0.509804,0.192157);e=vec3(0.850980,0.615686,0.403922);f=vec3(0.917647,0.756863,0.678431);h=vec3(0.905882,0.890196,1.000000);sat=1.210000;soft=0.060000;glow=0.080000;vig=0.060000;grain=0.025000;}
if(k==14){a=vec3(0.082353,0.078431,0.152941);b=vec3(0.196078,0.168627,0.239216);d=vec3(0.360784,0.317647,0.372549);e=vec3(0.556863,0.486275,0.549020);f=vec3(0.701961,0.662745,0.729412);h=vec3(0.843137,0.839216,0.905882);sat=0.730000;soft=0.130000;glow=0.170000;vig=0.140000;grain=0.024000;}
if(k==15){a=vec3(0.035294,0.035294,0.129412);b=vec3(0.125490,0.113725,0.211765);d=vec3(0.341176,0.325490,0.298039);e=vec3(0.650980,0.619608,0.474510);f=vec3(0.921569,0.901961,0.733333);h=vec3(1.000000,1.000000,0.898039);sat=0.830000;soft=0.120000;glow=0.160000;vig=0.170000;grain=0.028000;}
if(k==16){a=vec3(0.027451,0.023529,0.011765);b=vec3(0.188235,0.125490,0.047059);d=vec3(0.501961,0.325490,0.129412);e=vec3(0.772549,0.545098,0.282353);f=vec3(0.949020,0.800000,0.556863);h=vec3(1.000000,0.992157,0.949020);sat=1.070000;soft=0.030000;glow=0.055000;vig=0.085000;grain=0.065000;}
if(k==17){a=vec3(0.070588,0.062745,0.074510);b=vec3(0.207843,0.172549,0.188235);d=vec3(0.470588,0.388235,0.396078);e=vec3(0.709804,0.619608,0.588235);f=vec3(0.917647,0.839216,0.803922);h=vec3(1.000000,0.976471,0.964706);sat=0.790000;soft=0.085000;glow=0.105000;vig=0.085000;grain=0.015000;}
if(k==18){a=vec3(0.039216,0.031373,0.043137);b=vec3(0.219608,0.196078,0.203922);d=vec3(0.466667,0.427451,0.439216);e=vec3(0.721569,0.666667,0.670588);f=vec3(0.945098,0.874510,0.858824);h=vec3(1.000000,0.996078,0.996078);sat=0.290000;soft=0.220000;glow=0.250000;vig=0.115000;grain=0.019000;}
if(k==19){a=vec3(0.007843,0.027451,0.027451);b=vec3(0.031373,0.074510,0.070588);d=vec3(0.223529,0.192157,0.196078);e=vec3(0.564706,0.454902,0.462745);f=vec3(0.929412,0.792157,0.800000);h=vec3(1.000000,0.988235,0.964706);sat=0.580000;soft=0.160000;glow=0.210000;vig=0.540000;grain=0.026000;}
 vec3 base=t<1.?mix(a,b,t):t<2.?mix(b,d,t-1.):t<3.?mix(d,e,t-2.):t<4.?mix(e,f,t-3.):mix(f,h,t-4.);
 vec3 outc=base+(c-y)*sat;
 if(k==13){outc+=green*vec3(.045,.053,-.085);outc+=skin*vec3(-.008,-.006,.035); }
 if(k==14)outc+=skin*vec3(.039,-.008,.026);
 if(k==15)outc+=skin*vec3(.04,.008,.04);
 if(k==16)outc+=skin*vec3(-.035,.007,.062);
 if(k==17)outc+=skin*vec3(.059,-.003,.041);
 if(k==18)outc+=skin*vec3(.061,-.012,.003);
 if(k==19)outc+=skin*vec3(.04,.01,.012);
 if(pkFX>0.) {
  vec2 p=uv-.5;
  vec3 halo=vec3(0.);
  vec2 delta=min(uRes.x,uRes.y)/uRes;
  for(int i=0;i<12;i++){
   float z=float(i)*2.39996;
   float r=(.002+float(i)*.00155);
   halo+=camRaw(camFull(uv+vec2(cos(z),sin(z))*delta*r));
  }
  halo/=12.;
  outc+=(halo-c)*soft;
  outc+=glow*max(halo-.4,vec3(0.))*(1.-.65*outc);
  float rad=dot(p,p);
  if(k==19)outc*=1.18-.85*smoothstep(.008,.41,rad);
  outc*=1.-vig*smoothstep(.035,.5,rad);
  float noise=fract(52.982*fract(dot(floor(uv*uRes),vec2(.06711056,.00583715))))-.5;
  outc+=grain*noise;
 }
 return clamp(outc,0.,1.);
}

vec3 filtered(vec2 uv, vec3 c) {
  if(uFilter>=13 && uFilter<=19) return mix(c,pkLook(uv,camRaw(camFull(uv)),uFilter),uIntensity);
  vec3 o = c;
  if (uFilter == 1) o = grade(uv, c);
  else if (uFilter == 2) o = fPoster(uv, c);
  else if (uFilter == 3) o = fMono(uv, c);
  else if (uFilter == 4) o = fTV(uv, c);
  else if (uFilter == 5) { float l = smoothstep(0.03, 0.95, luma(c)); o = vec3(l * 0.97, l * 0.99, l * 1.03); }
  return clamp(mix(c, o, uIntensity), 0.0, 1.0);
}

vec3 panelTone(int tone, vec2 uv, vec2 pc) {
  if (tone == 8) return mix(camBlur(pc), vec3(0.93, 0.96, 1.0), 0.18);
  vec3 c = camColor(pc);
  if (tone == 6) { // pen sketch: edges as blue ink on paper
    vec2 t = 1.5 / max(uVidRes, vec2(1.0));
    float gx = luma(camRaw(pc + vec2(t.x, 0.0))) - luma(camRaw(pc - vec2(t.x, 0.0)));
    float gy = luma(camRaw(pc + vec2(0.0, t.y))) - luma(camRaw(pc - vec2(0.0, t.y)));
    float e = smoothstep(0.04, 0.16, length(vec2(gx, gy)));
    return mix(vec3(0.98, 0.97, 0.93), vec3(0.2, 0.25, 0.85), e);
  }
  if (tone == 7) { // pop color: posterized, bright
    vec3 q = floor(c * 4.0 + 0.5) / 4.0;
    return mix(q, vec3(1.0, 0.25, 0.2) * luma(c) * 1.6, 0.25);
  }
  if (tone == 9) return duo(c, vec3(0.42, 0.36, 0.1), vec3(0.98, 0.93, 0.5)); // mustard
  if (tone == 10) return duo(c, vec3(0.1, 0.35, 0.3), vec3(0.75, 1.0, 0.85)); // mint
  if (tone == 1) return fMono(uv, c);
  if (tone == 2) return duo(c, vec3(0.93, 0.42, 0.62), vec3(1.0, 0.86, 0.92));
  if (tone == 3) return duo(c, vec3(0.08, 0.14, 0.75), vec3(0.75, 0.85, 1.0));
  if (tone == 4) return c;
  if (tone == 5) return duo(c, vec3(0.35, 0.05, 0.12), vec3(0.98, 0.6, 0.75));
  return filtered(uv, c);
}

void main() {
  vec2 uv = vUv;
  gRes = uRes;
  vec2 cam = camFull(uv);
  vec3 col;
  if (uRect.z > 0.0) {
    vec2 local = vec2((uv.x - uRect.x) / uRect.z, (1.0 - uv.y - uRect.y) / uRect.w);
    if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) col = vec3(0.0);
    else {
      vec2 c2 = uCropC + (local - 0.5) * uCropS;
      if (uMirror > 0.5) c2.x = uCropC.x - (local.x - 0.5) * uCropS.x;
      col = filtered(uv, camColor(c2));
    }
  } else {
    col = filtered(uv, camColor(cam));
  }
  if (uHasFrame > 0.5) {
    vec4 back = texture2D(uBack, uv);
    col = mix(col, back.rgb, back.a);
    vec2 sp = vec2(uv.x, 1.0 - uv.y);
    for (int i = 0; i < 12; i++) {
      if (i >= uPanels) break;
      vec4 r = uPRect[i];
      vec2 l = (sp - r.xy) / r.zw;
      if (l.x < 0.0 || l.x > 1.0 || l.y < 0.0 || l.y > 1.0) continue;
      vec2 src = uPSrc[i].xy + l * uPSrc[i].zw;
      vec2 pc = camFull(vec2(src.x, 1.0 - src.y));
      float a = uPOpt[i].z;
      if (uPOpt[i].y > 0.5) a *= uHasMask > 0.5 ? smoothstep(0.42, 0.62, personAt(pc)) : 0.0;
      if (pc.x < 0.0 || pc.x > 1.0 || pc.y < 0.0 || pc.y > 1.0) a = 0.0;
      float flags = uPOpt[i].w;
      if (mod(flags, 2.0) > 0.5) a *= 1.0 - back.a;
      if (flags > 3.5) a *= step(0.004, back.a); // only outside the holes
      if (mod(flags, 4.0) > 1.5 && uHasMask > 0.5) {
        vec2 px = 6.0 * uPSrc[i].zw / r.zw / uVidRes;
        float ring = 0.0;
        for (int k = 0; k < 8; k++) {
          float an = float(k) * 0.7854;
          ring = max(ring, personAt(pc + vec2(cos(an), sin(an)) * px));
        }
        col = mix(col, uOutCol, smoothstep(0.35, 0.65, ring) * (1.0 - a) * uPOpt[i].z);
      }
      col = mix(col, panelTone(int(uPOpt[i].x + 0.5), src, pc), a);
    }
    if (uPop > 0.5 && uHasMask > 0.5) {
      float m = smoothstep(0.4, 0.6, personSoft(cam));
      if (uOutline > 0.5) {
        // outline width is in screen px; convert to camera units
        float ca = uRes.x / uRes.y;
        float va = uVidRes.x / max(uVidRes.y, 1.0);
        vec2 sc = ca > va ? vec2(1.0, va / ca) : vec2(ca / va, 1.0);
        vec2 px = uOutW * sc / uRes;
        float ring = 0.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 0.5236;
          vec2 dir = vec2(cos(a), sin(a));
          ring = max(ring, personAt(cam + dir * px));
          ring = max(ring, personAt(cam + dir * px * 0.5));
        }
        vec3 oc = uOutPaper > 0.5 ? paperCol(uv) : uOutCol;
        col = mix(col, oc, smoothstep(0.35, 0.65, ring) * (1.0 - m));
      }
      col = mix(col, filtered(uv, camColor(cam)), m);
    }
    vec4 front = texture2D(uFront, uv);
    col = mix(col, front.rgb, front.a);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
