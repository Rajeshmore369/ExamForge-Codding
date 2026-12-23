const FRAME_STEP = 4; // Uses every 4th sample: speech pitch needs no more detail.
const WINDOW_MS = 3000;
const MIN_VOICED_FRAMES = 10; // About one second of voice, checked every 100 ms
const MIN_LEVEL_DB = -50;

/** Strength (0 to 1) and frequency of the strongest repeating pattern between 75 and 400 Hz. */
function pitchOf(samples: Float32Array, sampleRate: number) {
  const rate = sampleRate / FRAME_STEP;
  const x = Array.from({ length: Math.floor(samples.length / FRAME_STEP) }, (_, i) => samples[i * FRAME_STEP]);
  const mean = x.reduce((a, b) => a + b, 0) / x.length;
  for (let i = 0; i < x.length; i++) x[i] -= mean;

  let strength = 0;
  let hz = 0;
  for (let lag = Math.floor(rate / 400); lag <= rate / 75; lag++) {
    let cross = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i + lag < x.length; i++) {
      cross += x[i] * x[i + lag];
      a += x[i] ** 2;
      b += x[i + lag] ** 2;
    }
    const r = cross / (Math.sqrt(a * b) || 1);
    if (r > strength) {
      strength = r;
      hz = rate / lag;
    }
  }
  return { strength, hz };
}

const spread = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
};

/**
 * Tells speech-like sound from other noise. Voices repeat at a pitch that keeps changing. Hiss, rain and typing
 * have no pitch, and fans and mains hum have one that does not change. Music and television can still look like speech.
 */
export class SpeechDetector {
  private frames: { at: number; db: number; hz: number }[] = [];

  push(samples: Float32Array, sampleRate: number, now: number): { level: number; speech: boolean } {
    const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    const db = 20 * Math.log10(rms || 1e-10);
    this.frames = this.frames.filter((f) => now - f.at < WINDOW_MS);
    if (db > MIN_LEVEL_DB) {
      const { strength, hz } = pitchOf(samples, sampleRate);
      if (strength > 0.6) this.frames.push({ at: now, db, hz });
    }
    const speech =
      this.frames.length >= MIN_VOICED_FRAMES &&
      (spread(this.frames.map((f) => Math.log2(f.hz))) > 0.05 || spread(this.frames.map((f) => f.db)) > 3);
    // -60 dB or less is shown as empty and -10 dB or more as full.
    return { level: Math.round(Math.min(100, Math.max(0, (db + 60) * 2))), speech };
  }
}
