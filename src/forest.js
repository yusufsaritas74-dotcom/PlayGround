// Procedural forest textures & helpers for RIDGELINE.
// Everything here is generated at runtime on <canvas> so the forest world keeps
// working with no extra binary assets, and every effect remains reproducible
// from source when the Poly Haven texture sets are unavailable.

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
 * 1 — Procedural forest-floor albedo: mossy soil, leaf litter, needle drifts
 * and scattered pebbles, tiled seamlessly. sRGB canvas used as both a detail
 * fallback and as a reference palette for terrain vertex tints.
 */
export function createForestFloorCanvas(size = 512, seed = 1337) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const moss = createFbm({ base: 3, octaves: 4, seed, gain: 0.52 });
  const soil = createFbm({ base: 6, octaves: 3, seed: seed + 37, gain: 0.55 });
  const litter = createFbm({ base: 14, octaves: 3, seed: seed + 91, gain: 0.5 });
  const fine = createFbm({ base: 40, octaves: 2, seed: seed + 173, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const m = moss(u, v);
      const s = soil(u, v);
      const l = litter(u, v);
      const f = fine(u, v);
      // Moss patches blend into damp leaf litter and exposed soil.
      const mossK = clamp01((m - 0.44) / 0.26);
      const soilK = clamp01((s - 0.42) / 0.34);
      let r = 74 + m * 28;
      let g = 78 + m * 34;
      let b = 42 + m * 18;
      // Brown leaf litter / soil
      r = r * (1 - soilK) + (92 + l * 30) * soilK;
      g = g * (1 - soilK) + (72 + l * 22) * soilK;
      b = b * (1 - soilK) + (48 + l * 14) * soilK;
      // Brighter moss cushions
      r = r * (1 - mossK * 0.4) + 66 * mossK * 0.4;
      g = g * (1 - mossK * 0.4) + 96 * mossK * 0.4;
      b = b * (1 - mossK * 0.4) + 38 * mossK * 0.4;
      const grain = (l - 0.5) * 24 + (f - 0.5) * 18;
      const i = (y * size + x) * 4;
      data[i] = clamp01((r + grain) / 255) * 255;
      data[i + 1] = clamp01((g + grain * 0.85) / 255) * 255;
      data[i + 2] = clamp01((b + grain * 0.6) / 255) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Dry leaf flecks, pine needles and tiny pebbles
  const rng = mulberry32(seed + 4001);
  const flecks = Math.round((size * size) / 90);
  for (let i = 0; i < flecks; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const t = rng();
    if (t < 0.45) {
      ctx.fillStyle = `rgba(${122 + rng() * 40 | 0},${92 + rng() * 30 | 0},${48 + rng() * 20 | 0},${0.35 + rng() * 0.35})`;
      ctx.fillRect(x, y, 2 + (rng() * 3 | 0), 1 + (rng() * 2 | 0));
    } else if (t < 0.8) {
      ctx.strokeStyle = `rgba(${104 + rng() * 30 | 0},${82 + rng() * 24 | 0},${48 + rng() * 18 | 0},${0.3 + rng() * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() * 6 - 3), y + (rng() * 6 - 3));
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(${132 + rng() * 30 | 0},${128 + rng() * 26 | 0},${112 + rng() * 24 | 0},${0.28 + rng() * 0.3})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return canvas;
}

/**
 * 3 — Dirt roughness map (grayscale, tiled seamlessly): damp hollows are
 * glossier (dark) while needle litter and dry soil stay matte (bright).
 */
export function createGroundRoughnessCanvas(size = 512, seed = 7331) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const damp = createFbm({ base: 3, octaves: 4, seed, gain: 0.52 });
  const patches = createFbm({ base: 7, octaves: 3, seed: seed + 53, gain: 0.55 });
  const grain = createFbm({ base: 28, octaves: 2, seed: seed + 191, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const d = damp(u, v);
      const p = patches(u, v);
      const g = grain(u, v);
      const wet = clamp01((0.46 - d) / 0.22) * clamp01((p - 0.3) / 0.4);
      const base = 0.86 - wet * 0.5 + (p - 0.5) * 0.14 + (g - 0.5) * 0.12;
      const c = Math.round(clamp01(base) * 255);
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

/**
 * 7 — Forest pond ripple / algae mask (grayscale).
 * Dark channels = glassy water, pale patches = algae bloom and floating
 * needles that break up the planar reflection.
 */
export function createPondRoughnessCanvas(size = 512, seed = 9907) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const pool = createFbm({ base: 2, octaves: 4, seed, gain: 0.54 });
  const algae = createFbm({ base: 5, octaves: 3, seed: seed + 89, gain: 0.5 });
  const ripple = createFbm({ base: 12, octaves: 2, seed: seed + 211, gain: 0.5 });

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const p = pool(u, v);
      const a = algae(u, v);
      const rp = ripple(u, v);
      const bloom = clamp01((p - 0.56) / 0.2) * clamp01((a - 0.42) / 0.3);
      const base = 0.14 + clamp01((a - 0.45) / 0.4) * 0.14 + bloom * 0.5 + Math.abs(rp - 0.5) * 0.12;
      const c = Math.round(clamp01(base) * 255);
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

/** 9 — Soft radial dust / smoke puff (white core fading to a transparent edge). */
export function createSoftPuffCanvas(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.35, 'rgba(244,238,224,0.46)');
  g.addColorStop(0.7, 'rgba(230,220,200,0.15)');
  g.addColorStop(1, 'rgba(220,210,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // A few brighter dust flecks inside the puff.
  const rng = mulberry32(Number(String(size) + '91'));
  for (let i = 0; i < 22; i++) {
    const x = h + (rng() - 0.5) * size * 0.62;
    const y = h + (rng() - 0.5) * size * 0.62;
    ctx.fillStyle = `rgba(255,250,238,${0.16 + rng() * 0.3})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  return canvas;
}

/** Warm radial glow dot used for pollen motes, fireflies and lamp halos. */
export function createGlowDotCanvas(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,250,226,1)');
  g.addColorStop(0.22, 'rgba(255,236,180,0.82)');
  g.addColorStop(0.55, 'rgba(255,208,128,0.24)');
  g.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** 4 — Soft contact-shadow / ambient-occlusion blob (RGBA, alpha falloff). */
export function createContactShadowCanvas(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(8, 14, 8, 0.94)');
  g.addColorStop(0.32, 'rgba(11, 18, 10, 0.74)');
  g.addColorStop(0.64, 'rgba(15, 24, 14, 0.36)');
  g.addColorStop(0.86, 'rgba(18, 28, 16, 0.11)');
  g.addColorStop(1, 'rgba(20, 30, 18, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}
