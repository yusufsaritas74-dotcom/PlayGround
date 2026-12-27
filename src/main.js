import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  loadGameAssets,
  tiled,
  instanceVariant,
  ASSET_CREDITS,
  ASSET_REGISTRY,
  loadOptionalGLB
} from './assets.js';
import {
  createForestFloorCanvas,
  createGroundRoughnessCanvas,
  createPondRoughnessCanvas,
  createContactShadowCanvas,
  createSoftPuffCanvas,
  createGlowDotCanvas
} from './forest.js';

/* ————————————————————————————————————————————————————————————————
   7 — Planar reflection: custom Reflector shader for the forest bog pond.
   A mirrored camera fills a render target; open water is distorted by
   travelling ripples, while algae / duckweed mats (from the pond mask) stay
   matte green and break up the reflection.
———————————————————————————————————————————————————————————————— */
const bogWaterShader = {
  name: 'BogWaterReflectionShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tMask: { value: null },
    time: { value: 0 },
    fogColor: { value: new THREE.Color('#c7b28c') },
    fogDensity: { value: 0.005 },
    sunDir: { value: new THREE.Vector3(-0.7, 0.35, 0.5).normalize() },
    sunColor: { value: new THREE.Color('#ffcf8a') }
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vMaskUv;
    varying vec3 vWorldPos;
    void main() {
      vMaskUv = uv;
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tMask;
    uniform float time;
    uniform vec3 fogColor;
    uniform float fogDensity;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    varying vec4 vUv;
    varying vec2 vMaskUv;
    varying vec3 vWorldPos;

    void main() {
      vec2 maskUv = vMaskUv * 2.0;
      float mask = texture2D(tMask, maskUv).r;
      // Dark mask = open water; pale patches = algae / floating needles.
      float open = 1.0 - smoothstep(0.16, 0.72, mask);

      // Travelling ripples distort the planar reflection.
      float r1 = sin(vWorldPos.x * 2.3 + time * 0.95) * cos(vWorldPos.z * 1.9 - time * 0.72);
      float r2 = sin((vWorldPos.x + vWorldPos.z) * 3.7 - time * 1.3);
      float r3 = sin(vWorldPos.z * 5.1 + time * 1.6);
      vec2 wob = vec2(r1 + r3 * 0.4, r2) * 0.0021;
      vec4 proj = vUv;
      proj.x += wob.x * proj.w;
      proj.y += wob.y * proj.w;
      vec3 refl = texture2DProj(tDiffuse, proj).rgb;
      refl *= mix(vec3(0.70, 0.78, 0.62), color, 0.55);

      vec3 V = normalize(cameraPosition - vWorldPos);
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.4);

      // Murky forest-bog body colour vs. green algae mats.
      vec3 body = vec3(0.055, 0.052, 0.03) + vec3(0.042, 0.045, 0.02) * (0.4 + 0.6 * fres);
      vec3 algae = vec3(0.13, 0.17, 0.07);
      vec3 base = mix(body, algae, (1.0 - open) * 0.7);

      float mirror = clamp(open * (0.22 + 0.4 * fres) + 0.05, 0.0, 0.72);
      vec3 col = mix(base, refl * 0.78 + body * 0.3, mirror);

      // Low-sun sparkle across open water.
      float glint = pow(max(0.0, sin(vWorldPos.x * 8.4 + time * 2.1) * sin(vWorldPos.z * 7.7 - time * 1.7)), 16.0);
      col += sunColor * glint * open * 0.28;
      col += vec3(0.045, 0.04, 0.028) * max(0.0, r1) * fres;

      float dist = length(vWorldPos - cameraPosition);
      float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
      col = mix(col, fogColor, clamp(fogF, 0.0, 1.0));

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `
};

/* ————————————————————————————————————————————————————————————————
   Helpers & constants
———————————————————————————————————————————————————————————————— */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const randRange = (a, b) => a + Math.random() * (b - a);

const isTouch = matchMedia('(pointer:coarse)').matches;
const isCompact = innerWidth < 700;
const query = new URLSearchParams(location.search);
const forceLite = query.has('lite') || query.get('quality') === 'low';
const forceHigh = query.get('quality') === 'high';

// Detect software rasterizers (SwiftShader / llvmpipe) so low-power devices get
// a responsive experience instead of a slideshow. `?quality=high` overrides it.
function detectSoftwareRenderer() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(
      info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
const softwareGPU = detectSoftwareRenderer();
const lowPower = forceLite || (!forceHigh && (isTouch || softwareGPU));

// Forest map expanded to a 204 × 232 m drivable basin inside a 230 × 260 m terrain.
const WORLD = { minX: -102, maxX: 102, minZ: -154, maxZ: 78 };
const TERRAIN = { minX: -115, maxX: 115, minZ: -168, maxZ: 92 };
const TERRAIN_CX = (TERRAIN.minX + TERRAIN.maxX) / 2;
const TERRAIN_CZ = (TERRAIN.minZ + TERRAIN.maxZ) / 2;
const TERRAIN_W = TERRAIN.maxX - TERRAIN.minX;
const TERRAIN_D = TERRAIN.maxZ - TERRAIN.minZ;
const START = { x: -6, z: 48, yaw: -0.1 };
const SCOUT_START = { x: 64, z: -150, yaw: Math.PI * 0.82 };
const BOG = { x: 4, z: -46, radius: 19 };
// Ranger cabins & campsites scattered along the trail (Sketchfab log cabin instances).
const CABIN_SITES = [
  { x: -19, z: 25, rot: 0.72, scale: 1.4, name: 'PINE HOLLOW' },
  { x: 34, z: -106, rot: -0.86, scale: 1.5, name: 'BOG EDGE' },
  { x: -31, z: -86, rot: 2.15, scale: 1.32, name: 'RIDGE CAMP' }
];
const WHEEL_R = 0.5;
const WHEEL_Y = 0.5;
const WHEELBASE = 2.8;
const TRACK = 1.9;
const GRAVITY = 9.81;

const WHEEL_DEFS = [
  { lx: -0.95, lz: -1.42, front: true, left: true, load: 0.27 },
  { lx: 0.95, lz: -1.42, front: true, left: false, load: 0.27 },
  { lx: -0.95, lz: 1.38, front: false, left: true, load: 0.23 },
  { lx: 0.95, lz: 1.38, front: false, left: false, load: 0.23 }
];

/* ————————————————————————————————————————————————————————————————
   Terrain functions & trail spline
———————————————————————————————————————————————————————————————— */
function bogDist(x, z) {
  return Math.hypot(x - BOG.x, z - BOG.z);
}
function bogWet(x, z) {
  return 1 - smoothstep(9, 23, bogDist(x, z));
}
function groundY(x, z) {
  const bd = bogDist(x, z);
  const t = Math.max(0, 1 - bd / BOG.radius);
  // Low earth berm ringing the bog keeps water tucked in the basin.
  const rim = Math.exp(-Math.pow((bd - BOG.radius - 1.5) / 7, 2));
  return (
    0.55 * Math.sin(x * 0.075) +
    0.38 * Math.sin(z * 0.09) +
    0.22 * Math.sin((x + z) * 0.16) +
    0.95 * Math.sin(x * 0.026 + 0.6) * Math.cos(z * 0.023) +
    0.42 * Math.sin(x * 0.034 - z * 0.029) +
    rim * 0.5 -
    3.4 * Math.pow(t, 1.15)
  );
}
const WATER_Y = groundY(BOG.x, BOG.z) + 1.08;

const trailCurve = new THREE.CatmullRomCurve3(
  [
    [-8, 0, 68],
    [-5, 0, 56],
    [-3, 0, 46],
    [1, 0, 35],
    [4, 0, 24],
    [8, 0, 13],
    [13, 0, 2],
    [18, 0, -10],
    [22, 0, -23],
    [22.5, 0, -35],
    [18, 0, -46],
    [12, 0, -57],
    [4, 0, -67],
    [-5, 0, -79],
    [-12, 0, -93],
    [-8, 0, -106],
    [4, 0, -116],
    [20, 0, -122],
    [38, 0, -129],
    [54, 0, -139],
    [64, 0, -150]
  ].map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  false,
  'catmullrom',
  0.5
);
const trailPath = trailCurve.getSpacedPoints(400).map((p) => ({ x: p.x, z: p.z }));

function trailDist(x, z) {
  let best = 1e9;
  for (let i = 0; i < trailPath.length; i += 2) {
    const dx = x - trailPath[i].x;
    const dz = z - trailPath[i].z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
function trailFactor(x, z) {
  return 1 - smoothstep(1.9, 4.6, trailDist(x, z));
}

/* Churned-mud field: remembers ruts so re-driving a line is softer and messier */
const CH_W = 112;
const CH_H = 128;
const CH_MINX = -112;
const CH_MINZ = -162;
const CH_CELL = 2;
const churnGrid = new Float32Array(CH_W * CH_H);

function churnSample(x, z) {
  const fx = (x - CH_MINX) / CH_CELL - 0.5;
  const fz = (z - CH_MINZ) / CH_CELL - 0.5;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= CH_W - 1 || iz >= CH_H - 1) return 0;
  const tx = clamp(fx - ix, 0, 1);
  const tz = clamp(fz - iz, 0, 1);
  const i = iz * CH_W + ix;
  return (
    (churnGrid[i] * (1 - tx) + churnGrid[i + 1] * tx) * (1 - tz) +
    (churnGrid[i + CH_W] * (1 - tx) + churnGrid[i + CH_W + 1] * tx) * tz
  );
}
function churnAdd(x, z, amount) {
  const fx = (x - CH_MINX) / CH_CELL - 0.5;
  const fz = (z - CH_MINZ) / CH_CELL - 0.5;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  for (let oz = -1; oz <= 1; oz++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cz = iz + oz;
      if (cx < 0 || cz < 0 || cx >= CH_W || cz >= CH_H) continue;
      const dx = cx - fx;
      const dz = cz - fz;
      const w = Math.max(0, 1 - (dx * dx + dz * dz) / 2.2);
      if (w > 0) {
        const idx = cz * CH_W + cx;
        churnGrid[idx] = Math.min(1.5, churnGrid[idx] + amount * w);
      }
    }
  }
}
function churnDecay(factor) {
  for (let i = 0; i < churnGrid.length; i++) churnGrid[i] *= factor;
}

/* ————————————————————————————————————————————————————————————————
   Game state & DOM
———————————————————————————————————————————————————————————————— */
const sceneCanvas = $('#scene');
const held = new Set();
let paused = false;
let complete = false;
let winch = false;
let audioMuted = false;
let cameraYaw = 0;
let cameraLift = 0;
let time = 0;
let lastHud = 0;
let lastFrame = performance.now();
let toastTimer = null;
let stuckToastShown = false;

const player = {
  x: START.x,
  z: START.z,
  yaw: START.yaw,
  vx: 0,
  vz: 0,
  vf: 0,
  vl: 0,
  yawRate: 0,
  steer: 0,
  locked: false,
  pitch: 0,
  roll: 0,
  sink: 0,
  wet: 0,
  churn: 0,
  trail: 0,
  slip: 0,
  mu: 0.9,
  mudiness: 0,
  stuck: 0,
  wheels: WHEEL_DEFS.map((d) => ({
    ...d,
    x: 0,
    z: 0,
    ground: 0,
    turf: 0,
    bog: 0,
    wet: 0,
    churn: 0,
    trail: 0,
    muBase: 0.9,
    muEff: 0.9,
    sink: 0,
    slip: 0,
    spin: 0,
    spinVel: 0,
    inWater: false,
    wasInWater: false,
    emit: 0,
    lastStampX: 1e9,
    lastStampZ: 1e9
  }))
};
const npc = {
  x: SCOUT_START.x,
  z: SCOUT_START.z,
  yaw: SCOUT_START.yaw,
  pitch: 0,
  roll: 0,
  dist: 36,
  wheelSpin: 0
};

const ui = {
  loading: $('#loading'),
  loadingBar: $('#loadingBar'),
  loadingPercent: $('#loadingPercent'),
  loadingStatus: $('#loadingStatus'),
  toast: $('#toast'),
  stuckAlert: $('#stuckAlert'),
  centerMessage: $('#centerMessage'),
  completeScreen: $('#completeScreen'),
  creditsPanel: $('#creditsPanel'),
  creditsList: $('#creditsList'),
  gear: $('#gear'),
  speed: $('#speed'),
  rpm: $('#rpm'),
  rpmBar: $('#rpmBar'),
  heading: $('#heading'),
  compassNeedle: $('#compassNeedle'),
  objectiveArrow: $('#objectiveArrow'),
  traction: $('#traction'),
  diffState: $('#diffState'),
  diffBtn: $('#diffBtn'),
  diffLed: $('#diffLed'),
  winchBtn: $('#winchBtn'),
  winchBtnLabel: $('#winchBtnLabel'),
  winchHud: $('#winchHud'),
  winchText: $('#winchText'),
  tension: $('#tension'),
  tensionBar: $('#tensionBar'),
  terrainName: $('#terrainName'),
  terrainGlyph: $('#terrainGlyph'),
  gripValue: $('#gripValue'),
  surfaceDetail: $('#surfaceDetail'),
  objectiveText: $('#objectiveText'),
  objectiveSmall: $('.objective small'),
  objective: $('.objective'),
  missionState: $('#missionState'),
  progressBar: $('#progressBar'),
  condition: $('.condition'),
  soundBtn: $('#soundBtn'),
  minimap: $('#minimap')
};
const mapCtx = ui.minimap.getContext('2d');

function showToast(text) {
  const t = ui.toast;
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

function toggleDiff() {
  if (paused || complete) return;
  wakeAudio();
  player.locked = !player.locked;
  ui.diffState.textContent = player.locked ? 'ON' : 'OFF';
  ui.diffState.classList.toggle('off', !player.locked);
  ui.diffLed.classList.toggle('active', player.locked);
  ui.diffBtn.classList.toggle('active', player.locked);
  showToast(player.locked ? 'DIFFERENTIAL LOCK ENGAGED' : 'DIFFERENTIAL LOCK RELEASED');
}

function toggleWinch() {
  if (paused || complete) return;
  wakeAudio();
  if (winch) {
    winch = false;
    ui.winchHud.classList.remove('active');
    ui.winchBtn.classList.remove('active');
    ui.winchBtnLabel.innerHTML = 'DEPLOY WINCH<small>E</small>';
    ui.winchText.textContent = 'LINE RETRACTED';
    ui.tension.textContent = '—';
    ui.tensionBar.style.width = '0%';
    showToast('WINCH LINE RETRACTED');
    return;
  }
  const d = Math.hypot(npc.x - player.x, npc.z - player.z);
  if (d > 32) {
    showToast(`TOO FAR — ${Math.ceil(d - 32)} M OUT OF RANGE`);
    return;
  }
  winch = true;
  npc.dist = d;
  ui.winchHud.classList.add('active');
  ui.winchBtn.classList.add('active');
  ui.winchBtnLabel.innerHTML = 'RELEASE WINCH<small>E</small>';
  showToast('ANCHOR LOCKED · WINCH ENGAGED');
  playSquelch(0.9);
}

function pause(value = !paused) {
  paused = value;
  ui.centerMessage.classList.toggle('visible', paused);
  if (paused) {
    held.clear();
    accumulator = 0;
    $$('.key.pressed').forEach((b) => b.classList.remove('pressed'));
  } else {
    lastFrame = performance.now();
    accumulator = 0;
  }
}

function resetTruck() {
  if (paused || complete) return;
  winch = false;
  ui.winchHud.classList.remove('active');
  ui.winchBtn.classList.remove('active');
  ui.winchBtnLabel.innerHTML = 'DEPLOY WINCH<small>E</small>';
  ui.winchText.textContent = 'READY · WITHIN RANGE';
  ui.tension.textContent = '—';
  ui.tensionBar.style.width = '0%';
  player.x = START.x;
  player.z = START.z;
  player.yaw = START.yaw;
  player.vx = player.vz = player.vf = player.vl = player.yawRate = 0;
  player.steer = 0;
  player.pitch = player.roll = 0;
  player.sink = 0;
  player.wet = 0;
  player.churn = 0;
  player.trail = 0;
  player.slip = 0;
  player.mu = 0.9;
  player.mudiness = 0;
  player.stuck = 0;
  player.wheels.forEach((w) => {
    w.slip = 0;
    w.sink = 0;
    w.spinVel = 0;
    w.inWater = false;
    w.wasInWater = false;
    w.lastStampX = 1e9;
    w.lastStampZ = 1e9;
  });
  npc.x = SCOUT_START.x;
  npc.z = SCOUT_START.z;
  npc.yaw = SCOUT_START.yaw;
  npc.pitch = 0;
  npc.roll = 0;
  npc.wheelSpin = 0;
  npc.dist = Math.hypot(npc.x - player.x, npc.z - player.z);
  cameraYaw = 0;
  cameraLift = 0;
  stuckToastShown = false;
  accumulator = 0;
  churnGrid.fill(0);
  paintMudBase();
  mudDirty = true;
  ui.stuckAlert.classList.remove('visible');
  updateMudOnTruck(true);
  updateTruckVisual(0);
  updateScout(0);
  updateCamera(0);
  updateSun();
  updateWinchCable();
  updateHud(performance.now() + 500);
  showToast('RUN RESET · VEHICLE & SCOUT BACK AT START');
  lastFrame = performance.now();
}

function toggleSound() {
  wakeAudio();
  audioMuted = !audioMuted;
  if (audio.master) {
    audio.master.gain.setTargetAtTime(audioMuted ? 0 : 0.85, audio.ctx.currentTime, 0.08);
  }
  ui.soundBtn.style.color = audioMuted ? '#aab4a8' : 'var(--lime)';
  showToast(audioMuted ? 'FIELD AUDIO MUTED' : 'FIELD AUDIO ACTIVE');
}

function toggleCredits() {
  ui.creditsPanel.classList.toggle('visible');
}

function completeMission() {
  if (complete) return;
  complete = true;
  winch = false;
  player.vx = player.vz = player.vf = 0;
  ui.winchHud.classList.remove('active');
  ui.winchBtn.classList.remove('active');
  ui.winchBtnLabel.innerHTML = 'DEPLOY WINCH<small>E</small>';
  ui.stuckAlert.classList.remove('visible');
  ui.missionState.textContent = 'RECOVERY COMPLETE';
  ui.progressBar.style.width = '100%';
  ui.objectiveText.textContent = 'Scout recovered safely';
  ui.objectiveSmall.textContent = 'OBJECTIVE · COMPLETE';
  ui.completeScreen.classList.add('visible');
  playSquelch(1.4);
}

/* ————————————————————————————————————————————————————————————————
   Dynamic audio (engine, mud texture, winch, splashes)
———————————————————————————————————————————————————————————————— */
const audio = {
  ctx: null,
  master: null,
  engineGain: null,
  engineOscA: null,
  engineOscB: null,
  engineFilter: null,
  mudGain: null,
  mudFilter: null,
  winchGain: null,
  winchOsc: null,
  noiseBuffer: null
};
let lastSquelch = 0;

function makeNoiseBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  return buffer;
}

function wakeAudio() {
  if (!audio.ctx) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const master = ctx.createGain();
      master.gain.value = audioMuted ? 0 : 0.85;
      master.connect(ctx.destination);

      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;
      engineFilter.Q.value = 0.9;
      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      const engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 55;
      const engineOscB = ctx.createOscillator();
      engineOscB.type = 'square';
      engineOscB.frequency.value = 27.5;
      const engineSubGain = ctx.createGain();
      engineSubGain.gain.value = 0.45;
      engineOscA.connect(engineFilter);
      engineOscB.connect(engineSubGain);
      engineSubGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      const noiseBuffer = makeNoiseBuffer(ctx);
      const mudSource = ctx.createBufferSource();
      mudSource.buffer = noiseBuffer;
      mudSource.loop = true;
      const mudFilter = ctx.createBiquadFilter();
      mudFilter.type = 'bandpass';
      mudFilter.frequency.value = 380;
      mudFilter.Q.value = 0.85;
      const mudGain = ctx.createGain();
      mudGain.gain.value = 0;
      mudSource.connect(mudFilter);
      mudFilter.connect(mudGain);
      mudGain.connect(master);

      const winchOsc = ctx.createOscillator();
      winchOsc.type = 'sawtooth';
      winchOsc.frequency.value = 92;
      const winchFilter = ctx.createBiquadFilter();
      winchFilter.type = 'bandpass';
      winchFilter.frequency.value = 420;
      winchFilter.Q.value = 1.6;
      const winchGain = ctx.createGain();
      winchGain.gain.value = 0;
      winchOsc.connect(winchFilter);
      winchFilter.connect(winchGain);
      winchGain.connect(master);

      engineOscA.start();
      engineOscB.start();
      mudSource.start();
      winchOsc.start();

      Object.assign(audio, {
        ctx,
        master,
        engineGain,
        engineOscA,
        engineOscB,
        engineFilter,
        mudGain,
        mudFilter,
        winchGain,
        winchOsc,
        noiseBuffer
      });
    } catch {
      /* Audio is optional; gameplay continues silently. */
    }
  }
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
}

function playSquelch(intensity = 1) {
  if (!audio.ctx || !audio.noiseBuffer || audioMuted) return;
  if (time - lastSquelch < 0.2) return;
  lastSquelch = time;
  try {
    const ctx = audio.ctx;
    const src = ctx.createBufferSource();
    src.buffer = audio.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 240 + Math.random() * 280;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const amp = clamp(0.085 * intensity, 0.01, 0.24);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(amp, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    src.start(t, Math.random() * 1.1, 0.34);
  } catch {
    /* ignore transient audio errors */
  }
}

function updateAudio() {
  if (!audio.ctx) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const throttle = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0);
  const speed = Math.abs(player.vf);
  const rpm = clamp(900 + speed * 300 + Math.abs(throttle) * 900 + player.slip * 1250, 900, 6200);
  const norm = (rpm - 900) / 5300;
  audio.engineOscA.frequency.setTargetAtTime(46 + norm * 104 + speed * 1.1, t, 0.05);
  audio.engineOscB.frequency.setTargetAtTime(23 + norm * 52, t, 0.06);
  audio.engineFilter.frequency.setTargetAtTime(220 + norm * 950 + Math.abs(throttle) * 260, t, 0.07);
  audio.engineGain.gain.setTargetAtTime(0.016 + Math.abs(throttle) * 0.034 + norm * 0.02, t, 0.08);

  const mudActivity = clamp(speed * 0.14 + player.slip * 0.85 + player.wet * Math.min(1, speed) * 0.35, 0, 1.4);
  const groundMul = player.wet > 0.06 || player.trail > 0.3 ? 1 : 0.32;
  audio.mudGain.gain.setTargetAtTime(mudActivity * 0.075 * groundMul, t, 0.07);
  audio.mudFilter.frequency.setTargetAtTime(240 + player.wet * 430 + player.slip * 700, t, 0.09);

  audio.winchGain.gain.setTargetAtTime(winch ? 0.02 : 0, t, 0.09);
  if (winch) audio.winchOsc.frequency.setTargetAtTime(86 + clamp(npc.dist, 0, 32) * 1.4, t, 0.08);
}

/* ————————————————————————————————————————————————————————————————
   Input
———————————————————————————————————————————————————————————————— */
function normalizeKey(e) {
  const k = e.key === ' ' ? ' ' : e.key.toLowerCase();
  return { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' }[k] || k;
}

window.addEventListener('keydown', (e) => {
  const key = normalizeKey(e);
  if (['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key) || key === 'arrowup') {
    e.preventDefault();
  }
  if (['w', 'a', 's', 'd', ' ', 'e', 'r', 'p', 'm', 'escape'].includes(key)) wakeAudio();
  if (key === 'escape' && ui.creditsPanel.classList.contains('visible')) {
    ui.creditsPanel.classList.remove('visible');
    return;
  }
  if (['w', 'a', 's', 'd'].includes(key)) {
    held.add(key);
    const btn = document.querySelector(`.key[data-key="${key}"]`);
    if (btn) btn.classList.add('pressed');
  }
  if (e.repeat) return;
  if (key === ' ') toggleDiff();
  else if (key === 'e') toggleWinch();
  else if (key === 'r') resetTruck();
  else if (key === 'p' || key === 'escape') pause();
  else if (key === 'm') toggleSound();
});

window.addEventListener('keyup', (e) => {
  const key = normalizeKey(e);
  held.delete(key);
  const btn = document.querySelector(`.key[data-key="${key}"]`);
  if (btn) btn.classList.remove('pressed');
});

window.addEventListener('blur', () => {
  held.clear();
  $$('.key.pressed').forEach((b) => b.classList.remove('pressed'));
});

$$('.key').forEach((b) => {
  const k = b.dataset.key;
  b.style.touchAction = 'none';
  const down = (e) => {
    e.preventDefault();
    wakeAudio();
    held.add(k);
    b.classList.add('pressed');
    try {
      b.setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic or already-released pointer */
    }
  };
  const up = (e) => {
    e.preventDefault();
    held.delete(k);
    b.classList.remove('pressed');
  };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
});

$('#diffBtn').addEventListener('click', toggleDiff);
$('#winchBtn').addEventListener('click', toggleWinch);
$('#pauseBtn').addEventListener('click', () => pause());
$('#resumeBtn').addEventListener('click', () => pause(false));
$('#continueBtn').addEventListener('click', () => location.reload());
$('#resetBtn').addEventListener('click', resetTruck);
$('#soundBtn').addEventListener('click', toggleSound);
$('#creditsBtn').addEventListener('click', toggleCredits);
$('#creditsClose').addEventListener('click', () => ui.creditsPanel.classList.remove('visible'));

ui.creditsList.innerHTML = ASSET_CREDITS.map(
  (c) =>
    `<li><b>${c.name}</b><span><a href="${c.source}" target="_blank" rel="noopener noreferrer">${c.license} · ${c.author}${c.provider ? ` · ${c.provider}` : ''} ↗</a></span></li>`
).join('');

let dragging = false;
let dragX = 0;
let dragY = 0;
sceneCanvas.style.touchAction = 'none';
sceneCanvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragX = e.clientX;
  dragY = e.clientY;
  wakeAudio();
  try {
    sceneCanvas.setPointerCapture?.(e.pointerId);
  } catch {
    /* pointer may already be released */
  }
  if (ui.creditsPanel.classList.contains('visible')) ui.creditsPanel.classList.remove('visible');
});
sceneCanvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  cameraYaw -= (e.clientX - dragX) * 0.004;
  cameraLift = clamp(cameraLift + (e.clientY - dragY) * 0.007, -1.1, 1.6);
  dragX = e.clientX;
  dragY = e.clientY;
});
const endDrag = () => {
  dragging = false;
};
sceneCanvas.addEventListener('pointerup', endDrag);
sceneCanvas.addEventListener('pointercancel', endDrag);

/* ————————————————————————————————————————————————————————————————
   Renderer, scene, camera & lighting
———————————————————————————————————————————————————————————————— */
const renderScaleCap = lowPower ? (softwareGPU ? 0.6 : 1) : 1.6;
function targetPixelRatio() {
  return lowPower ? renderScaleCap : Math.min(devicePixelRatio || 1, renderScaleCap);
}

const renderer = new THREE.WebGLRenderer({
  canvas: sceneCanvas,
  antialias: !lowPower,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(targetPixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9db2b4');
scene.fog = new THREE.FogExp2('#c4b592', 0.0048);

const camera = new THREE.PerspectiveCamera(isTouch ? 54 : 48, innerWidth / innerHeight, 0.1, 420);
camera.position.set(0, 8, 20);

/* ————————————————————————————————————————————————————————————————
   11 — Cinematic color grading. The scene renders into an HDR target
   (linear, half-float when available); a fullscreen pass applies a teal/
   amber split-tone, gentle S-curve, saturation lift, lens vignette and
   fine animated film grain before ACES tone mapping + sRGB output.
———————————————————————————————————————————————————————————————— */
const canHdrTarget =
  renderer.extensions.has('EXT_color_buffer_float') ||
  renderer.extensions.has('EXT_color_buffer_half_float');
const initialW = Math.max(1, Math.floor(innerWidth * renderer.getPixelRatio()));
const initialH = Math.max(1, Math.floor(innerHeight * renderer.getPixelRatio()));
const sceneRT = new THREE.WebGLRenderTarget(initialW, initialH, {
  type: canHdrTarget ? THREE.HalfFloatType : THREE.UnsignedByteType,
  format: THREE.RGBAFormat,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  depthBuffer: true,
  stencilBuffer: false,
  samples: lowPower ? 0 : 4
});
sceneRT.texture.colorSpace = THREE.NoColorSpace;
sceneRT.texture.generateMipmaps = false;

const gradeUniforms = {
  tScene: { value: sceneRT.texture },
  uTime: { value: 0 },
  uVignette: { value: lowPower ? 0.8 : 0.74 }
};
const gradeMat = new THREE.ShaderMaterial({
  uniforms: gradeUniforms,
  depthTest: false,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene;
    uniform float uTime;
    uniform float uVignette;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec3 col = texture2D(tScene, vUv).rgb;

      // Linear-light split tone: shadow teal, highlight amber, saturation lift.
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col * vec3(0.86, 0.97, 1.12), col, smoothstep(0.0, 0.42, lum));
      col *= mix(vec3(1.0), vec3(1.07, 1.0, 0.9), smoothstep(0.25, 1.2, lum));
      col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.14);

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>

      // Display-referred film grade.
      vec3 c = gl_FragColor.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * vec3(0.92, 1.0, 1.08) + vec3(0.010, 0.020, 0.032), (1.0 - smoothstep(0.0, 0.48, l)) * 0.58);
      c = mix(c, c * vec3(1.07, 1.01, 0.91) + vec3(0.028, 0.012, 0.0), smoothstep(0.5, 0.98, l) * 0.42);

      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.25);

      float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(grey), c, 1.08);

      vec2 q = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.26, 0.9, length(q * vec2(1.12, 1.0)));
      c *= mix(uVignette, 1.0, vig);

      float grain = hash12(gl_FragCoord.xy + fract(uTime) * 137.0) - 0.5;
      c += grain * 0.022;

      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `
});
const gradeScene = new THREE.Scene();
const gradeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const gradeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gradeMat);
gradeQuad.frustumCulled = false;
gradeScene.add(gradeQuad);

