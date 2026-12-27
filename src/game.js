// Vadi Yarışı — main game loop, state machine, controls, race logic and camera.
import * as THREE from 'three';
import {
  TAU, LAPS, RACE, RACERS, PALETTE,
  clamp, damp, mod, formatTime, moveToward,
} from './config.js';
import { UP, Track, createEmptyFrame, placeInCorridor } from './track.js';
import { createEnvironment } from './environment.js';
import { createJet } from './jet.js';
import { UFO } from './ufo.js';
import { Particles, createSpeedLines } from './particles.js';
import { RaceAudio } from './audio.js';

// ---------------------------------------------------------------------------
// Constants & tiny helpers
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const STORE_BEST = 'vadi-yarisi-rekor-v1';
const STORE_MUTE = 'vadi-yarisi-ses-v1';

const CD_SECONDS = 0.9;
const BEAM_REST = 2.6;
const BEAM_REST_DEMO = 2.3;
const DEMO_SPEED = 19.5;
const RING_HIT_RADIUS = 3.25;

const CD_STEPS = [
  { n: '3', label: 'MOTORLAR HAZIR' },
  { n: '2', label: 'KANATLAR AÇIK' },
  { n: '1', label: 'UFO YAKINDA' },
  { n: 'GO!', label: 'İYİ UÇUŞLAR', go: true },
];

const RESULT_TEXT = {
  1: { kicker: 'YARIŞ TAMAMLANDI', title: 'VADİNİN HÂKİMİ!', sub: 'Altı jeti geride bıraktın.' },
  2: { kicker: 'GÜMÜŞ MADALYA', title: 'PODYUMDA!', sub: 'Lideri kıl payı kaçırdın.' },
  3: { kicker: 'BRONZ MADALYA', title: 'PODYUMDA!', sub: 'Bronzla vadiden ayrılıyorsun.' },
  4: { kicker: 'YARIŞ TAMAMLANDI', title: 'İYİ YARIŞ!', sub: 'Podyumun kıyısında kaldın.' },
  5: { kicker: 'YARIŞ TAMAMLANDI', title: 'İYİ YARIŞ!', sub: "UFO'nun gölgesi bu kez ağır bastı." },
  6: { kicker: 'YARIŞ TAMAMLANDI', title: 'YİNE DENE!', sub: "Halkaları topla, boost'a bas." },
};

// Attract-mode formation: offsets along the track, lateral lane and altitude.
const DEMO = [
  { off: 0, lane: 0, h: 12.0 },
  { off: 4.2, lane: -5.2, h: 10.8 },
  { off: 4.8, lane: 5.4, h: 14.0 },
  { off: 9.4, lane: -3.2, h: 15.2 },
  { off: 10.0, lane: 3.4, h: 13.2 },
  { off: 14.8, lane: 0.4, h: 12.4 },
];

// The 9:16 design frame. On narrower phones the vertical FOV opens up so the
// horizontal framing (and therefore the jets' apparent size) stays the same.
const DESIGN_ASPECT = 9 / 16;
function fovForAspect(baseFov) {
  const a = camera.aspect || DESIGN_ASPECT;
  if (a >= DESIGN_ASPECT - 0.0001) return baseFov;
  const half = Math.tan((baseFov * Math.PI) / 360) * (DESIGN_ASPECT / a);
  return (Math.atan(half) * 360) / Math.PI;
}

// Chase-camera framing tuned for the 9:16 stage.
const CAM = {
  race: { back: 23, fov: 66, xFactor: 0.58, hFactor: 0.72, hBias: 5.6, lookAhead: 18, lookUp: 1.8 },
  title: { back: 23, fov: 63, xFactor: 0.95, hFactor: 0.7, hBias: 5.6, lookAhead: 22, lookUp: 2.0 },
};

function readStore(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* storage can be blocked */ }
}

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const els = {
  body: document.body,
  stage: $('stage'),
  canvas: $('scene'),
  hud: $('hud'),
  posNum: $('pos-num'),
  lapNum: $('lap-num'),
  lapDots: Array.from($('lap-dots').children),
  timeNum: $('time-num'),
  leaderboard: $('leaderboard'),
  beamAlert: $('beam-alert'),
  speedNum: $('speed-num'),
  speedFill: $('speed-fill'),
  energyBox: $('energy-box'),
  energyVal: $('energy-val'),
  energyFill: $('energy-fill'),
  startBtn: $('start-btn'),
  titleRecord: $('title-record'),
  countdown: $('countdown'),
  cdNum: $('countdown-num'),
  cdLabel: $('countdown-label'),
  toast: $('race-toast'),
  screenPause: $('screen-pause'),
  screenResult: $('screen-result'),
  resumeBtn: $('resume-btn'),
  restartPauseBtn: $('restart-pause-btn'),
  menuPauseBtn: $('menu-pause-btn'),
  resultKicker: $('result-kicker'),
  resultPos: $('result-pos'),
  resultTitle: $('result-title'),
  resultSub: $('result-sub'),
  resultTime: $('result-time'),
  resultBestlap: $('result-bestlap'),
  resultRings: $('result-rings'),
  resultStandings: $('result-standings'),
  resultRecord: $('result-record'),
  againBtn: $('again-btn'),
  menuBtn: $('menu-btn'),
  pauseBtn: $('pause-btn'),
  fxBoost: $('fx-boost'),
  fxBeam: $('fx-beam'),
  fxHit: $('fx-hit'),
  joystick: $('joystick'),
  joystickKnob: $('joystick-knob'),
  boostBtn: $('boost-btn'),
  sideStatus: $('side-status-text'),
  soundButtons: Array.from(document.querySelectorAll('.js-sound')),
};

// ---------------------------------------------------------------------------
// Persistent settings
// ---------------------------------------------------------------------------
const storedBest = parseFloat(readStore(STORE_BEST));
let bestTime = Number.isFinite(storedBest) && storedBest > 3 ? storedBest : null;
let muted = readStore(STORE_MUTE) === '1';

// ---------------------------------------------------------------------------
// Input state
// ---------------------------------------------------------------------------
const keys = { left: false, right: false, up: false, down: false, boost: false };
const joy = { x: 0, y: 0 };
let touchBoost = false;
let joyPointer = null;

// ---------------------------------------------------------------------------
// Runtime state (created in init)
// ---------------------------------------------------------------------------
let renderer, scene, camera, track, env, ufo, particles, speedLines, audio;
let racers = [];
let player = null;
let L = 1;

let state = 'title';
let prevState = 'racing';
let time = 0;
let raceTime = 0;
let last = 0;

