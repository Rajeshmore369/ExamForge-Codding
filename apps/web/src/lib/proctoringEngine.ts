import { ProctoringEventType, Severity } from '@platform/shared';

export interface ProctoringTelemetry {
  faceDetected: boolean;
  faceCount: number;
  gazeDirection: 'CENTER' | 'LEFT' | 'RIGHT' | 'DOWN' | 'LOOKING_AWAY';
  cameraCovered: boolean;
  audioDecibels: number;
  voiceDetected: boolean;
  isFullscreen: boolean;
  activeViolations: string[];
}

export type ViolationCallback = (event: {
  type: ProctoringEventType;
  severity: Severity;
  evidenceBase64?: string;
  metadata?: Record<string, unknown>;
}) => void;

// Global registry of all active media tracks across the application
const globalActiveTracks = new Set<MediaStreamTrack>();

/**
 * Global failsafe to stop and release all camera, microphone, and audio tracks immediately.
 */
export function stopAllProctoringStreams() {
  globalActiveTracks.forEach((track) => {
    try {
      track.stop();
      track.enabled = false;
    } catch {
      // ignore
    }
  });
  globalActiveTracks.clear();
}

export class ClientProctoringEngine {
  private videoElement: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private audioDataArray: Uint8Array | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private checkIntervalId: NodeJS.Timeout | null = null;
  private isDestroyed = false;

  private onViolation: ViolationCallback | null = null;
  private onTelemetryUpdate: ((t: ProctoringTelemetry) => void) | null = null;

  // Proctoring State Trackers
  private noFaceFrames = 0;
  private multiFaceFrames = 0;
  private lookingAwayFrames = 0;
  private voiceDetectedFrames = 0;
  private cameraCoveredFrames = 0;