let lastSceneStats = { calls: 0, triangles: 0, points: 0, lines: 0 };
function renderFrame() {
  const pr = renderer.getPixelRatio();
  const rw = Math.max(1, Math.floor(innerWidth * pr));
  const rh = Math.max(1, Math.floor(innerHeight * pr));
  if (sceneRT.width !== rw || sceneRT.height !== rh) sceneRT.setSize(rw, rh);
  renderer.setRenderTarget(sceneRT);
  renderer.render(scene, camera);
  const r = renderer.info.render;
  lastSceneStats = { calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines };
  renderer.setRenderTarget(null);
  gradeUniforms.uTime.value = time;
  renderer.render(gradeScene, gradeCamera);
}

// 5 — Golden-hour light rig: warm low sun, hazy sky fill and mossy ground bounce.
const hemi = new THREE.HemisphereLight('#d9e8ff', '#3a3320', 0.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffd39c', 3.1);
sun.position.set(-46, 22, 32);
// 6 — Soft sun shadows: even lite mode keeps a 1k PCFSoft map so the pines
// throw long, feathered shadows across the trail.
sun.castShadow = true;
const shadowSize = lowPower ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.camera.left = -54;
sun.shadow.camera.right = 54;
sun.shadow.camera.top = 54;
sun.shadow.camera.bottom = -54;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 170;
sun.shadow.bias = -0.0009;
sun.shadow.normalBias = 0.045;
sun.shadow.radius = 4;
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
scene.add(sun.target);

/* ————————————————————————————————————————————————————————————————
   Mud overlay canvas & rut painting (projected over terrain UVs)
———————————————————————————————————————————————————————————————— */
const MUD_SIZE = lowPower ? 1024 : 2048;
const mudCanvas = document.createElement('canvas');
mudCanvas.width = MUD_SIZE;
mudCanvas.height = MUD_SIZE;
const mudCtx = mudCanvas.getContext('2d');
const mudTexelX = MUD_SIZE / TERRAIN_W;
const mudTexelZ = MUD_SIZE / TERRAIN_D;
let mudTexture = null;
let mudDirty = true;
let lastMudUpload = 0;
let lastChurnDecay = 0;

// 2 — Tire-track height field & derived tangent-space normal map.
// Ruts are pressed into the height canvas as dark grooves; a Sobel pass turns
// them into a normal map that gives every track its crisp lit/shadowed ridges.
const RUT_NORMAL_SIZE = lowPower ? 512 : 1024;
const rutHeightCanvas = document.createElement('canvas');
rutHeightCanvas.width = rutHeightCanvas.height = MUD_SIZE;
const rutHeightCtx = rutHeightCanvas.getContext('2d');
const rutNormalCanvas = document.createElement('canvas');
rutNormalCanvas.width = rutNormalCanvas.height = RUT_NORMAL_SIZE;
const rutNormalCtx = rutNormalCanvas.getContext('2d', { willReadFrequently: true });
let rutNormalTexture = null;
let rutNormalFinished = false;

// 3 — Dynamic roughness map paired with the mud overlay: bright strokes = matte
// tyre-packed damp ruts and churned mud, dark pools = standing water that shines.
const rutRoughCanvas = document.createElement('canvas');
rutRoughCanvas.width = rutRoughCanvas.height = MUD_SIZE;
const rutRoughCtx = rutRoughCanvas.getContext('2d');
let rutRoughTexture = null;

function mudSpaceTransform() {
  mudCtx.setTransform(mudTexelX, 0, 0, mudTexelZ, -TERRAIN.minX * mudTexelX, -TERRAIN.minZ * mudTexelZ);
}

function paintMudBase() {
  const tx = -TERRAIN.minX * mudTexelX;
  const tz = -TERRAIN.minZ * mudTexelZ;
  for (const ctx2d of [mudCtx, rutHeightCtx, rutRoughCtx]) {
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, MUD_SIZE, MUD_SIZE);
  }
  rutHeightCtx.fillStyle = '#808080';
  rutHeightCtx.fillRect(0, 0, MUD_SIZE, MUD_SIZE);
  // Dry forest loam starts matte (roughness ~0.78).
  rutRoughCtx.fillStyle = '#c8c8c8';
  rutRoughCtx.fillRect(0, 0, MUD_SIZE, MUD_SIZE);
  for (const ctx2d of [mudCtx, rutHeightCtx, rutRoughCtx]) {
    ctx2d.setTransform(mudTexelX, 0, 0, mudTexelZ, tx, tz);
  }

  // --- Wet bog basin: dark organic mud that turns glossy where water pools ---
  let rg = rutRoughCtx.createRadialGradient(BOG.x, BOG.z, 4, BOG.x, BOG.z, BOG.radius + 8);
  rg.addColorStop(0, 'rgba(54, 54, 54, 0.92)');
  rg.addColorStop(0.55, 'rgba(78, 78, 78, 0.7)');
  rg.addColorStop(1, 'rgba(140, 140, 140, 0)');
  rutRoughCtx.fillStyle = rg;
  rutRoughCtx.beginPath();
  rutRoughCtx.arc(BOG.x, BOG.z, BOG.radius + 8, 0, Math.PI * 2);
  rutRoughCtx.fill();

  let g = mudCtx.createRadialGradient(BOG.x, BOG.z, 3, BOG.x, BOG.z, BOG.radius + 10);
  g.addColorStop(0, 'rgba(36, 26, 15, 0.78)');
  g.addColorStop(0.45, 'rgba(48, 35, 21, 0.56)');
  g.addColorStop(0.78, 'rgba(62, 47, 29, 0.3)');
  g.addColorStop(1, 'rgba(70, 54, 34, 0)');
  mudCtx.fillStyle = g;
  mudCtx.beginPath();
  mudCtx.arc(BOG.x, BOG.z, BOG.radius + 10, 0, Math.PI * 2);
  mudCtx.fill();

  // Damp hollows & churned wallows scattered around the bog rim.
  for (let i = 0; i < 56; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const r = 4 + ((i * 7.31) % (BOG.radius + 5));
    const px = BOG.x + Math.cos(a) * r;
    const pz = BOG.z + Math.sin(a) * r * 0.86;
    const rad = 1.5 + ((i * 3.17) % 3.4);
    const pg = mudCtx.createRadialGradient(px, pz, 0, px, pz, rad);
    pg.addColorStop(0, 'rgba(41, 29, 17, 0.3)');
    pg.addColorStop(1, 'rgba(41, 29, 17, 0)');
    mudCtx.fillStyle = pg;
    mudCtx.beginPath();
    mudCtx.arc(px, pz, rad, 0, Math.PI * 2);
    mudCtx.fill();
    const rgp = rutRoughCtx.createRadialGradient(px, pz, 0, px, pz, rad);
    rgp.addColorStop(0, 'rgba(92, 92, 92, 0.34)');
    rgp.addColorStop(1, 'rgba(92, 92, 92, 0)');
    rutRoughCtx.fillStyle = rgp;
    rutRoughCtx.beginPath();
    rutRoughCtx.arc(px, pz, rad, 0, Math.PI * 2);
    rutRoughCtx.fill();
  }

  // Pre-worn twin ruts along the trail, pressed into damp forest soil.
  const drawTrailRuts = (ctx2d, offset, width, color) => {
    ctx2d.beginPath();
    for (let i = 0; i < trailPath.length; i++) {
      const p = trailPath[i];
      const a = trailPath[Math.max(0, i - 1)];
      const b = trailPath[Math.min(trailPath.length - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const nx = tz;
      const nz = -tx;
      const x = p.x + nx * offset;
      const z = p.z + nz * offset;
      if (i === 0) ctx2d.moveTo(x, z);
      else ctx2d.lineTo(x, z);
    }
    ctx2d.strokeStyle = color;
    ctx2d.lineWidth = width;
    ctx2d.lineCap = 'round';
    ctx2d.lineJoin = 'round';
    ctx2d.stroke();
  };
  drawTrailRuts(mudCtx, 0, 4.5, 'rgba(70, 51, 31, 0.28)');
  drawTrailRuts(mudCtx, -0.66, 1.7, 'rgba(54, 38, 21, 0.48)');
  drawTrailRuts(mudCtx, 0.66, 1.7, 'rgba(54, 38, 21, 0.48)');
  drawTrailRuts(mudCtx, -0.66, 0.56, 'rgba(34, 23, 12, 0.62)');
  drawTrailRuts(mudCtx, 0.66, 0.56, 'rgba(34, 23, 12, 0.62)');

  // Height field for the same ruts (soft shoulder, deep central groove)
  drawTrailRuts(rutHeightCtx, -0.66, 2.1, 'rgba(0, 0, 0, 0.24)');
  drawTrailRuts(rutHeightCtx, 0.66, 2.1, 'rgba(0, 0, 0, 0.24)');
  drawTrailRuts(rutHeightCtx, -0.66, 0.64, 'rgba(0, 0, 0, 0.72)');
  drawTrailRuts(rutHeightCtx, 0.66, 0.64, 'rgba(0, 0, 0, 0.72)');

  // Roughness field: damp packed ruts read glossier (darker) than dry loam.
  drawTrailRuts(rutRoughCtx, 0, 4.2, 'rgba(150, 150, 150, 0.32)');
  drawTrailRuts(rutRoughCtx, -0.66, 1.9, 'rgba(112, 112, 112, 0.5)');
  drawTrailRuts(rutRoughCtx, 0.66, 1.9, 'rgba(112, 112, 112, 0.5)');
  drawTrailRuts(rutRoughCtx, -0.66, 0.64, 'rgba(80, 80, 80, 0.8)');
  drawTrailRuts(rutRoughCtx, 0.66, 0.64, 'rgba(80, 80, 80, 0.8)');

  mudDirty = true;
}

function paintRut(x, z, radius, alpha) {
  if (x < TERRAIN.minX + 2 || x > TERRAIN.maxX - 2 || z < TERRAIN.minZ + 2 || z > TERRAIN.maxZ - 2) return;
  const g = mudCtx.createRadialGradient(x, z, 0, x, z, radius);
  g.addColorStop(0, `rgba(36, 24, 13, ${Math.min(0.95, alpha * 1.5)})`);
  g.addColorStop(0.58, `rgba(58, 41, 24, ${alpha})`);
  g.addColorStop(1, 'rgba(74, 56, 34, 0)');
  mudCtx.fillStyle = g;
  mudCtx.beginPath();
  mudCtx.arc(x, z, radius, 0, Math.PI * 2);
  mudCtx.fill();

  // Press a matching groove into the height field (normal map source)
  const hg = rutHeightCtx.createRadialGradient(x, z, 0, x, z, radius * 1.08);
  const depth = Math.min(0.86, alpha * 3.6);
  hg.addColorStop(0, `rgba(0, 0, 0, ${depth})`);
  hg.addColorStop(0.55, `rgba(0, 0, 0, ${depth * 0.62})`);
  hg.addColorStop(0.82, `rgba(0, 0, 0, ${depth * 0.14})`);
  hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  rutHeightCtx.fillStyle = hg;
  rutHeightCtx.beginPath();
  rutHeightCtx.arc(x, z, radius * 1.08, 0, Math.PI * 2);
  rutHeightCtx.fill();

  // Freshly spun mud is wet and glossy, so push roughness lower (darker).
  const roughDepth = Math.min(0.82, alpha * 3.0);
  const rg = rutRoughCtx.createRadialGradient(x, z, 0, x, z, radius * 1.08);
  rg.addColorStop(0, `rgba(88, 88, 88, ${roughDepth})`);
  rg.addColorStop(0.58, `rgba(112, 112, 112, ${roughDepth * 0.72})`);
  rg.addColorStop(0.84, `rgba(150, 150, 150, ${roughDepth * 0.2})`);
  rg.addColorStop(1, 'rgba(190, 190, 190, 0)');
  rutRoughCtx.fillStyle = rg;
  rutRoughCtx.beginPath();
  rutRoughCtx.arc(x, z, radius * 1.08, 0, Math.PI * 2);
  rutRoughCtx.fill();
  mudDirty = true;
}

/** Convert the rut height canvas into a tangent-space normal map (throttled upload). */
function updateRutNormalTexture() {
  if (!rutNormalTexture) return;
  const N = RUT_NORMAL_SIZE;
  rutNormalCtx.setTransform(1, 0, 0, 1, 0, 0);
  rutNormalCtx.imageSmoothingEnabled = true;
  rutNormalCtx.drawImage(rutHeightCanvas, 0, 0, N, N);
  const src = rutNormalCtx.getImageData(0, 0, N, N);
  const dst = rutNormalCtx.createImageData(N, N);
  const s = src.data;
  const d = dst.data;
  const strength = 3.3 * (N / 512);
  for (let y = 0; y < N; y++) {
    const yu = y > 0 ? y - 1 : 0;
    const yd = y < N - 1 ? y + 1 : N - 1;
    for (let x = 0; x < N; x++) {
      const xl = x > 0 ? x - 1 : 0;
      const xr = x < N - 1 ? x + 1 : N - 1;
      const hl = s[(y * N + xl) * 4];
      const hr = s[(y * N + xr) * 4];
      const hu = s[(yu * N + x) * 4];
      const hd = s[(yd * N + x) * 4];
      const nx = ((hl - hr) / 255) * strength;
      const ny = ((hd - hu) / 255) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * N + x) * 4;
      d[i] = (nx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  rutNormalCtx.putImageData(dst, 0, 0);
  rutNormalTexture.needsUpdate = true;
  rutNormalFinished = true;
}

function paintSplat(x, z, radius, alpha) {
  if (x < TERRAIN.minX + 2 || x > TERRAIN.maxX - 2 || z < TERRAIN.minZ + 2 || z > TERRAIN.maxZ - 2) return;
  const g = mudCtx.createRadialGradient(x, z, 0, x, z, radius);
  g.addColorStop(0, `rgba(48, 33, 18, ${Math.min(0.9, alpha * 1.3)})`);
  g.addColorStop(0.65, `rgba(66, 47, 27, ${alpha * 0.68})`);
  g.addColorStop(1, 'rgba(76, 58, 35, 0)');
  mudCtx.fillStyle = g;
  mudCtx.beginPath();
  mudCtx.arc(x, z, radius, 0, Math.PI * 2);
  mudCtx.fill();
  // Wet flung mud lands glossy.
  const sg = rutRoughCtx.createRadialGradient(x, z, 0, x, z, radius);
  sg.addColorStop(0, `rgba(96, 96, 96, ${Math.min(0.8, alpha * 3.8)})`);
  sg.addColorStop(1, 'rgba(130, 130, 130, 0)');
  rutRoughCtx.fillStyle = sg;
  rutRoughCtx.beginPath();
  rutRoughCtx.arc(x, z, radius, 0, Math.PI * 2);
  rutRoughCtx.fill();
  mudDirty = true;
}

/* ————————————————————————————————————————————————————————————————
   Scene objects (created during buildWorld)
———————————————————————————————————————————————————————————————— */
let truck = null;
let scout = null;
let bogMat = null;
let bogNormal = null;
let iceReflectionMat = null;
let cable = null;
let cablePositions = null;
let mudParticles = null;
const dustMist = [];
let mistCursor = 0;
let mudTextureObj = null;
let beacon = null;
const particlePool = [];
const colliders = [];
const npcActors = [];
const smokePuffs = [];
const flickerLights = [];
const fireflies = [];
const CABIN_OCCUPANCY = [];
let particleCursor = 0;
const particleDummy = new THREE.Object3D();
const ripples = [];
let rippleCursor = 0;
const dummy = new THREE.Object3D();
const MUD_TINT = new THREE.Color('#5a4330');

function geometryBox(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

function buildTruck(color, hero) {
  const group = new THREE.Group();
  const shell = new THREE.Group();
  group.add(shell);

  const baseColor = new THREE.Color(color);
  const darkColor = baseColor.clone().multiplyScalar(0.68);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    metalness: 0.38,
    roughness: 0.44,
    envMapIntensity: 0.95
  });
  const bodyDarkMat = new THREE.MeshStandardMaterial({
    color: darkColor,
    metalness: 0.36,
    roughness: 0.5,
    envMapIntensity: 0.9
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1c1f1c', metalness: 0.3, roughness: 0.76 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#5a615c', metalness: 0.78, roughness: 0.36 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#2b302d', metalness: 0.66, roughness: 0.52 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#13242a',
    metalness: 0.6,
    roughness: 0.1,
    envMapIntensity: 1.35
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#131412', roughness: 0.94 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#8f948d', metalness: 0.76, roughness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fff6cf',
    emissive: '#ffe9a3',
    emissiveIntensity: hero ? 1.15 : 0.7,
    roughness: 0.25
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#a61f16',
    emissive: '#ff3a25',
    emissiveIntensity: 0.7,
    roughness: 0.35
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#ffb347',
    emissive: '#ff9a2e',
    emissiveIntensity: 0.55,
    roughness: 0.3
  });

  const box = (w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0, shadow = true) => {
    const mesh = new THREE.Mesh(geometryBox(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = shadow;
    shell.add(mesh);
    return mesh;
  };
  const cyl = (rt, rb, h, seg, x, y, z, mat, rx = 0, ry = 0, rz = 0, shadow = true) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = shadow;
    shell.add(mesh);
    return mesh;
  };

  // Chassis rails & underbody
  box(1.62, 0.22, 4.42, 0, 0.76, 0.02, darkSteelMat);
  box(1.3, 0.28, 0.5, 0, 0.72, -1.95, trimMat);
  // Main tub
  box(1.94, 0.46, 4.46, 0, 1.0, 0.02, bodyMat);
  // Hood & power bulge
  box(1.84, 0.28, 1.5, 0, 1.36, -1.64, bodyMat);
  box(1.22, 0.08, 1.2, 0, 1.53, -1.62, bodyDarkMat);
  box(1.7, 0.05, 0.16, 0, 1.5, -2.33, trimMat);
  // Cab & roof
  box(1.84, 0.88, 1.78, 0, 1.76, -0.32, bodyMat);
  box(1.72, 0.1, 1.56, 0, 2.24, -0.28, bodyDarkMat);
  // Bed
  box(1.92, 0.52, 1.62, 0, 1.42, 1.36, bodyMat);
  box(1.68, 0.07, 1.36, 0, 1.69, 1.36, trimMat);
  box(0.08, 0.08, 1.62, -0.94, 1.72, 1.36, darkSteelMat);
  box(0.08, 0.08, 1.62, 0.94, 1.72, 1.36, darkSteelMat);
  box(1.9, 0.08, 0.08, 0, 1.72, 2.14, darkSteelMat);
  // Fender flares
  box(2.54, 0.13, 1.1, 0, 1.17, -1.42, trimMat);
  box(2.54, 0.13, 1.1, 0, 1.17, 1.38, trimMat);
  // Rock sliders / side steps
  box(0.15, 0.07, 1.16, -1.04, 0.72, -0.04, darkSteelMat);
  box(0.15, 0.07, 1.16, 1.04, 0.72, -0.04, darkSteelMat);
  // Glass
  box(1.6, 0.52, 0.045, 0, 1.96, -1.2, glassMat, 0.34, 0, 0, false);
  box(1.52, 0.42, 0.045, 0, 1.94, 0.57, glassMat, -0.22, 0, 0, false);
  box(0.04, 0.44, 1.12, -0.93, 1.92, -0.34, glassMat, 0, 0, 0, false);
  box(0.04, 0.44, 1.12, 0.93, 1.92, -0.34, glassMat, 0, 0, 0, false);
  // Grille & face
  box(1.14, 0.3, 0.07, 0, 1.27, -2.36, trimMat);
  box(1.04, 0.035, 0.035, 0, 1.18, -2.4, steelMat, 0, 0, 0, false);
  box(1.04, 0.035, 0.035, 0, 1.28, -2.4, steelMat, 0, 0, 0, false);
  box(1.04, 0.035, 0.035, 0, 1.38, -2.4, steelMat, 0, 0, 0, false);
  // Headlights & indicators
  for (const x of [-0.73, 0.73]) {
    cyl(0.155, 0.155, 0.08, 16, x, 1.3, -2.34, headMat, Math.PI / 2, 0, 0, false);
    box(0.16, 0.08, 0.05, x, 1.08, -2.36, amberMat, 0, 0, 0, false);
  }
  // Front bumper, bull bar & winch
  box(2.3, 0.22, 0.24, 0, 0.9, -2.4, darkSteelMat);
  cyl(0.045, 0.045, 0.64, 8, -0.62, 1.16, -2.56, steelMat, 0, 0, 0, false);
  cyl(0.045, 0.045, 0.64, 8, 0.62, 1.16, -2.56, steelMat, 0, 0, 0, false);
  cyl(0.045, 0.045, 1.42, 8, 0, 1.44, -2.56, steelMat, 0, 0, Math.PI / 2, false);
  cyl(0.045, 0.045, 1.2, 8, 0, 0.96, -2.56, steelMat, 0, 0, Math.PI / 2, false);
  cyl(0.125, 0.125, 0.56, 14, 0, 1.04, -2.5, darkSteelMat, 0, 0, Math.PI / 2, false);
  cyl(0.06, 0.06, 0.62, 10, 0, 1.04, -2.5, steelMat, 0, 0, Math.PI / 2, false);
  box(0.44, 0.15, 0.08, 0, 1.04, -2.66, steelMat, 0, 0, 0, false);
  for (const x of [-0.66, 0.66]) box(0.06, 0.14, 0.07, x, 0.78, -2.56, new THREE.MeshStandardMaterial({ color: '#e0562f', metalness: 0.4, roughness: 0.5 }), 0, 0, 0, false);
  // Rear bumper, taillights & spare
  box(2.24, 0.2, 0.22, 0, 0.9, 2.3, darkSteelMat);
  for (const x of [-0.82, 0.82]) {
    box(0.15, 0.3, 0.05, x, 1.42, 2.19, tailMat, 0, 0, 0, false);
    box(0.05, 0.13, 0.07, x, 0.78, 2.44, steelMat, 0, 0, 0, false);
  }
  const spareTire = cyl(0.43, 0.43, 0.27, 20, 0, 1.62, 2.35, tireMat, Math.PI / 2, 0, 0, false);
  spareTire.castShadow = true;
  cyl(0.21, 0.21, 0.29, 12, 0, 1.62, 2.36, rimMat, Math.PI / 2, 0, 0, false);
  // Roof light bar / roll bar
  if (hero) {
    box(1.56, 0.08, 0.1, 0, 2.42, -0.1, darkSteelMat, 0, 0, 0, false);
    for (const x of [-0.56, -0.18, 0.18, 0.56]) {
      cyl(0.105, 0.105, 0.12, 12, x, 2.47, -0.14, headMat, Math.PI / 2, 0, 0, false);
      cyl(0.12, 0.12, 0.05, 12, x, 2.47, -0.08, darkSteelMat, Math.PI / 2, 0, 0, false);
    }
  } else {
    box(1.5, 0.07, 0.09, 0, 2.36, 0.42, darkSteelMat, 0, 0, 0, false);
    for (const x of [-0.42, 0.42]) cyl(0.09, 0.09, 0.1, 12, x, 2.42, 0.42, amberMat, Math.PI / 2, 0, 0, false);
  }
  box(0.08, 0.64, 0.08, -0.8, 2.0, 0.74, darkSteelMat);
  box(0.08, 0.64, 0.08, 0.8, 2.0, 0.74, darkSteelMat);
  box(1.68, 0.08, 0.08, 0, 2.32, 0.74, darkSteelMat);
  // Snorkel
  box(0.11, 0.78, 0.11, 1.01, 1.86, -1.14, trimMat, 0, 0, 0, false);
  box(0.17, 0.1, 0.22, 1.01, 2.24, -1.16, darkSteelMat, 0, 0, 0, false);
  // Mirrors, handles, exhaust, mud flaps, bed cargo
  box(0.17, 0.12, 0.07, -1.05, 1.88, -1.04, trimMat, 0, 0, 0, false);
  box(0.17, 0.12, 0.07, 1.05, 1.88, -1.04, trimMat, 0, 0, 0, false);
  for (const x of [-0.94, 0.94]) {
    box(0.04, 0.05, 0.2, x, 1.58, -0.08, darkSteelMat, 0, 0, 0, false);
    box(0.04, 0.05, 0.2, x, 1.58, 0.28, darkSteelMat, 0, 0, 0, false);
  }
  cyl(0.05, 0.055, 0.5, 8, 0.7, 0.64, 2.22, darkSteelMat, Math.PI / 2, 0, 0, false);
  box(0.38, 0.42, 0.04, -1.0, 0.46, 1.98, trimMat, 0, 0, 0, false);
  box(0.38, 0.42, 0.04, 1.0, 0.46, 1.98, trimMat, 0, 0, 0, false);
  box(0.66, 0.26, 0.32, 0.3, 1.86, 0.98, darkSteelMat, 0, 0, 0, false);
  box(0.26, 0.36, 0.16, -0.62, 1.92, 1.5, new THREE.MeshStandardMaterial({ color: '#3f5238', roughness: 0.6, metalness: 0.3 }), 0, 0, 0, false);
  box(0.3, 0.05, 0.19, -0.62, 2.02, 1.5, trimMat, 0, 0, 0, false);
  // Antenna
  cyl(0.012, 0.016, 0.9, 5, -0.9, 2.4, -0.82, trimMat, 0.08, 0, 0.04, false);
  // Front plate
  box(0.42, 0.14, 0.02, 0, 1.04, -2.7, new THREE.MeshStandardMaterial({ color: '#d7d8cd', roughness: 0.6 }), 0, 0, 0, false);

  // Wheels
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.4, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.285, 0.285, 0.41, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const rimInnerGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.42, 10);
  rimInnerGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.43, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const lugGeo = new THREE.BoxGeometry(0.41, 0.075, 0.13);

  const wheels = [];
  WHEEL_DEFS.forEach((def) => {
    const pivot = new THREE.Group();
    pivot.position.set(def.lx, WHEEL_Y, def.lz);
    const spin = new THREE.Group();
    pivot.add(spin);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.castShadow = false;
    spin.add(rim);
    spin.add(new THREE.Mesh(rimInnerGeo, darkSteelMat));
    spin.add(new THREE.Mesh(hubGeo, rimMat));
    const lugs = new THREE.InstancedMesh(lugGeo, tireMat, 10);
    const lm = new THREE.Object3D();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      lm.position.set(0, Math.cos(a) * WHEEL_R, Math.sin(a) * WHEEL_R);
      lm.rotation.set(a, 0, 0);
      lm.updateMatrix();
      lugs.setMatrixAt(i, lm.matrix);
    }
    lugs.castShadow = true;
    spin.add(lugs);
    group.add(pivot);
    wheels.push({ pivot, spin, lx: def.lx, lz: def.lz, front: def.front });
  });

  group.userData = {
    shell,
    wheels,
    bodyMats: [bodyMat, bodyDarkMat],
    bodyBase: [baseColor.clone(), darkColor.clone()],
    bodyRough: [0.44, 0.5]
  };
  return group;
}

function updateMudOnTruck(force = false) {
  if (!truck) return;
  const ud = truck.userData;
  if (!force && Math.abs((ud.lastMud ?? -1) - player.mudiness) < 0.015) return;
  ud.lastMud = player.mudiness;
  const mud = clamp(player.mudiness, 0, 1);
  for (let i = 0; i < ud.bodyMats.length; i++) {
    const mat = ud.bodyMats[i];
    mat.color.copy(ud.bodyBase[i]).lerp(MUD_TINT, mud * 0.46);
    mat.roughness = clamp(ud.bodyRough[i] + mud * 0.24, 0.04, 1);
  }
}

/* ————————————————————————————————————————————————————————————————
   Sketchfab vehicle fitting: align forward axis, scale to the physics
   wheelbase, ground the tyres and recover wheel nodes for animation.
———————————————————————————————————————————————————————————————— */
const VEHICLE_FIT_SPECS = {
  truck: {
    wheelPattern: /^wheel\.?00[1-4]$/,
    frontNodes: ['wheel001', 'wheel004']
  },
  scout: {
    wheelPattern: /^Rancher50_WheelLift_(FL|FR|RL|RR)$/,
    frontNodes: ['Rancher50_WheelLift_FL', 'Rancher50_WheelLift_FR']
  }
};

function fitSketchfabVehicle(vehicle, sourceScene, role) {
  const spec = VEHICLE_FIT_SPECS[role];
  if (!vehicle || !sourceScene || !spec) return false;
  const scene = sourceScene;
  scene.updateMatrixWorld(true);

  const wheelNodes = [];
  scene.traverse((o) => {
    if (spec.wheelPattern.test(o.name) && !wheelNodes.includes(o)) wheelNodes.push(o);
  });
  if (wheelNodes.length !== 4) {
    console.warn(`[vehicles] ${role}: expected 4 wheel nodes, found ${wheelNodes.length}`);
    return false;
  }
  const rawCenter = (node) => new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
  const centerOf = (nodes) => {
    const c = new THREE.Vector3();
    for (const n of nodes) c.add(rawCenter(n));
    return c.multiplyScalar(1 / nodes.length);
  };
  const frontRaw = wheelNodes.filter((n) => spec.frontNodes.includes(n.name));
  const rearRaw = wheelNodes.filter((n) => !spec.frontNodes.includes(n.name));
  if (frontRaw.length !== 2 || rearRaw.length !== 2) {
    console.warn(`[vehicles] ${role}: could not identify front/rear wheels`);
    return false;
  }
  const fwd = centerOf(frontRaw).sub(centerOf(rearRaw));
  const alignYaw = Math.PI - Math.atan2(fwd.x, fwd.z);

  const fit = new THREE.Group();
  const content = new THREE.Group();
  content.rotation.y = alignYaw;
  content.add(scene);
  fit.add(content);
  fit.updateMatrixWorld(true);

  const frontAligned = centerOf(frontRaw);
  const rearAligned = centerOf(rearRaw);
  const wheelbase = frontAligned.distanceTo(rearAligned);
  if (!(wheelbase > 0.01)) return false;
  const scale = (WHEELBASE - 0.03) / wheelbase;
  content.scale.setScalar(scale);
  fit.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(content);
  const mid = frontAligned.clone().add(rearAligned).multiplyScalar(0.5).multiplyScalar(scale);
  content.position.set(-mid.x, -bounds.min.y, -mid.z);
  fit.updateMatrixWorld(true);

  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const fitted = wheelNodes.map((node) => {
    const box = new THREE.Box3().setFromObject(node);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const wheelRadius = Math.max(0.2, Math.max(size.y, size.z) * 0.5);
    const qWorld = node.getWorldQuaternion(new THREE.Quaternion());
    const qInv = qWorld.clone().invert();
    return {
      node,
      center,
      baseQuat: node.quaternion.clone(),
      axisRoll: axisX.clone().applyQuaternion(qInv).normalize(),
      axisSteer: axisY.clone().applyQuaternion(qInv).normalize(),
      spinRatio: clamp(WHEEL_R / wheelRadius, 0.55, 1.85)
    };
  });
  fitted.sort((a, b) => a.center.z - b.center.z);
  const byX = (a, b) => (a.center.x <= b.center.x ? [a, b] : [b, a]);
  const frontPair = byX(fitted[0], fitted[1]);
  const rearPair = byX(fitted[2], fitted[3]);
  const importedWheels = [...frontPair, ...rearPair];

  const ud = vehicle.userData;
  ud.shell.clear();
  for (const w of ud.wheels || []) w.pivot.removeFromParent();
  ud.shell.add(fit);
  ud.importedWheels = importedWheels;
  ud.usingImported = true;
  ud.modelSource = 'sketchfab';

  const seen = new Set();
  const tireMats = new Set();
  const bodyMats = [];
  const bodyBase = [];
  const bodyRough = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  fit.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat.uuid)) continue;
      seen.add(mat.uuid);
      mat.envMapIntensity = 0.85;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
        if (mat[key] && mat[key].isTexture) {
          mat[key].anisotropy = Math.min(lowPower ? 2 : 4, maxAniso);
        }
      }
      if (mat.transparent) {
        mat.depthWrite = false;
      }
      // 3 — Tyres stay matte rubber: kill wet specular/metal response on the
      // patrol's wheel + spare textures and the rancher's RO1a_Tire material.
      if (/tire|zapaska|prochee\.030/i.test(mat.name || '')) {
        mat.roughness = 0.96;
        mat.metalness = 0;
        mat.metalnessMap = null;
        mat.roughnessMap = null;
        mat.envMapIntensity = 0.3;
        mat.needsUpdate = true;
        tireMats.add(mat);
      } else if (mat.color && typeof mat.roughness === 'number') {
        bodyMats.push(mat);
        bodyBase.push(mat.color.clone());
        bodyRough.push(mat.roughness);
      }
    }
  });
  ud.bodyMats = bodyMats;
  ud.bodyBase = bodyBase;
  ud.bodyRough = bodyRough;
  ud.lastMud = -1;
  return true;
}