// demo / countdown
let demoBase = 30;
let cdTime = 0;
let cdIndex = -1;
let goTimer = 0;

// feedback timers
let bumpCooldown = 0;
let hitFlash = 0;
let shake = 0;
let boostSmooth = 0;
let beamFx = 0;
let raceToastTimer = 0;
let resultDelay = 0;
let fireworkBursts = 0;
let fireTimer = 0;
let prevPlayerBeamed = false;
let ufoTimer = 0;
let sideLast = '';

// HUD cache
let lastKmh = -1;
let lbRows = [];

// scratch objects
const camPos = new THREE.Vector3();
const camDesired = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const lookDesired = new THREE.Vector3();
const tmpVec = new THREE.Vector3();
const tmpVec2 = new THREE.Vector3();
const ufoDesired = new THREE.Vector3();
const tmpZ = new THREE.Vector3();
const tmpX = new THREE.Vector3();
const tmpY = new THREE.Vector3();
const tmpMat = new THREE.Matrix4();
const tmpBankQ = new THREE.Quaternion();
const AXIS_Z = new THREE.Vector3(0, 0, 1);

const frameA = createEmptyFrame();
const frameB = createEmptyFrame();
const frameC = createEmptyFrame();

// ---------------------------------------------------------------------------
// Audio helpers
// ---------------------------------------------------------------------------
function ensureAudio() {
  if (!audio) return;
  audio.muted = muted;
  audio.init();
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
}

function syncSoundUi() {
  for (const btn of els.soundButtons) {
    btn.classList.toggle('muted', muted);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
  }
}

function toggleSound() {
  muted = !muted;
  ensureAudio();
  audio.setMuted(muted);
  syncSoundUi();
  writeStore(STORE_MUTE, muted ? '1' : '0');
  if (!muted) audio.click();
}

// ---------------------------------------------------------------------------
// Small UI helpers
// ---------------------------------------------------------------------------
function setState(next) {
  state = next;
  els.body.dataset.state = next;
  updateSideStatus();
}

function updateSideStatus() {
  let text = 'HAZIR';
  if (state === 'countdown') text = 'GRİTTE';
  else if (state === 'racing') text = player && player.beamed ? 'IŞIN ALTINDA' : 'YARIŞTA';
  else if (state === 'paused') text = 'MOLA';
  else if (state === 'finished') text = 'BİTİŞ';
  if (text !== sideLast) {
    sideLast = text;
    els.sideStatus.textContent = text;
  }
}

function showBeamAlert(show) {
  els.beamAlert.classList.toggle('show', Boolean(show));
}

function showToast(kicker, text, cyan = false) {
  els.toast.classList.toggle('cyan', Boolean(cyan));
  els.toast.textContent = '';
  if (kicker) {
    const small = document.createElement('small');
    small.textContent = kicker;
    els.toast.appendChild(small);
  }
  els.toast.appendChild(document.createTextNode(text));
  els.toast.classList.remove('show');
  // Restart the enter transition even when a toast is already on screen.
  void els.toast.offsetWidth;
  els.toast.classList.add('show');
  raceToastTimer = 1.45;
}

function refreshTitleRecord() {
  els.titleRecord.textContent = 'REKOR: ';
  const strong = document.createElement('strong');
  strong.textContent = bestTime == null ? '—' : formatTime(bestTime);
  els.titleRecord.appendChild(strong);
}

function clearInputs() {
  keys.left = keys.right = keys.up = keys.down = keys.boost = false;
  touchBoost = false;
  joystickReset();
  if (els.boostBtn) els.boostBtn.classList.remove('active');
}

function joystickReset() {
  joy.x = 0;
  joy.y = 0;
  joyPointer = null;
  if (els.joystickKnob) els.joystickKnob.style.transform = 'translate(-50%, -50%)';
}

// ---------------------------------------------------------------------------
// Jet pose helpers
// ---------------------------------------------------------------------------
function setShadow(r, f) {
  r.shadowPos.copy(f.pos).addScaledVector(f.right, r.x);
  r.shadowPos.y = f.pos.y - 0.78;
}

