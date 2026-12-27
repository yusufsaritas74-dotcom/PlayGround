// Shared tuning, palette and small math helpers for Vadi Yarışı.

export const TAU = Math.PI * 2;
export const LAPS = 2;

export const RACE = {
  playerBaseSpeed: 47,
  boostSpeed: 68,
  minSpeed: 27,
  lateralSpeed: 23,
  verticalSpeed: 14.5,
  boostDrain: 32,
  boostRegen: 8.5,
  ringEnergy: 26,
  startEnergy: 62,
  minHeight: 3.6,
  maxHeight: 23.4,
  edgeMargin: 2.5,
  gridRows: [-24, -16, -8],
  columnX: 5.4,
  ufoHeight: 37,
  ufoLookAhead: 58,
  beamDuration: 3.4,
  beamSlow: 0.8,
};

export const RACERS = [
  {
    id: 'player', name: 'SEN', short: 'SEN', number: '01', team: 'ALTIN JET',
    color: '#ffd23f', dark: '#1b1638', trim: '#fff3c4', glow: '#ffb347',
    isPlayer: true, gridS: -24, gridX: -5.4,
    skill: 1, lineAmp: 0, lineBias: 0, phase: 0, hBase: 12, hAmp: 0,
  },
  {
    id: 'sahin', name: 'ŞAHİN', short: 'ŞAHİN', number: '02', team: 'KIZIL JET',
    color: '#ff5a47', dark: '#2a1024', trim: '#ffe1c4', glow: '#ff8a3d',
    gridS: -24, gridX: 5.4,
    skill: 0.975, lineAmp: 10.5, lineBias: 2.0, phase: 0.4, hBase: 11.5, hAmp: 4.2,
  },
  {
    id: 'pusula', name: 'PUSULA', short: 'PUSULA', number: '03', team: 'MAVİ JET',
    color: '#3cb4ff', dark: '#111c49', trim: '#d8f3ff', glow: '#65dcff',
    gridS: -16, gridX: -5.4,
    skill: 0.965, lineAmp: 12, lineBias: -1.5, phase: 2.1, hBase: 13.5, hAmp: 4.8,
  },
  {
    id: 'zumrut', name: 'ZÜMRÜT', short: 'ZÜMRÜT', number: '04', team: 'YEŞİL JET',
    color: '#58e3a4', dark: '#102a2f', trim: '#e2fff1', glow: '#7dffcf',
    gridS: -16, gridX: 5.4,
    skill: 0.955, lineAmp: 11, lineBias: 1.5, phase: 3.6, hBase: 10.5, hAmp: 3.8,
  },
  {
    id: 'efsane', name: 'EFSANE', short: 'EFSANE', number: '05', team: 'MOR JET',
    color: '#a884ff', dark: '#1d1446', trim: '#f0e6ff', glow: '#c79cff',
    gridS: -8, gridX: -5.4,
    skill: 0.985, lineAmp: 9.5, lineBias: -2.0, phase: 4.9, hBase: 14, hAmp: 4.5,
  },
  {
    id: 'kaya', name: 'KAYA', short: 'KAYA', number: '06', team: 'FİLDİŞİ JET',
    color: '#f3e7d3', dark: '#2a2340', trim: '#ffb45e', glow: '#ffd08a',
    gridS: -8, gridX: 5.4,
    skill: 0.97, lineAmp: 8.5, lineBias: 2.5, phase: 5.7, hBase: 12.5, hAmp: 4.0,
  },
];

export const PALETTE = {
  skyZenith: '#160a3c',
  skyMid: '#6f2a77',
  skyHorizon: '#ff8a62',
  skyHaze: '#ffd08a',
  fog: '#f08d72',
  ground: '#4a2448',
  sunTop: '#fff4b8',
  sunBottom: '#ff5d7e',
  riverDeep: '#0d3f68',
  riverShallow: '#1e9bb0',
  riverSky: '#ffc07a',
  gold: '#ffd45c',
  cyan: '#65f4ff',
  cream: '#fff4dc',
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (n, m) => ((n % m) + m) % m;

export function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const total = Math.floor(seconds * 100) / 100;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.round((total - Math.floor(total)) * 100) % 100;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function ordinal(n) {
  return `${n}.`;
}

// Deterministic RNG so the canyon looks the same every run.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
