import * as THREE from 'three';
import { TAU, mod, clamp } from './config.js';

export const UP = new THREE.Vector3(0, 1, 0);

// A big clockwise canyon loop. It starts life as a rounded rectangle and then
// gets a few organic bends and a gentle elevation roll.
const CONTROL_POINTS = [
  [36, 4.61, 176], [58.96, 6.31, 171.43], [78.43, 7.74, 158.43], [91.43, 8.77, 138.96],
  [96, 9.36, 82], [93, 9.55, 44], [97, 9.47, 4], [95, 9.28, -36], [96, 9.16, -74],
  [91.43, 9.23, -96.96], [78.43, 9.55, -116.43], [58.96, 10.1, -129.43], [-8, 10.78, -146],
  [-54, 11.4, -142], [-100, 11.79, -134], [-122.96, 11.75, -129.43], [-142.43, 11.18, -116.43],
  [-155.43, 10.04, -96.96], [-162, 8.39, -36], [-157, 6.39, 4], [-163, 4.27, 46],
  [-160, 2.32, 80], [-160, 0.77, 114], [-155.43, -0.16, 136.96], [-142.43, -0.37, 156.43],
  [-122.96, 0.15, 169.43], [-55, 1.29, 184], [-10, 2.86, 183],
];

export function halfWidth(u) {
  return 21.0 + 2.0 * Math.sin(TAU * u * 5 + 0.4) + 1.1 * Math.sin(TAU * u * 11 + 1.3);
}

export function wallHeight(u, side) {
  return (
    38 +
    6.0 * Math.sin(TAU * u * 4 + side * 1.4 + 0.5) +
    3.2 * Math.sin(TAU * u * 9 + side * 2.1) +
    1.6 * Math.sin(TAU * u * 17 + side)
  );
}

export function riverCenter(u) {
  return 4.6 * Math.sin(TAU * u * 6 + 0.3) + 1.4 * Math.sin(TAU * u * 13 + 2.0);
}

export function riverHalfWidth(u) {
  return 6.6 + 1.1 * Math.sin(TAU * u * 4 + 1.1);
}

export function createEmptyFrame() {
  return { pos: new THREE.Vector3(), tangent: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), width: 21, u: 0 };
}

export function placeInCorridor(frame, x, h, out = new THREE.Vector3()) {
  return out.copy(frame.pos).addScaledVector(frame.right, x).addScaledVector(UP, h);
}

export class Track {
  constructor(samples = 1000) {
    this.curve = new THREE.CatmullRomCurve3(
      CONTROL_POINTS.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      true,
      'centripetal',
    );
    this.length = this.curve.getLength();
    this.samples = [];

    const pts = this.curve.getSpacedPoints(samples);
    const raw = [];
    for (let i = 0; i < samples; i++) {
      const p = pts[i].clone();
      const prev = pts[(i - 1 + samples) % samples];
      const next = pts[(i + 1) % samples];
      const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
      raw.push({ p, tangent, right });
    }

    // Rotate the sample table so index 0 sits on the long east straight:
    // this is the start/finish line, with a clean view toward the sunset.
    let best = 0;
    let bestScore = Infinity;
    for (let i = 0; i < raw.length; i++) {
      const { p, tangent } = raw[i];
      if (p.x < 88 || tangent.z > -0.9) continue;
      const score = Math.abs(p.z - 22);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    this.startIndex = best;
    for (let i = 0; i < samples; i++) {
      const s = raw[(best + i) % samples];
      this.samples.push({ p: s.p, tangent: s.tangent, right: s.right });
    }

    this.frame0 = this.sampleAt(0);
    this.startWidth = this.frame0.width;
  }

  sampleAt(s, out = createEmptyFrame()) {
    const u = mod(s / this.length, 1);
    const f = u * this.samples.length;
    const i0 = Math.floor(f) % this.samples.length;
    const i1 = (i0 + 1) % this.samples.length;
    const a = f - Math.floor(f);
    const s0 = this.samples[i0];
    const s1 = this.samples[i1];

    out.pos.copy(s0.p).lerp(s1.p, a);
    out.tangent.copy(s0.tangent).lerp(s1.tangent, a).normalize();
    out.right.copy(s0.right).lerp(s1.right, a).normalize();
    out.u = u;
    out.width = halfWidth(u);
    return out;
  }

  // Signed corridor limits at a point on the track.
  limitsAt(s) {
    const u = mod(s / this.length, 1);
    return { halfWidth: halfWidth(u) };
  }
}

// Handy for building meshes: a flat, unlit or vertex-coloured helper that
// accumulates non-indexed triangles with per-face colours.
export class TriangleSoup {
  constructor() {
    this.positions = [];
    this.colors = [];
  }

  triangle(a, b, c, color) {
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.colors.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);
  }

  quad(a, b, c, d, color, color2 = null) {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color2 || color);
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    if (this.uvs && this.uvs.length) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    }
    geo.computeBoundingSphere();
    return geo;
  }
}

// Utility colour helper: takes an sRGB hex and returns a linearly adjusted
// THREE.Color clone (brightness / saturation tweaks for strata variation).
export function tintColor(hex, mul = 1, lift = 0) {
  const c = new THREE.Color(hex);
  c.r = clamp(c.r * mul + lift, 0, 1);
  c.g = clamp(c.g * mul + lift, 0, 1);
  c.b = clamp(c.b * mul + lift, 0, 1);
  return c;
}
