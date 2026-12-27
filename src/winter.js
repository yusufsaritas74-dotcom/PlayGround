// Procedural winter textures & helpers for RIDGELINE.
// Everything here is generated at runtime on <canvas> so the snow world needs no
// extra binary assets and every effect remains reproducible from source.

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
    const x = ((u % 1) + 1) % 1 * period;
    const y = ((v % 1) + 1) % 1 * period;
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
 * 1 — Procedural snow albedo: wind-drift fBm, sastrugi streaks, blue hollows and
 * fine glints, tiled seamlessly. Returns an sRGB-ready canvas.
 */
export function createSnowAlbedoCanvas(size = 512, seed = 1337) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const drift = createFbm({ base: 3, octaves: 4, seed, gain: 0.52 });
  const fine = createFbm({ base: 10, octaves: 3, seed: seed + 37, gain: 0.55 });
  const crystal = createFbm({ base: 32, octaves: 2, seed: seed + 91, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const d = drift(u, v);
      const f = fine(u, v);
      const c = crystal(u, v);
      // Wind-packed sastrugi ridges run across the tile; integer frequencies keep it seamless.
      const ridge = 0.5 + 0.5 * Math.sin((v * 5 + u * 1 + d * 2.6) * Math.PI * 2);
      const rel = clamp01((d * 0.68 + f * 0.32 - 0.18) / 0.64);
      const k = rel * rel * (3 - 2 * rel);
      const grain = (f - 0.5) * 16 + (c - 0.5) * 10 + (ridge - 0.5) * 9;
      const i = (y * size + x) * 4;
      data[i] = clamp01((194 + k * 50 + grain * 0.9) / 255) * 255;
      data[i + 1] = clamp01((216 + k * 34 + grain * 0.8) / 255) * 255;
      data[i + 2] = clamp01((240 + k * 15 + grain * 0.55) / 255) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Sparse snow-crystal glints.
  const rng = mulberry32(seed + 4001);
  const glints = Math.round((size * size) / 340);
  for (let i = 0; i < glints; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const bright = rng() < 0.35;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.45)';
    ctx.fillRect(x, y, 1, 1);
    if (bright && rng() < 0.3) {
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect((x + 1) % size, y, 1, 1);
      ctx.fillRect(x, (y + 1) % size, 1, 1);
    }
  }
  return canvas;
}

/**
 * 3 — Snow roughness map (grayscale, tiled seamlessly).
 * Bright = rough wind-packed powder (~0.95); dark streaks = wind-glazed ice
 * lanes (~0.22) that catch the sun and sky, plus smooth crystal facets.
 */
export function createSnowRoughnessCanvas(size = 512, seed = 7331) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const drift = createFbm({ base: 3, octaves: 4, seed, gain: 0.52 });
  const lanes = createFbm({ base: 2, octaves: 3, seed: seed + 53, gain: 0.55 });
  const grain = createFbm({ base: 24, octaves: 2, seed: seed + 191, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const d = drift(u, v);
      // Wind-scoured ice lanes: stretched along the wind axis (same diagonal as the drifts).
      const lane = lanes(((u * 1.5 + v * 0.45) % 1 + 1) % 1, ((v * 4 + d * 0.35) % 1 + 1) % 1);
      const g = grain(u, v);
      // Smooth troughs (low lane value) become glossy ice; crests stay matte powder.
      const ice = clamp01((0.47 - lane) / 0.2) * clamp01((d - 0.28) / 0.34);
      const base = 0.86 - ice * 0.62 + (d - 0.5) * 0.14 + (g - 0.5) * 0.16;
      const val = clamp01(base);
      const c = Math.round(val * 255);
      const i = (y * size + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Smooth crystal facets mirroring the albedo glints so they sparkle under the sun.
  const rng = mulberry32(seed + 4001);
  const facets = Math.round((size * size) / 420);
  for (let i = 0; i < facets; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    ctx.fillStyle = `rgba(40,40,40,${0.35 + rng() * 0.5})`;
    ctx.fillRect(x, y, 1, 1);
    if (rng() < 0.3) ctx.fillRect((x + 1) % size, y, 1, 1);
  }
  return canvas;
}

/**
 * 3 — Frozen tarn roughness map (grayscale).
 * Dark = clear black ice (~0.06, mirror-bright); pale patches = wind-blown
 * snow crust and frost fractures that diffuse the reflection.
 */
export function createIceRoughnessCanvas(size = 512, seed = 9907) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const pool = createFbm({ base: 2, octaves: 4, seed, gain: 0.54 });
  const frost = createFbm({ base: 5, octaves: 3, seed: seed + 89, gain: 0.5 });
  const crack = createFbm({ base: 11, octaves: 2, seed: seed + 211, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const p = pool(u, v);
      const f = frost(u, v);
      // Snow-drift islands on the ice
      const drift = clamp01((p - 0.56) / 0.2) * clamp01((f - 0.4) / 0.3);
      // Glassy clear ice is smooth; a hint of micro-frost in the middle
      const base = 0.08 + clamp01((f - 0.45) / 0.4) * 0.16 + drift * 0.62;
      // Fine fracture lines that roughen the ice slightly
      const ridge = Math.abs(crack(u, v) - 0.5);
      const fracture = clamp01((0.035 - ridge) / 0.035) * 0.2;
      const val = clamp01(base + fracture);
      const c = Math.round(val * 255);
      const i = (y * size + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** 9 — Soft radial powder-mist puff (white core fading to transparent edge). */
export function createSoftPuffCanvas(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.35, 'rgba(240,247,255,0.48)');
  g.addColorStop(0.7, 'rgba(222,236,255,0.16)');
  g.addColorStop(1, 'rgba(210,228,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // A few brighter snow dust flecks inside the puff.
  const rng = mulberry32(Number(String(size) + '91'));
  for (let i = 0; i < 22; i++) {
    const x = h + (rng() - 0.5) * size * 0.62;
    const y = h + (rng() - 0.5) * size * 0.62;
    ctx.fillStyle = `rgba(255,255,255,${0.18 + rng() * 0.32})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  return canvas;
}

/** 4 — Soft contact-shadow / ambient-occlusion blob (RGBA, alpha falloff). */
export function createContactShadowCanvas(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(10, 18, 34, 0.92)');
  g.addColorStop(0.32, 'rgba(14, 24, 42, 0.72)');
  g.addColorStop(0.64, 'rgba(20, 32, 52, 0.34)');
  g.addColorStop(0.86, 'rgba(24, 38, 60, 0.1)');
  g.addColorStop(1, 'rgba(28, 42, 64, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}