function orientJet(r, f, lateralRate, verticalRate, dt) {
  r.forward.copy(f.tangent);
  const side = clamp(lateralRate / Math.max(12, r.speed), -1.15, 1.15) * 0.6;
  r.forward.addScaledVector(f.right, side);
  r.forward.y += clamp(verticalRate / 58, -0.5, 0.5);
  r.forward.normalize();

  tmpZ.copy(r.forward).multiplyScalar(-1);
  tmpX.crossVectors(UP, tmpZ).normalize();
  tmpY.crossVectors(tmpZ, tmpX).normalize();
  tmpMat.makeBasis(tmpX, tmpY, tmpZ);
  r.quat.setFromRotationMatrix(tmpMat);

  const bankTarget = -clamp(lateralRate / RACE.lateralSpeed, -1, 1) * 0.58;
  r.bank = damp(r.bank, bankTarget, 8, dt);
  tmpBankQ.setFromAxisAngle(AXIS_Z, r.bank);
  r.quat.multiply(tmpBankQ);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
function init() {
  renderer = new THREE.WebGLRenderer({
    canvas: els.canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.skyZenith);

  camera = new THREE.PerspectiveCamera(CAM.title.fov, 9 / 16, 0.1, 1700);
  scene.add(camera);

  track = new Track();
  L = track.length;

  env = createEnvironment(scene, renderer, track);
  ufo = new UFO(scene);
  particles = new Particles(scene, env.softTex, 440);
  speedLines = createSpeedLines(camera);
  audio = new RaceAudio();
  audio.muted = muted;

  racers = RACERS.map((spec, index) => {
    const jet = createJet(spec);
    scene.add(jet.group);
    scene.add(jet.shadow);
    return {
      spec,
      index,
      jet,
      along: spec.gridS,
      s: mod(spec.gridS, L),
      x: spec.gridX,
      h: spec.hBase,
      vx: 0,
      vy: 0,
      speed: 0,
      bank: 0,
      forward: new THREE.Vector3(0, 0, -1),
      quat: new THREE.Quaternion(),
      pos: new THREE.Vector3(),
      shadowPos: new THREE.Vector3(),
      lap: 1,
      lapStart: 0,
      bestLap: Infinity,
      finished: false,
      finishTime: null,
      estimated: false,
      beamed: false,
      trailAcc: 0,
      // player-only fields
      energy: RACE.startEnergy,
      boosting: false,
      ringsThisLap: 0,
      ringsBest: 0,
      ringsTotal: 0,
    };
  });
  player = racers[0];

  buildLeaderboardRows();
  bindEvents();
  syncSoundUi();
  refreshTitleRecord();

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(els.stage);

  goTitle();
  last = performance.now();
  requestAnimationFrame(frame);
}

function resize() {
  const rect = els.stage.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (player) updateCamera(0, true);
}

function buildLeaderboardRows() {
  els.leaderboard.textContent = '';
  lbRows = racers.map((r) => {
    const root = document.createElement('li');
    root.className = 'lb-row' + (r.index === 0 ? ' me' : '');
    const pos = document.createElement('span');
    pos.className = 'lb-pos';
    const chip = document.createElement('i');
    chip.className = 'lb-chip';
    chip.style.setProperty('--c', r.spec.color);
    const name = document.createElement('span');
    name.className = 'lb-name';
    name.textContent = r.spec.short;
    const gap = document.createElement('span');
    gap.className = 'lb-gap';
    root.append(pos, chip, name, gap);
    els.leaderboard.appendChild(root);
    return { root, pos, gap };
  });
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
function bindEvents() {
  const coarse = window.matchMedia
    ? (window.matchMedia('(pointer: coarse)').matches
      || ((navigator.maxTouchPoints || 0) > 0 && window.matchMedia('(hover: none)').matches))
    : (navigator.maxTouchPoints || 0) > 0;
  if (coarse) els.body.classList.add('is-touch');

  window.addEventListener('resize', resize);
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state === 'racing' || state === 'countdown')) pauseGame();
  });

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    const onButton = e.target instanceof Element && Boolean(e.target.closest('button'));
    const navKey = code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'Space';
    if (navKey && !(onButton && (code === 'Space' || code === 'Enter'))) e.preventDefault();
    if (e.repeat) return;

    if (code === 'KeyM') { toggleSound(); return; }
    if (state === 'title') {
      ensureAudio();
      if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && !onButton) startRace();
      return;
    }
    ensureAudio();

    if (code === 'KeyP' || code === 'Escape') {
      if (state === 'racing' || state === 'countdown') { pauseGame(); return; }
      if (state === 'paused' && code === 'KeyP') { resumeGame(); return; }
    }
    if (state === 'paused') {
      if ((code === 'Enter' || code === 'Space' || code === 'KeyP') && !onButton) resumeGame();
      return;
    }
    if (state === 'finished') {
      if ((code === 'KeyR' || code === 'Enter') && !onButton) startRace();
      return;
    }
    // countdown / racing
    switch (code) {
      case 'ArrowLeft': case 'KeyA': keys.left = true; break;
      case 'ArrowRight': case 'KeyD': keys.right = true; break;
      case 'ArrowUp': case 'KeyW': keys.up = true; break;
      case 'ArrowDown': case 'KeyS': keys.down = true; break;
      case 'Space': case 'ShiftLeft': case 'ShiftRight': keys.boost = true; break;
      default: break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': keys.left = false; break;
      case 'ArrowRight': case 'KeyD': keys.right = false; break;
      case 'ArrowUp': case 'KeyW': keys.up = false; break;
      case 'ArrowDown': case 'KeyS': keys.down = false; break;
      case 'Space': case 'ShiftLeft': case 'ShiftRight': keys.boost = false; break;
      default: break;
    }
  });

  els.startBtn.addEventListener('click', () => { els.startBtn.blur(); startRace(); });
  els.pauseBtn.addEventListener('click', () => { els.pauseBtn.blur(); pauseGame(); });
  els.resumeBtn.addEventListener('click', () => { els.resumeBtn.blur(); resumeGame(); });
  els.restartPauseBtn.addEventListener('click', () => { els.restartPauseBtn.blur(); startRace(); });
  els.menuPauseBtn.addEventListener('click', () => { els.menuPauseBtn.blur(); goTitle(); });
  els.againBtn.addEventListener('click', () => { els.againBtn.blur(); startRace(); });
  els.menuBtn.addEventListener('click', () => { els.menuBtn.blur(); goTitle(); });
  for (const btn of els.soundButtons) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (btn.blur) btn.blur();
      toggleSound();
    });
  }

  // Touch controls ------------------------------------------------------
  const markTouch = (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') els.body.classList.add('is-touch');
  };
  els.stage.addEventListener('pointerdown', markTouch, { passive: true });
  els.stage.addEventListener('contextmenu', (e) => e.preventDefault());

  els.joystick.addEventListener('pointerdown', (e) => {
    if (state !== 'racing' && state !== 'countdown') return;
    e.preventDefault();
    ensureAudio();
    joyPointer = e.pointerId;
    try { els.joystick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    updateJoystick(e);
  });
  els.joystick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointer) return;
    e.preventDefault();
    updateJoystick(e);
  });
  const endJoystick = (e) => {
    if (e.pointerId !== joyPointer) return;
    joystickReset();
  };
  els.joystick.addEventListener('pointerup', endJoystick);
  els.joystick.addEventListener('pointercancel', endJoystick);
  els.joystick.addEventListener('lostpointercapture', endJoystick);

  els.boostBtn.addEventListener('pointerdown', (e) => {
    if (state !== 'racing' && state !== 'countdown') return;
    e.preventDefault();
    ensureAudio();
    touchBoost = true;
    els.boostBtn.classList.add('active');
    try { els.boostBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  const endBoost = () => {
    touchBoost = false;
    els.boostBtn.classList.remove('active');
  };
  els.boostBtn.addEventListener('pointerup', endBoost);
  els.boostBtn.addEventListener('pointercancel', endBoost);
  els.boostBtn.addEventListener('lostpointercapture', endBoost);
}

function updateJoystick(e) {
  const rect = els.joystick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.34;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx *= maxR / len;
    dy *= maxR / len;
  }
  joy.x = dx / maxR;
  joy.y = dy / maxR;
  els.joystickKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
}

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------
function resetRings() {
  for (const ring of env.rings) {
    ring.active = true;
    ring.group.visible = true;
    ring.passedAt = -99;
  }
}

function resetGrid() {
  for (const r of racers) {
    r.along = r.spec.gridS;
    r.s = mod(r.along, L);
    r.x = r.spec.gridX;
    r.h = r.spec.hBase;
    r.vx = 0;
    r.vy = 0;
    r.speed = 0;
    r.bank = 0;
    r.beamed = false;
    r.lap = 1;
    r.lapStart = 0;
    r.bestLap = Infinity;
    r.finished = false;
    r.finishTime = null;
    r.estimated = false;
    r.trailAcc = 0;
    const f = track.sampleAt(r.s, frameA);
    placeInCorridor(f, r.x, r.h, r.pos);
    setShadow(r, f);
    orientJet(r, f, 0, 0, 1);
  }
  player.energy = RACE.startEnergy;
  player.boosting = false;
  player.ringsThisLap = 0;
  player.ringsBest = 0;
  player.ringsTotal = 0;
  prevPlayerBeamed = false;
}

function resetDemo() {
  demoBase = Math.max(26, L * 0.024);
  racers.forEach((r, i) => {
    const d = DEMO[i];
    r.along = demoBase + d.off;
    r.s = mod(r.along, L);
    r.x = d.lane;
    r.h = d.h;
    r.vx = 0;
    r.vy = 0;
    r.speed = DEMO_SPEED;
    r.bank = 0;
    r.beamed = false;
    r.lap = 1;
    r.lapStart = 0;
    r.bestLap = Infinity;
    r.finished = false;
    r.finishTime = null;
    r.estimated = false;
    r.trailAcc = 0;
    const f = track.sampleAt(r.s, frameA);
    placeInCorridor(f, r.x, r.h, r.pos);
    setShadow(r, f);
    orientJet(r, f, 0, 0, 1);
    // Seed forward velocity direction so the nose follows the track.
    r.vx = 0;
    r.vy = 0;
  });
}

function applyCountdownStep(i) {
  const step = CD_STEPS[clamp(i, 0, 3)];
  els.cdNum.textContent = step.n;
  els.cdNum.classList.toggle('go', Boolean(step.go));
  els.cdLabel.textContent = step.label;
  els.cdNum.classList.remove('pop');
  void els.cdNum.offsetWidth;
  els.cdNum.classList.add('pop');
  if (audio) {
    audio.countdown(Boolean(step.go));
    if (step.go) audio.boostStart();
  }
}

function startRace() {
  ensureAudio();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

  els.screenPause.hidden = true;
  els.screenResult.hidden = true;
  resetGrid();
  resetRings();

  raceTime = 0;
  cdTime = 0;
  cdIndex = 0;
  goTimer = 0;
  ufoTimer = 0;
  bumpCooldown = 0;
  hitFlash = 0;
  shake = 0;
  boostSmooth = 0;
  beamFx = 0;
  raceToastTimer = 0;
  resultDelay = 0;
  fireworkBursts = 0;
  prevPlayerBeamed = false;

  showBeamAlert(false);
  audio.stopBeamHum();
  audio.setMuted(muted);
  particles.clear();
  els.toast.classList.remove('show');

  setState('countdown');
  els.countdown.classList.add('show');
  applyCountdownStep(0);
  aimUfo(activeLeader(), false, null);
  updateCamera(0, true);
  audio.setEngine(true, 0, false, true);
}

function launchRace() {
  setState('racing');
  goTimer = 0.95;
  ufoTimer = 0;
  audio.setEngine(true, 0, false, false);
}

function pauseGame() {
  if (state !== 'racing' && state !== 'countdown') return;
  prevState = state;
  setState('paused');
  els.screenPause.hidden = false;
  clearInputs();
  audio.setEngine(false);
  audio.stopBeamHum();
  showBeamAlert(false);
}

function resumeGame() {
  if (state !== 'paused') return;
  els.screenPause.hidden = true;
  setState(prevState);
  ensureAudio();
  if (prevPlayerBeamed) audio.startBeamHum();
  clearInputs();
}

function goTitle() {
  els.screenPause.hidden = true;
  els.screenResult.hidden = true;
  els.countdown.classList.remove('show');
  els.toast.classList.remove('show');
  raceToastTimer = 0;
  resultDelay = 0;
  fireworkBursts = 0;
  bumpCooldown = 0;
  hitFlash = 0;
  shake = 0;
  boostSmooth = 0;
  beamFx = 0;
  cdTime = 0;
  cdIndex = -1;
  goTimer = 0;
  ufoTimer = 0;
  raceTime = 0;
  prevPlayerBeamed = false;
  clearInputs();
  showBeamAlert(false);
  if (audio) audio.stopBeamHum();
  if (particles) particles.clear();

  setState('title');
  resetDemo();
  resetRings();
  refreshTitleRecord();
  aimUfo(racers[5], false, null);
  updateCamera(0, true);
  if (audio) audio.setEngine(true, 0.1, false, true);
}

// ---------------------------------------------------------------------------
// Demo (title attract mode)
// ---------------------------------------------------------------------------
function updateDemo(dt) {
  demoBase += DEMO_SPEED * dt;
  racers.forEach((r, i) => {
    const d = DEMO[i];
    r.along = demoBase + d.off;
    r.s = mod(r.along, L);
    const f = track.sampleAt(r.s, frameA);
    const tx = d.lane + 1.5 * Math.sin(time * 0.45 + i * 1.37);
    const th = d.h + 0.85 * Math.sin(time * 0.55 + i * 1.9);
    const prevX = r.x;
    const prevH = r.h;
    r.x = damp(r.x, tx, 2.0, dt);
    r.h = damp(r.h, th, 1.8, dt);
    r.speed = DEMO_SPEED;
    r.boosting = false;
    r.beamed = false;
    placeInCorridor(f, r.x, r.h, r.pos);
    setShadow(r, f);
    orientJet(r, f, (r.x - prevX) / Math.max(dt, 1e-4), (r.h - prevH) / Math.max(dt, 1e-4), dt);
  });

  // UFO stalks the formation leader.
  ufoTimer += dt;
  const cyc = RACE.beamDuration + BEAM_REST_DEMO;
  const active = (ufoTimer % cyc) >= BEAM_REST_DEMO;
  aimUfo(racers[5], active, racers[5]);
}

// ---------------------------------------------------------------------------
// Countdown
// ---------------------------------------------------------------------------
function updateCountdown(dt) {
  cdTime += dt;
  const idx = Math.floor(cdTime / CD_SECONDS);
  if (idx !== cdIndex && idx <= 3) {
    cdIndex = idx;
    applyCountdownStep(idx);
    if (idx >= 3) {
      launchRace();
      return;
    }
  }
  aimUfo(activeLeader(), false, null);
}

// ---------------------------------------------------------------------------
// Race simulation
// ---------------------------------------------------------------------------
function activeLeader() {
  let best = null;
  for (const r of racers) {
    if (r.finished) continue;
    if (!best || r.along > best.along) best = r;
  }
  if (best) return best;
  return racers.reduce((a, b) => (b.along > a.along ? b : a), racers[0]);
}

function aimUfo(leader, active, beamRacer) {
  const f = track.sampleAt(leader.s + RACE.ufoLookAhead, frameC);
  const ux = clamp(leader.x * 0.3, -(f.width - 6), f.width - 6);
  placeInCorridor(f, ux, RACE.ufoHeight, ufoDesired);
  const target = beamRacer || leader;
  ufo.setTarget(ufoDesired, target.pos, active ? 1 : 0);
}

function updateBeamFeedback() {
  const now = state === 'racing' && player.beamed;
  showBeamAlert(now);
  if (now && !prevPlayerBeamed) {
    audio.beamAlarm();
    showToast('UFO', 'ÇEKİM IŞINI!', true);
  } else if (!now && prevPlayerBeamed) {
    audio.stopBeamHum();
  }
  prevPlayerBeamed = now;
}

function updateTimers(dt) {
  bumpCooldown = Math.max(0, bumpCooldown - dt);
  hitFlash = Math.max(0, hitFlash - dt * 3.4);
  shake = Math.max(0, shake - dt * 2.6);
  if (raceToastTimer > 0) {
    raceToastTimer -= dt;
    if (raceToastTimer <= 0) els.toast.classList.remove('show');
  }
}

function addShake(amount) {
  shake = Math.max(shake, amount);
}

function stepPlayer(dt) {
  const p = player;
  p.prevAlong = p.along;
  p.prevX = p.x;
  p.prevH = p.h;
  const ax = clamp((keys.right ? 1 : 0) - (keys.left ? 1 : 0) + joy.x, -1, 1);
  const ay = clamp((keys.up ? 1 : 0) - (keys.down ? 1 : 0) - joy.y, -1, 1);
  const boosting = (keys.boost || touchBoost) && p.energy > 0.01;
  if (boosting && !p.boosting) {
    audio.boostStart();
    addShake(0.12);
  }
  p.boosting = boosting;

  if (boosting) p.energy = Math.max(0, p.energy - RACE.boostDrain * dt);
  else p.energy = Math.min(100, p.energy + RACE.boostRegen * dt);

  const beamed = p.beamed;
  const targetSpeed = (boosting ? RACE.boostSpeed : RACE.playerBaseSpeed) * (beamed ? RACE.beamSlow : 1);
  const upRate = boosting ? 46 : 34;
  const downRate = beamed ? 36 : 22;
  if (p.speed < targetSpeed) p.speed = Math.min(targetSpeed, p.speed + upRate * dt);
  else p.speed = Math.max(targetSpeed, p.speed - downRate * dt);

  p.vx = damp(p.vx, ax * RACE.lateralSpeed, 7.5, dt);
  p.vy = damp(p.vy, ay * RACE.verticalSpeed, 8.5, dt);

  const f = track.sampleAt(p.s, frameA);
  const limit = f.width - RACE.edgeMargin;
  let nx = p.x + p.vx * dt;
  let hitWall = 0;
  let side = 0;
  if (nx > limit) { nx = limit; hitWall = Math.abs(p.vx); side = 1; p.vx *= 0.12; }
  else if (nx < -limit) { nx = -limit; hitWall = Math.abs(p.vx); side = -1; p.vx *= 0.12; }

  let nh = p.h + p.vy * dt;
  if (nh > RACE.maxHeight) { nh = RACE.maxHeight; p.vy *= 0.1; }
  else if (nh < RACE.minHeight) { nh = RACE.minHeight; p.vy *= 0.1; }
  p.x = nx;
  p.h = nh;

  if (hitWall > 2.2 && bumpCooldown <= 0) {
    bumpCooldown = 0.38;
    p.speed = Math.max(RACE.minSpeed, p.speed - 6.5 * Math.min(1, hitWall / 14));
    addShake(0.5);
    hitFlash = 0.65;
    audio.bump();
    tmpVec.copy(f.pos).addScaledVector(f.right, side * (limit + 0.15)).addScaledVector(UP, p.h);
    tmpVec2.copy(f.right).multiplyScalar(-side * 5).addScaledVector(f.tangent, -p.speed * 0.22);
    particles.burst(tmpVec, ['#ffd45c', '#ff8a3d', '#fff4dc'], 12, {
      speedMin: 3, speedMax: 11, life: 0.32, lifeVar: 0.25, drag: 2.4, gravity: 7, bias: tmpVec2,
    });
  }

  p.along += p.speed * dt;
  p.s = mod(p.along, L);
  const fNew = track.sampleAt(p.s, frameA);
  placeInCorridor(fNew, p.x, p.h, p.pos);
  setShadow(p, fNew);
  orientJet(p, fNew, p.vx, p.vy, dt);
}

function handlePlayerProgress() {
  const p = player;
  while (p.lap < LAPS && p.along >= p.lap * L) {
    const crossTime = raceTime - (p.along - p.lap * L) / Math.max(1, p.speed);
    const lapTime = crossTime - p.lapStart;
    p.bestLap = Math.min(p.bestLap, lapTime);
    p.lapStart = crossTime;
    p.lap += 1;
    p.ringsBest = Math.max(p.ringsBest, p.ringsThisLap);
    p.ringsThisLap = 0;
    resetRings();
    audio.lap();
    showToast(`TUR ${p.lap}/${LAPS}`, 'SON TUR!', false);
  }
  const finishAlong = LAPS * L;
  if (p.along >= finishAlong) {
    const crossTime = raceTime - (p.along - finishAlong) / Math.max(1, p.speed);
    p.bestLap = Math.min(p.bestLap, crossTime - p.lapStart);
    p.lapStart = crossTime;
    p.ringsBest = Math.max(p.ringsBest, p.ringsThisLap);
    finishRace(crossTime);
    return true;
  }
  return false;
}

function checkRings() {
  const p = player;
  const a0 = p.prevAlong;
  const a1 = p.along;
  if (!(a1 > a0)) return;
  for (const ring of env.rings) {
    if (!ring.active) continue;
    // Crossing test against the ring's plane: robust even on slow frames.
    const target = ring.s + (Math.floor((a0 - ring.s) / L) + 1) * L;
    if (target <= a0 || target > a1) continue;
    const f = (target - a0) / (a1 - a0);
    const xs = p.prevX + (p.x - p.prevX) * f;
    const hs = p.prevH + (p.h - p.prevH) * f;
    const dx = xs - ring.x;
    const dh = hs - ring.h;
    if (dx * dx + dh * dh >= RING_HIT_RADIUS * RING_HIT_RADIUS) continue;

    ring.active = false;
    ring.group.visible = false;
    ring.passedAt = raceTime;
    p.energy = Math.min(100, p.energy + RACE.ringEnergy);
    p.ringsThisLap += 1;
    p.ringsTotal += 1;
    p.ringsBest = Math.max(p.ringsBest, p.ringsThisLap);
    audio.ring();
    particles.burst(ring.center, ['#ffd45c', '#65f4ff', '#fff4dc', '#ffb347'], 28, {
      speedMin: 5, speedMax: 17, life: 0.5, lifeVar: 0.35, drag: 2.2, gravity: 2.0,
    });
    showToast('HALKA', `+${RACE.ringEnergy} ENERJİ`, true);
  }
}

function updateAiProgress(r) {
  while (r.lap < LAPS && r.along >= r.lap * L) {
    const crossTime = raceTime - (r.along - r.lap * L) / Math.max(1, r.speed);
    r.bestLap = Math.min(r.bestLap, crossTime - r.lapStart);
    r.lapStart = crossTime;
    r.lap += 1;
  }
  const finishAlong = LAPS * L;
  if (!r.finished && r.along >= finishAlong) {
    const crossTime = raceTime - (r.along - finishAlong) / Math.max(1, r.speed);
    r.bestLap = Math.min(r.bestLap, crossTime - r.lapStart);
    r.lapStart = crossTime;
    r.finished = true;
    r.finishTime = crossTime;
    if (state === 'racing') {
      const ahead = racers.filter((o) => o !== r && o.finished && o.finishTime < crossTime).length;
      showToast('BİTİŞ', `${r.spec.name} ${ahead + 1}. SIRADA`, false);
    }
  }
}

function stepAi(r, dt) {
  let target;
  if (state === 'racing') {
    target = RACE.playerBaseSpeed * r.spec.skill;
    target += 0.85 * Math.sin(raceTime * 0.55 + r.spec.phase * 1.7);
    const diff = player.along - r.along;
    target += clamp(diff * 0.03, -2.2, 2.6);
    if (r.finished) target *= 0.5;
    else if (r.beamed) target *= RACE.beamSlow;
  } else {
    target = 23 + 2 * Math.sin(time * 0.4 + r.spec.phase);
  }
  const rate = target > r.speed ? 29 : 18;
  r.speed = moveToward(r.speed, target, rate * dt);

  r.along += r.speed * dt;
  r.s = mod(r.along, L);
  const f = track.sampleAt(r.s, frameA);
  const u = r.s / L;
  const prevX = r.x;
  const prevH = r.h;
  const amp = r.spec.lineAmp || 6;
  const tx = clamp(
    (r.spec.lineBias || 0) + amp * Math.sin(TAU * u * 3 + r.spec.phase),
    -(f.width - 4.2),
    f.width - 4.2,
  );
  const th = clamp(
    r.spec.hBase + (r.spec.hAmp || 3) * Math.sin(TAU * u * 2 + r.spec.phase * 1.3),
    6.2,
    19.2,
  );
  r.x = damp(r.x, tx, 1.5, dt);
  r.h = damp(r.h, th, 1.2, dt);
  r.x = clamp(r.x, -(f.width - RACE.edgeMargin), f.width - RACE.edgeMargin);
  placeInCorridor(f, r.x, r.h, r.pos);
  setShadow(r, f);
  orientJet(r, f, (r.x - prevX) / Math.max(dt, 1e-4), (r.h - prevH) / Math.max(dt, 1e-4), dt);
  if (state === 'racing' && !r.finished) updateAiProgress(r);
}

function updateRacing(dt) {
  raceTime += dt;
  updateTimers(dt);
  if (goTimer > 0) {
    goTimer -= dt;
    if (goTimer <= 0) els.countdown.classList.remove('show');
  }

  // Decide the beam target from where racers stand at the start of the frame.
  const leaderNow = activeLeader();
  ufoTimer += dt;
  const cycle = RACE.beamDuration + BEAM_REST;
  const beamActive = (ufoTimer % cycle) >= BEAM_REST;
  const beamTarget = beamActive ? leaderNow : null;
  for (const r of racers) r.beamed = r === beamTarget;
  updateBeamFeedback();

  stepPlayer(dt);
  if (handlePlayerProgress()) return;
  checkRings();

  for (let i = 1; i < racers.length; i++) stepAi(racers[i], dt);

  // Hover the saucer above the current on-track leader with fresh positions.
  const leaderAfter = activeLeader();
  aimUfo(leaderAfter, beamActive, beamTarget && !beamTarget.finished ? beamTarget : null);
  updateSideStatus();
}

function finishRace(crossTime) {
  player.finished = true;
  player.finishTime = crossTime;
  raceTime = crossTime;
  player.beamed = false;
  player.boosting = false;
  clearInputs();
  showBeamAlert(false);
  audio.stopBeamHum();
  prevPlayerBeamed = false;

  // Estimate finish times for rivals still out on the course.
  const finishAlong = LAPS * L;
  for (const r of racers) {
    if (r.index === 0 || r.finished) continue;
    const remaining = Math.max(0, finishAlong - r.along);
    const pace = Math.max(12, RACE.playerBaseSpeed * r.spec.skill * 0.965);
    r.finishTime = crossTime + 0.12 + remaining / pace;
    r.estimated = true;
    r.finished = true;
  }

  const standings = computeStandings();
  const rank = standings.indexOf(player) + 1;
  fillResults(standings, rank);
  audio.finish(rank === 1);
  setState('finished');
  audio.setEngine(true, 0.3, false, true);

  resultDelay = 0.65;
  fireworkBursts = 7;
  fireTimer = 0.1;
  updateSideStatus();
}

function spawnFirework() {
  const p = player;
  const ahead = 7 + Math.random() * 9;
  const side = (Math.random() - 0.5) * 12;
  const up = 3.5 + Math.random() * 5.5;
  tmpVec.copy(p.pos)
    .addScaledVector(p.forward, ahead)
    .addScaledVector(UP, up);
  tmpVec.x += side;
  const palettes = [
    ['#ffd45c', '#fff4dc', '#ffb347'],
    ['#65f4ff', '#eafeff', '#7c9cff'],
    ['#ff6bd6', '#ffd45c', '#fff4dc'],
  ];
  const colors = palettes[Math.floor(Math.random() * palettes.length)];
  particles.burst(tmpVec, colors, 34, {
    speedMin: 5, speedMax: 17, life: 0.75, lifeVar: 0.45, drag: 1.5, gravity: 4.5,
  });
  audio.tone(360 + Math.random() * 260, 0.26, { type: 'triangle', volume: 0.07, frequencyEnd: 120 });
  audio.noise(0.3, { volume: 0.05, from: 2200, to: 500, q: 0.6 });
}

function updateFinished(dt) {
  updateTimers(dt);

  // Player coasts down the canyon while the results card arrives.
  const p = player;
  p.speed = damp(p.speed, 25, 1.3, dt);
  p.vx = damp(p.vx, 0, 5, dt);
  p.vy = damp(p.vy, 0, 5, dt);
  const pf = track.sampleAt(p.s, frameA);
  p.x = damp(p.x, clamp(0, -(pf.width - 6), pf.width - 6), 0.9, dt);
  p.h = damp(p.h, 12.2, 1.1, dt);
  p.along += p.speed * dt;
  p.s = mod(p.along, L);
  const f = track.sampleAt(p.s, frameA);
  placeInCorridor(f, p.x, p.h, p.pos);
  setShadow(p, f);
  orientJet(p, f, p.vx, p.vy, dt);
  p.beamed = false;

  for (let i = 1; i < racers.length; i++) stepAi(racers[i], dt);

  // Keep the saucer busy in the background.
  ufoTimer += dt;
  const cycle = RACE.beamDuration + BEAM_REST;
  const beamActive = (ufoTimer % cycle) >= BEAM_REST;
  const leader = racers.reduce((a, b) => (b.along > a.along ? b : a), racers[0]);
  aimUfo(leader, beamActive, beamActive ? leader : null);

  if (fireworkBursts > 0) {
    fireTimer -= dt;
    if (fireTimer <= 0) {
      fireworkBursts -= 1;
      fireTimer = 0.22;
      spawnFirework();
    }
  }
  if (resultDelay > 0) {
    resultDelay -= dt;
    if (resultDelay <= 0) els.screenResult.hidden = false;
  }
}

// ---------------------------------------------------------------------------
// Standings & results
// ---------------------------------------------------------------------------
function computeStandings() {
  return racers.slice().sort((a, b) => {
    const af = a.finishTime != null;
    const bf = b.finishTime != null;
    if (af && bf) return a.finishTime - b.finishTime;
    if (af) return -1;
    if (bf) return 1;
    return b.along - a.along;
  });
}

function fillResults(standings, rank) {
  const info = RESULT_TEXT[rank] || RESULT_TEXT[6];
  els.resultKicker.textContent = info.kicker;
  els.resultPos.textContent = `${rank}.`;
  els.resultTitle.textContent = info.title;
  els.resultSub.textContent = info.sub;
  els.resultTime.textContent = formatTime(player.finishTime);
  els.resultBestlap.textContent = formatTime(player.bestLap);
  els.resultRings.textContent = `${player.ringsBest}/${env.rings.length}`;

  els.resultStandings.textContent = '';
  const winner = standings[0];
  standings.forEach((r, i) => {
    const row = document.createElement('li');
    row.className = 'rs-row' + (r === player ? ' me' : '');
    const pos = document.createElement('span');
    pos.className = 'rs-pos';
    pos.textContent = String(i + 1).padStart(2, '0');
    const chip = document.createElement('i');
    chip.className = 'rs-chip';
    chip.style.setProperty('--c', r.spec.color);
    const name = document.createElement('span');
    name.className = 'rs-name';
    name.textContent = r.spec.name;
    const team = document.createElement('small');
    team.textContent = r.spec.team;
    name.appendChild(team);
    const t = document.createElement('span');
    t.className = 'rs-time';
    t.textContent = i === 0
      ? formatTime(r.finishTime)
      : `+${Math.max(0, r.finishTime - winner.finishTime).toFixed(2)}`;
    row.append(pos, chip, name, t);
    els.resultStandings.appendChild(row);
  });

  const prev = bestTime;
  let isRecord = false;
  if (prev == null || player.finishTime < prev - 0.005) {
    isRecord = true;
    bestTime = player.finishTime;
    writeStore(STORE_BEST, String(bestTime));
  }
  els.resultRecord.classList.toggle('old', !isRecord);
  els.resultRecord.textContent = isRecord ? 'YENİ REKOR!' : `EN İYİ: ${formatTime(prev)}`;
  refreshTitleRecord();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
function updateHud() {
  const standings = computeStandings();
  const rank = standings.indexOf(player) + 1;
  els.posNum.textContent = String(rank);

  const lapNow = clamp(player.lap, 1, LAPS);
  els.lapNum.textContent = String(lapNow);
  for (let i = 0; i < els.lapDots.length; i++) {
    const cls = state === 'finished' || i + 1 < lapNow ? 'done' : i + 1 === lapNow ? 'current' : '';
    if (els.lapDots[i].className !== cls) els.lapDots[i].className = cls;
  }
  els.timeNum.textContent = formatTime(raceTime);

  // Leaderboard -----------------------------------------------------------
  const leader = standings[0];
  for (let i = 0; i < standings.length; i++) {
    const r = standings[i];
    const row = lbRows[r.index];
    if (els.leaderboard.children[i] !== row.root) {
      els.leaderboard.insertBefore(row.root, els.leaderboard.children[i] || null);
    }
    row.pos.textContent = String(i + 1).padStart(2, '0');
    let gap;
    if (i === 0) {
      gap = state === 'finished' && r.finished ? formatTime(r.finishTime) : 'LİDER';
    } else if (leader.finished && r.finished) {
      gap = `+${Math.max(0, r.finishTime - leader.finishTime).toFixed(1)}`;
    } else {
      const dist = Math.max(0, leader.along - r.along);
      gap = `+${(dist / Math.max(30, r.speed || 40)).toFixed(1)}s`;
    }
    if (row.gap.textContent !== gap) row.gap.textContent = gap;
  }

  // Speed & energy --------------------------------------------------------
  const kmh = Math.max(0, Math.round(player.speed * 6.2));
  if (kmh !== lastKmh) {
    lastKmh = kmh;
    els.speedNum.textContent = String(kmh).padStart(3, '0');
  }
  els.speedFill.style.width = `${(clamp((player.speed - 18) / (RACE.boostSpeed - 18), 0, 1) * 100).toFixed(1)}%`;
  els.energyFill.style.width = `${clamp(player.energy, 0, 100).toFixed(1)}%`;
  const energyPct = `%${Math.round(player.energy)}`;
  if (els.energyVal.textContent !== energyPct) els.energyVal.textContent = energyPct;
  els.energyBox.classList.toggle('boosting', Boolean(player.boosting));
  els.energyBox.classList.toggle('low', !player.boosting && player.energy < 20);
}

// ---------------------------------------------------------------------------
// Visual updates
// ---------------------------------------------------------------------------
function spawnTrail(r, dt) {
  const boostMix = r.index === 0 ? boostSmooth : 0;
  const rate = r.index === 0 ? 26 + boostMix * 44 : 8;
  r.trailAcc += rate * dt;
  const f = r.forward;
  while (r.trailAcc >= 1) {
    r.trailAcc -= 1;
    if (r.index !== 0 && Math.random() < 0.4) continue;
    let color;
    if (r.index === 0 && boostMix > 0.35) {
      color = Math.random() < 0.6 ? '#7fe9ff' : '#ffffff';
    } else if (r.beamed) {
      color = Math.random() < 0.5 ? '#9ff8ff' : r.spec.glow;
    } else {
      color = Math.random() < 0.5 ? r.spec.glow : '#ffb347';
    }
    const back = 2.9;
    const px = r.pos.x - f.x * back + (Math.random() - 0.5) * 0.65;
    const py = r.pos.y - f.y * back + (Math.random() - 0.5) * 0.4;
    const pz = r.pos.z - f.z * back + (Math.random() - 0.5) * 0.65;
    const backSpeed = 4 + r.speed * 0.07 + boostMix * 6;
    particles.spawn(
      px, py, pz,
      -f.x * backSpeed + (Math.random() - 0.5) * 1.6,
      -f.y * backSpeed + (Math.random() - 0.5) * 1.2 + 0.6,
      -f.z * backSpeed + (Math.random() - 0.5) * 1.6,
      color,
      0.32 + Math.random() * 0.24,
      1.6,
      0,
    );
  }
}

function updateJetsVisual(dt) {
  for (const r of racers) {
    const j = r.jet;
    j.group.position.copy(r.pos);
    j.group.position.y += 0.07 * Math.sin(time * 2.4 + r.index * 1.3);
    j.group.quaternion.copy(r.quat);

    j.shadow.position.copy(r.shadowPos);
    const sc = 2.9 + Math.max(0, r.h - 3.6) * 0.08;
    j.shadow.scale.set(sc, sc, 1);
    j.shadow.material.opacity = 0.5 * clamp(1.12 - (r.h - 3.6) / 32, 0.3, 1);

    let power;
    let boostMix = 0;
    let idle = false;
    if (state === 'title') {
      power = 0.36 + 0.05 * Math.sin(time * 2 + r.index);
    } else if (state === 'countdown') {
      power = 0.24 + 0.05 * Math.sin(time * 5 + r.index * 1.4);
      idle = true;
    } else if (state === 'finished') {
      power = 0.42;
      idle = true;
    } else {
      const sn = clamp(r.speed / RACE.boostSpeed, 0, 1);
      power = 0.4 + sn * 0.55;
      if (r.index === 0) boostMix = boostSmooth;
      if (r.beamed) power *= 0.82;
    }
    j.updateEngine({ power, boostMix, time, idle });
    spawnTrail(r, dt);
  }
}

function updateFx(dt) {
  const boosting = state === 'racing' && player.boosting;
  const beamed = state === 'racing' && player.beamed;
  boostSmooth = damp(boostSmooth, boosting ? 1 : 0, 8, dt);
  beamFx = damp(beamFx, beamed ? 1 : 0, 7, dt);

  els.fxBoost.style.opacity = (boostSmooth * 0.85).toFixed(3);
  els.fxBeam.style.opacity = (beamFx * (0.62 + 0.22 * Math.sin(time * 9))).toFixed(3);
  els.fxHit.style.opacity = (clamp(hitFlash, 0, 1) * 0.9).toFixed(3);
  speedLines.material.opacity = boostSmooth * 0.75;
  speedLines.update(dt, boostSmooth);
}

function updateCamera(dt, snap = false) {
  if (!player) return;
  const p = player;
  const title = state === 'title';
  const cfg = title ? CAM.title : CAM.race;

  const fCam = track.sampleAt(p.s - cfg.back, frameA);
  const xLim = fCam.width - 4.6;
  const cx = clamp(p.x * cfg.xFactor, -xLim, xLim);
  const ch = clamp(p.h * cfg.hFactor + cfg.hBias, 6.2, 23.5);
  placeInCorridor(fCam, cx, ch, camDesired);

  const fAhead = track.sampleAt(p.s + cfg.lookAhead, frameB);
  const lx = clamp(p.x * 0.8, -(fAhead.width - 2), fAhead.width - 2);
  placeInCorridor(fAhead, lx, p.h + cfg.lookUp, lookDesired);

  if (snap) {
    camPos.copy(camDesired);
    lookAt.copy(lookDesired);
  } else {
    camPos.lerp(camDesired, 1 - Math.exp(-7.5 * dt));
    lookAt.lerp(lookDesired, 1 - Math.exp(-10 * dt));
  }

  camera.position.copy(camPos);
  // Impact shake + faint boost rumble.
  const sh = shake + boostSmooth * 0.03;
  if (sh > 0.0005) {
    camera.position.x += Math.sin(time * 61) * sh * 0.5;
    camera.position.y += Math.sin(time * 83 + 1.7) * sh * 0.4;
    camera.position.z += Math.cos(time * 71) * sh * 0.3;
  }
  camera.lookAt(lookAt);

  const speedKick = state === 'racing' ? clamp((p.speed - 40) / 30, 0, 1) * 2.5 : 0;
  const targetFov = fovForAspect(cfg.fov + boostSmooth * 8 + speedKick);
  if (snap) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  } else if (Math.abs(camera.fov - targetFov) > 0.01) {
    camera.fov = damp(camera.fov, targetFov, 5, dt);
    camera.updateProjectionMatrix();
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
function tick(dt) {
  time += dt;
  if (state === 'title') updateDemo(dt);
  else if (state === 'countdown') updateCountdown(dt);
  else if (state === 'racing') updateRacing(dt);
  else if (state === 'finished') updateFinished(dt);

  if (state !== 'paused') {
    ufo.update(dt, time);
    updateJetsVisual(dt);
    updateFx(dt);
    particles.update(dt);
    updateCamera(dt);
    if (state === 'countdown' || state === 'racing' || state === 'finished') updateHud();
  }

  env.update(time, camera);
  renderer.render(scene, camera);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  tick(dt);
}

// ---------------------------------------------------------------------------
// Boot: wait (briefly) for the display fonts so the canvas banner is crisp.
// ---------------------------------------------------------------------------
async function boot() {
  try {
    const loads = [
      document.fonts.load('400 146px "Bebas Neue"'),
      document.fonts.load('700 25px "Space Mono"'),
    ];
    await Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, 1500))]);
  } catch { /* fall back to system fonts */ }
  init();

  // Small read-only-ish debug handle used by automated smoke tests.
  window.__vadi = {
    get state() { return state; },
    get raceTime() { return raceTime; },
    get standings() { return computeStandings().map((r) => ({ id: r.spec.id, along: r.along, finishTime: r.finishTime, lap: r.lap })); },
    racers,
    get rings() { return env.rings; },
    track,
    startRace,
    goTitle,
    pauseGame,
    resumeGame,
  };
}

boot();
