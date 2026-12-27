// Procedural forest textures & helpers for RIDGELINE.
// Everything here is generated at runtime on <canvas>, so the forest still has
// ground, grass and atmosphere even when a binary texture or model is missing.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Small deterministic PRNG (mulberry32). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeValueNoise(period, seed) {
  const rng = mulberry32(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * period;
    const y = (((v % 1) + 1) % 1) * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const i0 = x0 % period;
    const i1 = (i0 + 1) % period;
    const j0 = y0 % period;
    const j1 = (j0 + 1) % period;
    const a = grid[j0 * period + i0];
    const b = grid[j0 * period + i1];
    const c = grid[j1 * period + i0];
    const d = grid[j1 * period + i1];
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  };
}

/** Seamlessly tileable fractional Brownian motion in [0,1]. */
export function createFbm({ base = 4, octaves = 4, seed = 1, gain = 0.5 } = {}) {
  const layers = [];
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    layers.push({ fn: makeValueNoise(base << o, seed + o * 101), amp });
    norm += amp;
    amp *= gain;
  }
  return (u, v) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      sum += L.fn(u, v) * L.amp;
    }
    return sum / norm;
  };
}

/**
 * Soft radial puff used for dust clouds, woodsmoke and lamp halos. The texture
 * is neutral white so each sprite material can tint it (dust, smoke, glow).
 */
export function createSoftPuffCanvas(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.36, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const rng = mulberry32(Number(String(size) + '91'));
  for (let i = 0; i < 20; i++) {
    const x = h + (rng() - 0.5) * size * 0.62;
    const y = h + (rng() - 0.5) * size * 0.62;
    ctx.fillStyle = `rgba(255,255,255,${0.14 + rng() * 0.26})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  return canvas;
}

/** Soft contact-shadow / ambient-occlusion blob (RGBA, alpha falloff). */
export function createContactShadowCanvas(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(8, 18, 12, 0.9)');
  g.addColorStop(0.32, 'rgba(10, 22, 14, 0.68)');
  g.addColorStop(0.64, 'rgba(14, 28, 18, 0.3)');
  g.addColorStop(0.86, 'rgba(18, 34, 22, 0.09)');
  g.addColorStop(1, 'rgba(20, 38, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Blend mask for the forest-floor material: opaque = lush moss and grass,
 * transparent = exposed leaf litter and dirt. Tileable, so the material can
 * repeat it across the enlarged map without seams.
 */
export function createGroundBlendMaskCanvas(size = 512, seed = 2207) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const broad = createFbm({ base: 2, octaves: 4, seed, gain: 0.52 });
  const detail = createFbm({ base: 8, octaves: 3, seed: seed + 71, gain: 0.55 });
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = broad(u, v) * 0.72 + detail(u, v) * 0.28;
      const a = clamp01((n - 0.37) / 0.3);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Procedural fallback forest-floor tile (mossy grass + soil) if textures fail. */
export function createGroundFallbackCanvas(size = 512, seed = 4409) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const moss = createFbm({ base: 3, octaves: 4, seed, gain: 0.54 });
  const fine = createFbm({ base: 14, octaves: 3, seed: seed + 31, gain: 0.55 });
  const grain = createFbm({ base: 36, octaves: 2, seed: seed + 83, gain: 0.5 });
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const m = moss(u, v);
      const f = fine(u, v);
      const g = grain(u, v);
      const green = clamp01((m - 0.3) / 0.45);
      const r = 0.26 + green * 0.1 + f * 0.15 + (g - 0.5) * 0.08;
      const gg = 0.33 + green * 0.22 + f * 0.16 + (g - 0.5) * 0.08;
      const b = 0.16 + green * 0.05 + f * 0.08 + (g - 0.5) * 0.05;
      const i = (y * size + x) * 4;
      data[i] = clamp01(r) * 255;
      data[i + 1] = clamp01(gg) * 255;
      data[i + 2] = clamp01(b) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Procedural fallback grass-tuft card (alpha-tested cross planes). */
export function createGrassTuftCanvas(size = 256, seed = 8123) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = mulberry32(seed);
  const blades = 34;
  for (let i = 0; i < blades; i++) {
    const baseX = size * (0.12 + rng() * 0.76);
    const height = size * (0.42 + rng() * 0.5);
    const lean = (rng() - 0.5) * size * 0.42;
    const width = size * (0.018 + rng() * 0.026);
    const tipX = baseX + lean;
    const tipY = size - height;
    const g = ctx.createLinearGradient(baseX, size, tipX, tipY);
    const hue = 78 + rng() * 38;
    const light = 22 + rng() * 20;
    g.addColorStop(0, `hsl(${hue}, 46%, ${light * 0.66}%)`);
    g.addColorStop(0.65, `hsl(${hue}, 52%, ${light + 8}%)`);
    g.addColorStop(1, `hsl(${hue + 12}, 58%, ${light + 20}%)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(baseX - width, size);
    ctx.quadraticCurveTo(baseX - width * 0.5 + lean * 0.45, size - height * 0.55, tipX, tipY);
    ctx.quadraticCurveTo(baseX + width * 0.5 + lean * 0.45, size - height * 0.55, baseX + width, size);
    ctx.closePath();
    ctx.fill();
  }
  return canvas;
}

/** Procedural fallback bark tile when the Poly Haven bark set is missing. */
export function createBarkFallbackCanvas(size = 256, seed = 311) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const ridge = createFbm({ base: 4, octaves: 3, seed, gain: 0.55 });
  const grain = createFbm({ base: 20, octaves: 2, seed: seed + 17, gain: 0.5 });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const furrow = Math.abs(ridge(u * 2, v) - 0.5) * 2;
      const k = 0.2 + furrow * 0.2 + (grain(u, v) - 0.5) * 0.08;
      const i = (y * size + x) * 4;
      data[i] = clamp01(k * 1.25) * 255;
      data[i + 1] = clamp01(k * 0.92) * 255;
      data[i + 2] = clamp01(k * 0.62) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
