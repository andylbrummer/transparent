/**
 * The sea round the platform: a sum of waves drawn from the Pierson-Moskowitz spectrum of a sea that a steady wind has fully raised
 * (Pierson and Moskowitz 1964), each moving at the speed its length has in deep water. The wind is our choice: 7 m/s, a moderate breeze.
 */

const G = 9.81;
const WIND = 7;
/** Waves the surface itself is moved by, the longest first; the rest only tilt it. */
export const LIFTING = 10;
export const WAVES = 30;

export interface Wave {
  /** Its way, x and z, as a wave number, radians a metre. */
  readonly kx: number;
  readonly kz: number;
  readonly speed: number;
  readonly height: number;
  readonly phase: number;
}

/** The same numbers every time: a fraction for each whole number. */
const scatter = (i: number): number => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

const spectrum = (w: number): number => ((0.0081 * G * G) / w ** 5) * Math.exp(-0.74 * (G / (WIND * w)) ** 4);

export function makeWaves(): Wave[] {
  const [low, high] = [0.72, 7.2];
  return Array.from({ length: WAVES }, (_, i) => {
    const edge = (s: number) => low * (high / low) ** (s / WAVES);
    const w = edge(i + 0.25 + 0.5 * scatter(i));
    const k = (w * w) / G;
    // Spread to either side of the wind, wider for the short ones.
    const way = 0.5 + (scatter(i + 50) - 0.5) * (1.1 + (1.6 * i) / WAVES);
    return { kx: k * Math.cos(way), kz: k * Math.sin(way), speed: w, height: Math.sqrt(2 * spectrum(w) * (edge(i + 1) - edge(i))), phase: scatter(i + 90) * 2 * Math.PI };
  });
}

export function seaAt(waves: readonly Wave[], x: number, z: number, t: number): number {
  let y = 0;
  for (const w of waves.slice(0, LIFTING)) y += w.height * Math.cos(w.kx * x + w.kz * z - w.speed * t + w.phase);
  return y;
}