const _wheelSteerQ = new THREE.Quaternion();
const _wheelRollQ = new THREE.Quaternion();

/** Pose a wheel node from a fitted Sketchfab model (steer, then spin). */
function poseImportedWheel(wheel, steer, roll) {
  _wheelSteerQ.setFromAxisAngle(wheel.axisSteer, steer);
  _wheelRollQ.setFromAxisAngle(wheel.axisRoll, roll);
  wheel.node.quaternion.copy(wheel.baseQuat).multiply(_wheelSteerQ).multiply(_wheelRollQ);
}

function applySketchfabVehicles(assets) {
  const vehicles = assets?.vehicles;
  const fitted = { truck: false, scout: false };
  if (!vehicles) return fitted;
  if (vehicles.truck) fitted.truck = fitSketchfabVehicle(truck, vehicles.truck, 'truck');
  if (vehicles.scout) fitted.scout = fitSketchfabVehicle(scout, vehicles.scout, 'scout');
  return fitted;
}

/* ————————————————————————————————————————————————————————————————
   World building helpers
———————————————————————————————————————————————————————————————— */
let scatterSeed = 9173;
function srand() {
  scatterSeed = (scatterSeed * 16807) % 2147483647;
  return (scatterSeed - 1) / 2147483646;
}
function srange(a, b) {
  return a + srand() * (b - a);
}

