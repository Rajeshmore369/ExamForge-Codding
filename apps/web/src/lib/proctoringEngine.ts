import type { FaceDetector } from '@mediapipe/tasks-vision';
import type { ProctoringEventType } from '@platform/shared';
import { SpeechDetector } from './speechDetector';

const FACE_CHECK_MS = 500;
const AUDIO_CHECK_MS = 100;
// How long a signal must last before it is reported, and how often it is reported again while it lasts.
const NO_FACE_AFTER_MS = 3000;
const DEVICE_OFF_AFTER_MS = 3000;
const MANY_FACES_AFTER_MS = 1000;
const REPEAT_MS = 30_000;
// The browser may ask for permission again while the devices are being opened.
const OPENING_LIMIT_MS = 20_000;
const BLACK_PICTURE = 12; // Mean brightness from 0 to 255

export interface ProctoringTelemetry {
  cameraOn: boolean;
  microphoneOn: boolean;
  /** LOADING until the face detector is ready, OFF if this browser cannot run it. */
  faceCheck: 'LOADING' | 'ON' | 'OFF';
  faceCount: number;
  cameraCovered: boolean;
  audioLevel: number; // 0 to 100
  speech: boolean;
}

export interface ProctoringSignal {
  type: ProctoringEventType;
  detail?: { action?: 'CAMERA' | 'MICROPHONE' | 'COVERED'; count?: number };
}

const globalActiveTracks = new Set<MediaStreamTrack>();

/** Stops every camera and microphone track the app has opened. */
export function stopAllProctoringStreams() {
  globalActiveTracks.forEach((track) => track.stop());
  globalActiveTracks.clear();
}

/** Opens the camera and the microphone. Fails if either is missing or not allowed. */
export async function openCameraAndMicrophone(): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
    audio: true,
  });
  stream.getTracks().forEach((track) => globalActiveTracks.add(track));
  return stream;
}

/** Reads the live sound level and whether it resembles speech. */
export class AudioMonitor {
  private context = new AudioContext();
  private analyser = this.context.createAnalyser();
  private samples: Float32Array<ArrayBuffer>;
  private detector = new SpeechDetector();

  constructor(stream: MediaStream) {
    this.analyser.fftSize = 4096;
    this.samples = new Float32Array(this.analyser.fftSize);
    this.context.createMediaStreamSource(stream).connect(this.analyser);
    void this.context.resume();
  }

  read() {
    // A phone call pauses sound on an iPhone until it is resumed.
    if (this.context.state !== 'running' && this.context.state !== 'closed') void this.context.resume().catch(() => {});
    this.analyser.getFloatTimeDomainData(this.samples);
    return this.detector.push(this.samples, this.context.sampleRate, Date.now());
  }

  close() {
    if (this.context.state !== 'closed') void this.context.close();
  }
}

// The package version is fixed on purpose: 1.5.0 sends usage data from the candidate's browser to Google.
async function loadFaceDetector(): Promise<FaceDetector> {
  const { FaceDetector } = await import('@mediapipe/tasks-vision');
  return FaceDetector.createFromOptions(
    {
      wasmLoaderPath: '/mediapipe/vision_wasm_internal.js',
      wasmBinaryPath: '/mediapipe/vision_wasm_internal.wasm',
    },
    {
      baseOptions: { modelAssetPath: '/mediapipe/face_detector.tflite', delegate: 'CPU' },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.5,
    },
  );
}

const isLive = (track?: MediaStreamTrack) => track?.readyState === 'live' && !track.muted;

/**
 * Watches the camera and the microphone during the exam. Pictures and sound are checked on this device.
 * What counts as a violation is decided by the API, not here.
 */
export class ClientProctoringEngine {
  private stream: MediaStream | null = null;
  private audio: AudioMonitor | null = null;
  private detector: FaceDetector | null = null;
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private timers: ReturnType<typeof setInterval>[] = [];
  private destroyed = false;
  private opening = false;
  private since: Record<string, number> = {};
  private reported: Record<string, number> = {};
  private telemetry: ProctoringTelemetry = {
    cameraOn: false,
    microphoneOn: false,
    faceCheck: 'LOADING',
    faceCount: 0,
    cameraCovered: false,
    audioLevel: 0,
    speech: false,
  };

  constructor(
    private video: HTMLVideoElement,
    private onSignal: (signal: ProctoringSignal) => void,
    private onTelemetry: (telemetry: ProctoringTelemetry) => void,
  ) {
    this.canvas.width = 32;
    this.canvas.height = 24;
  }

  async start() {
    loadFaceDetector().then(
      (detector) => {
        if (this.destroyed) return detector.close();
        this.detector = detector;
        this.update({ faceCheck: 'ON' });
      },
      (err) => {
        console.error('Face detection is not available:', err);
        this.update({ faceCheck: 'OFF' });
      },
    );
    await this.connect();
    if (this.destroyed) return;
    this.timers = [
      setInterval(() => this.checkDevices(), AUDIO_CHECK_MS),
      setInterval(() => this.checkFaces(), FACE_CHECK_MS),
    ];
  }

