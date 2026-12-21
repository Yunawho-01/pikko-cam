import { FilesetResolver, HandLandmarker, PoseLandmarker, ImageSegmenter, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface HandFrame {
  landmarks: NormalizedLandmark[];
}

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
const fileset = () => (filesetPromise ??= FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}wasm`));

async function withFallback<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await make('GPU');
  } catch {
    return make('CPU');
  }
}

/** On-device hand landmarks (21 points). Gestures are worked out from the points in gestures.ts. */
export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private lastVideoTime = -1;

  async init() {
    const fs = await fileset();
    this.landmarker = await withFallback((delegate) =>
      HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/hand_landmarker.task`, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.35,
        minHandPresenceConfidence: 0.35,
        minTrackingConfidence: 0.3,
      }),
    );
  }

  get ready() { return this.landmarker !== null; }

  /** Returns hands for a new video frame, or null if the frame hasn't changed. */
  detect(video: HTMLVideoElement, now: number): HandFrame[] | null {
    if (!this.landmarker || video.readyState < 2 || video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;
    const r = this.landmarker.detectForVideo(video, now);
    return r.landmarks.map((landmarks) => ({ landmarks }));
  }
}

export interface PersonFrame {
  /** 33 body landmarks in camera-normalized coordinates. */
  landmarks: NormalizedLandmark[];
  /** Person mask, 0..255, at maskW x maskH (camera orientation, top row first). */
  mask: Uint8Array | null;
  maskW: number;
  maskH: number;
}

/** Finds the person (face, ears, body, outline) for frame filters. Loaded only when a frame is used. */
export class PersonTracker {
  private landmarker: PoseLandmarker | null = null;
  private loading: Promise<void> | null = null;
  private lastVideoTime = -1;
  private buf: Uint8Array | null = null;

  load() {
    this.loading ??= (async () => {
      const fs = await fileset();
      this.landmarker = await withFallback((delegate) =>
        PoseLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/pose_landmarker_lite.task`, delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
          outputSegmentationMasks: false,
          minPoseDetectionConfidence: 0.4,
          minTrackingConfidence: 0.4,
        }),
      );
    })();
    return this.loading;
  }

  /** undefined = nothing new this frame, null = no person. */
  detect(video: HTMLVideoElement, now: number): PersonFrame | null | undefined {
    if (!this.landmarker || video.readyState < 2 || video.currentTime === this.lastVideoTime) return undefined;
    this.lastVideoTime = video.currentTime;
    const r = this.landmarker.detectForVideo(video, now);
    const lm = r.landmarks[0];
    const m = r.segmentationMasks?.[0];
    let out: PersonFrame | null = null;
    if (lm) {
      out = { landmarks: lm, mask: null, maskW: 0, maskH: 0 };
      if (m) {
        // downsample 2x into a byte mask for the shader
        const src = m.getAsFloat32Array();
        const w = m.width >> 1;
        const h = m.height >> 1;
        if (!this.buf || this.buf.length !== w * h) this.buf = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
          const row = y * 2 * m.width;
          for (let x = 0; x < w; x++) this.buf[y * w + x] = src[row + x * 2] * 255;
        }
        out.mask = this.buf;
        out.maskW = w;
        out.maskH = h;
      }
    }
    m?.close();
    return out;
  }
}

/** 478-point face mesh, for props that sit exactly on the eyes, lips, cheeks and ears. */
export class FaceTracker {
  private landmarker: import('@mediapipe/tasks-vision').FaceLandmarker | null = null;
  private loading: Promise<void> | null = null;
  private lastVideoTime = -1;

  load() {
    this.loading ??= (async () => {
      const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const fs = await fileset();
      this.landmarker = await withFallback((delegate) =>
        FaceLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/face_landmarker.task`, delegate },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.4,
          minTrackingConfidence: 0.4,
        }),
      );
    })();
    return this.loading;
  }

  /** undefined = nothing new this frame, null = no face. */
  detect(video: HTMLVideoElement, now: number): NormalizedLandmark[] | null | undefined {
    if (!this.landmarker || video.readyState < 2 || video.currentTime === this.lastVideoTime) return undefined;
    this.lastVideoTime = video.currentTime;
    return this.landmarker.detectForVideo(video, now).faceLandmarks[0] ?? null;
  }
}

/**
 * Person cut-out mask from the dedicated selfie segmentation model (sharper than the body model's mask),
 * smoothed over time so the edge doesn't shimmer.
 */
export class SegTracker {
  private seg: ImageSegmenter | null = null;
  private loading: Promise<void> | null = null;
  private lastVideoTime = -1;
  private buf: Uint8Array | null = null;
  private prev: Float32Array | null = null;
  w = 0;
  h = 0;

  load() {
    this.loading ??= (async () => {
      const fs = await fileset();
      this.seg = await withFallback((delegate) =>
        ImageSegmenter.createFromOptions(fs, {
          baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/selfie_segmenter.tflite`, delegate },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        }),
      );
    })();
    return this.loading;
  }

  /** undefined = nothing new; otherwise a byte mask (w x h, camera orientation). */
  detect(video: HTMLVideoElement, now: number): Uint8Array | undefined {
    if (!this.seg || video.readyState < 2 || video.currentTime === this.lastVideoTime) return undefined;
    this.lastVideoTime = video.currentTime;
    const r = this.seg.segmentForVideo(video, now);
    const masks = r.confidenceMasks ?? [];
    const m = masks[masks.length - 1];
    if (!m) { r.close?.(); return undefined; }
    const src = m.getAsFloat32Array();
    const n = src.length;
    if (!this.buf || this.buf.length !== n) { this.buf = new Uint8Array(n); this.prev = new Float32Array(n); this.prev.set(src); }
    this.w = m.width;
    this.h = m.height;
    const prev = this.prev!;
    for (let i = 0; i < n; i++) {
      // follow big changes fast, damp small flicker
      const d = src[i] - prev[i];
      const ad = Math.abs(d);
      const k = ad > 0.6 ? 0.8 : ad > 0.3 ? 0.45 : 0.22;
      const v = prev[i] + d * k;
      prev[i] = v;
      this.buf[i] = v * 255;
    }
    r.close?.();
    return this.buf;
  }
}