function buildTrailGeometry() {
  const positions = [];
  const uvs = [];
  const indices = [];
  let dist = 0;
  for (let i = 0; i < trailPath.length; i++) {
    const p = trailPath[i];
    const a = trailPath[Math.max(0, i - 1)];
    const b = trailPath[Math.min(trailPath.length - 1, i + 1)];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = tz;
    const nz = -tx;
    if (i > 0) dist += Math.hypot(p.x - trailPath[i - 1].x, p.z - trailPath[i - 1].z);
    const half = 2.15 + Math.sin(i * 0.37) * 0.22;
    const lx = p.x + nx * half;
    const lz = p.z + nz * half;
    const rx = p.x - nx * half;
    const rz = p.z - nz * half;
    positions.push(lx, groundY(lx, lz) + 0.035, lz, rx, groundY(rx, rz) + 0.035, rz);
    uvs.push(0, dist / 4.4, 1, dist / 4.4);
    if (i < trailPath.length - 1) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function nearStartOrScout(x, z, rs = 7, rn = 5) {
  return Math.hypot(x - START.x, z - START.z) < rs || Math.hypot(x - SCOUT_START.x, z - SCOUT_START.z) < rn;
}

function nearCabin(x, z, extra = 0) {
  return CABIN_SITES.some((c) => Math.hypot(x - c.x, z - c.z) < 7.4 * c.scale + extra);
}

let treePositions = [];

function generateTreePositions() {
  // Forest density scales with the expanded 230 × 260 m basin.
  const count = lowPower ? 150 : isTouch ? 300 : 520;
  const treePos = [];
  let guard = 0;
  const minSpacing = lowPower ? 4.3 : isTouch ? 3.7 : 3.25;
  while (treePos.length < count && guard < count * 36) {
    guard++;
    const x = srange(TERRAIN.minX + 4, TERRAIN.maxX - 4);
    const z = srange(TERRAIN.minZ + 5, TERRAIN.maxZ - 5);
    if (trailDist(x, z) < 5.4) continue;
    if (bogDist(x, z) < BOG.radius + 4.5) continue;
    if (nearStartOrScout(x, z, 10, 8)) continue;
    if (nearCabin(x, z, 1.6)) continue;
    let tooClose = false;
    for (const t of treePos) {
      if (Math.hypot(t.x - x, t.z - z) < minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) treePos.push({ x, z });
  }
  // One deterministic scale per tree, shared by terrain AO, colliders and meshes.
  for (const t of treePos) t.s = srange(0.78, 1.78);
  return treePos;
}

function buildPines(textures, scenery) {
  const treePos = treePositions.length ? treePositions : generateTreePositions();
  treePositions = treePos;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();

  // Primary path: low-poly Sketchfab pine (trunk + layered crown merged into
  // one 888-triangle instancing template, vertex-coloured, one draw call).
  if (scenery?.pine?.geometry) {
    const tmpl = scenery.pine;
    const mesh = new THREE.InstancedMesh(tmpl.geometry, tmpl.material, treePos.length);
    treePos.forEach((t, i) => {
      const H = t.s * 7.2;
      const radial = H * (0.94 + (t.s - 0.78) * 0.1);
      const base = groundY(t.x, t.z) - 0.08;
      q.setFromAxisAngle(yAxis, srange(0, Math.PI * 2));
      pos.set(t.x, base, t.z);
      scl.set(radial, H, radial);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(i, m);
      const tint = 0.82 + srange(-0.08, 0.1);
      color.setRGB(tint * srange(0.93, 1.05), tint, tint * srange(0.84, 0.98));
      mesh.setColorAt(i, color);
      if (t.x > WORLD.minX - 2 && t.x < WORLD.maxX + 2 && t.z > WORLD.minZ - 2 && t.z < WORLD.maxZ + 2) {
        colliders.push({ x: t.x, z: t.z, r: 0.34 + H * 0.036, type: 'tree' });
      }
    });
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return;
  }

  // Fallback: procedural stacked-cone pines with Poly Haven bark textures.
  const barkMap = textures.barkDiff ? tiled(textures.barkDiff, 1, 2.2) : null;
  const barkNormal = textures.barkNormal ? tiled(textures.barkNormal, 1, 2.2) : null;
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.21, 2.4, 7);
  trunkGeo.translate(0, 1.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: barkMap ? '#8d7f6b' : '#4a4032',
    map: barkMap,
    normalMap: barkNormal,
    roughness: 0.96,
    metalness: 0
  });
  const crownGeo = new THREE.ConeGeometry(1, 1, 8, 1);
  crownGeo.translate(0, 0.5, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    metalness: 0,
    flatShading: true
  });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePos.length);
  const crowns = [0, 1, 2, 3].map(() => new THREE.InstancedMesh(crownGeo, crownMat, treePos.length));
  const layerSpecs = [
    { off: 0.7, w: 1.68, h: 2.0 },
    { off: 1.72, w: 1.34, h: 1.85 },
    { off: 2.78, w: 0.96, h: 1.65 },
    { off: 3.62, w: 0.56, h: 1.35 }
  ];

  treePos.forEach((t, i) => {
    const s = t.s;
    const base = groundY(t.x, t.z) - 0.12;
    q.setFromAxisAngle(yAxis, srange(0, Math.PI * 2));
    pos.set(t.x, base, t.z);
    scl.set(s * 1.4, s * 1.72, s * 1.4);
    m.compose(pos, q, scl);
    trunks.setMatrixAt(i, m);
    if (t.x > WORLD.minX - 2 && t.x < WORLD.maxX + 2 && t.z > WORLD.minZ - 2 && t.z < WORLD.maxZ + 2) {
      colliders.push({ x: t.x, z: t.z, r: 0.46 * s, type: 'tree' });
    }
    color.setHSL(0.29 + srange(-0.02, 0.03), 0.38 + srange(-0.07, 0.08), 0.27 + srange(-0.04, 0.06), THREE.SRGBColorSpace);
    layerSpecs.forEach((layer, li) => {
      pos.set(t.x, base + layer.off * s, t.z);
      scl.set(layer.w * s * srange(0.86, 1.1), layer.h * s, layer.w * s * srange(0.86, 1.1));
      m.compose(pos, q, scl);
      crowns[li].setMatrixAt(i, m);
      crowns[li].setColorAt(i, color);
    });
  });
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  scene.add(trunks);
  crowns.forEach((c) => {
    c.castShadow = true;
    c.receiveShadow = false;
    c.instanceMatrix.needsUpdate = true;
    if (c.instanceColor) c.instanceColor.needsUpdate = true;
    c.computeBoundingSphere();
    scene.add(c);
  });
}

/**
 * 4 — Ambient occlusion under the pines: a soft sky-occlusion blob projected
 * onto the forest floor beneath each canopy, offset and stretched away from the sun.
 * The mesh follows groundY on a small grid so it never clips into drifts.
 */
function buildTreeAmbientOcclusion() {
  if (!treePositions.length) return;
  const shadowTex = new THREE.CanvasTexture(createContactShadowCanvas(128));
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  const N = 4;
  const positions = [];
  const uvs = [];
  const indices = [];
  let base = 0;
  for (const t of treePositions) {
    const s = t.s || 1;
    const radius = 2.35 + 1.55 * s;
    // Shadows fall along the sun ray (sun sits at -x,+z): push the pool +x,-z.
    const ox = t.x + 0.62 * s;
    const oz = t.z - 0.42 * s;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const v = j / N;
        const x = ox + (u * 2 - 1) * radius * 1.24;
        const z = oz + (v * 2 - 1) * radius * 0.94;
        positions.push(x, groundY(x, z) + 0.05, z);
        uvs.push(u, v);
      }
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i;
        const b = a + 1;
        const c = a + N + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    base += (N + 1) * (N + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
}

function scatterModels(models) {
  const occupied = [];
  const isFree = (x, z, r) => occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);
  const reserve = (x, z, r) => occupied.push({ x, z, r });

  const scatter = (variants, cfg) => {
    if (!variants || !variants.length) return;
    if (lowPower && cfg.lite === false) return;
    const scatterScale = lowPower ? 0.3 : isTouch ? 0.65 : 1;
    const variantCap = lowPower ? cfg.liteVariants ?? 3 : isTouch ? Math.min(cfg.maxVariants || 6, 4) : cfg.maxVariants || 6;
    const list = (cfg.maxVariants ? variants.slice(0, Math.min(cfg.maxVariants, variantCap)) : variants);
    const per = Math.max(1, Math.round(cfg.count * scatterScale));
    for (const variant of list) {
      const mesh = instanceVariant(variant, per);
      if (!mesh) continue;
      let placed = 0;
      for (let n = 0; n < per; n++) {
        let spot = null;
        for (let k = 0; k < 44; k++) {
          const [cx, cz, spreadX, spreadZ] = cfg.zone || [TERRAIN_CX, TERRAIN_CZ, TERRAIN_W / 2 - 12, TERRAIN_D / 2 - 12];
          const x = clamp(cx + srange(-spreadX, spreadX), TERRAIN.minX + 6, TERRAIN.maxX - 6);
          const z = clamp(cz + srange(-spreadZ, spreadZ || spreadX), TERRAIN.minZ + 6, TERRAIN.maxZ - 6);
          if (cfg.ok(x, z)) {
            spot = { x, z };
            break;
          }
        }
        if (!spot) continue;
        const s = srange(cfg.minScale, cfg.maxScale);
        if (cfg.reserve) {
          const radius = cfg.reserve(s);
          reserve(spot.x, spot.z, radius);
          if (cfg.collide) colliders.push({ x: spot.x, z: spot.z, r: Math.max(0.35, radius * 0.66), type: cfg.colliderType || 'rock' });
        }
        const sy = s * srange(cfg.syMin ?? 0.85, cfg.syMax ?? 1.15);
        const sxz = cfg.uniform ? 1 : srange(0.88, 1.12);
        dummy.position.set(spot.x, groundY(spot.x, spot.z) + (cfg.yOffset || 0) - s * (cfg.sink || 0), spot.z);
        dummy.rotation.set(srange(-0.5, 0.5) * (cfg.tilt || 0), srange(0, Math.PI * 2), srange(-0.5, 0.5) * (cfg.tilt || 0));
        dummy.scale.set(s * sxz, sy, s * sxz);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed++, dummy.matrix);
      }
      mesh.count = placed;
      mesh.castShadow = !!cfg.castShadow && !lowPower;
      mesh.receiveShadow = !!cfg.receiveShadow && !lowPower;
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
    }
  };

  // High-detail hero boulders (limited count keeps triangle budget sane)
  scatter(models.boulder, {
    count: 8,
    lite: false,
    minScale: 1.5,
    maxScale: 2.9,
    sink: 0.22,
    tilt: 0.55,
    syMin: 0.78,
    syMax: 1.08,
    castShadow: true,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 5.4 && bogWet(x, z) < 0.22 && !nearStartOrScout(x, z, 9, 6) && !nearCabin(x, z, 2) && isFree(x, z, 3.2),
    reserve: (s) => s * 1.35,
    collide: true,
    colliderType: 'boulder'
  });
  // Mossy rock clusters
  scatter(models.rockSet, {
    maxVariants: 6,
    count: 6,
    minScale: 0.8,
    maxScale: 1.85,
    sink: 0.16,
    tilt: 0.8,
    syMin: 0.7,
    syMax: 1.1,
    castShadow: true,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 3.9 && bogWet(x, z) < 0.34 && !nearStartOrScout(x, z, 6.5, 4.5) && !nearCabin(x, z, 0.5) && isFree(x, z, 1.35),
    reserve: (s) => s * 1.05,
    collide: true
  });
  // Small scattered stones
  scatter(models.rock, {
    count: 22,
    minScale: 0.42,
    maxScale: 1.05,
    sink: 0.2,
    tilt: 1.1,
    syMin: 0.62,
    syMax: 1.05,
    castShadow: true,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 3.0 && bogWet(x, z) < 0.42 && !nearStartOrScout(x, z, 5, 3.5) && isFree(x, z, 0.75),
    reserve: (s) => s * 0.75,
    collide: true
  });
  // Stumps
  scatter(models.stump, {
    maxVariants: 2,
    liteVariants: 1,
    count: 8,
    minScale: 1.0,
    maxScale: 1.75,
    sink: 0.08,
    tilt: 0.24,
    syMin: 0.85,
    syMax: 1.1,
    castShadow: true,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 4.3 && bogWet(x, z) < 0.3 && !nearStartOrScout(x, z, 8, 5) && !nearCabin(x, z, 0.5) && isFree(x, z, 1.3),
    reserve: (s) => s * 1.05,
    collide: true,
    colliderType: 'stump'
  });
  // Fallen dead trunks
  scatter(models.trunk, {
    count: 6,
    lite: false,
    minScale: 2.1,
    maxScale: 3.4,
    sink: 0.12,
    tilt: 0.1,
    syMin: 0.8,
    syMax: 1.05,
    castShadow: true,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 6.2 && bogWet(x, z) < 0.36 && !nearStartOrScout(x, z, 10, 6) && !nearCabin(x, z, 2) && isFree(x, z, 2.1),
    reserve: (s) => s * 0.62,
    collide: true,
    colliderType: 'trunk'
  });

  // Summer forest floor: ferns, shrubs and moss cushions from Poly Haven.
  scatter(models.fern, {
    maxVariants: 3,
    count: 3,
    minScale: 0.85,
    maxScale: 1.9,
    sink: 0.03,
    tilt: 0.2,
    syMin: 0.8,
    syMax: 1.15,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 3.2 && bogWet(x, z) < 0.26 && !nearStartOrScout(x, z, 4, 3) && isFree(x, z, 0.6),
    reserve: (s) => s * 0.45
  });
  scatter(models.shrub, {
    maxVariants: 3,
    count: 2,
    minScale: 0.9,
    maxScale: 1.8,
    sink: 0.05,
    tilt: 0.15,
    syMin: 0.8,
    syMax: 1.12,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 3.8 && bogWet(x, z) < 0.32 && !nearStartOrScout(x, z, 5, 3.5) && !nearCabin(x, z, 0.2) && isFree(x, z, 0.9),
    reserve: (s) => s * 0.75
  });
  scatter(models.moss, {
    maxVariants: 2,
    count: 3,
    minScale: 0.6,
    maxScale: 1.4,
    sink: 0.04,
    tilt: 0.1,
    syMin: 0.7,
    syMax: 1.0,
    receiveShadow: true,
    ok: (x, z) => trailDist(x, z) > 3.4 && bogWet(x, z) < 0.45 && !nearStartOrScout(x, z, 4, 3),
    reserve: (s) => s * 0.5
  });

  // Procedural fallback rocks when no rock GLBs are available
  if (!models.boulder && !models.rock && !models.rockSet) {
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#77786b', roughness: 0.9 });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 64);
    for (let i = 0; i < 64; i++) {
      const x = srange(TERRAIN.minX + 8, TERRAIN.maxX - 8);
      const z = srange(TERRAIN.minZ + 8, TERRAIN.maxZ - 8);
      const s = srange(0.5, 1.8);
      dummy.position.set(x, groundY(x, z) + s * 0.35, z);
      dummy.rotation.set(srange(0, 1), srange(0, 6.28), srange(0, 1));
      dummy.scale.set(s, s * 0.7, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.castShadow = true;
    scene.add(rocks);
  }
}

/**
 * Sketchfab low-poly grass clumps instanced in meadow patches across the forest
 * floor. Alpha-tested, single draw call, no shadow casting to keep mobile fast.
 */
function buildMeadowGrass(scenery) {
  const tmpl = scenery?.grass;
  if (!tmpl?.geometry) return;
  const count = lowPower ? 110 : isTouch ? 340 : 600;
  const mesh = new THREE.InstancedMesh(tmpl.geometry, tmpl.material, count);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 70) {
    guard++;
    const px = srange(TERRAIN.minX + 6, TERRAIN.maxX - 6);
    const pz = srange(TERRAIN.minZ + 6, TERRAIN.maxZ - 6);
    // Patchy meadow distribution: sunlit clearings + verges, sparse deep forest.
    const patch =
      Math.sin(px * 0.11 + 0.4) * Math.cos(pz * 0.09 - 0.7) +
      0.45 * Math.sin(px * 0.27 - pz * 0.21);
    if (patch < -0.08) continue;
    if (trailDist(px, pz) < 3.1) continue;
    if (bogWet(px, pz) > 0.16) continue;
    if (nearStartOrScout(px, pz, 3.6, 3.4)) continue;
    if (CABIN_SITES.some((c) => Math.hypot(px - c.x, pz - c.z) < 3.4 * c.scale)) continue;
    const sc = srange(0.52, 1.25) * (0.78 + Math.max(0, patch) * 0.45);
    q.setFromAxisAngle(yAxis, srange(0, Math.PI * 2));
    pos.set(px, groundY(px, pz) - 0.03, pz);
    scl.set(sc, sc * srange(0.85, 1.3), sc);
    m.compose(pos, q, scl);
    mesh.setMatrixAt(placed, m);
    col.setHSL(0.235 + srange(-0.025, 0.045), 0.42, 0.7 + srange(-0.08, 0.1));
    mesh.setColorAt(placed, col);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

/** Small primitive ranger cabin used only if the Sketchfab cabin GLB fails. */
function createFallbackCabin() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#5d3d24', roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: '#33261c', roughness: 0.85 });
  const glow = new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb45e', emissiveIntensity: 1.8, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.7, 4.2), wood);
  base.position.y = 1.35;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 4.9), roof);
  roofL.position.set(-1.4, 3.3, 0);
  roofL.rotation.z = 0.62;
  roofL.castShadow = true;
  g.add(roofL);
  const roofR = roofL.clone();
  roofR.position.x = 1.4;
  roofR.rotation.z = -0.62;
  g.add(roofR);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), glow);
  win.position.set(0, 1.7, 2.11);
  g.add(win);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), roof);
  door.position.set(1.6, 0.9, 2.11);
  g.add(door);
  return g;
}

