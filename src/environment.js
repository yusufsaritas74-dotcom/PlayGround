import * as THREE from 'three';
import {
  TAU, PALETTE, clamp, mulberry32, mod,
} from './config.js';
import {
  UP, TriangleSoup, halfWidth, wallHeight, riverCenter, riverHalfWidth, createEmptyFrame, placeInCorridor,
} from './track.js';
import {
  createSoftCircleTexture, createCheckerTexture, createCheckerStripTexture, createBannerTexture,
} from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.175, 0.112, -1).normalize();
const WORLD_CENTER = new THREE.Vector2(-33, 20);

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uHaze;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
    col = mix(col, uZenith, smoothstep(0.13, 0.68, h));

    // Warm band right above the horizon.
    float band = exp(-max(h, 0.0) * 16.0);
    col = mix(col, uHaze, band * 0.32);

    // Soft transition below the horizon into desert haze.
    col = mix(col, uHaze * 0.58, smoothstep(0.0, -0.22, h));

    // Directional sunset glow.
    float sd = max(dot(dir, uSunDir), 0.0);
    col += uSunColor * (pow(sd, 7.0) * 0.20 + pow(sd, 42.0) * 0.42);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SUN_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uStripe;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p);
    if (d > 0.5) discard;

    float t = smoothstep(0.36, 0.82, vUv.y);
    vec3 col = mix(uBottom, uTop, t);

    // Retro sun bands in the lower half.
    float bandPos = fract((vUv.y - 0.06) * 11.0);
    float stripe = smoothstep(0.36, 0.50, bandPos) * smoothstep(0.50, 0.36, abs(bandPos - 0.5));
    float cut = smoothstep(0.38, 0.62, vUv.y);
    col = mix(col, uStripe, stripe * cut * 0.82);

    float rim = smoothstep(0.5, 0.46, d);
    col += vec3(1.0, 0.72, 0.42) * smoothstep(0.40, 0.5, d) * 0.25;

    gl_FragColor = vec4(col * rim, 1.0);
    #include <colorspace_fragment>
  }
