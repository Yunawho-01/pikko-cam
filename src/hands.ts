import { FilesetResolver, GestureRecognizer, type NormalizedLandmark } from '@mediapipe/tasks-vision';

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