/**
 * Ranger cabins & lived-in campsites: Sketchfab log cabin models on stone
 * plinths with lit windows, fireplace flicker, campfires, smoke, benches and
 * stacked firewood. Adds warm pools of light across the forest evening.
 */
function buildCabins(scenery) {
  const source = scenery?.cabin || null;
  const sites = lowPower ? CABIN_SITES.slice(0, 2) : CABIN_SITES;
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#6f6a5e', roughness: 0.95 });
  const logMat = new THREE.MeshStandardMaterial({ color: '#5b3f27', roughness: 0.92 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#ff8a3d',
    emissive: '#ff6a1f',
    emissiveIntensity: 2.6,
    roughness: 0.6
  });
  const glowTex = new THREE.CanvasTexture(createGlowDotCanvas(64));
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const smokeTex = new THREE.CanvasTexture(createSoftPuffCanvas(64));
  smokeTex.colorSpace = THREE.SRGBColorSpace;

  sites.forEach((site, idx) => {
    const group = new THREE.Group();
    const gy = groundY(site.x, site.z);
    group.position.set(site.x, gy - 0.1, site.z);
    group.rotation.y = site.rot;
    group.scale.setScalar(site.scale);

    // Stone plinth so the cabin sits cleanly on the gently rolling ground.
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.5, 4.9), stoneMat);
    plinth.position.y = -0.08;
    plinth.receiveShadow = true;
    group.add(plinth);

    let cabin;
    if (source) {
      cabin = source.clone(true);
      cabin.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = !lowPower;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) {
          if (!mat) continue;
          mat.envMapIntensity = 0.55;
          if (mat.name === 'LC_Window_Glass') {
            mat.emissiveIntensity = 2.1;
          }
        }
      });
    } else {
      cabin = createFallbackCabin();
    }
    group.add(cabin);

    // --- Campfire pit, log bench and stacked firewood in the yard ---
    const fireLocal = new THREE.Vector3(4.3, 0, 2.7);
    const firePit = new THREE.Group();
    firePit.position.copy(fireLocal);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17 + (i % 3) * 0.025, 0), stoneMat);
      stone.position.set(Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55);
      stone.rotation.set(i * 0.4, i * 0.9, 0);
      stone.scale.y = 0.72;
      firePit.add(stone);
    }
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.82, 6), logMat);
      log.position.set(0, 0.12, 0);
      log.rotation.set(Math.PI * 0.44, (i / 3) * Math.PI, 0.2 * i);
      firePit.add(log);
    }
    const embers = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 5), emberMat);
    embers.position.y = 0.07;
    embers.scale.y = 0.45;
    firePit.add(embers);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#ff9a4a',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const flame = new THREE.Sprite(glowMat);
    flame.position.set(0, 0.45, 0);
    flame.scale.set(1.5, 1.15, 1);
    firePit.add(flame);
    group.add(firePit);

    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 2.0, 8), logMat);
    bench.rotation.set(0, 0.5, Math.PI / 2);
    bench.position.set(3.35, 0.16, 2.35);
    bench.castShadow = !lowPower;
    group.add(bench);

    const woodpile = new THREE.Group();
    woodpile.position.set(-3.65, 0, 2.0);
    woodpile.rotation.y = 0.35;
    for (let row = 0; row < 3; row++) {
      for (let c = 0; c < 4 - row; c++) {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.15, 6), logMat);
        stick.rotation.z = Math.PI / 2;
        stick.position.set(0, 0.12 + row * 0.2, (c - (3 - row) / 2) * 0.23);
        stick.castShadow = !lowPower && idx < 2;
        woodpile.add(stick);
      }
    }
    group.add(woodpile);

    scene.add(group);
    group.updateMatrixWorld(true);
    CABIN_OCCUPANCY.push({ x: site.x, z: site.z, r: 4.9 * site.scale });

    // Solid collision footprint (two circles cover the log walls).
    const c = Math.cos(site.rot);
    const s = Math.sin(site.rot);
    for (const lx of [-1.35, 1.35]) {
      colliders.push({ x: site.x + lx * site.scale * c, z: site.z - lx * site.scale * s, r: 2.15 * site.scale, type: 'cabin' });
    }

    // Warm point lights: window spill + fire flicker.
    if (!lowPower) {
      const winPos = group.localToWorld(new THREE.Vector3(2.3, 1.7, 1.7));
      const winLight = new THREE.PointLight('#ffb057', 14, 15, 2);
      winLight.position.copy(winPos);
      scene.add(winLight);
      flickerLights.push({ light: winLight, base: 14, amp: 0.12, phase: idx * 1.7, speed: 1.4 });

      const firePos = group.localToWorld(fireLocal.clone().setY(0.6));
      const fireLight = new THREE.PointLight('#ff8f43', 26, 19, 2);
      fireLight.position.copy(firePos);
      scene.add(fireLight);
      flickerLights.push({ light: fireLight, base: 26, amp: 0.28, phase: idx * 2.3 + 0.8, speed: 5.5 });
      // Smoke column from the campfire.
      for (let k = 0; k < 4; k++) {
        const mat = new THREE.SpriteMaterial({
          map: smokeTex,
          color: '#b9b2a4',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: true
        });
        const sp = new THREE.Sprite(mat);
        sp.position.copy(firePos);
        sp.visible = false;
        scene.add(sp);
        smokePuffs.push({
          sprite: sp,
          mat,
          x: firePos.x,
          y: firePos.y,
          z: firePos.z,
          offset: k / 4 + idx * 0.17,
          speed: 0.16 + k * 0.012,
          size: 1.25 + (k % 2) * 0.45,
          drift: 0.35 + (k % 3) * 0.12
        });
      }
    }
  });
}

/**
 * Low-poly forest crew / campers built from primitives. They give the map a
 * lived-in feel: a stranded driver waving beside the scout, warm-visibility
 * rangers patrolling the trail and campers hanging around the cabins.
 */
function buildNPCs() {
  const skin = new THREE.MeshStandardMaterial({ color: '#d9a37c', roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2c343b', roughness: 0.9 });
  const boots = new THREE.MeshStandardMaterial({ color: '#29221b', roughness: 0.95 });
  const vests = {
    hiVis: new THREE.MeshStandardMaterial({ color: '#e8e04a', roughness: 0.75, emissive: '#57501a', emissiveIntensity: 0.28 }),
    ranger: new THREE.MeshStandardMaterial({ color: '#486b45', roughness: 0.9 }),
    camper: new THREE.MeshStandardMaterial({ color: '#b85a35', roughness: 0.9 }),
    blue: new THREE.MeshStandardMaterial({ color: '#3d5f86', roughness: 0.9 })
  };
  const hatMat = new THREE.MeshStandardMaterial({ color: '#4a3a26', roughness: 0.9 });
  const hatHi = new THREE.MeshStandardMaterial({ color: '#e8e04a', roughness: 0.8 });

  const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.78, 6);
  legGeo.translate(0, 0.39, 0);
  const bootGeo = new THREE.BoxGeometry(0.15, 0.12, 0.28);
  const torsoGeo = new THREE.CylinderGeometry(0.23, 0.19, 0.72, 8);
  const armGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.62, 6);
  armGeo.translate(0, -0.31, 0);
  const headGeo = new THREE.SphereGeometry(0.155, 10, 8);
  const hatGeo = new THREE.ConeGeometry(0.3, 0.17, 10);

  function makeFigure(vestMat, hatTopMat) {
    const g = new THREE.Group();
    const legL = new THREE.Mesh(legGeo, dark);
    legL.position.x = -0.11;
    const legR = legL.clone();
    legR.position.x = 0.11;
    g.add(legL, legR);
    const bootL = new THREE.Mesh(bootGeo, boots);
    bootL.position.set(-0.11, 0.06, 0.04);
    const bootR = bootL.clone();
    bootR.position.x = 0.11;
    g.add(bootL, bootR);
    const torso = new THREE.Mesh(torsoGeo, vestMat);
    torso.position.y = 1.1;
    g.add(torso);
    const head = new THREE.Mesh(headGeo, skin);
    head.position.y = 1.62;
    g.add(head);
    const hat = new THREE.Mesh(hatGeo, hatTopMat || hatMat);
    hat.position.y = 1.78;
    g.add(hat);
    const armL = new THREE.Mesh(armGeo, vestMat);
    armL.position.set(-0.29, 1.4, 0);
    armL.rotation.z = -0.12;
    const armR = new THREE.Mesh(armGeo, vestMat);
    armR.position.set(0.29, 1.4, 0);
    armR.rotation.z = 0.12;
    g.add(armL, armR);
    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = !lowPower;
        o.receiveShadow = false;
      }
    });
    g.scale.setScalar(0.98);
    return { group: g, legL, legR, armL, armR, torso, head };
  }

  function addActor(cfg) {
    const fig = makeFigure(vests[cfg.vest] || vests.hiVis, cfg.hat === 'hiVis' ? hatHi : hatMat);
    fig.group.position.set(cfg.x, groundY(cfg.x, cfg.z), cfg.z);
    fig.group.rotation.y = cfg.yaw || 0;
    scene.add(fig.group);
    npcActors.push({ ...fig, ...cfg, phase: cfg.phase || Math.random() * 6.28 });
  }

  // Stranded driver beside the bogged scout, waving for help.
  const sx = SCOUT_START.x + 3.4;
  const sz = SCOUT_START.z + 2.6;
  addActor({ x: sx, z: sz, yaw: 2.4, vest: 'hiVis', hat: 'hiVis', kind: 'wave', phase: 0.4 });

  // Campers & ranger at the cabins.
  const sites = lowPower ? CABIN_SITES.slice(0, 2) : CABIN_SITES;
  const camperSpots = [
    { site: 0, lx: 3.1, lz: 3.1, vest: 'camper', kind: 'idle', yaw: 2.2 },
    { site: 0, lx: -2.6, lz: 3.6, vest: 'blue', kind: 'idle', yaw: 3.2 },
    { site: 1, lx: 4.6, lz: 1.8, vest: 'ranger', kind: 'idle', yaw: -1.2 },
    { site: 2, lx: -3.4, lz: 2.7, vest: 'camper', kind: 'idle', yaw: 1.4 }
  ];
  for (const spot of camperSpots) {
    if (!sites[spot.site]) continue;
    if (lowPower && spot.site === 0 && spot.vest === 'blue') continue;
    const site = CABIN_SITES[spot.site];
    const c = Math.cos(site.rot);
    const s = Math.sin(site.rot);
    const wx = site.x + (spot.lx * c + spot.lz * s) * site.scale;
    const wz = site.z + (-spot.lx * s + spot.lz * c) * site.scale;
    addActor({ x: wx, z: wz, yaw: spot.yaw, vest: spot.vest, kind: spot.kind, phase: spot.lx * 1.7 });
  }

  // Hikers strolling gentle loops along the trail (skip the two furthest on lite mode).
  const walkerDefs = [
    { from: [-4, 44], to: [6, 20], vest: 'ranger', speed: 0.85 },
    { from: [20, -26], to: [14, -54], vest: 'camper', speed: 0.7 },
    { from: [-8, -82], to: [-9, -104], vest: 'blue', speed: 0.8 },
    { from: [22, -122], to: [46, -134], vest: 'hiVis', speed: 0.9 }
  ];
  walkerDefs.forEach((w, i) => {
    if (lowPower && i > 0) return;
    if (isTouch && i > 2) return;
    const mid = [(w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2];
    addActor({
      x: mid[0],
      z: mid[1],
      yaw: 0,
      vest: w.vest,
      kind: 'walk',
      from: w.from,
      to: w.to,
      speed: w.speed,
      t: (i * 0.37) % 1,
      dir: 1,
      phase: i * 1.9
    });
  });
}

/* ————————————————————————————————————————————————————————————————
   10 — Volumetric headlights: additive light-shaft cones with soft silhouette
   falloff + drifting dust-mote noise, paired with warm emissive lamps, glow
   sprites and real SpotLights that pool warm light through the forest ahead.
———————————————————————————————————————————————————————————————— */
const headlightBeamUniforms = {
  uColor: { value: new THREE.Color('#ffc26c') },
  uTime: { value: 0 },
  uIntensity: { value: 0.55 },
  uLength: { value: 13.5 }
};

function createHeadlightBeamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: headlightBeamUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      uniform float uLength;
      varying float vAlong;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vAlong = clamp(-position.z / uLength, 0.0, 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;
      varying float vAlong;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        float along = vAlong;
        float fade = smoothstep(0.0, 0.055, along) * pow(1.0 - along, 1.55);
        float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float dust = 0.84 + 0.16 * sin(vWorldPos.x * 2.6 + uTime * 0.8)
                   * sin(vWorldPos.y * 3.4 - uTime * 0.65 + vWorldPos.z * 1.1);
        float a = fade * (0.16 + 0.84 * ndv * ndv) * dust;
        gl_FragColor = vec4(uColor * a * uIntensity, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

let headlightGlowTexture = null;
function addHeadlights(vehicle, opts) {
  if (!vehicle) return;
  const { lensX, lensY, lensZ, beamLen = 14.5, beamR = 1.85, spotIntensity = 260 } = opts;
  if (!headlightGlowTexture) {
    headlightGlowTexture = new THREE.CanvasTexture(createSoftPuffCanvas(64));
    headlightGlowTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const beamGeo = new THREE.ConeGeometry(beamR, beamLen, 22, 1, true);
  beamGeo.translate(0, -beamLen / 2, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = createHeadlightBeamMaterial();
  const lensGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const lensMat = new THREE.MeshBasicMaterial({ color: '#fff3d4', toneMapped: false, fog: false });
  const haloMat = new THREE.SpriteMaterial({
    map: headlightGlowTexture,
    color: '#ffe3ad',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  for (const sx of [-1, 1]) {
    const lx = lensX * sx;
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(lx, lensY, lensZ);
    lens.renderOrder = 6;
    vehicle.add(lens);

    const halo = new THREE.Sprite(haloMat);
    halo.position.set(lx, lensY, lensZ - 0.04);
    halo.scale.setScalar(0.52);
    halo.renderOrder = 7;
    vehicle.add(halo);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(lx, lensY, lensZ - 0.06);
    beam.rotation.x = -0.028;
    beam.renderOrder = 5;
    beam.frustumCulled = false;
    vehicle.add(beam);
  }

  const spot = new THREE.SpotLight('#ffd49a', spotIntensity, 36, 0.4, 0.88, 2.0);
  spot.position.set(0, lensY + 0.1, lensZ + 0.05);
  spot.castShadow = false;
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.28, lensZ - beamLen);
  vehicle.add(spot, spotTarget);
  spot.target = spotTarget;
}

/* ————————————————————————————————————————————————————————————————
   Build the world from loaded assets (with procedural fallbacks)
———————————————————————————————————————————————————————————————— */

function buildMountains() {
  // Layered blue-green forested ridges fading into the hazy golden horizon.
  const layers = [
    { radius: 185, base: -10, maxH: 42, low: '#33492f', high: '#69805b', seg: 96, seed: 2.3 },
    { radius: 258, base: -14, maxH: 78, low: '#415a44', high: '#849a7e', seg: 112, seed: 5.1 },
    { radius: 338, base: -18, maxH: 116, low: '#5c7462', high: '#a6b6a2', seg: 128, seed: 8.4 }
  ];
  const tmp = new THREE.Color();
  const warm = new THREE.Color('#c2ad7e');
  for (const L of layers) {
    const cLow = new THREE.Color(L.low);
    const cHigh = new THREE.Color(L.high);
    const positions = [];
    const colors = [];
    const indices = [];
    for (let i = 0; i <= L.seg; i++) {
      const a = (i / L.seg) * Math.PI * 2;
      const n =
        Math.sin(a * 3 + L.seed) * 0.3 +
        Math.sin(a * 7 + L.seed * 1.7) * 0.24 +
        Math.sin(a * 13 + L.seed * 2.9) * 0.16 +
        Math.sin(a * 29 + L.seed * 4.1) * 0.07;
      const ridge = clamp(0.46 + n * 0.62, 0.1, 1);
      const h = L.maxH * ridge;
      const wob = 1 + Math.sin(a * 5 + L.seed) * 0.035;
      const x = Math.cos(a) * L.radius * wob;
      const z = Math.sin(a) * L.radius * wob;
      positions.push(x, L.base, z, x * 0.97, L.base + h, z * 0.97);
      tmp.copy(cLow).lerp(cHigh, clamp(h / L.maxH, 0, 1));
      colors.push(tmp.r, tmp.g, tmp.b);
      // Sun-facing ridge crest catches warm light.
      const sunK = clamp(0.5 + 0.5 * Math.cos(a - 2.6), 0, 1);
      tmp.copy(cLow).lerp(cHigh, clamp(h / L.maxH + 0.22, 0, 1)).lerp(warm, sunK * 0.16);
      colors.push(tmp.r, tmp.g, tmp.b);
      if (i < L.seg) {
        const k = i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    scene.add(mesh);
  }
}

function buildWorld(assets) {
  const T = assets.textures || {};
  const M = assets.models || {};
  const SC = assets.scenery || {};

  // Layout the forest first so the terrain can bake canopy ambient occlusion.
  scatterSeed = 9173;
  treePositions = generateTreePositions();

  // Sky & image-based lighting (HDRI graded to golden-hour evening in assets.js)
  if (assets.sky?.hdr && assets.sky?.envMap) {
    scene.background = assets.sky.hdr;
    scene.environment = assets.sky.envMap;
    scene.environmentIntensity = 0.62;
    scene.backgroundIntensity = 1.0;
    scene.backgroundRotation = new THREE.Euler(0, 2.35, 0);
    scene.environmentRotation = new THREE.Euler(0, 2.35, 0);
    scene.fog.color.set('#c4b592');
  } else {
    scene.background = new THREE.Color('#9db2b4');
    scene.fog.color.set('#c4b592');
  }

  buildMountains();

  // --- Ground materials: Poly Haven forest floor with procedural fallbacks ---
  const aniso = Math.min(lowPower ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  let groundDiff = T.groundDiff;
  let groundNormal = T.groundNormal;
  let groundRough = T.groundRough;
  if (!groundDiff || !groundRough) {
    const fallbackAlbedo = new THREE.CanvasTexture(createForestFloorCanvas(lowPower ? 256 : 512));
    fallbackAlbedo.colorSpace = THREE.SRGBColorSpace;
    fallbackAlbedo.wrapS = fallbackAlbedo.wrapT = THREE.RepeatWrapping;
    fallbackAlbedo.anisotropy = aniso;
    const fallbackRough = new THREE.CanvasTexture(createGroundRoughnessCanvas(lowPower ? 256 : 512));
    fallbackRough.colorSpace = THREE.NoColorSpace;
    fallbackRough.wrapS = fallbackRough.wrapT = THREE.RepeatWrapping;
    fallbackRough.anisotropy = aniso;
    groundDiff = groundDiff || fallbackAlbedo;
    groundRough = groundRough || fallbackRough;
  }

  // Terrain — a 230 × 260 m rolling forest basin.
  const segX = lowPower ? 76 : 136;
  const segZ = lowPower ? 88 : 156;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(TERRAIN_CX, 0, TERRAIN_CZ);
  const tPos = terrainGeo.attributes.position;
  const vColors = new Float32Array(tPos.count * 3);
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, groundY(x, z));
    const bw = bogWet(x, z);
    const tf = trailFactor(x, z);
    const variation = 0.92 + 0.07 * Math.sin(x * 0.23) * Math.cos(z * 0.19) + 0.04 * Math.sin((x + z) * 0.51);
    // Mossy green clearings vs. sun-dried earth.
    const green = 0.5 + 0.5 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.05 - 0.4);
    let r = variation * lerp(1.02, 0.8, green);
    let g = variation * lerp(0.96, 1.04, green);
    let b = variation * lerp(0.82, 0.72, green);
    // Worn trail ribbon scuffs the ground toward sandy grit.
    const tl = tf * 0.55;
    r = lerp(r, 1.04, tl);
    g = lerp(g, 0.95, tl);
    b = lerp(b, 0.82, tl);
    // Dark organic mud / wet clay around the bog basin.
    const bm = clamp((bw - 0.1) / 0.82, 0, 1);
    r = lerp(r, 0.58, bm * 0.86);
    g = lerp(g, 0.52, bm * 0.86);
    b = lerp(b, 0.43, bm * 0.86);
    // 4 — Baked canopy ambient occlusion in the terrain vertex colours.
    let ao = 1;
    for (let ti = 0; ti < treePositions.length; ti++) {
      const t = treePositions[ti];
      const dx = x - t.x;
      const dz = z - t.z;
      const d2 = dx * dx + (dz * 1.12) * (dz * 1.12);
      const rr = 2.6 + 1.5 * (t.s || 1);
      if (d2 < rr * rr * 2.2) ao -= 0.34 * Math.exp(-d2 / (rr * rr * 0.62));
    }
    ao = clamp(ao, 0.56, 1);
    vColors[i * 3] = r * ao;
    vColors[i * 3 + 1] = g * ao;
    vColors[i * 3 + 2] = b * ao;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: tiled(groundDiff, 22, 26),
    normalMap: groundNormal ? tiled(groundNormal, 22, 26) : null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tiled(groundRough, 22, 26),
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    color: new THREE.Color('#ffffff'),
    envMapIntensity: 0.42
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Dynamic mud / wet track overlay shares the terrain geometry
  paintMudBase();
  mudTexture = new THREE.CanvasTexture(mudCanvas);
  mudTexture.colorSpace = THREE.SRGBColorSpace;
  mudTexture.anisotropy = aniso;
  mudTexture.wrapS = mudTexture.wrapT = THREE.ClampToEdgeWrapping;
  mudTextureObj = mudTexture;
  rutNormalTexture = new THREE.CanvasTexture(rutNormalCanvas);
  rutNormalTexture.colorSpace = THREE.NoColorSpace;
  rutNormalTexture.wrapS = rutNormalTexture.wrapT = THREE.ClampToEdgeWrapping;
  rutNormalTexture.anisotropy = aniso;
  rutNormalFinished = false;
  updateRutNormalTexture();
  rutRoughTexture = new THREE.CanvasTexture(rutRoughCanvas);
  rutRoughTexture.colorSpace = THREE.NoColorSpace;
  rutRoughTexture.wrapS = rutRoughTexture.wrapT = THREE.ClampToEdgeWrapping;
  rutRoughTexture.anisotropy = aniso;
  const mudOverlayMat = new THREE.MeshStandardMaterial({
    map: mudTexture,
    normalMap: rutNormalTexture,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: rutRoughTexture,
    transparent: true,
    roughness: 1.0,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    envMapIntensity: 0.75
  });
  const mudOverlay = new THREE.Mesh(terrainGeo, mudOverlayMat);
  mudOverlay.position.y = 0.045;
  mudOverlay.renderOrder = 2;
  mudOverlay.receiveShadow = false;
  scene.add(mudOverlay);

  // Gravel / dirt trail ribbon (Poly Haven Rocky Trail textures)
  const trailMat = new THREE.MeshStandardMaterial({
    map: T.trailDiff ? tiled(T.trailDiff, 1, 1) : null,
    normalMap: T.trailNormal ? tiled(T.trailNormal, 1, 1) : null,
    roughnessMap: T.trailRough ? tiled(T.trailRough, 1, 1) : null,
    color: T.trailDiff ? new THREE.Color('#b7a488') : new THREE.Color('#8b7658'),
    roughness: 1.0,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    envMapIntensity: 0.45
  });
  const trailMesh = new THREE.Mesh(buildTrailGeometry(), trailMat);
  trailMesh.receiveShadow = true;
  trailMesh.renderOrder = 1;
  scene.add(trailMesh);

  // Forest bog pond: murky water with travelling ripples, planar reflection
  // and drifting algae mats (step 7).
  const pondMaskTex = new THREE.CanvasTexture(createPondRoughnessCanvas(lowPower ? 256 : 512));
  pondMaskTex.colorSpace = THREE.NoColorSpace;
  pondMaskTex.wrapS = pondMaskTex.wrapT = THREE.RepeatWrapping;
  pondMaskTex.anisotropy = aniso;
  const bogGeo = new THREE.CircleGeometry(12.9, lowPower ? 48 : 76);
  const bogReflector = new Reflector(bogGeo, {
    textureWidth: lowPower ? 512 : 1024,
    textureHeight: lowPower ? 512 : 1024,
    clipBias: 0.004,
    color: '#7a7f58',
    multisample: lowPower ? 0 : 4,
    shader: bogWaterShader
  });
  bogReflector.rotation.x = -Math.PI / 2;
  bogReflector.position.set(BOG.x, WATER_Y, BOG.z);
  bogReflector.name = 'forest-bog-reflector';
  const waterMat = bogReflector.material;
  waterMat.uniforms.tMask.value = pondMaskTex;
  waterMat.uniforms.fogColor.value = scene.fog.color.clone();
  waterMat.uniforms.fogDensity.value = scene.fog.density;
  waterMat.uniforms.sunDir.value.copy(sun.position).normalize();
  waterMat.uniforms.sunColor.value.copy(sun.color);
  waterMat.uniforms.time.value = 0;
  iceReflectionMat = waterMat;
  bogMat = waterMat;
  bogNormal = null;
  scene.add(bogReflector);

  // Forest, grass, rocks, cabins, NPCs & ambient fireflies
  buildPines(T, SC);
  buildTreeAmbientOcclusion();
  scatterModels(M);
  buildMeadowGrass(SC);
  buildCabins(SC);
  buildNPCs();

  // Fireflies / warm pollen motes drifting around the bog and cabins.
  const glowTex = new THREE.CanvasTexture(createGlowDotCanvas(32));
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const flyCount = lowPower ? 10 : 26;
  for (let i = 0; i < flyCount; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: i % 3 === 0 ? '#fff0b0' : '#d7ff8a',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.setScalar(0.32 + (i % 4) * 0.09);
    sp.visible = true;
    scene.add(sp);
    // Anchor half around the bog, half near the cabin sites.
    let hx;
    let hz;
    if (i % 2 === 0) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = 4 + ((i * 3.7) % (BOG.radius + 4));
      hx = BOG.x + Math.cos(a) * r;
      hz = BOG.z + Math.sin(a) * r * 0.85;
    } else {
      const site = CABIN_SITES[i % CABIN_SITES.length];
      hx = site.x + Math.sin(i * 1.9) * 9;
      hz = site.z + Math.cos(i * 2.7) * 9;
    }
    fireflies.push({
      sprite: sp,
      mat,
      x: hx,
      z: hz,
      y: groundY(hx, hz) + 0.9 + (i % 5) * 0.25,
      phase: i * 1.37,
      radius: 1.4 + (i % 3) * 0.7,
      speed: 0.35 + (i % 4) * 0.12
    });
  }

  // Vehicles
  truck = buildTruck('#c04b30', true);
  scout = buildTruck('#843826', false);
  scene.add(truck, scout);

  // 10 — Headlights: roost rig throws long warm beams; the stranded scout idles on low beams.
  addHeadlights(truck, { lensX: 0.82, lensY: 1.08, lensZ: -2.34, beamLen: 13.5, beamR: 1.45, spotIntensity: 92 });
  addHeadlights(scout, { lensX: 0.62, lensY: 1.0, lensZ: -2.3, beamLen: 11, beamR: 1.3, spotIntensity: 58 });

  // In-world recovery beacon floating above the stranded scout
  const beaconMat = new THREE.MeshBasicMaterial({
    color: '#d4ff58',
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
    fog: false
  });
  const beaconDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), beaconMat);
  const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.032, 6, 30), beaconMat);
  const beaconBeamMat = new THREE.MeshBasicMaterial({
    color: '#d4ff58',
    transparent: true,
    opacity: 0.24,
    depthTest: false,
    depthWrite: false,
    fog: false
  });
  const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.4, 6, 1, true), beaconBeamMat);
  beaconBeam.position.y = -2.95;
  for (const m of [beaconDiamond, beaconRing, beaconBeam]) {
    m.renderOrder = 18;
    m.frustumCulled = false;
    m.castShadow = false;
  }
  beaconDiamond.renderOrder = 19;
  const beaconGroup = new THREE.Group();
  beaconGroup.add(beaconDiamond, beaconRing, beaconBeam);
  scene.add(beaconGroup);
  beacon = { group: beaconGroup, diamond: beaconDiamond, ring: beaconRing, mat: beaconMat, beamMat: beaconBeamMat };

  // 9 — Instanced mud clods flung up by the tyres (roost + bog splash)
  const maxMud = lowPower ? 150 : 340;
  const mudGeo = new THREE.IcosahedronGeometry(1, 1);
  const mudBallMat = new THREE.MeshStandardMaterial({
    color: '#5a3f26',
    roughness: 0.72,
    metalness: 0.0,
    emissive: '#241609',
    emissiveIntensity: 0.18,
    envMapIntensity: 0.55,
    flatShading: true
  });
  mudParticles = new THREE.InstancedMesh(mudGeo, mudBallMat, maxMud);
  mudParticles.frustumCulled = false;
  mudParticles.castShadow = false;
  for (let i = 0; i < maxMud; i++) {
    particlePool.push({
      active: false,
      life: 0,
      maxLife: 1,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.05,
      splashy: false
    });
    particleDummy.position.set(0, -999, 0);
    particleDummy.scale.setScalar(0.001);
    particleDummy.updateMatrix();
    mudParticles.setMatrixAt(i, particleDummy.matrix);
  }
  mudParticles.instanceMatrix.needsUpdate = true;
  scene.add(mudParticles);

  // 9 — Soft billboard puffs of airborne dust behind spinning tyres.
  const puffTex = new THREE.CanvasTexture(createSoftPuffCanvas(64));
  puffTex.colorSpace = THREE.SRGBColorSpace;
  const mistCount = lowPower ? 20 : 36;
  for (let i = 0; i < mistCount; i++) {
    const mat = new THREE.SpriteMaterial({
      map: puffTex,
      color: '#c9b290',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: true
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 4;
    scene.add(sprite);
    dustMist.push({ sprite, mat, active: false, life: 0, maxLife: 0.7, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1 });
  }

  // Water ripple rings
  const rippleGeo = new THREE.RingGeometry(0.62, 0.72, 28);
  rippleGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#e2d3a8',
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.visible = false;
    mesh.position.y = WATER_Y + 0.015;
    mesh.renderOrder = 3;
    scene.add(mesh);
    ripples.push({ mesh, mat, life: 0, max: 1, size: 1, active: false });
  }

  // Winch cable
  cablePositions = new Float32Array(28 * 3);
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.BufferAttribute(cablePositions, 3));
  cable = new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: '#dcc282' }));
  cable.visible = false;
  cable.frustumCulled = false;
  scene.add(cable);
}

async function applyOptionalGLB(assets) {
  const list = assets.manifest?.optionalGLB || [];
  if (!list.length) return;
  const gltfLoader = new GLTFLoader();
  for (const key of list) {
    const url = ASSET_REGISTRY[key];
    if (!url) continue;
    const gltfScene = await loadOptionalGLB(gltfLoader, url);
    if (!gltfScene) continue;
    const target = key === 'truck' ? truck : key === 'scout' ? scout : null;
    if (!target) continue;
    target.userData.shell.clear();
    target.userData.shell.add(gltfScene);
  }
}

/* ————————————————————————————————————————————————————————————————
   Vehicle & mud physics
———————————————————————————————————————————————————————————————— */
function updateVehicle(dt) {
  const throttle = complete ? 0 : (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0);
  const steerIn = complete ? 0 : (held.has('a') ? 1 : 0) - (held.has('d') ? 1 : 0);

  let sy = Math.sin(player.yaw);
  let cy = Math.cos(player.yaw);
  let fx = -sy;
  let fz = -cy;
  let rx = cy;
  let rz = -sy;
  let vf = player.vx * fx + player.vz * fz;
  let vl = player.vx * rx + player.vz * rz;

  // 1 — Sample the ground under every wheel
  let wetSum = 0;
  let churnSum = 0;
  let trailSum = 0;
  let sinkSum = 0;
  let muSum = 0;
  for (const w of player.wheels) {
    w.x = player.x + cy * w.lx + sy * w.lz;
    w.z = player.z - sy * w.lx + cy * w.lz;
    const bw = bogWet(w.x, w.z);
    const ch = Math.min(1.3, churnSample(w.x, w.z));
    const tf = trailFactor(w.x, w.z);
    w.bog = bw;
    w.churn = ch;
    w.trail = tf;
    w.wet = clamp(bw * 1.04 + ch * 0.5 + tf * 0.12, 0, 1);
    w.muBase = lerp(0.98, 0.3, smoothstep(0.08, 0.82, w.wet)) + tf * 0.04 * (1 - bw);
    w.muEff = w.muBase + (player.locked ? 0.05 : 0);

    // Sinkage: wheels dig into soft bog and spin-sink under throttle
    const targetSink = w.bog * 0.36 + ch * 0.14 * (1 - w.bog * 0.5) + tf * 0.02;
    const spinDig = Math.abs(throttle) * w.wet * 0.1 + (w.slip > 0.4 ? 0.05 * w.wet : 0);
    const target = clamp(targetSink + spinDig, 0, 0.52);
    const sinkRate = w.wet > 0.22 ? 1.15 : 3.0;
    w.sink = damp(w.sink, target, sinkRate, dt);
    w.inWater = groundY(w.x, w.z) < WATER_Y - 0.03;
    wetSum += w.wet;
    churnSum += w.churn;
    trailSum += w.trail;
    sinkSum += w.sink;
    muSum += w.muEff;
  }
  const wetAvg = wetSum / 4;
  const churnAvg = churnSum / 4;
  const trailAvg = trailSum / 4;
  const sinkAvg = sinkSum / 4;
  const muAvg = muSum / 4;

  // 2 — Steering & yaw
  player.steer = damp(player.steer, steerIn * lerp(1, 0.72, wetAvg), 8, dt);
  const speedMag = Math.abs(vf);
  const targetYawRate = (vf / WHEELBASE) * Math.tan(player.steer * 0.52) * (1 - wetAvg * 0.22);
  player.yawRate = damp(player.yawRate, targetYawRate, lerp(7.5, 3.6, wetAvg), dt);
  player.yaw += player.yawRate * dt;

  // Re-project velocity onto the rotated chassis: lateral component becomes slide
  sy = Math.sin(player.yaw);
  cy = Math.cos(player.yaw);
  fx = -sy;
  fz = -cy;
  rx = cy;
  rz = -sy;
  vf = player.vx * fx + player.vz * fz;
  vl = player.vx * rx + player.vz * rz;

  // 3 — Traction, wheelspin & open/locked differential behaviour
  const driveDir = throttle > 0 ? 1 : throttle < 0 ? -1 : 0;
  const driveDemand =
    throttle * (vf * throttle < -0.3 ? 10.8 : throttle > 0 ? 8.4 : 5.2) * (player.locked ? 1.1 : 1);
  const demandAbs = Math.abs(driveDemand);
  const caps = player.wheels.map((w) => w.muEff * GRAVITY * w.load);
  let capTotal = 0;
  for (let a = 0; a < 4; a += 2) {
    if (player.locked) {
      capTotal += caps[a] + caps[a + 1];
    } else {
      // Open differential: an axle can only transmit what its weakest wheel can hold
      capTotal += 2 * Math.min(caps[a], caps[a + 1]);
    }
  }
  let slipTotal = 0;
  for (let i = 0; i < 4; i++) {
    const w = player.wheels[i];
    const cap = caps[i];
    let slipTarget = 0;
    if (driveDir !== 0) {
      const excess = demandAbs * w.load - cap;
      if (excess > 0) slipTarget = clamp(excess / Math.max(1.0, cap), 0, 1) * 0.95;
      if (w.wet > 0.3 && speedMag < 2.8) {
        const mire = (0.16 + w.wet * 0.52) * (1 - speedMag / 3.6) * (0.55 + 0.45 * Math.min(1, Math.abs(throttle)));
        slipTarget = Math.max(slipTarget, mire);
      }
      if (w.churn > 0.25 && speedMag < 2.0) slipTarget = Math.max(slipTarget, w.churn * 0.22);
    } else if (Math.abs(vf) > 0.4 && w.wet > 0.3) {
      slipTarget = 0.06 + w.wet * 0.08;
    }
    w.slip = damp(w.slip, clamp(slipTarget, 0, 2.2), slipTarget > w.slip ? 6.0 : 2.9, dt);
  }
  // Locked axles spin both wheels together
  if (player.locked) {
    for (let a = 0; a < 4; a += 2) {
      const s = (player.wheels[a].slip + player.wheels[a + 1].slip) / 2;
      player.wheels[a].slip = s;
      player.wheels[a + 1].slip = s;
    }
  }
  for (const w of player.wheels) {
    slipTotal += w.slip;
    const spinDir = driveDir !== 0 ? driveDir : vf >= 0 ? 1 : -1;
    const targetSpin = vf / WHEEL_R + spinDir * w.slip * 44;
    w.spinVel = damp(w.spinVel, targetSpin, w.slip > 0.12 ? 10 : 16, dt);
    w.spin += w.spinVel * dt;
  }
  const slipAvg = slipTotal / 4;

  // 4 — Longitudinal forces
  const gripEff = 1 - Math.min(0.25, slipAvg * 0.16);
  let aF = 0;
  if (driveDir !== 0) aF = clamp(driveDemand, -capTotal, capTotal) * gripEff;

  const sampleF = groundY(player.x + fx * 0.9, player.z + fz * 0.9);
  const sampleB = groundY(player.x - fx * 0.9, player.z - fz * 0.9);
  const slopeA = (-(sampleF - sampleB) / 1.8) * 7.2;
  vf += (aF + slopeA) * dt;

  // Rolling / mud-plowing resistance
  const rolling = 0.12 + wetAvg * 0.4 + sinkAvg * 0.95 + churnAvg * 0.18 + (throttle === 0 ? 3.0 : 0);
  vf *= Math.exp(-rolling * dt);
  if (Math.abs(vf) > 0.02) {
    const resist = (0.1 + wetAvg * 0.55 + sinkAvg * 0.85) * dt;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), resist);
  } else if (wetAvg < 0.2) {
    vf *= Math.exp(-8 * dt);
  }
  vf = clamp(vf, -4.2, 10);

  // 5 — Lateral grip (low in mud: the truck slides and drifts)
  const latGrip = lerp(10.5, 2.2, smoothstep(0.05, 0.75, wetAvg));
  vl *= Math.exp(-latGrip * dt);

  // 6 — Integrate world position
  player.vx = fx * vf + rx * vl;
  player.vz = fz * vf + rz * vl;
  let nx = player.x + player.vx * dt;
  let nz = player.z + player.vz * dt;
  if (nx < WORLD.minX || nx > WORLD.maxX) {
    nx = clamp(nx, WORLD.minX, WORLD.maxX);
    player.vx *= -0.2;
  }
  if (nz < WORLD.minZ || nz > WORLD.maxZ) {
    nz = clamp(nz, WORLD.minZ, WORLD.maxZ);
    player.vz *= -0.2;
  }

  // 6b — Solid world: trees, boulders, stumps, fallen trunks and the scout
  const PLAYER_R = 1.05;
  let bumped = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      const dx = nx - c.x;
      const dz = nz - c.z;
      if (Math.abs(dx) > 4.2 || Math.abs(dz) > 4.2) continue;
      const min = c.r + PLAYER_R;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const px = dx / d;
      const pz = dz / d;
      nx = c.x + px * min;
      nz = c.z + pz * min;
      const vn = player.vx * px + player.vz * pz;
      if (vn < 0) {
        player.vx -= vn * px;
        player.vz -= vn * pz;
      }
      bumped = true;
    }
    {
      const dx = nx - npc.x;
      const dz = nz - npc.z;
      const min = 2.05 + PLAYER_R;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const px = dx / d;
        const pz = dz / d;
        nx = npc.x + px * min;
        nz = npc.z + pz * min;
        const vn = player.vx * px + player.vz * pz;
        if (vn < 0) {
          player.vx -= vn * px;
          player.vz -= vn * pz;
        }
        bumped = true;
      }
    }
  }
  if (bumped) {
    vf = (player.vx * fx + player.vz * fz) * 0.82;
    vl *= 0.55;
    player.vx = fx * vf + rx * vl;
    player.vz = fz * vf + rz * vl;
  }
  player.x = nx;
  player.z = nz;
  player.vf = vf;
  player.vl = vl;
  player.wet = wetAvg;
  player.churn = churnAvg;
  player.trail = trailAvg;
  player.sink = sinkAvg;
  player.slip = slipAvg;
  player.mu = muAvg;

  // 7 — Mud coating on the bodywork
  const mudGain = wetAvg * (0.018 + slipAvg * 0.06 + Math.abs(vf) * 0.006);
  player.mudiness = clamp(player.mudiness + mudGain * dt, 0, 1);

  // 8 — Bog down detection
  const digging = Math.abs(throttle) > 0 && Math.abs(vf) < 0.65 && (slipAvg > 0.26 || (wetAvg > 0.45 && sinkAvg > 0.16));
  if (digging) player.stuck += dt;
  else player.stuck = Math.max(0, player.stuck - dt * 2.4);
  if (player.stuck > 1.25 && !stuckToastShown) {
    stuckToastShown = true;
    showToast('BOGGED DOWN — DIFF LOCK, ROCK IT OUT OR WINCH');
    playSquelch(1.3);
  }
  if (player.stuck < 0.15) stuckToastShown = false;
  ui.stuckAlert.classList.toggle('visible', player.stuck > 1.25 && !complete);
}

