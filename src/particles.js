import * as THREE from 'three';
import { TAU, clamp } from './config.js';

// Lightweight additive particle pool used for exhaust trails, ring bursts,
// wall sparks, and finish fireworks. All particles share one Points draw call.
export class Particles {
  constructor(scene, softTex, count = 280) {
    this.count = count;
    this.cursor = 0;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.base = new Float32Array(count * 3);
    this.drag = new Float32Array(count);
    this.gravity = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      this.pos[i * 3 + 1] = -999;
      this.life[i] = 0;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.material = new THREE.PointsMaterial({
      size: 0.95,
      map: softTex,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.tmpColor = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, color, life, drag = 1.2, gravity = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.drag[i] = drag;
    this.gravity[i] = gravity;
    const c = color && color.isColor ? color : this.tmpColor.set(color);
    this.base[i3] = c.r;
    this.base[i3 + 1] = c.g;
    this.base[i3 + 2] = c.b;
  }

  burst(origin, colors, count = 18, { speedMin = 3, speedMax = 10, life = 0.75, lifeVar = 0.35, drag = 1.8, gravity = 2.5, spread = 1, bias = null } = {}) {
    const palette = Array.isArray(colors) ? colors : [colors];
    for (let n = 0; n < count; n++) {
      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      let vx = Math.sin(phi) * Math.cos(theta) * speed * spread;
      let vy = Math.cos(phi) * speed;
      let vz = Math.sin(phi) * Math.sin(theta) * speed * spread;
      if (bias) {
        vx += bias.x;
        vy += bias.y;
        vz += bias.z;
      }
      const c = palette[Math.floor(Math.random() * palette.length)];
      this.spawn(
        origin.x + (Math.random() - 0.5) * 0.8,
        origin.y + (Math.random() - 0.5) * 0.8,
        origin.z + (Math.random() - 0.5) * 0.8,
        vx, vy, vz, c, life + Math.random() * lifeVar, drag, gravity,
      );
    }
  }

  update(dt) {
    let alive = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      alive = true;
      const i3 = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i3 + 1] = -999;
        this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        continue;
      }
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= damp;
      this.vel[i3 + 1] = this.vel[i3 + 1] * damp - this.gravity[i] * dt;
      this.vel[i3 + 2] *= damp;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const f = clamp(this.life[i] / this.maxLife[i], 0, 1);
      const fade = f * f * (3 - 2 * f);
      this.col[i3] = this.base[i3] * fade;
      this.col[i3 + 1] = this.base[i3 + 1] * fade;
      this.col[i3 + 2] = this.base[i3 + 2] * fade;
    }
    if (alive || this.dirty) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
    }
    this.dirty = alive;
  }

  clear() {
    for (let i = 0; i < this.count; i++) {
      this.life[i] = 0;
      this.pos[i * 3 + 1] = -999;
      this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.dirty = false;
  }
}

// Camera-space speed streaks that fade in while boosting.
export function createSpeedLines(camera) {
  const count = 34;
  const positions = new Float32Array(count * 6);
  const seeds = [];
  const reset = (seed, first = false) => {
    seed.radius = 2.2 + Math.random() * 6.0;
    seed.angle = Math.random() * TAU;
    seed.len = 1.1 + Math.random() * 2.6;
    seed.z = first ? -3 - Math.random() * 23 : -24 - Math.random() * 4;
  };
  for (let i = 0; i < count; i++) {
    const seed = {};
    reset(seed, true);
    seeds.push(seed);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: '#bff5ff',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 50;
  camera.add(lines);

  function update(dt, intensity) {
    for (let i = 0; i < count; i++) {
      const seed = seeds[i];
      seed.z += (10 + intensity * 42) * dt;
      if (seed.z > -2.2) {
        reset(seed, false);
      }
      const x = Math.cos(seed.angle) * seed.radius;
      const y = Math.sin(seed.angle) * seed.radius * 0.92;
      const k = i * 6;
      positions[k] = x;
      positions[k + 1] = y;
      positions[k + 2] = seed.z;
      positions[k + 3] = x;
      positions[k + 4] = y;
      positions[k + 5] = seed.z - seed.len * (0.7 + intensity * 0.9);
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { lines, material: mat, update };
}
