"use client";

/** Tiny synthesized sound effects (no audio files). Optional: muted by default until turned on. */
type Sfx = "tick" | "lock" | "reveal" | "win" | "join";
const KEY = "bawal-sikat:sound";
let ctx: AudioContext | null = null;

export function soundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(KEY) === "on";
}
export function setSoundEnabled(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", gain = 0.12) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

export function sfx(kind: Sfx) {
  if (!soundEnabled()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    switch (kind) {
      case "tick": tone(880, 0, 0.06, "square", 0.05); break;
      case "lock": tone(523, 0, 0.08); tone(784, 0.08, 0.12); break;
      case "join": tone(660, 0, 0.08); tone(990, 0.07, 0.1); break;
      case "reveal": [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.09, 0.14)); break;
      case "win": [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.2)); break;
    }
  } catch {
    /* audio not available */
  }
}
