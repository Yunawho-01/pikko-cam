export interface FilterDef {
  id: string;
  name: string;
  /** Color used for Pikko's antenna and UI accents while this filter is active. */
  accent: number;
}

export const FILTERS: FilterDef[] = [
  { id: 'clear', name: '원본', accent: 0xc6ff3d },
  { id: 'holo', name: '홀로그램', accent: 0xb48bff },
  { id: 'chrome', name: '크롬 리퀴드', accent: 0xdfe6f5 },
  { id: 'glitter', name: '글리터', accent: 0xffd23d },
  { id: 'digicam', name: '디지캠 2003', accent: 0xff9a3d },
  { id: 'bubble', name: '버블 팝', accent: 0xff3ec8 },
  { id: 'cyber', name: '사이버 라임', accent: 0x3de7ff },
];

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
varying vec2 vUv;

vec2 coverScale() {
  float ca = uRes.x / uRes.y;
  float va = uVidRes.x / max(uVidRes.y, 1.0);
  return ca > va ? vec2(1.0, va / ca) : vec2(ca / va, 1.0);
}
vec2 toVideo(vec2 uv) {
  uv = (uv - 0.5) * coverScale() + 0.5;
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  return uv;
}
vec3 tex(vec2 screenUv) { return texture2D(uVideo, toVideo(screenUv)).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
vec3 saturate3(vec3 c, float s) { return mix(vec3(luma(c)), c, s); }
float vignette(vec2 uv, float k) { vec2 d = uv - 0.5; return 1.0 - dot(d, d) * k; }

// 1. Holographic rainbow foil
vec3 fHolo(vec2 uv, vec3 c) {
  vec2 px = 1.0 / uRes;
  vec3 split = vec3(tex(uv + vec2(3.0, 0.0) * px).r, c.g, tex(uv - vec2(3.0, 0.0) * px).b);
  float l = luma(split);
  float hue = l * 1.4 + uv.y * 0.7 + uv.x * 0.3 + uTime * 0.12;
  vec3 iri = hsv2rgb(vec3(fract(hue), 0.55, 1.0));
  vec3 o = mix(split, split * 0.55 + iri * 0.65, 0.75);
  o += pow(l, 3.0) * 0.35;
  o *= 0.94 + 0.06 * sin(uv.y * uRes.y * 1.2 + uTime * 6.0);
  return o;
}

// 2. Liquid chrome
vec3 fChrome(vec2 uv, vec3 c) {
  vec2 w = uv + vec2(sin(uv.y * 18.0 + uTime * 1.6), cos(uv.x * 14.0 + uTime * 1.3)) * 0.004;
  float l = luma(tex(w));
  float band = cos(l * 9.0 - uTime * 0.6) * 0.5 + 0.5;
  vec3 metal = mix(vec3(0.06, 0.07, 0.16), vec3(1.0), smoothstep(0.1, 0.95, band));
  vec3 tint = mix(vec3(1.0, 0.6, 0.9), vec3(0.55, 0.95, 1.0), uv.y);
  vec3 o = metal * mix(vec3(1.0), tint, 0.55);
  o += pow(band, 18.0) * 0.8;
  return o * vignette(uv, 0.9);
}

// 3. Vivid glitter
vec3 fGlitter(vec2 uv, vec3 c) {
  vec3 o = saturate3(c, 1.6);
  o = pow(o, vec3(0.9)) * 1.06;
  o = mix(o, o * vec3(1.05, 0.95, 1.1), 0.5);
  float cellPx = 16.0;
  vec2 g = uv * uRes / cellPx;
  vec2 cell = floor(g);
  float h = hash(cell);
  vec2 cuv = (uv * uRes - (cell + 0.5) * cellPx) / cellPx;
  vec3 cc = tex((cell + 0.5) * cellPx / uRes);
  float bright = smoothstep(0.45, 0.8, luma(cc));
  if (h > 0.9) {
    float tw = pow(max(0.0, sin(uTime * 3.5 + h * 60.0)), 6.0);
    float star = max(0.0, 1.0 - abs(cuv.x) * 9.0) * max(0.0, 1.0 - abs(cuv.y) * 2.2)
               + max(0.0, 1.0 - abs(cuv.y) * 9.0) * max(0.0, 1.0 - abs(cuv.x) * 2.2)
               + max(0.0, 1.0 - length(cuv) * 5.0);
    vec3 sc = hsv2rgb(vec3(h * 7.0, 0.35, 1.0));
    o += sc * star * tw * bright * 1.6;
  }
  return o;
}

// 4. 2003 digital camera
vec3 fDigicam(vec2 uv, vec3 c) {
  vec2 px = 1.0 / uRes;
  vec3 ca = vec3(tex(uv + vec2(2.0, 1.0) * px).r, c.g, tex(uv - vec2(2.0, 1.0) * px).b);
  vec3 blur = (tex(uv + vec2(6.0, 0.0) * px) + tex(uv - vec2(6.0, 0.0) * px) + tex(uv + vec2(0.0, 6.0) * px) + tex(uv - vec2(0.0, 6.0) * px)) * 0.25;
  vec3 o = ca + max(blur - 0.6, 0.0) * 1.4;
  o = o * vec3(1.08, 1.0, 0.86) + vec3(0.05, 0.03, 0.06);
  o = saturate3(o, 1.15);
  float n = hash(floor(uv * uRes * 0.5) + fract(uTime) * 91.0) - 0.5;
  o += n * 0.09;
  return o * vignette(uv, 1.3);
}

// 5. Bubble pop duotone + halftone
vec3 fBubble(vec2 uv, vec3 c) {
  float l = luma(c);
  float lp = floor(l * 4.0 + 0.5) / 4.0;
  vec3 dark = vec3(0.32, 0.12, 0.85);
  vec3 mid = vec3(1.0, 0.24, 0.78);
  vec3 light = vec3(0.5, 1.0, 1.0);
  vec3 o = lp < 0.5 ? mix(dark, mid, lp * 2.0) : mix(mid, light, (lp - 0.5) * 2.0);
  float cell = 9.0;
  vec2 g = fract(uv * uRes / cell) - 0.5;
  float r = sqrt(1.0 - l) * 0.55;
  float dot_ = smoothstep(r, r - 0.08, length(g));
  o = mix(o, o * 0.6 + vec3(0.1, 0.0, 0.25), dot_ * 0.6);
  return o;
}

// 6. Cyber lime neon edges
vec3 fCyber(vec2 uv, vec3 c) {
  vec2 px = 1.5 / uRes;
  float tl = luma(tex(uv + vec2(-px.x, px.y))), t = luma(tex(uv + vec2(0.0, px.y))), tr = luma(tex(uv + px));
  float l = luma(tex(uv + vec2(-px.x, 0.0))), r = luma(tex(uv + vec2(px.x, 0.0)));
  float bl = luma(tex(uv - px)), b = luma(tex(uv - vec2(0.0, px.y))), br = luma(tex(uv + vec2(px.x, -px.y)));
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  float e = smoothstep(0.08, 0.45, length(vec2(gx, gy)));
  vec3 base = c * vec3(0.18, 0.12, 0.35);
  vec3 neon = mix(vec3(0.78, 1.0, 0.24), vec3(1.0, 0.24, 0.78), smoothstep(0.2, 0.8, uv.y + sin(uTime + uv.x * 4.0) * 0.15));
  vec3 o = base + neon * e * 1.4;
  o += vec3(0.0, 0.25, 0.3) * step(0.5, fract(uv.y * uRes.y / 4.0)) * 0.08;
  return o;
}

void main() {
  vec2 uv = vUv;
  vec3 c = tex(uv);
  vec3 o = c;
  if (uFilter == 1) o = fHolo(uv, c);
  else if (uFilter == 2) o = fChrome(uv, c);
  else if (uFilter == 3) o = fGlitter(uv, c);
  else if (uFilter == 4) o = fDigicam(uv, c);
  else if (uFilter == 5) o = fBubble(uv, c);
  else if (uFilter == 6) o = fCyber(uv, c);
  gl_FragColor = vec4(clamp(mix(c, o, uIntensity), 0.0, 1.0), 1.0);
}
`;
