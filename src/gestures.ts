import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { HandFrame } from './hands';

export type Gesture = 'victory' | 'heart' | 'palm' | 'thumb' | 'fist' | 'loveyou' | 'swipeL' | 'swipeR';
export type Pose = 'victory' | 'heart' | 'palm' | 'thumb' | 'fist' | 'loveyou' | 'pinch' | 'point' | null;

export interface GestureEvent {
  gesture: Gesture;
  /** Position in raw camera coordinates (0..1) where the effect should appear. */
  at: { x: number; y: number };
}

export interface GestureUpdate {
  events: GestureEvent[];
  /** 0..1 while the "pinch" pose (thumb + index out) is held, otherwise null. */
  pinch: number | null;
  /** Raw camera position of the palm center, for Pikko to look at. */
  hand: { x: number; y: number } | null;
  pose: Pose;
}

const HOLD_MS: Record<string, number> = { victory: 140, heart: 180, thumb: 220, fist: 260, palm: 420, loveyou: 200 };
const COOLDOWN_MS: Record<Gesture, number> = { victory: 900, heart: 1300, thumb: 4000, fist: 1200, palm: 1800, loveyou: 2500, swipeL: 650, swipeR: 650 };

const d = (a: NormalizedLandmark, b: NormalizedLandmark) => Math.hypot(a.x - b.x, a.y - b.y);

/** A finger is "out" when it is long (far from the wrist) and fairly straight. */
function out(lm: NormalizedLandmark[], mcp: number, pip: number, tip: number) {
  const far = d(lm[tip], lm[0]) > d(lm[pip], lm[0]) * 1.08;
  const ax = lm[pip].x - lm[mcp].x, ay = lm[pip].y - lm[mcp].y;
  const bx = lm[tip].x - lm[pip].x, by = lm[tip].y - lm[pip].y;
  const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) + 1e-6);
  return far && cos > 0.35;
}

export function classify(lm: NormalizedLandmark[]): { pose: Pose; pinch: number } {
  const palm = d(lm[0], lm[9]) || 1e-3;
  const index = out(lm, 5, 6, 8);
  const middle = out(lm, 9, 10, 12);
  const ring = out(lm, 13, 14, 16);
  const pinky = out(lm, 17, 18, 20);
  const thumb = d(lm[4], lm[17]) > palm * 0.95 && d(lm[4], lm[5]) > palm * 0.38;
  const gap = d(lm[4], lm[8]) / palm;

  if (index && middle && ring && pinky) return { pose: 'palm', pinch: 0 };
  if (index && middle && !ring && !pinky) return { pose: 'victory', pinch: 0 };
  if (index && pinky && !middle && !ring && thumb) return { pose: 'loveyou', pinch: 0 };
  if (!middle && !ring && !pinky) {
    // finger heart: thumb and index tips crossed/touching
    const indexHalfOut = d(lm[8], lm[0]) > d(lm[6], lm[0]) * 0.95;
    if (gap < 0.32 && indexHalfOut && d(lm[8], lm[5]) / palm > 0.4) return { pose: 'heart', pinch: 0 };
    if (index && thumb && gap > 0.45) return { pose: 'pinch', pinch: Math.min(1, Math.max(0, (gap - 0.5) / 0.9)) };
    if (index) return { pose: 'point', pinch: 0 };
    if (thumb && lm[4].y < lm[2].y - palm * 0.25 && lm[4].y < lm[6].y) return { pose: 'thumb', pinch: 0 };
    if (!index) return { pose: 'fist', pinch: 0 };
  }
  return { pose: null, pinch: 0 };
}

/** Turns noisy per-frame hand poses into stable, debounced gesture events. */
export class GestureEngine {
  private candidate: Pose = null;
  private since = 0;
  private fired = false;
  private lastFired: Partial<Record<Gesture, number>> = {};
  private trail: { t: number; x: number; y: number }[] = [];
  /** True when the preview is mirrored (front camera), so swipes match what the user sees. */
  mirror = true;

  update(hands: HandFrame[], now: number): GestureUpdate {
    const events: GestureEvent[] = [];
    if (hands.length === 0) {
      this.candidate = null;
      this.trail = [];
      return { events, pinch: null, hand: null, pose: null };
    }
    const lm = hands[0].landmarks;
    const center = { x: (lm[0].x + lm[9].x) / 2, y: (lm[0].y + lm[9].y) / 2 };
    const { pose, pinch } = classify(lm);

    // index-finger swipe: the fingertip moving fast sideways while the index finger is out
    let swiped = false;
    if (pose === 'point' || pose === 'pinch' || pose === 'victory' || pose === 'palm') {
      const tip = lm[8];
      this.trail.push({ t: now, x: tip.x, y: tip.y });
      this.trail = this.trail.filter((p) => now - p.t < 320);
      const first = this.trail[0];
      const dx = tip.x - first.x;
      const dy = tip.y - first.y;
      if (Math.abs(dx) > 0.16 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        const screenDx = this.mirror ? -dx : dx;
        const g: Gesture = screenDx < 0 ? 'swipeL' : 'swipeR';
        if (this.cool(g, now)) {
          events.push({ gesture: g, at: { x: tip.x, y: tip.y } });
          this.lastFired[g] = now;
          this.lastFired.palm = now;
          this.lastFired.victory = now;
          swiped = true;
        }
        this.trail = [];
        this.candidate = null;
      }
    } else {
      this.trail = [];
    }

    if (!swiped && pose !== this.candidate) {
      this.candidate = pose;
      this.since = now;
      this.fired = false;
    }
    const moving = this.trail.length > 1 && Math.abs(this.trail[this.trail.length - 1].x - this.trail[0].x) > 0.05;
    if (!swiped && pose && pose !== 'pinch' && pose !== 'point' && !this.fired && !moving && now - this.since >= (HOLD_MS[pose] ?? 250)) {
      this.fired = true;
      const g = pose as Gesture;
      if (this.cool(g, now)) {
        const at = g === 'heart' ? { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 }
          : g === 'victory' ? { x: (lm[8].x + lm[12].x) / 2, y: (lm[8].y + lm[12].y) / 2 }
          : center;
        events.push({ gesture: g, at });
        this.lastFired[g] = now;
      }
    }

    return { events, pinch: pose === 'pinch' && !moving ? pinch : null, hand: center, pose };
  }

  private cool(g: Gesture, now: number) {
    return now - (this.lastFired[g] ?? -1e9) > COOLDOWN_MS[g];
  }
}