function updateWinch(dt) {
  if (!winch || complete) return;
  const dx = player.x - npc.x;
  const dz = player.z - npc.z;
  const d = Math.hypot(dx, dz) || 0.001;
  if (d > 44) {
    winch = false;
    ui.winchHud.classList.remove('active');
    ui.winchBtn.classList.remove('active');
    ui.winchBtnLabel.innerHTML = 'DEPLOY WINCH<small>E</small>';
    showToast('WINCH LINE OVERSTRESSED — RELEASED');
    playSquelch(1.2);
    return;
  }
  const ux = dx / d;
  const uz = dz / d;
  const pullSpeed = d > 16 ? 3.0 : d > 10 ? 2.2 : 1.2;
  npc.x += ux * pullSpeed * dt;
  npc.z += uz * pullSpeed * dt;
  npc.yaw = damp(npc.yaw, Math.atan2(-ux, -uz), 3, dt);
  npc.wheelSpin = (npc.wheelSpin || 0) + dt * 3.6;
  npc.dist = d;

  // Winch assists the mired truck toward the anchor
  if (player.wet > 0.25 && Math.abs(player.vf) < 2.4) {
    const assist = (0.7 + player.wet * 0.9) * dt;
    player.vx -= ux * assist * 2.0;
    player.vz -= uz * assist * 2.0;
    player.x -= ux * assist * 0.9;
    player.z -= uz * assist * 0.9;
  } else {
    npc.dist = d;
  }
  if (d < 8.6) completeMission();
}

function updateTruckVisual(dt) {
  if (!truck) return;
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  let frontH = 0;
  let rearH = 0;
  let leftH = 0;
  let rightH = 0;
  let sumH = 0;
  for (const w of player.wheels) {
    w.x = player.x + cy * w.lx + sy * w.lz;
    w.z = player.z - sy * w.lx + cy * w.lz;
    w.ground = groundY(w.x, w.z);
    w.turf = w.ground - w.sink * 0.62;
    sumH += w.turf;
    if (w.front) frontH += w.turf * 0.5;
    else rearH += w.turf * 0.5;
    if (w.lx < 0) leftH += w.turf * 0.5;
    else rightH += w.turf * 0.5;
  }
  const avgH = sumH / 4;
  const targetPitch = clamp(Math.atan2(frontH - rearH, WHEELBASE), -0.34, 0.34);
  const targetRoll = clamp(Math.atan2(rightH - leftH, TRACK), -0.28, 0.28);
  const k = dt > 0 ? 1 - Math.exp(-8 * dt) : 1;
  player.pitch += (targetPitch - player.pitch) * k;
  player.roll += (targetRoll - player.roll) * k;
  const idleShake = Math.sin(time * 28) * Math.min(0.012, Math.abs(player.vf) * 0.0016);
  truck.position.set(player.x, avgH + idleShake, player.z);
  truck.rotation.order = 'YXZ';
  truck.rotation.set(player.pitch, player.yaw, player.roll);
  const ud = truck.userData;
  if (ud.usingImported && ud.importedWheels?.length === 4) {
    for (let i = 0; i < 4; i++) {
      const w = player.wheels[i];
      const vw = ud.importedWheels[i];
      poseImportedWheel(vw, w.front ? player.steer * 0.5 : 0, -w.spin * vw.spinRatio);
    }
  } else {
    const wheels = ud.wheels;
    for (let i = 0; i < wheels.length; i++) {
      const vw = wheels[i];
      const w = player.wheels[i];
      vw.pivot.position.y = WHEEL_Y + (w.turf - avgH) * 0.9;
      vw.pivot.rotation.y = w.front ? player.steer * 0.5 : 0;
      vw.spin.rotation.x = -w.spin;
    }
  }
  updateMudOnTruck();
}

function updateScout(dt) {
  if (!scout) return;
  const sy = Math.sin(npc.yaw);
  const cy = Math.cos(npc.yaw);
  const wheels = scout.userData.wheels;
  let frontH = 0;
  let rearH = 0;
  let leftH = 0;
  let rightH = 0;
  let sumH = 0;
  for (let i = 0; i < wheels.length; i++) {
    const def = WHEEL_DEFS[i];
    const wx = npc.x + cy * def.lx + sy * def.lz;
    const wz = npc.z - sy * def.lx + cy * def.lz;
    const h = groundY(wx, wz) - bogWet(wx, wz) * 0.28;
    sumH += h;
    if (def.front) frontH += h * 0.5;
    else rearH += h * 0.5;
    if (def.lx < 0) leftH += h * 0.5;
    else rightH += h * 0.5;
  }
  const avgH = sumH / 4;
  const targetPitch = clamp(Math.atan2(frontH - rearH, WHEELBASE), -0.22, 0.22) + 0.035;
  const targetRoll = clamp(Math.atan2(rightH - leftH, TRACK), -0.2, 0.2) - 0.03;
  npc.pitch = damp(npc.pitch, targetPitch, 5, dt);
  npc.roll = damp(npc.roll, targetRoll, 5, dt);
  scout.position.set(npc.x, avgH + Math.sin(time * 2.1) * 0.012, npc.z);
  scout.rotation.order = 'YXZ';
  scout.rotation.set(npc.pitch, npc.yaw, npc.roll);
  if (scout.userData.usingImported && scout.userData.importedWheels?.length === 4) {
    const roll = -(npc.wheelSpin || 0);
    for (const vw of scout.userData.importedWheels) poseImportedWheel(vw, 0, roll * vw.spinRatio);
  } else {
    for (const vw of wheels) vw.spin.rotation.x = -(npc.wheelSpin || 0);
  }

  if (beacon) {
    const farEnough = Math.hypot(npc.x - player.x, npc.z - player.z) > 13;
    const show = !complete && !winch && farEnough;
    beacon.group.visible = show;
    if (show) {
      beacon.group.position.set(
        npc.x,
        scout.position.y + 5.6 + Math.sin(time * 2.1) * 0.22,
        npc.z
      );
      beacon.diamond.rotation.set(0.3, time * 1.3, 0);
      beacon.diamond.scale.setScalar(1 + Math.sin(time * 3.4) * 0.09);
      beacon.ring.quaternion.copy(camera.quaternion);
      beacon.ring.scale.setScalar(1.04 + Math.sin(time * 3.4 + 0.8) * 0.13);
      beacon.mat.opacity = 0.78 + Math.sin(time * 4.2) * 0.12;
      beacon.beamMat.opacity = 0.2 + Math.sin(time * 2.5) * 0.06;
    }
  }
}

function updateWinchCable() {
  if (!cable) return;
  if (!winch || complete) {
    cable.visible = false;
    return;
  }
  cable.visible = true;
  const sx = player.x - Math.sin(player.yaw) * 2.5;
  const sz = player.z - Math.cos(player.yaw) * 2.5;
  const sy = (truck ? truck.position.y : groundY(player.x, player.z)) + 1.02;
  const ex = npc.x + Math.sin(npc.yaw) * 2.25;
  const ez = npc.z + Math.cos(npc.yaw) * 2.25;
  const ey = (scout ? scout.position.y : groundY(npc.x, npc.z)) + 1.12;
  const d = Math.hypot(ex - sx, ez - sz);
  const tensionN = clamp(1.2 + d * 0.16 + player.slip * 2.4, 0, 12);
  const sag = lerp(1.15, 0.12, clamp(tensionN / 12, 0, 1)) + Math.sin(time * 2.2) * 0.03;
  // Cable anchors update after both vehicles move so the line never lags a frame.
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const bow = Math.sin(t * Math.PI);
    cablePositions[i * 3] = lerp(sx, ex, t);
    cablePositions[i * 3 + 1] = lerp(sy, ey, t) - bow * sag;
    cablePositions[i * 3 + 2] = lerp(sz, ez, t);
  }
  cable.geometry.attributes.position.needsUpdate = true;
}

function updateSun() {
  // Low golden-hour sun glides with the truck, raking long soft shadows.
  sun.position.set(player.x - 44, 19, player.z + 30);
  sun.target.position.set(player.x, groundY(player.x, player.z), player.z);
  sun.target.updateMatrixWorld();
}

const camLook = new THREE.Vector3();
function updateCamera(dt) {
  if (complete) cameraYaw += dt * 0.22;
  const speedK = Math.min(1, Math.abs(player.vf) / 8);
  const ang = player.yaw + cameraYaw;
  const dist = 10.4 + speedK * 2.0 + Math.max(0, cameraLift) * 0.6;
  const tx = player.x + Math.sin(ang) * dist;
  const tz = player.z + Math.cos(ang) * dist;
  const baseY = truck ? truck.position.y : groundY(player.x, player.z);
  let ty = baseY + 4.5 + cameraLift;
  const minY = groundY(tx, tz) + 1.45;
  if (ty < minY) ty = minY;
  const k = dt > 0 ? 1 - Math.exp(-4.6 * dt) : 1;
  camera.position.x += (tx - camera.position.x) * k;
  camera.position.y += (ty - camera.position.y) * k;
  camera.position.z += (tz - camera.position.z) * k;

  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const lookDist = 4.0 + Math.min(3.5, Math.abs(player.vf) * 0.55);
  const lx = player.x + fx * lookDist * 0.55 + Math.sin(ang) * 0.5;
  const lz = player.z + fz * lookDist * 0.55 + Math.cos(ang) * 0.5;
  const ly = baseY + 1.3 + cameraLift * 0.22;
  const lk = dt > 0 ? 1 - Math.exp(-6 * dt) : 1;
  camLook.x += (lx - camLook.x) * lk;
  camLook.y += (ly - camLook.y) * lk;
  camLook.z += (lz - camLook.z) * lk;
  camera.lookAt(camLook);

  const targetFov = (isTouch ? 54 : 48) + speedK * 5.5;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = damp(camera.fov, targetFov, 3, dt || 0.016);
    camera.updateProjectionMatrix();
  }
}

/* ————————————————————————————————————————————————————————————————
   Ambient life: NPCs, campfires, chimney smoke & fireflies
———————————————————————————————————————————————————————————————— */
function updateAmbient(dt) {
  // Flickering cabin windows + campfires.
  for (const f of flickerLights) {
    const flicker = 1 + Math.sin(time * f.speed + f.phase) * f.amp + Math.sin(time * f.speed * 2.7 + f.phase * 1.3) * f.amp * 0.35;
    f.light.intensity = f.base * flicker;
  }

  // Campfire smoke rising and dissolving.
  for (const p of smokePuffs) {
    const cycle = (time * p.speed + p.offset) % 1;
    p.sprite.visible = true;
    p.sprite.position.set(
      p.x + Math.sin(time * 0.6 + p.offset * 9) * (0.25 + cycle * 0.7) + cycle * p.drift,
      p.y + cycle * 5.6,
      p.z + Math.cos(time * 0.5 + p.offset * 7) * (0.2 + cycle * 0.6)
    );
    const sc = p.size * (0.55 + cycle * 2.5);
    p.sprite.scale.set(sc, sc, 1);
    p.mat.opacity = Math.sin(Math.min(1, cycle * 1.15) * Math.PI) * 0.3;
  }

  // Forest crew, hikers and stranded driver.
  for (let i = 0; i < npcActors.length; i++) {
    const a = npcActors[i];
    if (a.kind === 'wave') {
      a.armR.rotation.z = 2.25 + Math.sin(time * 6.2 + a.phase) * 0.38;
      a.group.position.y = groundY(a.x, a.z) + Math.sin(time * 1.4 + i) * 0.025;
    } else if (a.kind === 'walk') {
      const dx = a.to[0] - a.from[0];
      const dz = a.to[1] - a.from[1];
      const len = Math.hypot(dx, dz) || 1;
      const step = (time * a.speed) / len;
      let k = (step * a.dir + a.t) % 1;
      // Ping-pong along the trail segment.
      if (k < 0) k += 1;
      const dirSign = Math.floor(step * a.dir + a.t) % 2 === 0 ? 1 : -1;
      const x = a.from[0] + dx * k;
      const z = a.from[1] + dz * k;
      const walkPhase = time * 4.2 + a.phase;
      a.group.position.set(x, groundY(x, z) + Math.abs(Math.sin(walkPhase)) * 0.045, z);
      a.group.rotation.y = Math.atan2(dx * dirSign, dz * dirSign);
      a.armL.rotation.x = Math.sin(walkPhase) * 0.55;
      a.armR.rotation.x = -Math.sin(walkPhase) * 0.55;
      a.armL.rotation.z = -0.12;
      a.armR.rotation.z = 0.12;
    } else {
      // Idle campers shift weight, look around and gesture toward the fire.
      a.group.position.y = groundY(a.x, a.z);
      a.group.rotation.y = (a.yaw || 0) + Math.sin(time * 0.35 + a.phase) * 0.18;
      a.armR.rotation.x = Math.sin(time * 0.7 + a.phase) * 0.16;
      a.armL.rotation.z = -0.12 - Math.sin(time * 0.5 + a.phase) * 0.05;
    }
  }

  // Fireflies / warm pollen motes drifting through the clearing.
  for (const f of fireflies) {
    const t = time * f.speed + f.phase;
    const fx = f.x + Math.sin(t * 0.73) * f.radius + Math.sin(t * 1.9) * 0.35;
    const fz = f.z + Math.cos(t * 0.61) * f.radius + Math.cos(t * 1.5) * 0.35;
    const fy = groundY(fx, fz) + 0.8 + Math.sin(t * 1.3 + f.phase) * 0.45;
    f.sprite.position.set(fx, fy, fz);
    const glow = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.2), 2.4);
    f.mat.opacity = glow * 0.8;
    const sc = 0.24 + glow * 0.2;
    f.sprite.scale.set(sc, sc, 1);
  }
}

/* ————————————————————————————————————————————————————————————————
   Mud particles, ruts, ripples & surface response
———————————————————————————————————————————————————————————————— */
function spawnMudParticle(w, splash = 0) {
  if (!mudParticles || !particlePool.length) return;
  const p = particlePool[particleCursor];
  particleCursor = (particleCursor + 1) % particlePool.length;
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const side = w.lx > 0 ? 1 : -1;
  const backX = sy;
  const backZ = cy;
  const slipK = Math.min(1.4, w.slip);
  const speedK = Math.min(1.2, Math.abs(player.vf) / 9);
  const power = 0.6 + Math.random() * 0.9 + splash * 0.7;
  // 9 — Mud spray: plumes thrown backwards and up in a fan behind each tyre.
  p.x = w.x + cy * side * 0.14 + (Math.random() - 0.5) * 0.34;
  p.z = w.z - sy * side * 0.14 + (Math.random() - 0.5) * 0.34;
  p.y = groundY(w.x, w.z) + 0.14 + Math.random() * 0.2 + splash * 0.12;
  const throwBack = 2.0 + slipK * 5.6 + speedK * 2.4;
  const fan = 0.7 + Math.random() * 2.1;
  p.vx = backX * throwBack * power + cy * side * fan * (0.3 + slipK + splash + speedK * 0.35);
  p.vz = backZ * throwBack * power - sy * side * fan * (0.3 + slipK + splash + speedK * 0.35);
  p.vy = (1.8 + Math.random() * 2.6 + slipK * 1.8 + speedK * 0.8 + splash * 1.6) * (0.75 + Math.random() * 0.5);
  p.life = 0;
  p.maxLife = 0.55 + Math.random() * 0.65;
  p.size = (0.015 + Math.random() * 0.03) * (0.72 + Math.min(1.6, slipK + speedK * 0.55 + w.wet * 0.5 + splash * 0.4));
  p.splashy = w.wet > 0.12 || splash > 0;
  p.active = true;
}

function spawnDustMist(w, slipK, speedK) {
  if (!dustMist.length) return;
  const m = dustMist[mistCursor];
  mistCursor = (mistCursor + 1) % dustMist.length;
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  m.active = true;
  m.sprite.visible = true;
  m.life = 0;
  m.maxLife = 0.45 + Math.random() * 0.5;
  m.x = w.x + (Math.random() - 0.5) * 0.5;
  m.z = w.z + (Math.random() - 0.5) * 0.5;
  m.y = groundY(w.x, w.z) + 0.22 + Math.random() * 0.25;
  const back = 0.5 + slipK * 1.8 + speedK * 0.8;
  m.vx = sy * back + (Math.random() - 0.5) * 0.7;
  m.vz = cy * back + (Math.random() - 0.5) * 0.7;
  m.vy = 0.45 + Math.random() * 0.7 + slipK * 0.5;
  m.size = 0.7 + Math.random() * 0.7 + slipK * 0.35;
  m.sprite.position.set(m.x, m.y, m.z);
  m.sprite.scale.setScalar(m.size);
  m.mat.opacity = 0.38 + Math.random() * 0.12;
}

function spawnRipple(x, z, size) {
  if (!ripples.length) return;
  const r = ripples[rippleCursor];
  rippleCursor = (rippleCursor + 1) % ripples.length;
  r.active = true;
  r.life = 0;
  r.max = 1.0 + Math.random() * 0.3;
  r.size = size;
  r.x = x;
  r.z = z;
  r.mesh.visible = true;
  r.mesh.position.set(x, WATER_Y + 0.015, z);
}

