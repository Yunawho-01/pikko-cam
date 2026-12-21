import { FilesetResolver, GestureRecognizer, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface HandFrame {
  landmarks: NormalizedLandmark[];
  /** MediaPipe's built-in gesture label, e.g. "Victory", "Open_Palm", "None". */
  label: string;
  score: number;
}

/** Runs MediaPipe's gesture recognizer on-device. Nothing leaves the phone. */
export class HandTracker {
  private recognizer: GestureRecognizer | null = null;
  private lastVideoTime = -1;

  async init() {
    const base = import.meta.env.BASE_URL;
    const fileset = await FilesetResolver.forVisionTasks(`${base}wasm`);
    const options = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${base}models/gesture_recognizer.task`, delegate },
      runningMode: 'VIDEO' as const,
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.recognizer = await GestureRecognizer.createFromOptions(fileset, options('GPU'));
    } catch {
      this.recognizer = await GestureRecognizer.createFromOptions(fileset, options('CPU'));
    }
  }

  get ready() { return this.recognizer !== null; }

  /** Returns hands for a new video frame, or null if the frame hasn't changed. */
  detect(video: HTMLVideoElement, now: number): HandFrame[] | null {
    if (!this.recognizer || video.readyState < 2 || video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;
    const r = this.recognizer.recognizeForVideo(video, now);
    return r.landmarks.map((lm, i) => ({
      landmarks: lm,
      label: r.gestures[i]?.[0]?.categoryName ?? 'None',
      score: r.gestures[i]?.[0]?.score ?? 0,
    }));
  }
}

export interface BodyPoints {
  head: { x: number; y: number } | null;
  feet: { x: number; y: number } | null;
  /** shoulder width, in camera-normalized x units */
  shoulder: number;
}

/** Finds the head and feet for the game-character frame. Loaded only when that frame is used. */
export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private loading: Promise<void> | null = null;
  private lastVideoTime = -1;

  load() {
    this.loading ??= (async () => {
      const base = import.meta.env.BASE_URL;
      const fileset = await FilesetResolver.forVisionTasks(`${base}wasm`);
      const options = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: `${base}models/pose_landmarker_lite.task`, delegate },
        runningMode: 'VIDEO' as const,
        numPoses: 1,
      });
      try {
        this.landmarker = await PoseLandmarker.createFromOptions(fileset, options('GPU'));
      } catch {
        this.landmarker = await PoseLandmarker.createFromOptions(fileset, options('CPU'));
      }
    })();
    return this.loading;
  }

  detect(video: HTMLVideoElement, now: number): BodyPoints | null | undefined {
    if (!this.landmarker || video.readyState < 2 || video.currentTime === this.lastVideoTime) return undefined;
    this.lastVideoTime = video.currentTime;
    const lm = this.landmarker.detectForVideo(video, now).landmarks[0];
    if (!lm) return null;
    const vis = (i: number) => (lm[i].visibility ?? 1) > 0.5;
    const shoulderY = (lm[11].y + lm[12].y) / 2;
    const shoulder = Math.abs(lm[11].x - lm[12].x);
    const nose = lm[0];
    const head = vis(0) ? { x: nose.x, y: nose.y - Math.max(0.06, (shoulderY - nose.y) * 1.1) } : null;
    const feet = vis(27) && vis(28) && lm[27].y < 1 && lm[28].y < 1
      ? { x: (lm[27].x + lm[28].x) / 2, y: Math.max(lm[29]?.y ?? 0, lm[30]?.y ?? 0, (lm[27].y + lm[28].y) / 2) + 0.01 }
      : null;
    return { head, feet, shoulder };
  }
}
