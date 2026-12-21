import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { HandFrame } from './hands';

export type Gesture = 'victory' | 'heart' | 'palm' | 'thumb' | 'fist' | 'loveyou' | 'swipeL' | 'swipeR';

export interface GestureEvent {
  gesture: Gesture;
  /** Position in raw camera coordinates (0..1) where the effect should appear. */
  at: { x: number; y: number };
}

export interface GestureUpdate {
  events: GestureEvent[];
  /** 0..1 while the "pinch" pose (thumb + index out) is held, otherwise null. */
  pinch: number | null;
  /** Raw camera position of the main hand, for Pikko to look at. */
  hand: { x: number; y: number } | null;
}

const HOLD_MS: Record<string, number> = { victory: 220, heart: 300, thumb: 350, fist: 350, palm: 650, loveyou: 300 };
const COOLDOWN_MS: Record<Gesture, number> = { victory: 1100, heart: 1600, thumb: 4000, fist: 1200, palm: 2000, loveyou: 2500, swipeL: 900, swipeR: 900 };

const d = (a: NormalizedLandmark, b: NormalizedLandmark) => Math.hypot(a.x - b.x, a.y - b.y);

function extended(lm: NormalizedLandmark[], tip: number, pip: number) {
  return d(lm[tip], lm[0]) > d(lm[pip], lm[0]) * 1.12;
}

/** Custom poses MediaPipe doesn't know, computed from the 21 landmarks. */
function customPose(lm: NormalizedLandmark[]): { pose: 'heart' | 'pinch' | null; pinch: number } {
  const palm = d(lm[0], lm[9]) || 1e-3;
  const index = extended(lm, 8, 6);
  const others = extended(lm, 12, 10) || extended(lm, 16, 14) || extended(lm, 20, 18);
  if (others) return { pose: null, pinch: 0 };
  const gap = d(lm[4], lm[8]) / palm;
  // Korean finger heart: thumb and index tips crossed / touching, other fingers curled.
  if (gap < 0.32 && d(lm[8], lm[5]) / palm > 0.45) return { pose: 'heart', pinch: 0 };
  const thumbOut = d(lm[4], lm[17]) > d(lm[3], lm[17]) * 1.05;
  if (index && thumbOut && gap > 0.45) {
    return { pose: 'pinch', pinch: Math.min(1, Math.max(0, (gap - 0.5) / 0.9)) };
  }
  return { pose: null, pinch: 0 };
}

function classify(h: HandFrame): { pose: string | null; pinch: number } {
  const c = customPose(h.landmarks);
  if (c.pose) return c;
  switch (h.label) {
    case 'Victory': return { pose: 'victory', pinch: 0 };
    case 'Thumb_Up': return { pose: 'thumb', pinch: 0 };
    case 'Closed_Fist': return { pose: 'fist', pinch: 0 };
    case 'Open_Palm': return { pose: 'palm', pinch: 0 };
    case 'ILoveYou': return { pose: 'loveyou', pinch: 0 };
    default: return { pose: null, pinch: 0 };
  }
}

/** Turns noisy per-frame hand poses into stable, debounced gesture events. */
export class GestureEngine {
  private candidate: string | null = null;
  private since = 0;
  private fired = false;
  private lastFired: Partial<Record<Gesture, number>> = {};
  private trail: { t: number; x: number }[] = [];
  /** True when the preview is mirrored (front camera), so swipes match what the user sees. */
  mirror = true;

  update(hands: HandFrame[], now: number): GestureUpdate {
    const events: GestureEvent[] = [];
    if (hands.length === 0) {
      this.candidate = null;
      this.trail = [];
      return { events, pinch: null, hand: null };
    }
    const h = hands[0];
    const lm = h.landmarks;
    const center = { x: lm[9].x, y: lm[9].y };
    const { pose, pinch } = classify(h);

    // swipe: an open hand moving fast sideways
    const open = h.label === 'Open_Palm' || (extended(lm, 8, 6) && extended(lm, 12, 10) && extended(lm, 16, 14));
    if (open) {
      this.trail.push({ t: now, x: center.x });
      this.trail = this.trail.filter((p) => now - p.t < 380);
      const dx = center.x - this.trail[0].x;
      if (Math.abs(dx) > 0.22) {
        const screenDx = this.mirror ? -dx : dx;
        const g: Gesture = screenDx < 0 ? 'swipeL' : 'swipeR';
        if (this.cool(g, now)) {
          events.push({ gesture: g, at: center });
          this.lastFired[g] = now;
          this.lastFired.palm = now; // don't also trigger "palm hold"
        }
        this.trail = [];
        this.candidate = null;
      }
    } else {
      this.trail = [];
    }

    if (pose !== this.candidate) {
      this.candidate = pose;
      this.since = now;
      this.fired = false;
    }
    if (pose && pose !== 'pinch' && !this.fired && now - this.since >= (HOLD_MS[pose] ?? 300)) {
      this.fired = true;
      const g = pose as Gesture;
      const stillEnough = g !== 'palm' || this.trail.length < 2 || Math.abs(this.trail[this.trail.length - 1].x - this.trail[0].x) < 0.06;
      if (stillEnough && this.cool(g, now)) {
        const at = g === 'heart' ? { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 }
          : g === 'victory' ? { x: (lm[8].x + lm[12].x) / 2, y: (lm[8].y + lm[12].y) / 2 }
          : center;
        events.push({ gesture: g, at });
        this.lastFired[g] = now;
      }
    }

    return { events, pinch: pose === 'pinch' ? pinch : null, hand: center };
  }

  private cool(g: Gesture, now: number) {
    return now - (this.lastFired[g] ?? -1e9) > COOLDOWN_MS[g];
  }
}