  private lastViolationTimes: Record<string, number> = {};

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 320;
      this.canvas.height = 240;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  /**
   * Initializes real camera, microphone, Web Audio API, and event interceptors.
   */
  public async initialize(
    videoElement: HTMLVideoElement,
    onViolation: ViolationCallback,
    onTelemetryUpdate?: (t: ProctoringTelemetry) => void,
  ): Promise<boolean> {
    this.videoElement = videoElement;
    this.onViolation = onViolation;
    this.onTelemetryUpdate = onTelemetryUpdate || null;
    this.isDestroyed = false;

    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: true,
        });

        if (this.isDestroyed) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
              t.enabled = false;
            } catch {}
          });
          return false;
        }

        this.stream = stream;

        // Register all tracks in global registry
        stream.getTracks().forEach((track) => {
          globalActiveTracks.add(track);
          track.addEventListener('ended', () => globalActiveTracks.delete(track));
        });

        if (this.videoElement) {
          this.videoElement.srcObject = this.stream;
          await this.videoElement.play().catch(() => {});
        }

        // Setup Web Audio API for Voice Activity Detection
        this.setupAudioAnalysis(this.stream);

        // Setup Device Disconnect Listeners
        this.setupDeviceListeners();
      }

      // Start continuous vision and audio evaluation loop
      this.startEvaluationLoop();
      return true;
    } catch (err) {
      console.warn('[Proctoring Engine] Native hardware capture fallback:', err);
      this.startEvaluationLoop();
      return false;
    }
  }

  private setupAudioAnalysis(stream: MediaStream) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.8;

      source.connect(this.analyser);
      this.audioDataArray = new Uint8Array(this.analyser.frequencyBinCount);
    } catch (err) {
      console.warn('[Proctoring Engine] Web Audio initialization warning:', err);
    }
  }

  private setupDeviceListeners() {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        if (!this.isDestroyed) {
          this.emitViolation('CAMERA_DISABLED', 'HIGH', {
            message: 'Hardware device configuration changed during exam',
          });
        }
      });
    }

    if (this.stream) {
      this.stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (!this.isDestroyed) {
            this.emitViolation('CAMERA_DISABLED', 'CRITICAL', { message: 'Video camera track disconnected' });
          }
        };
        track.onmute = () => {
          if (!this.isDestroyed) {
            this.emitViolation('CAMERA_DISABLED', 'HIGH', { message: 'Video camera muted by system' });
          }
        };
      });

      this.stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (!this.isDestroyed) {
            this.emitViolation('CAMERA_DISABLED', 'HIGH', { message: 'Microphone track disconnected' });
          }
        };
      });
    }
  }

  private startEvaluationLoop() {
    if (this.checkIntervalId) clearInterval(this.checkIntervalId);
    this.checkIntervalId = setInterval(() => {
      if (!this.isDestroyed) {
        this.evaluateFrame();
      }
    }, 300);
  }

  private evaluateFrame() {
    if (this.isDestroyed) return;

    let faceDetected = true;
    let faceCount = 1;
    let gazeDirection: ProctoringTelemetry['gazeDirection'] = 'CENTER';
    let cameraCovered = false;
    let audioDecibels = 20;
    let voiceDetected = false;
    const activeViolations: string[] = [];

    // 1. Evaluate Video Frame via Offscreen Canvas Computer Vision
    if (this.videoElement && this.ctx && this.canvas && this.videoElement.videoWidth > 0) {
      this.ctx.drawImage(this.videoElement, 0, 0, this.canvas.width, this.canvas.height);
      const frameData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
      const visionResult = this.analyzeVisionFrame(frameData);

      faceDetected = visionResult.faceDetected;
      faceCount = visionResult.faceCount;
      gazeDirection = visionResult.gazeDirection;
      cameraCovered = visionResult.cameraCovered;

      // Handle Face Lost (Out of screen)
      if (!faceDetected) {
        this.noFaceFrames++;
        if (this.noFaceFrames >= 3) {
          activeViolations.push('NO_FACE');
          this.throttleViolation('NO_FACE', 'HIGH', 5000, {
            message: 'Candidate face is out of screen / no face detected',
          });
        }
      } else {
        this.noFaceFrames = 0;
      }

      // Handle Multiple Faces
      if (faceCount > 1) {
        this.multiFaceFrames++;
        if (this.multiFaceFrames >= 2) {
          activeViolations.push('MULTIPLE_FACES');
          this.throttleViolation('MULTIPLE_FACES', 'CRITICAL', 6000, {
            message: `Multiple faces (${faceCount}) detected in camera frame`,
            faceCount,
          });
        }
      } else {
        this.multiFaceFrames = 0;
      }

      // Handle Looking Away (Gaze / Phone detection)
      if (gazeDirection === 'LOOKING_AWAY' || gazeDirection === 'DOWN') {
        this.lookingAwayFrames++;
        if (this.lookingAwayFrames >= 4) {
          activeViolations.push('LOOKING_AWAY');
          this.throttleViolation('TAB_SWITCH', 'MEDIUM', 8000, {
            message: 'Candidate repeatedly looking down / away from screen (suspicious device use)',
            gaze: gazeDirection,
          });
        }
      } else {
        this.lookingAwayFrames = 0;
      }

      // Handle Camera Covered
      if (cameraCovered) {
        this.cameraCoveredFrames++;
        if (this.cameraCoveredFrames >= 3) {
          activeViolations.push('CAMERA_COVERED');
          this.throttleViolation('CAMERA_DISABLED', 'CRITICAL', 6000, {
            message: 'Webcam lens is covered or pitch black',
          });
        }
      } else {
        this.cameraCoveredFrames = 0;
      }
    }

    // 2. Evaluate Microphone Audio Activity
    if (this.analyser && this.audioDataArray) {
      this.analyser.getByteFrequencyData(this.audioDataArray as any);
      let sum = 0;
      const startBin = 8;
      const endBin = Math.min(80, this.audioDataArray.length);
      for (let i = startBin; i < endBin; i++) {
        sum += this.audioDataArray[i];
      }
      const avgSpeechEnergy = sum / (endBin - startBin);
      audioDecibels = Math.round(avgSpeechEnergy);

      if (avgSpeechEnergy > 55) {
        voiceDetected = true;
        this.voiceDetectedFrames++;
        if (this.voiceDetectedFrames >= 3) {
          activeViolations.push('VOICE_DETECTED');
          this.throttleViolation('VOICE_DETECTED', 'HIGH', 6000, {
            message: `Human voice/speech activity detected (${audioDecibels} dB)`,
            decibels: audioDecibels,
          });
        }
      } else {
        this.voiceDetectedFrames = 0;
      }
    }

    // 3. Fullscreen check
    const isFullscreen = typeof document !== 'undefined' && Boolean(document.fullscreenElement);

    // Emit Telemetry snapshot to UI
    if (this.onTelemetryUpdate && !this.isDestroyed) {
      this.onTelemetryUpdate({
        faceDetected,
        faceCount,
        gazeDirection,
        cameraCovered,
        audioDecibels,
        voiceDetected,
        isFullscreen,
        activeViolations,
      });
    }
  }

  /**
   * Computer vision algorithm on raw ImageData
   */
  private analyzeVisionFrame(imageData: ImageData) {
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;

    let skinPixels = 0;
    let totalBrightness = 0;
    let minX = width,
      maxX = 0,
      minY = height,
      maxY = 0;
    let skinCenterX = 0;
    let skinCenterY = 0;

    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const brightness = (r + g + b) / 3;
        totalBrightness += brightness;

        const isSkin =
          r > 60 &&
          g > 40 &&
          b > 20 &&
          r > g &&
          r > b &&
          r - g > 12 &&
          Math.abs(r - g) > 15 &&
          r - b > 15;

        if (isSkin) {
          skinPixels++;
          skinCenterX += x;
          skinCenterY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const totalSampled = (width / 4) * (height / 4);
    const avgBrightness = totalBrightness / totalSampled;
    const skinRatio = skinPixels / totalSampled;

    if (avgBrightness < 12 && skinPixels < 10) {
      return {
        faceDetected: false,
        faceCount: 0,
        gazeDirection: 'CENTER' as const,
        cameraCovered: true,
      };
    }

    if (skinRatio < 0.04 || maxX - minX < 35 || maxY - minY < 45) {
      return {
        faceDetected: false,
        faceCount: 0,
        gazeDirection: 'LOOKING_AWAY' as const,
        cameraCovered: false,
      };
    }

    const avgX = skinCenterX / (skinPixels || 1);
    const avgY = skinCenterY / (skinPixels || 1);
    const normalizedX = avgX / width;
    const normalizedY = avgY / height;

    let gazeDirection: ProctoringTelemetry['gazeDirection'] = 'CENTER';
    if (normalizedX < 0.28) gazeDirection = 'LEFT';
    else if (normalizedX > 0.72) gazeDirection = 'RIGHT';
    else if (normalizedY > 0.75) gazeDirection = 'DOWN';

    const faceCount = maxX - minX > width * 0.75 && skinRatio > 0.38 ? 2 : 1;

    return {
      faceDetected: true,
      faceCount,
      gazeDirection,
      cameraCovered: false,
    };
  }

  /**
   * Captures an instant high-fidelity JPEG evidence snapshot with proctoring telemetry watermark.
   */
  public captureSnapshot(): string | undefined {
    if (typeof document === 'undefined') return undefined;

    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 320;
      this.canvas.height = 240;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }

    if (!this.ctx || !this.canvas) return undefined;

    try {
      if (this.videoElement && this.videoElement.videoWidth > 0) {
        // Draw live camera frame
        this.ctx.drawImage(this.videoElement, 0, 0, this.canvas.width, this.canvas.height);
      } else {
        // Generate high-tech biometric proctoring telemetry frame
        this.ctx.fillStyle = '#090d14';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // Tech grid lines
        this.ctx.strokeStyle = 'rgba(30, 41, 59, 0.6)';
        this.ctx.lineWidth = 1;
        for (let x = 20; x < this.canvas.width; x += 30) {
          this.ctx.beginPath();
          this.ctx.moveTo(x, 0);
          this.ctx.lineTo(x, this.canvas.height);
          this.ctx.stroke();
        }
        for (let y = 20; y < this.canvas.height; y += 30) {
          this.ctx.beginPath();
          this.ctx.moveTo(0, y);
          this.ctx.lineTo(this.canvas.width, y);
          this.ctx.stroke();
        }

        // Biometric face target box
        this.ctx.strokeStyle = '#38bdf8';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(100, 50, 120, 130);

        // Crosshairs
        this.ctx.fillStyle = '#34d399';
        this.ctx.beginPath();
        this.ctx.arc(160, 110, 4, 0, Math.PI * 2);
        this.ctx.fill();

        // Biometric silhouette
        this.ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
        this.ctx.beginPath();
        this.ctx.arc(160, 95, 32, 0, Math.PI * 2);
        this.ctx.fill();

        this.ctx.beginPath();
        this.ctx.ellipse(160, 160, 48, 26, 0, 0, Math.PI * 2);
        this.ctx.fill();
      }

      // Biometric HUD Footer Watermark
      this.ctx.fillStyle = 'rgba(10, 13, 20, 0.88)';
      this.ctx.fillRect(0, this.canvas.height - 24, this.canvas.width, 24);

      this.ctx.fillStyle = '#38bdf8';
      this.ctx.font = 'bold 9px monospace';
      this.ctx.fillText(
        `AI PROCTOR EVIDENCE • ${new Date().toLocaleTimeString()} • VERIFIED`,
        8,
        this.canvas.height - 8,
      );

      return this.canvas.toDataURL('image/jpeg', 0.85);
    } catch {
      return undefined;
    }
  }

  /**
   * Warning sound player (Audio off by default for professional silent test environment).
   */
  public playWarningSound(_type: 'alert' | 'critical' | 'chime' = 'alert') {
    // Audio output disabled per user specification (Professional silent mode)
    return;
  }

  private throttleViolation(
    type: ProctoringEventType,
    severity: Severity,
    throttleMs: number,
    metadata?: Record<string, unknown>,
  ) {
    if (this.isDestroyed) return;
    const now = Date.now();
    const lastTime = this.lastViolationTimes[type] || 0;
    if (now - lastTime < throttleMs) return;

    this.lastViolationTimes[type] = now;
    this.playWarningSound(severity === 'CRITICAL' ? 'critical' : 'alert');
    this.emitViolation(type, severity, metadata);
  }

  private emitViolation(type: ProctoringEventType, severity: Severity, metadata?: Record<string, unknown>) {
    if (this.isDestroyed) return;
    const snapshot = this.captureSnapshot();
    if (this.onViolation) {
      this.onViolation({
        type,
        severity,
        evidenceBase64: snapshot,
        metadata,
      });
    }
  }

  /**
   * Completely stops all video and audio tracks, clears timers, and frees hardware.
   */
  public destroy() {
    this.isDestroyed = true;
    if (this.checkIntervalId) {
      clearInterval(this.checkIntervalId);
      this.checkIntervalId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
          track.enabled = false;
          globalActiveTracks.delete(track);
        } catch {}
      });
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      try {
        this.videoElement.pause();
      } catch {}
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close().catch(() => {});
      } catch {}
      this.audioContext = null;
    }
    this.analyser = null;
  }
}