  /** Opens the camera and the microphone, also after they were lost. Returns whether it worked. */
  async connect(): Promise<boolean> {
    this.release();
    this.opening = true;
    try {
      const stream = await openCameraAndMicrophone();
      if (this.destroyed) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play().catch(() => {});
      this.audio = new AudioMonitor(stream);
      this.since = {};
      this.reported = {};
      return true;
    } catch (err) {
      console.warn('Camera or microphone could not be opened:', err);
      return false;
    } finally {
      this.opening = false;
    }
  }

  devicesLive() {
    return isLive(this.stream?.getVideoTracks()[0]) && isLive(this.stream?.getAudioTracks()[0]);
  }

  private update(change: Partial<ProctoringTelemetry>) {
    if (this.destroyed) return;
    this.telemetry = { ...this.telemetry, ...change };
    this.onTelemetry(this.telemetry);
  }

  private checkDevices() {
    const cameraOn = isLive(this.stream?.getVideoTracks()[0]);
    const microphoneOn = isLive(this.stream?.getAudioTracks()[0]);
    // Phones turn the camera off while the page is hidden. Leaving the page is reported already, so the time to get
    // the camera back starts when the candidate returns.
    if (document.hidden) delete this.since.CAMERA_DISABLED;
    // One report each time a device goes off. The time it stays off is counted by the heartbeat.
    else {
      this.track('CAMERA_DISABLED', !cameraOn || !microphoneOn, this.opening ? OPENING_LIMIT_MS : DEVICE_OFF_AFTER_MS, Infinity, {
        action: cameraOn ? 'MICROPHONE' : 'CAMERA',
      });
    }
    const { level, speech } = (microphoneOn && this.audio?.read()) || { level: 0, speech: false };
    this.track('VOICE_DETECTED', speech, 0, REPEAT_MS);
    this.update({ cameraOn, microphoneOn, audioLevel: level, speech });
  }

  private checkFaces() {
    if (!this.telemetry.cameraOn || !this.video.videoWidth) return;
    const cameraCovered = this.isPictureBlack();
    let faceCount = 0;
    if (this.detector) {
      // A box needs a minimum size, so that a poster or a photo far behind the candidate is not a second person.
      const minWidth = this.video.videoWidth * 0.05;
      faceCount = this.detector
        .detectForVideo(this.video, performance.now())
        .detections.filter((d) => (d.boundingBox?.width ?? 0) >= minWidth).length;
      this.track('MULTIPLE_FACES', faceCount > 1, MANY_FACES_AFTER_MS, REPEAT_MS, { count: faceCount });
    }
    if (this.detector || cameraCovered) {
      this.track('NO_FACE', faceCount === 0, NO_FACE_AFTER_MS, REPEAT_MS, cameraCovered ? { action: 'COVERED' } : undefined);
    }
    this.update({ faceCount, cameraCovered });
  }

  /** Reports a condition once it has lasted long enough, then again at each interval while it continues. */
  private track(
    type: ProctoringEventType,
    active: boolean,
    afterMs: number,
    repeatMs: number,
    detail?: ProctoringSignal['detail'],
  ) {
    if (!active) {
      delete this.since[type];
      // A device that comes back and fails again is a new event. Face and voice signals keep their interval.
      if (repeatMs === Infinity) delete this.reported[type];
      return;
    }
    const now = Date.now();
    this.since[type] ??= now;
    if (now - this.since[type] < afterMs) return;
    if (this.reported[type] !== undefined && now - this.reported[type] < repeatMs) return;
    this.reported[type] = now;
    this.onSignal({ type, detail });
  }

  private isPictureBlack(): boolean {
    this.ctx.drawImage(this.video, 0, 0, 32, 24);
    const { data } = this.ctx.getImageData(0, 0, 32, 24);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum / ((data.length / 4) * 3) < BLACK_PICTURE;
  }

  /** The current camera picture with the time on it, or nothing if the camera is off. */
  captureSnapshot(): string | undefined {
    if (!this.telemetry.cameraOn || !this.video.videoWidth) return undefined;
    // A phone held upright gives an upright picture.
    this.canvas.width = this.video.videoWidth >= this.video.videoHeight ? 320 : 240;
    this.canvas.height = Math.round((this.canvas.width * this.video.videoHeight) / this.video.videoWidth);
    const { width, height } = this.canvas;
    this.ctx.drawImage(this.video, 0, 0, width, height);
    this.ctx.fillStyle = 'rgba(10, 13, 20, 0.85)';
    this.ctx.fillRect(0, height - 20, width, 20);
    this.ctx.fillStyle = '#f1f5f9';
    this.ctx.font = '10px monospace';
    this.ctx.fillText(new Date().toISOString(), 8, height - 6);
    return this.canvas.toDataURL('image/jpeg', 0.8);
  }

  private release() {
    this.stream?.getTracks().forEach((track) => {
      track.stop();
      globalActiveTracks.delete(track);
    });
    this.stream = null;
    this.audio?.close();
    this.audio = null;
  }

  destroy() {
    this.destroyed = true;
    this.timers.forEach(clearInterval);
    this.release();
    this.video.srcObject = null;
    this.detector?.close();
    this.detector = null;
  }
}