`;

const HALO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 2.6) * 0.62;
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;

const HALO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIVER_VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vFogDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const RIVER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSky;
  uniform vec3 uFogColor;
  uniform vec2 uFogRange;
  varying vec2 vUv;
  varying float vFogDepth;

  void main() {
    float across = vUv.x;
    float along = vUv.y;
    float time = uTime;

    // Broad, slow currents.
    float swell = sin(along * 1.4 - time * 0.9 + sin(across * 5.0 + time * 0.25) * 1.3);
    float fine = sin(along * 4.2 + time * 1.7 + across * 9.0 + swell * 0.8);

    vec3 col = mix(uDeep, uShallow, 0.36 + 0.20 * swell + 0.10 * fine);

    // Golden sunset reflection running down the middle of the river.
    float middle = 1.0 - smoothstep(0.10, 0.48, abs(across - 0.55 + 0.06 * sin(along * 0.8)));
    float glint = smoothstep(0.42, 0.9, sin(along * 3.1 - time * 1.4 + sin(across * 12.0 - time * 0.6) * 1.2) * 0.5 + 0.5);
    float glint2 = smoothstep(0.5, 0.95, sin(along * 6.3 + time * 2.0 + across * 17.0) * 0.5 + 0.5);
    col = mix(col, uSky, middle * (0.20 + 0.42 * glint));
    col += uSky * glint2 * 0.16 * middle;

    // Pale foam along the banks.
    float edge = smoothstep(0.50, 0.44, abs(across - 0.5));
    float foam = smoothstep(0.14, 0.02, min(across, 1.0 - across));
    col = mix(col, vec3(0.92, 0.90, 0.80), foam * (0.42 + 0.22 * fine));

    col = mix(col, uFogColor, smoothstep(uFogRange.x, uFogRange.y, vFogDepth) * 0.82);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FALL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uFoam;
  varying vec2 vUv;

  void main() {
    float streak = sin(vUv.x * 34.0 + sin(vUv.y * 8.0 + uTime * 2.4) * 1.8);
    streak = 0.5 + 0.5 * streak;
    float column = sin(vUv.x * 11.0 + 1.7);
    float drops = smoothstep(0.25, 0.95, fract(vUv.y * 5.0 + uTime * 2.2 + sin(vUv.x * 16.0) * 0.25));
    vec3 col = mix(uDeep, uFoam, 0.38 + 0.42 * streak * (0.6 + 0.4 * column) + drops * 0.2);
    float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float topFade = smoothstep(1.0, 0.9, vUv.y);
    float alpha = edge * (0.7 + 0.3 * streak) * (0.35 + 0.65 * topFade);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

function makeStrataColors() {
  return [
    '#44244f', '#652a51', '#8c3549', '#b04445', '#c9553f',
    '#dd6a41', '#e98349', '#f09e56', '#f5b96d',
  ].map((c) => new THREE.Color(c));
}

function makeTopColors() {
  return ['#f1a862', '#e99755', '#df884f', '#d47b4b'].map((c) => new THREE.Color(c));
}

function createSky(scene) {
  const group = new THREE.Group();
  group.name = 'sky';

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uMid: { value: new THREE.Color(PALETTE.skyMid) },
      uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uHaze: { value: new THREE.Color(PALETTE.skyHaze) },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: new THREE.Color('#ffd27a') },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 18), skyMat);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);

  // Retro sun disc (billboard-like) + soft halo.
  const sunMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERT,
    fragmentShader: SUN_FRAG,
    uniforms: {
      uTop: { value: new THREE.Color(PALETTE.sunTop) },
      uBottom: { value: new THREE.Color(PALETTE.sunBottom) },
      uStripe: { value: new THREE.Color('#7a2a6e') },
    },
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), sunMat);
  sun.renderOrder = -40;
  sun.frustumCulled = false;
  scene.add(sun);

  const haloMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    uniforms: { uColor: { value: new THREE.Color('#ff9a5e') } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), haloMat);
  halo.renderOrder = -45;
  halo.frustumCulled = false;
  scene.add(halo);

  // Low-poly sunset clouds as one instanced mesh.
  const rand = mulberry32(4711);
  const cloudClusters = [
    [-130, 92, -430, 1.15], [-52, 128, -470, 0.85], [64, 88, -430, 1.1],
    [-205, 80, -360, 0.8], [152, 108, -400, 0.95], [-18, 146, -520, 0.8],
    [248, 96, -140, 0.95], [275, 122, 130, 0.85], [-345, 102, 55, 1.0],
    [-300, 86, 250, 0.9], [66, 114, 460, 1.0], [310, 104, 280, 0.9],
    [-370, 130, -180, 0.8],
  ];
  const cloudColors = ['#ffd3a4', '#ffa39d', '#e78fbf', '#f8b58d', '#c991df', '#ffc193'].map(
    (c) => new THREE.Color(c),
  );
  const puffs = [];
  for (const [cx, cy, cz, cs] of cloudClusters) {
    const n = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const sx = (10 + rand() * 9) * cs * (k === 0 ? 1.25 : 0.85);
      const sy = (3.6 + rand() * 2.6) * cs;
      const sz = (8 + rand() * 5) * cs;
      const ox = (k === 0 ? 0 : (rand() - 0.5) * 28 * cs);
      const oy = (k === 0 ? 0 : (rand() - 0.25) * 5.5 * cs);
      const oz = (rand() - 0.5) * 10 * cs;
      puffs.push({
        pos: [cx + ox, cy + oy, cz + oz],
        scale: [sx, sy, sz],
        rot: rand() * TAU,
        color: cloudColors[Math.floor(rand() * cloudColors.length)],
      });
    }
  }
  const cloudMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshLambertMaterial({
      color: 0xffffff, emissive: 0x6a2a68, emissiveIntensity: 0.5, flatShading: true, fog: false,
    }),
    puffs.length,
  );
  const dummy = new THREE.Object3D();
  puffs.forEach((p, i) => {
    dummy.position.set(...p.pos);
    dummy.rotation.set(0.1, p.rot, 0.08);
    dummy.scale.set(...p.scale);
    dummy.updateMatrix();
    cloudMesh.setMatrixAt(i, dummy.matrix);
    cloudMesh.setColorAt(i, p.color);
  });
  cloudMesh.instanceMatrix.needsUpdate = true;
  cloudMesh.instanceColor.needsUpdate = true;
  cloudMesh.frustumCulled = false;
  scene.add(cloudMesh);

  // Stars, kept near the zenith and fading into the horizon glow.
  const starCount = 170;
  const starPos = new Float32Array(starCount * 3);
  const starColES = new Float32Array(starCount * 3);
  const starColors = [new THREE.Color('#ffffff'), new THREE.Color('#ffe9c4'), new THREE.Color('#bfe9ff')];
  for (let i = 0; i < starCount; i++) {
    const az = rand() * TAU;
    const el = 0.22 + Math.pow(rand(), 0.7) * 1.2;
    const r = 880;
    starPos[i * 3] = Math.cos(el) * Math.sin(az) * r;
    starPos[i * 3 + 1] = Math.sin(el) * r;
    starPos[i * 3 + 2] = Math.cos(el) * Math.cos(az) * r;
    const c = starColors[Math.floor(rand() * starColors.length)];
    const b = 0.45 + rand() * 0.55;
    starColES[i * 3] = c.r * b;
    starColES[i * 3 + 1] = c.g * b;
    starColES[i * 3 + 2] = c.b * b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColES, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.8,
      depthWrite: false, fog: false, toneMapped: false,
    }),
  );
  stars.frustumCulled = false;
  scene.add(stars);

  return { sky, sun, halo, stars };
}

function buildCanyonGeometries(track) {
  const M = 300;
  const frames = [];
  for (let i = 0; i < M; i++) frames.push(track.sampleAt((i / M) * track.length));

  const T = [0, 0.10, 0.22, 0.35, 0.48, 0.61, 0.73, 0.84, 0.93, 1.0];
  const K = T.length - 1;
  const STEP = 0.58;
  const LEAN = 7.4;
  const strata = makeStrataColors();
  const topColors = makeTopColors();
  const soup = new TriangleSoup();
  const rand = mulberry32(90210);
  const tmp = new THREE.Vector3();

  function station(f, side) {
    const u = f.u;
    const w = f.width;
    const H = wallHeight(u, side) + 0.45 * Math.sin(TAU * u * 27 + side * 1.3);
    const baseY = f.pos.y;
    const wave = (t) =>
      0.62 * Math.sin(TAU * u * 23 + t * 5.5 + side * 1.7) * (0.25 + t * 0.9) +
      0.32 * Math.sin(TAU * u * 41 + t * 3 + side * 2.2);
    const baseOff = (t) => w + LEAN * Math.pow(t, 1.5);
    const yAt = (t) => baseY - 1.6 + (H + 1.6) * t;
    const bot = [];
    const top = [];
    const yBot = [];
    const yTop = [];
    for (let j = 0; j < K; j++) {
      bot[j] = baseOff(T[j]) + j * STEP + wave(T[j]);
      top[j] = baseOff(T[j + 1]) + j * STEP + wave(T[j + 1]);
      yBot[j] = yAt(T[j]);
      yTop[j] = yAt(T[j + 1]);
    }
    return {
      f, u, w, H, baseY, bot, top, yBot, yTop,
      topOff: baseOff(1) + (K - 1) * STEP + wave(1),
      topY: yAt(1),
    };
  }

  function wallColor(j, u, side, alt) {
    const c = strata[j].clone();
    const k =
      1 +
      0.06 * Math.sin(TAU * u * 19 + j * 2.1 + side * 1.3) +
      (alt ? -0.04 : 0.025) +
      0.045 * Math.sin(TAU * u * 47 + j * 5 + side * 2.6);
    c.r = clamp(c.r * k + 0.035 * Math.sin(TAU * u * 7 + side * 2 + j * 1.4), 0, 1);
    c.g = clamp(c.g * k, 0, 1);
    c.b = clamp(c.b * k + (1 - k) * 0.10, 0, 1);
    return c;
  }

  function topColor(ring, u, side, alt) {
    const c = topColors[ring].clone();
    const k =
      1 +
      0.06 * Math.sin(TAU * u * 13 + ring * 1.7 + side) +
      (alt ? -0.035 : 0.02) +
      0.035 * Math.sin(TAU * u * 31 + ring * 3.1 + side * 2);
    c.multiplyScalar(k);
    return c;
  }

  function world(f, side, off, y) {
    return tmp.copy(f.pos).addScaledVector(f.right, side * off).setY(y).clone();
  }

  for (let i = 0; i < M; i++) {
    const f0 = frames[i];
    const f1 = frames[(i + 1) % M];
    const uMid = mod((i + 0.5) / M, 1);
    const u0 = f0.u;

    // Sand banks underneath the river (one ribbon across the corridor).
    const cols = [-1.07, -0.52, 0, 0.52, 1.07];
    const bankPalette = ['#b96f4c', '#d28a58', '#de9a63', '#c67c52'];
    for (let c = 0; c < cols.length - 1; c++) {
      const x00 = cols[c] * f0.width;
      const x01 = cols[c + 1] * f0.width;
      const x10 = cols[c] * f1.width;
      const x11 = cols[c + 1] * f1.width;
      const y0 = f0.pos.y - 1.55 + 0.08 * Math.sin(TAU * u0 * 23 + c);
      const y1 = f1.pos.y - 1.55 + 0.08 * Math.sin(TAU * f1.u * 23 + c);
      const a = new THREE.Vector3().copy(f0.pos).addScaledVector(f0.right, x00).setY(y0);
      const b = new THREE.Vector3().copy(f0.pos).addScaledVector(f0.right, x01).setY(y0);
      const d = new THREE.Vector3().copy(f1.pos).addScaledVector(f1.right, x10).setY(y1);
      const e = new THREE.Vector3().copy(f1.pos).addScaledVector(f1.right, x11).setY(y1);
      const cA = new THREE.Color(bankPalette[c]).multiplyScalar(0.9 + 0.12 * Math.sin(TAU * u0 * 11 + c * 2.2));
      const cB = cA.clone().multiplyScalar(0.94 + 0.08 * rand());
      soup.quad(a, b, e, d, cA, cB);
    }

    for (const side of [-1, 1]) {
      const s0 = station(f0, side);
      const s1 = station(f1, side);
      const P = (st, j, arr, yarr, k) => world(st.f, side, arr[j] + k, yarr[j]);

      // Layered, stepped canyon wall.
      for (let j = 0; j < K; j++) {
        const a = P(s0, j, s0.bot, s0.yBot, 0);
        const b = P(s1, j, s1.bot, s1.yBot, 0);
        const c = P(s1, j, s1.top, s1.yTop, 0);
        const d = P(s0, j, s0.top, s0.yTop, 0);
        const colA = wallColor(j, uMid, side, false);
        const colB = wallColor(j, uMid, side, true);
        if (side > 0) soup.quad(a, d, c, b, colA, colB);
        else soup.quad(a, b, c, d, colA, colB);

        // Terrace ledge between this band and the next one.
        if (j < K - 1) {
          const ni0 = P(s0, j, s0.top, s0.yTop, 0);
          const ni1 = P(s1, j, s1.top, s1.yTop, 0);
          const no0 = world(f0, side, s0.bot[j + 1], s0.yTop[j]);
          const no1 = world(f1, side, s1.bot[j + 1], s1.yTop[j]);
          const ledgeA = wallColor(j + 1, uMid, side, false).multiplyScalar(1.08);
          const ledgeB = ledgeA.clone().multiplyScalar(0.94);
          if (side > 0) soup.quad(ni0, no0, no1, ni1, ledgeA, ledgeB);
          else soup.quad(ni0, ni1, no1, no0, ledgeA, ledgeB);
        }
      }

      // Wide mesa top behind the rim.
      const extras = [0, 13, 30, 55];
      const lifts = [0, 1.0, 2.6, 2.0];
      const rings0 = [];
      const rings1 = [];
      for (let r = 0; r < extras.length; r++) {
        const wobble = r === 0 ? 0 : 0.8 * Math.sin(TAU * u0 * 9 + side * 1.8 + r * 2.1);
        const wobble1 = r === 0 ? 0 : 0.8 * Math.sin(TAU * f1.u * 9 + side * 1.8 + r * 2.1);
        const lift = r === 0 ? 0 : lifts[r] + 1.4 * Math.sin(TAU * u0 * 14 + side * 2.3 + r) + wobble;
        const lift1 = r === 0 ? 0 : lifts[r] + 1.4 * Math.sin(TAU * f1.u * 14 + side * 2.3 + r) + wobble1;
        rings0.push(world(f0, side, s0.topOff + extras[r], s0.topY + lift));
        rings1.push(world(f1, side, s1.topOff + extras[r], s1.topY + lift1));
      }
      for (let r = 0; r < extras.length - 1; r++) {
        const colA = topColor(r, uMid, side, false);
        const colB = topColor(r, uMid, side, true);
        if (side > 0) soup.quad(rings0[r], rings0[r + 1], rings1[r + 1], rings1[r], colA, colB);
        else soup.quad(rings0[r], rings1[r], rings1[r + 1], rings0[r + 1], colA, colB);
      }

      // Outer cliff skirt so distant views see solid mesas, not paper edges.
      const skirtCol = strata[5].clone().multiplyScalar(0.86);
      const skirtA = rings0[3];
      const skirtA1 = rings1[3];
      const skirtB = world(f0, side, s0.topOff + 59, s0.topY - 26);
      const skirtB1 = world(f1, side, s1.topOff + 59, s1.topY - 26);
      if (side > 0) soup.quad(skirtA, skirtB, skirtB1, skirtA1, skirtCol, skirtCol.clone().multiplyScalar(0.88));
      else soup.quad(skirtA, skirtA1, skirtB1, skirtB, skirtCol, skirtCol.clone().multiplyScalar(0.88));
    }
  }

  const canyonGeometry = soup.build();
  return { canyonGeometry, frames, M };
}

function buildRiver(track, M = 300) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= M; i++) {
    const s = (i / M) * track.length;
    const f = track.sampleAt(s);
    const u = f.u;
    const rc = riverCenter(u);
    const rh = riverHalfWidth(u);
    const y = f.pos.y - 0.84;
    const left = new THREE.Vector3().copy(f.pos).addScaledVector(f.right, rc - rh).setY(y);
    const right = new THREE.Vector3().copy(f.pos).addScaledVector(f.right, rc + rh).setY(y);
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    const v = (i / M) * (track.length / 15);
    uvs.push(0, v, 1, v);
    if (i < M) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWaterfall(track, stationIndex, M, side = 1) {
  // A narrow animated sheet hugging the canyon wall near the chosen station.
  const K = 9;
  const cols = 6;
  const span = 5.6; // arc-length width of the fall
  const centerS = (stationIndex / M) * track.length;
  const frames = [];
  for (let c = 0; c < cols; c++) {
    const s = centerS + ((c / (cols - 1)) - 0.5) * span;
    frames.push(track.sampleAt(s));
  }
  const positions = [];
  const uvs = [];
  const indices = [];
  const T = [0, 0.14, 0.3, 0.48, 0.66, 0.82, 1.0];
  for (let r = 0; r < T.length; r++) {
    const t = T[r];
    for (let c = 0; c < cols; c++) {
      const f = frames[c];
      const H = wallHeight(f.u, side) + 0.45 * Math.sin(TAU * f.u * 27 + side * 1.3);
      const y = f.pos.y - 1.0 + (H - 0.2) * t;
      const off = f.width + 7.4 * Math.pow(t, 1.5) + 0.5 * Math.sin(TAU * f.u * 23 + t * 5.5 + side * 1.7) + 1.8 * Math.pow(t, 2.4) - 0.95;
      const cBulge = 0.55 * Math.sin(((c / (cols - 1)) - 0.5) * Math.PI);
      const px = f.pos.x + f.right.x * side * (off - cBulge);
      const pz = f.pos.z + f.right.z * side * (off - cBulge);
      positions.push(px, y, pz);
      // uv.y = 0 at the top, 1 at the bottom gives the shader a natural flow.
      uvs.push(c / (cols - 1), 1 - t);
    }
  }
  for (let r = 0; r < T.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#1c8aa0') },
      uFoam: { value: new THREE.Color('#e8fbff') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;

  // A little misty pool where the fall lands.
  const f0 = track.sampleAt(centerS);
  const baseOff = f0.width - 3.2;
  const poolMat = new THREE.MeshBasicMaterial({
    color: '#d9fbff', transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const poolGroup = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.6 - k * 0.55, 18), poolMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.52 + k * 0.04;
    disc.scale.set(1, 0.72, 1);
    poolGroup.add(disc);
  }
  poolGroup.position.copy(f0.pos).addScaledVector(f0.right, side * baseOff);
  return { mesh, mat, poolGroup };
}

function createFinishGate(track, softTex) {
  const group = new THREE.Group();
  group.name = 'finish-gate';
  const f = track.frame0;
  const w = f.width;
  group.position.copy(f.pos);
  group.rotation.y = Math.atan2(-f.tangent.x, -f.tangent.z);

  const bodyMat = new THREE.MeshLambertMaterial({ color: '#1b123e' });
  const goldMat = new THREE.MeshBasicMaterial({ color: PALETTE.gold, toneMapped: false });
  const cyanMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan, toneMapped: false });
  const checker = createCheckerTexture();
  const checkerMat = new THREE.MeshBasicMaterial({ map: checker, toneMapped: false });
  const stripChecker = createCheckerStripTexture();
  const stripMat = new THREE.MeshBasicMaterial({ map: stripChecker, toneMapped: false });

  // Pylons.
  const pylonGeo = new THREE.BoxGeometry(1.35, 33.2, 1.8);
  const collarGeo = new THREE.BoxGeometry(1.62, 0.34, 2.06);
  const lampGeo = new THREE.OctahedronGeometry(1.0, 0);
  for (const side of [-1, 1]) {
    const x = side * (w - 0.5);
    const pylon = new THREE.Mesh(pylonGeo, bodyMat);
    pylon.position.set(x, 15.0, 0);
    group.add(pylon);
    for (let k = 0; k < 7; k++) {
      const collar = new THREE.Mesh(collarGeo, k % 2 === 0 ? goldMat : cyanMat);
      collar.position.set(x, 3.4 + k * 4.5, 0);
      group.add(collar);
    }
    const lamp = new THREE.Mesh(lampGeo, goldMat);
    lamp.position.set(x, 32.6, 0);
    lamp.scale.setScalar(1.1);
    group.add(lamp);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: softTex, color: '#ffd45c', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85, toneMapped: false,
      }),
    );
    glow.position.set(x, 32.6, 0);
    glow.scale.setScalar(7.5);
    group.add(glow);
  }

  // Checkered crossbeam.
  const beamGeo = new THREE.BoxGeometry(w * 2 + 1.4, 2.5, 1.95);
  const beamMats = [bodyMat, bodyMat, bodyMat, bodyMat, checkerMat, checkerMat];
  const beam = new THREE.Mesh(beamGeo, beamMats);
  beam.position.set(0, 31.5, 0);
  group.add(beam);

  // Illuminated banner hanging below the crossbeam (faces incoming jets).
  const bannerTex = createBannerTexture();
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(15.6, 3.9),
    new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false }),
  );
  banner.position.set(0, 28.25, 1.02);
  group.add(banner);

  // Start/finish checker line on the canyon floor.
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 + 5, 2.7), stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, -1.30, 0.2);
  group.add(strip);

  return group;
}

function createRings(track) {
  const defs = [
    [0.072, -3.0, 12.6], [0.175, 5.5, 15.4], [0.292, 1.5, 9.8],
    [0.408, -5.0, 15.0], [0.522, 4.0, 11.2], [0.635, -4.0, 16.8],
    [0.745, 3.0, 10.6], [0.855, -2.5, 14.2], [0.948, 3.5, 16.0],
  ];
  const goldMat = new THREE.MeshBasicMaterial({ color: '#ffd45c', toneMapped: false });
  const cyanMat = new THREE.MeshBasicMaterial({ color: '#65f4ff', toneMapped: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: '#fff4dc', toneMapped: false });
  const mainGeo = new THREE.TorusGeometry(3.0, 0.30, 8, 32);
  const outerGeo = new THREE.TorusGeometry(3.48, 0.11, 6, 32);
  const studGeo = new THREE.OctahedronGeometry(0.42, 0);
  const q = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  return defs.map(([u, x0, h0], index) => {
    const f = track.sampleAt(u * track.length);
    const x = clamp(x0, -(f.width - 6.2), f.width - 6.2);
    const h = clamp(h0, 7.2, 18.8);
    const center = placeInCorridor(f, x, h);
    const group = new THREE.Group();
    group.position.copy(center);
    q.setFromUnitVectors(zAxis, f.tangent);
    group.quaternion.copy(q);

    const main = new THREE.Mesh(mainGeo, goldMat);
    group.add(main);
    const outer = new THREE.Mesh(outerGeo, cyanMat);
    outer.userData.spin = index % 2 === 0 ? 1 : -1;
    group.add(outer);
    for (let k = 0; k < 4; k++) {
      const angle = (k / 4) * TAU + Math.PI / 4;
      const stud = new THREE.Mesh(studGeo, coreMat);
      stud.position.set(Math.cos(angle) * 3.48, Math.sin(angle) * 3.48, 0);
      stud.scale.setScalar(0.72);
      group.add(stud);
    }
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 9.6),
      new THREE.MeshBasicMaterial({
        color: '#ffb347', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      }),
    );
    halo.position.z = -0.15;
    group.add(halo);
    return {
      index, s: mod(u, 1) * track.length, x, h, group, main, outer, center, active: true, passedAt: -99,
    };
  });
}

function createRimRocks(track, frames) {
  const rand = mulberry32(1337);
  const M = frames.length;
  const geo = new THREE.CylinderGeometry(0.66, 1.0, 1, 6, 2);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const count = 150;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const palette = ['#d8754e', '#c46048', '#e58e58', '#a84c4d', '#efa45f', '#8b3d55'].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const fi = Math.floor(rand() * M);
    const f = frames[fi];
    const side = rand() < 0.5 ? -1 : 1;
    const u = f.u;
    const H = wallHeight(u, side);
    const out = 13 + Math.pow(rand(), 1.35) * 37;
    const radius = (rand() < 0.22 ? 1.1 : 2.0) + rand() * 2.8;
    const height = (rand() < 0.22 ? 12 : 5) + rand() * 11;
    const jitter = (rand() - 0.5) * 9;
    const x = f.pos.x + f.right.x * side * (f.width + out) + f.tangent.x * jitter;
    const z = f.pos.z + f.right.z * side * (f.width + out) + f.tangent.z * jitter;
    const lift = 1.0 + 1.8 * Math.sin(TAU * u * 14 + side * 2.3 + 0.3) + out * 0.03;
    dummy.position.set(x, f.pos.y + H + lift + height * 0.5 - 0.8, z);
    dummy.rotation.set((rand() - 0.5) * 0.08, rand() * TAU, (rand() - 0.5) * 0.08);
    dummy.scale.set(radius, height, radius * (0.82 + rand() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const c = palette[Math.floor(rand() * palette.length)].clone();
    c.multiplyScalar(0.9 + rand() * 0.18);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createBoulders(track, M = 300) {
  const rand = mulberry32(555);
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const count = 44;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const palette = ['#bd6849', '#d07c52', '#a24a48', '#e0935d'].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const s = rand() * track.length;
    const f = track.sampleAt(s);
    const side = rand() < 0.5 ? -1 : 1;
    const w = f.width;
    const edge = rand() < 0.6;
    const x = edge
      ? side * (w - 1.6 - rand() * 2.8)
      : riverCenter(f.u) + side * (riverHalfWidth(f.u) + 0.6 + rand() * 1.8);
    const scale = 0.65 + rand() * 1.55;
    dummy.position.copy(f.pos).addScaledVector(f.right, x);
    dummy.position.y = f.pos.y - 1.15 + scale * 0.48;
    dummy.rotation.set(rand() * 2, rand() * TAU, rand() * 2);
    dummy.scale.set(scale * (0.8 + rand() * 0.5), scale * (0.7 + rand() * 0.5), scale * (0.8 + rand() * 0.5));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const c = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.9 + rand() * 0.15);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createFarMesas() {
  const rand = mulberry32(24680);
  const geo = new THREE.CylinderGeometry(0.68, 1.0, 1, 7, 2);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const count = 72;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const palette = ['#c65c4d', '#a94954', '#db7958', '#7c3f63', '#e18e66', '#b2544c', '#8f4060'].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + (rand() - 0.5) * 0.25;
    const dist = 0.86 + rand() * 0.55;
    const rx = 310 * dist;
    const rz = 370 * dist;
    const x = WORLD_CENTER.x + Math.cos(a) * rx;
    const z = WORLD_CENTER.y + Math.sin(a) * rz;
    const spire = i % 6 === 0;
    const radius = spire ? 6 + rand() * 7 : 18 + rand() * 24;
    const height = spire ? 80 + rand() * 70 : 42 + rand() * 85;
    dummy.position.set(x, -14 + height * 0.5, z);
    dummy.rotation.set((rand() - 0.5) * 0.05, rand() * TAU, (rand() - 0.5) * 0.05);
    dummy.scale.set(radius, height, radius * (0.8 + rand() * 0.5));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const c = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.86 + rand() * 0.22);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function createEnvironment(scene, renderer, track) {
  const softTex = createSoftCircleTexture();

  // Scene mood: warm dusk fog + bright sunset key light.
  scene.fog = new THREE.Fog(new THREE.Color(PALETTE.fog), 170, 590);
  const hemi = new THREE.HemisphereLight(0xffa3cf, 0x2b173f, 1.22);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffb36e, 3.05);
  sunLight.position.copy(SUN_DIR).multiplyScalar(180);
  sunLight.target.position.set(WORLD_CENTER.x, 10, WORLD_CENTER.y);
  scene.add(sunLight, sunLight.target);

  // Distant desert floor and far buttes.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1400, 48),
    new THREE.MeshLambertMaterial({ color: PALETTE.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -14;
  scene.add(ground);
  const farMesas = createFarMesas();
  scene.add(farMesas);

  const sky = createSky(scene);

  // Canyon, river, and decoration.
  const { canyonGeometry, frames, M } = buildCanyonGeometries(track);
  const canyonMat = new THREE.MeshLambertMaterial({
    vertexColors: true, flatShading: true, side: THREE.DoubleSide,
  });
  const canyon = new THREE.Mesh(canyonGeometry, canyonMat);
  canyon.frustumCulled = false;
  scene.add(canyon);

  const rimRocks = createRimRocks(track, frames);
  scene.add(rimRocks);
  const boulders = createBoulders(track, M);
  scene.add(boulders);

  const riverGeo = buildRiver(track, M);
  const riverMat = new THREE.ShaderMaterial({
    vertexShader: RIVER_VERT,
    fragmentShader: RIVER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(PALETTE.riverDeep) },
      uShallow: { value: new THREE.Color(PALETTE.riverShallow) },
      uSky: { value: new THREE.Color(PALETTE.riverSky) },
      uFogColor: { value: new THREE.Color(PALETTE.fog) },
      uFogRange: { value: new THREE.Vector2(170, 590) },
    },
    side: THREE.DoubleSide,
  });
  const river = new THREE.Mesh(riverGeo, riverMat);
  river.frustumCulled = false;
  scene.add(river);

  const waterfall = buildWaterfall(track, 28, M, 1);
  scene.add(waterfall.mesh, waterfall.poolGroup);

  const gate = createFinishGate(track, softTex);
  scene.add(gate);

  const rings = createRings(track);
  rings.forEach((r) => scene.add(r.group));

  function update(time, camera) {
    sky.sky.position.copy(camera.position);
    sky.stars.position.copy(camera.position);
    sky.sun.position.copy(camera.position).addScaledVector(SUN_DIR, 640);
    sky.sun.quaternion.copy(camera.quaternion);
    sky.halo.position.copy(camera.position).addScaledVector(SUN_DIR, 630);
    sky.halo.quaternion.copy(camera.quaternion);
    riverMat.uniforms.uTime.value = time;
    waterfall.mat.uniforms.uTime.value = time;
    for (const r of rings) {
      if (!r.group.visible) continue;
      const pulse = 1 + 0.035 * Math.sin(time * 3.1 + r.index * 1.7);
      r.group.scale.setScalar(pulse);
      r.outer.rotation.z += 0.008 * r.outer.userData.spin;
    }
  }

  return { update, rings, softTex, sunLight, hemi, gate, waterfall };
}