function updateEffects(dt) {
  if (time - lastChurnDecay > 0.25) {
    churnDecay(0.989);
    lastChurnDecay = time;
  }

  // Bog pond: travelling ripples on the planar reflection.
  if (iceReflectionMat) {
    iceReflectionMat.uniforms.time.value = time;
  }
  headlightBeamUniforms.uTime.value = time;
  if (bogMat) {
    if (bogMat.map) {
      bogMat.map.offset.x = Math.sin(time * 0.06) * 0.014;
      bogMat.map.offset.y = time * 0.006;
    }
    if (bogNormal) {
      bogNormal.offset.x = Math.cos(time * 0.09) * 0.012;
      bogNormal.offset.y = time * 0.01;
    }
  }

  const speed = Math.abs(player.vf);
  for (const w of player.wheels) {
    const moving = speed > 0.25;
    const spinning = w.slip > 0.12;
    if (moving || spinning) {
      const dist = Math.hypot(w.x - w.lastStampX, w.z - w.lastStampZ);
      if (dist > 0.26 || (spinning && dist > 0.07) || (!moving && spinning)) {
        const radius = lerp(0.5, 0.92, Math.min(1, w.slip)) * (1 + w.wet * 0.18);
        const alpha = clamp(0.1 + w.wet * 0.16 + w.slip * 0.09 + (w.trail > 0.3 ? 0.03 : 0), 0.08, 0.34);
        paintRut(w.x, w.z, radius, alpha);
        w.lastStampX = w.x;
        w.lastStampZ = w.z;
      }
      if (w.wet > 0.1 || w.trail > 0.3) {
        const amt =
          dt *
          (w.wet > 0.1
            ? (0.22 + w.slip * 2.2 + speed * 0.18) * (0.3 + w.wet)
            : 0.05);
        if (amt > 0.0001) churnAdd(w.x, w.z, amt);
      }
    }

    // 9 — Mud roost: every tyre throws clods while rolling, plus heavy spray
    // from wheelspin. Rear wheels fling more than the steered front pair.
    const axleK = w.front ? 0.45 : 1.0;
    const sprayRate =
      axleK *
      ((speed > 0.9 ? speed * (2.6 + w.trail * 2.2 + w.wet * 3.0) : 0) +
        w.slip * 72 +
        (w.inWater && speed > 0.8 ? 24 : 0));
    if (sprayRate > 0.5) {
      w.emit += sprayRate * dt;
      let bursts = 0;
      const slipK = Math.min(1.4, w.slip);
      const speedK = Math.min(1.1, speed / 9);
      while (w.emit >= 1 && bursts < 10) {
        w.emit -= 1;
        bursts++;
        spawnMudParticle(w);
        if (Math.random() < 0.34) spawnDustMist(w, slipK, speedK);
      }
      if (w.emit > 12) w.emit = 0;
    }

    if (w.inWater && !w.wasInWater) {
      if (speed > 0.85 || w.slip > 0.3) {
        for (let i = 0; i < 5; i++) spawnMudParticle(w, 1.1);
        spawnRipple(w.x, w.z, 1.0 + Math.min(1, speed * 0.15));
        playSquelch(0.75 + Math.min(1, speed * 0.12));
      }
    }
    w.wasInWater = w.inWater;

    if (w.inWater && (speed > 0.9 || w.slip > 0.25)) {
      w.rippleTimer = (w.rippleTimer || 0) - dt;
      if (w.rippleTimer <= 0) {
        w.rippleTimer = 0.2 + Math.random() * 0.14;
        spawnRipple(w.x, w.z, 0.55 + Math.min(1, speed * 0.1) + w.slip * 0.3);
      }
    } else {
      w.rippleTimer = 0;
    }
  }

  // Update mud particle pool
  if (mudParticles) {
    let dirty = false;
    for (let i = 0; i < particlePool.length; i++) {
      const p = particlePool[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        particleDummy.position.set(0, -999, 0);
        particleDummy.scale.setScalar(0.001);
        particleDummy.updateMatrix();
        mudParticles.setMatrixAt(i, particleDummy.matrix);
        continue;
      }
      p.vy -= 10.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // Air drag turns fast roost into a soft hanging dust cloud.
      p.vx *= 1 - 1.1 * dt;
      p.vz *= 1 - 1.1 * dt;
      const gy = groundY(p.x, p.z) + 0.025;
      if (p.y < gy && p.vy < 0) {
        p.active = false;
        if (p.splashy) {
          churnAdd(p.x, p.z, 0.05);
          if (Math.random() < 0.18) paintSplat(p.x, p.z, 0.26 + p.size * 2, 0.07);
        }
        particleDummy.position.set(0, -999, 0);
        particleDummy.scale.setScalar(0.001);
        particleDummy.updateMatrix();
        mudParticles.setMatrixAt(i, particleDummy.matrix);
        continue;
      }
      const scale = p.size * (1 - (p.life / p.maxLife) * 0.42);
      particleDummy.position.set(p.x, p.y, p.z);
      particleDummy.scale.set(scale, scale * 0.82, scale);
      particleDummy.rotation.set(p.life * 4.0, p.life * 3.0, 0);
      particleDummy.updateMatrix();
      mudParticles.setMatrixAt(i, particleDummy.matrix);
    }
    if (dirty) mudParticles.instanceMatrix.needsUpdate = true;
  }

  // Ripple rings
  for (const r of ripples) {
    if (!r.active) continue;
    r.life += dt;
    const p = r.life / r.max;
    if (p >= 1) {
      r.active = false;
      r.mesh.visible = false;
      continue;
    }
    const s = r.size * (0.55 + p * 2.1);
    r.mesh.position.set(r.x, WATER_Y + 0.015, r.z);
    r.mesh.scale.set(s, 1, s);
    r.mat.opacity = (1 - p) * (1 - p) * 0.42;
  }

  // 9 — Drift and dissolve the dust puffs.
  for (const m of dustMist) {
    if (!m.active) continue;
    m.life += dt;
    const k = m.life / m.maxLife;
    if (k >= 1) {
      m.active = false;
      m.sprite.visible = false;
      continue;
    }
    m.vx *= 1 - 1.6 * dt;
    m.vz *= 1 - 1.6 * dt;
    m.vy = m.vy * (1 - 0.8 * dt) + 0.16 * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    m.sprite.position.set(m.x, m.y, m.z);
    const grow = 1 + k * 1.7;
    m.sprite.scale.setScalar(m.size * grow);
    m.mat.opacity = (0.46 + Math.min(0.25, Math.abs(player.vf) * 0.02)) * (1 - k) * (1 - k);
  }

  // Upload accumulated mud paint to GPU a few times a second
  if (mudDirty && mudTextureObj && time - lastMudUpload > 0.13) {
    mudTextureObj.needsUpdate = true;
    rutRoughTexture.needsUpdate = true;
    updateRutNormalTexture();
    mudDirty = false;
    lastMudUpload = time;
  }
}

/* ————————————————————————————————————————————————————————————————
   HUD & minimap
———————————————————————————————————————————————————————————————— */
function drawMap() {
  const ctx = mapCtx;
  const w = ui.minimap.width;
  const h = ui.minimap.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = 0.62;

  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.72);
  bg.addColorStop(0, '#2e3d33');
  bg.addColorStop(1, '#16211c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(196,214,178,.08)';
  ctx.lineWidth = 1;
  for (let r = 24; r < 98; r += 22) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.1, r * 0.74, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  const toMap = (wx, wz) => [cx + (wx - player.x) * scale, cy + (wz - player.z) * scale];

  // Bog pool
  const [bx, by] = toMap(BOG.x, BOG.z);
  ctx.beginPath();
  ctx.arc(bx, by, 12.9 * scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 70, 42, 0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196,158,98,.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Ranger cabins
  for (const site of CABIN_SITES) {
    const [cxx, cyy] = toMap(site.x, site.z);
    if (cxx < 4 || cxx > w - 4 || cyy < 4 || cyy > h - 4) continue;
    ctx.save();
    ctx.translate(cxx, cyy);
    ctx.rotate(site.rot);
    ctx.fillStyle = '#d8a25d';
    ctx.strokeStyle = 'rgba(20,16,10,.7)';
    ctx.lineWidth = 1;
    ctx.fillRect(-3.2, -2.4, 6.4, 4.8);
    ctx.strokeRect(-3.2, -2.4, 6.4, 4.8);
    ctx.restore();
  }

  // Trail
  ctx.beginPath();
  for (let i = 0; i < trailPath.length; i += 4) {
    const [x, y] = toMap(trailPath[i].x, trailPath[i].z);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#c8c093';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(18,26,20,.6)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Scout beacon
  const [sx, sy] = toMap(npc.x, npc.z);
  const dxm = sx - cx;
  const dym = sy - cy;
  const dm = Math.hypot(dxm, dym);
  const maxR = w / 2 - 11;
  let mx = sx;
  let my = sy;
  let offMap = false;
  if (dm > maxR) {
    mx = cx + (dxm / dm) * maxR;
    my = cy + (dym / dm) * maxR;
    offMap = true;
  }
  if (winch && !offMap) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(mx, my);
    ctx.strokeStyle = 'rgba(212,255,88,.75)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const pulse = 4 + Math.sin(time * 5) * 1.1;
  ctx.beginPath();
  ctx.arc(mx, my, pulse + 3.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,150,100,.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx, my, 4, 0, Math.PI * 2);
  ctx.fillStyle = complete ? '#d4ff58' : '#ff976a';
  ctx.fill();
  if (offMap) {
    ctx.beginPath();
    ctx.arc(mx, my, 7.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,150,100,.45)';
    ctx.stroke();
  }

  // Player arrow
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-player.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.2, 6);
  ctx.lineTo(0, 3.3);
  ctx.lineTo(-5.2, 6);
  ctx.closePath();
  ctx.fillStyle = '#d4ff58';
  ctx.fill();
  ctx.strokeStyle = 'rgba(14,22,17,.75)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // North & frame ticks
  ctx.fillStyle = '#d4ff58';
  ctx.font = '600 9px "DM Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, 12);
  ctx.fillStyle = 'rgba(220,232,210,.45)';
  ctx.fillRect(6, 6, 8, 1);
  ctx.fillRect(w - 14, 6, 8, 1);
  ctx.fillRect(6, h - 7, 8, 1);
  ctx.fillRect(w - 14, h - 7, 8, 1);
}

function updateHud(now) {
  if (now - lastHud < 90) return;
  lastHud = now;

  const speedKmh = Math.abs(player.vf) * 3.6 * 2.1;
  const throttle = complete ? 0 : (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0);
  const rpm = clamp(Math.round((900 + Math.abs(player.vf) * 300 + Math.abs(throttle) * 900 + player.slip * 1250) / 10) * 10, 900, 6200);
  ui.speed.textContent = String(Math.round(speedKmh)).padStart(2, '0');
  ui.rpm.textContent = rpm.toLocaleString('en-US');
  ui.rpmBar.style.width = `${Math.min(100, (rpm - 900) / 53)}%`;
  const gear = clamp(1 + Math.floor(speedKmh / 12), 1, 6);
  ui.gear.innerHTML = `${gear}<span> / 6</span>`;

  const deg = (((-player.yaw * 180) / Math.PI) % 360 + 360) % 360;
  ui.heading.textContent = `${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]} · ${String(Math.round(deg)).padStart(3, '0')}°`;
  if (ui.compassNeedle) ui.compassNeedle.style.transform = `rotate(${deg.toFixed(0)}deg)`;
  if (ui.objectiveArrow) {
    const ddx = npc.x - player.x;
    const ddz = npc.z - player.z;
    const fwd = ddx * -Math.sin(player.yaw) + ddz * -Math.cos(player.yaw);
    const right = ddx * Math.cos(player.yaw) + ddz * -Math.sin(player.yaw);
    const rel = complete ? 0 : (Math.atan2(right, fwd) * 180) / Math.PI;
    ui.objectiveArrow.style.transform = `rotate(${(rel - 45).toFixed(0)}deg)`;
  }

  ui.diffState.textContent = player.locked ? 'ON' : 'OFF';
  ui.diffState.classList.toggle('off', !player.locked);
  ui.diffLed.classList.toggle('active', player.locked);
  ui.diffBtn.classList.toggle('active', player.locked);
  ui.traction.textContent = player.locked ? '4WD LOCK' : player.slip > 0.32 ? '4WD SLIP' : '4WD';

  let name = 'FIRM FOREST LOAM';
  let glyph = '⌁';
  if (player.wet > 0.62) {
    name = 'DEEP BOG MUD';
    glyph = '≋';
  } else if (player.wet > 0.36) {
    name = player.churn > 0.42 ? 'CHURNED BOG MUD' : 'SOFT WET MUD';
    glyph = '〰';
  } else if (player.churn > 0.34) {
    name = 'CHURNED MUD';
    glyph = '≈';
  } else if (player.trail > 0.42) {
    name = player.wet > 0.2 ? 'RUTTED DIRT' : 'GRAVEL TRAIL';
    glyph = '⋯';
  } else if (player.wet > 0.14) {
    name = 'DAMP EARTH';
    glyph = '⌁';
  }
  ui.terrainName.textContent = name;
  ui.terrainGlyph.textContent = glyph;
  const gripPct = Math.round(clamp(player.mu, 0.18, 0.99) * 100);
  ui.gripValue.innerHTML = `${gripPct}%<i> GRIP</i>`;
  ui.gripValue.style.color = gripPct >= 70 ? '#cfe58a' : gripPct >= 45 ? '#ffc968' : '#ff8a66';
  const depthCm = Math.round(player.sink * 100);
  const slipPct = Math.round(player.slip * 100);
  ui.surfaceDetail.textContent = `DEPTH ${depthCm} CM · SLIP ${slipPct}%`;

  const dist = Math.hypot(npc.x - player.x, npc.z - player.z);
  npc.dist = dist;
  if (!complete) {
    ui.objectiveText.textContent = winch
      ? 'Pull the scout clear of the bog'
      : dist < 22
        ? 'Close in and rig the winch'
        : 'Follow the trail to the stranded scout';
    ui.objectiveSmall.textContent = `OBJECTIVE · ${Math.round(dist)} M`;
    ui.missionState.textContent = winch ? 'WINCH ENGAGED' : dist < 22 ? 'SCOUT LOCATED' : 'LOCATE SCOUT';
    const prog = clamp(1 - dist / 46, 0, 1);
    ui.progressBar.style.width = `${(10 + prog * 90).toFixed(1)}%`;
  }

  if (winch) {
    const tensionN = clamp(1.2 + dist * 0.16 + player.slip * 2.4, 0, 12);
    ui.winchText.textContent = dist > 14 ? `PAYING OUT · ${dist.toFixed(0)} M` : 'ANCHOR LOCKED · PULLING';
    ui.tension.textContent = `${tensionN.toFixed(1)} kN`;
    ui.tensionBar.style.width = `${(tensionN / 12) * 100}%`;
  } else if (!complete) {
    ui.winchText.textContent = dist <= 32 ? 'READY · WITHIN RANGE' : 'GET CLOSER · ≤ 32 M';
    ui.tension.textContent = '—';
    ui.tensionBar.style.width = '0%';
  }

  drawMap();
}

/* ————————————————————————————————————————————————————————————————
   Main loop, resize & boot
———————————————————————————————————————————————————————————————— */
const FIXED_DT = 1 / 60;
let accumulator = 0;

function stepSimulation(dt) {
  time += dt;
  if (!complete) updateVehicle(dt);
  else player.vf = damp(player.vf, 0, 4, dt);
  updateWinch(dt);
  updateTruckVisual(dt);
  updateScout(dt);
  updateAmbient(dt);
  updateEffects(dt);
  updateCamera(dt);
  updateWinchCable();
  updateSun();
  updateAudio();
}

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!Number.isFinite(elapsed) || elapsed <= 0) elapsed = FIXED_DT;
  elapsed = Math.min(elapsed, lowPower ? 0.3 : 0.12);
  if (paused) {
    accumulator = 0;
    return;
  }

  // Fixed-step simulation keeps mud physics stable and real-time even when the
  // renderer runs slowly. Excess backlog is dropped rather than spiralling.
  accumulator += elapsed;
  const maxSteps = lowPower ? 18 : 8;
  let steps = 0;
  while (accumulator >= FIXED_DT && steps < maxSteps) {
    stepSimulation(FIXED_DT);
    accumulator -= FIXED_DT;
    steps++;
  }
  if (steps === maxSteps) accumulator = 0;

  updateHud(now);
  renderFrame();
}

function onResize() {
  renderer.setPixelRatio(targetPixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (paused && truck) renderFrame();
}
window.addEventListener('resize', onResize);

function snapWorldToStart() {
  player.x = START.x;
  player.z = START.z;
  player.yaw = START.yaw;
  player.vx = player.vz = player.vf = player.vl = player.yawRate = 0;
  player.steer = 0;
  player.pitch = player.roll = 0;
  player.sink = 0;
  player.slip = 0;
  player.wet = 0;
  player.churn = 0;
  player.trail = 0;
  player.mu = 0.9;
  player.mudiness = 0;
  player.stuck = 0;
  player.wheels.forEach((w) => {
    w.slip = 0;
    w.sink = 0;
    w.spinVel = 0;
    w.inWater = false;
    w.wasInWater = false;
    w.lastStampX = 1e9;
    w.lastStampZ = 1e9;
  });
  npc.x = SCOUT_START.x;
  npc.z = SCOUT_START.z;
  npc.yaw = SCOUT_START.yaw;
  npc.pitch = 0;
  npc.roll = 0;
  npc.wheelSpin = 0;
  updateTruckVisual(0);
  updateScout(0);
  const ang = player.yaw + cameraYaw;
  camera.position.set(
    player.x + Math.sin(ang) * 10.4,
    groundY(player.x, player.z) + 4.7,
    player.z + Math.cos(ang) * 10.4
  );
  camLook.set(
    player.x - Math.sin(player.yaw) * 2.5,
    groundY(player.x, player.z) + 1.3,
    player.z - Math.cos(player.yaw) * 2.5
  );
  camera.lookAt(camLook);
  updateSun();
}

function setLoadingProgress(p, label) {
  const pct = Math.round(clamp(p, 0, 1) * 100);
  if (ui.loadingBar) ui.loadingBar.style.width = `${pct}%`;
  if (ui.loadingPercent) ui.loadingPercent.textContent = `${pct}%`;
  if (ui.loadingStatus) {
    ui.loadingStatus.textContent =
      label === 'SKY'
        ? 'GRADING FOREST DUSK LIGHT'
        : label === 'VEHICLES'
          ? 'DELIVERING RECOVERY VEHICLES'
          : label === 'MODELS'
            ? 'PLANTING PINES, CABINS & ROCK'
            : 'LOADING SURFACE TEXTURES';
  }
}

let booted = false;
async function start() {
  if (booted) return;
  booted = true;
  let assets = { textures: {}, models: {}, sky: null, manifest: {} };
  try {
    assets = await loadGameAssets({ renderer, onProgress: setLoadingProgress, lowPower });
  } catch (error) {
    console.warn('[ridgeline] asset loading failed, using fallbacks', error);
  }
  setLoadingProgress(1, 'SKY');
  buildWorld(assets);
  const vehicleFits = applySketchfabVehicles(assets);
  try {
    await applyOptionalGLB(assets);
  } catch {
    /* optional */
  }
  snapWorldToStart();
  updateMudOnTruck(true);
  updateHud(performance.now() + 500);
  updateWinchCable();
  renderFrame();

  window.__gameDebug = {
    ready: true,
    assets: {
      textures: Object.entries(assets.textures || {}).filter(([, v]) => !!v).map(([k]) => k),
      models: Object.entries(assets.models || {}).filter(([, v]) => !!v).map(([k]) => k),
      sky: !!assets.sky,
      scenery: Object.entries(assets.scenery || {}).filter(([, v]) => !!v).map(([k]) => k),
      sketchfab: Object.entries(vehicleFits).filter(([, v]) => v).map(([k]) => k),
      fittedVehicles: {
        truck: truck?.userData.modelSource || 'procedural',
        scout: scout?.userData.modelSource || 'procedural'
      }
    },
    quality: {
      mode: lowPower ? 'lite' : 'high',
      softwareGPU,
      pixelRatio: renderer.getPixelRatio(),
      shadows: renderer.shadowMap.enabled,
      colliders: colliders.length
    },
    get stats() {
      const r = lastSceneStats;
      return { calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    },
    get vehicles() {
      const summarize = (vehicle, role) => {
        if (!vehicle) return null;
        vehicle.updateMatrixWorld(true);
        const ud = vehicle.userData;
        // Measure the body/wheels only — headlight cones and glow sprites are
        // effects, not part of the vehicle footprint.
        const box = new THREE.Box3().setFromObject(ud.shell || vehicle);
        if (!ud.usingImported) {
          for (const w of ud.wheels || []) box.expandByObject(w.pivot);
        }
        const size = box.getSize(new THREE.Vector3());
        return {
          role,
          source: ud.modelSource || 'procedural',
          usingImported: !!ud.usingImported,
          importedWheels: ud.importedWheels?.length || 0,
          wheelQuats: (ud.importedWheels || []).map((w) =>
            w.node.quaternion.toArray().map((v) => +v.toFixed(3))
          ),
          size: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) },
          groundOffset: +(box.min.y - vehicle.position.y).toFixed(3),
          vehicleY: +vehicle.position.y.toFixed(3),
          boxMinY: +box.min.y.toFixed(3),
          boxMaxY: +box.max.y.toFixed(3)
        };
      };
      return { truck: summarize(truck, 'truck'), scout: summarize(scout, 'scout') };
    },
    get state() {
      return {
        x: +player.x.toFixed(2),
        z: +player.z.toFixed(2),
        yaw: +player.yaw.toFixed(3),
        vf: +player.vf.toFixed(2),
        wet: +player.wet.toFixed(2),
        slip: +player.slip.toFixed(2),
        sink: +player.sink.toFixed(2),
        mu: +player.mu.toFixed(2),
        churn: +player.churn.toFixed(2),
        mudiness: +player.mudiness.toFixed(2),
        locked: player.locked,
        winch,
        complete,
        paused,
        npc: { x: +npc.x.toFixed(2), z: +npc.z.toFixed(2), dist: +npc.dist.toFixed(2) },
        gear: ui.gear.textContent,
        speed: ui.speed.textContent,
        terrain: ui.terrainName.textContent,
        grip: ui.gripValue.textContent,
        detail: ui.surfaceDetail.textContent,
        traction: ui.traction.textContent,
        stuckVisible: ui.stuckAlert.classList.contains('visible')
      };
    },
    teleport(x, z, yaw = player.yaw) {
      player.x = x;
      player.z = z;
      player.yaw = yaw;
      player.vx = player.vz = player.vf = 0;
      player.wheels.forEach((w) => {
        w.lastStampX = 1e9;
        w.lastStampZ = 1e9;
      });
    }
  };

  requestAnimationFrame(() => {
    ui.loading.classList.add('done');
    setTimeout(() => ui.loading.remove(), 700);
    lastFrame = performance.now();
    lastHud = 0;
    requestAnimationFrame(frame);
  });
}

start();
