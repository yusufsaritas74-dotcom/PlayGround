import * as THREE from 'three';
import { TAU, clamp } from './config.js';
import { createSoftCircleTexture, createNumberTexture } from './textures.js';

const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uPower;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    float wave = 0.5 + 0.5 * sin(vUv.y * 19.0 + vUv.x * 22.0 - uTime * 34.0);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.88, t));
    col += uColorA * (1.0 - t) * 0.35;
    float alpha = pow(1.0 - t, 1.35) * (0.58 + 0.42 * wave) * uPower;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

function buildSharedGeometries() {
  const fuselage = new THREE.CylinderGeometry(0.5, 0.8, 3.5, 8, 1);
  fuselage.rotateX(-Math.PI / 2);
  fuselage.translate(0, 0, 0.45);

  const nose = new THREE.ConeGeometry(0.5, 2.4, 8, 1);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 0, -2.5);

  const tail = new THREE.CylinderGeometry(0.8, 0.45, 0.8, 8, 1);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0, 2.6);

  // Swept delta wing cut from one flat shape.
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, -1.25);
  shape.lineTo(-2.85, 0.62);
  shape.lineTo(-2.65, 1.22);
  shape.lineTo(-0.42, 1.36);
  shape.lineTo(0.42, 1.36);
  shape.lineTo(2.65, 1.22);
  shape.lineTo(2.85, 0.62);
  shape.lineTo(0.42, -1.25);
  shape.closePath();
  const wing = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false, steps: 1 });
  wing.rotateX(Math.PI / 2);
  wing.translate(0, 0.15, 0);

  const engine = new THREE.CylinderGeometry(0.32, 0.4, 1.25, 10, 1);
  engine.rotateX(Math.PI / 2);

  const flameOuter = new THREE.ConeGeometry(0.27, 2.3, 8, 1, true);
  flameOuter.rotateX(Math.PI / 2);
  flameOuter.translate(0, 0, 1.15);

  const flameInner = new THREE.ConeGeometry(0.155, 1.6, 7, 1, true);
  flameInner.rotateX(Math.PI / 2);
  flameInner.translate(0, 0, 0.8);

  return {
    fuselage,
    nose,
    tail,
    wing,
    engine,
    flameOuter,
    flameInner,
    canopy: new THREE.SphereGeometry(1, 12, 8),
    intake: new THREE.BoxGeometry(0.34, 0.34, 1.9),
    fin: new THREE.BoxGeometry(0.11, 1.15, 1.35),
    stripe: new THREE.BoxGeometry(0.17, 0.055, 2.95),
    nozzle: new THREE.TorusGeometry(0.37, 0.07, 6, 14),
    disc: new THREE.CircleGeometry(0.265, 12),
    numberPlane: new THREE.PlaneGeometry(1.08, 1.08),
    navLight: new THREE.SphereGeometry(0.115, 8, 6),
    shadow: new THREE.CircleGeometry(1, 20),
    belly: new THREE.CylinderGeometry(0.55, 0.55, 0.52, 8, 1),
    tailStripe: new THREE.BoxGeometry(0.14, 0.32, 0.06),
  };
}

let sharedGeo = null;
let sharedSoftTex = null;

export function createJet(spec) {
  if (!sharedGeo) sharedGeo = buildSharedGeometries();
  if (!sharedSoftTex) sharedSoftTex = createSoftCircleTexture();
  const geo = sharedGeo;

  const group = new THREE.Group();
  group.name = `jet-${spec.id}`;
  const visual = new THREE.Group();
  visual.scale.setScalar(spec.isPlayer ? 1.14 : 1.06);
  group.add(visual);

  const bodyMat = new THREE.MeshLambertMaterial({ color: spec.color });
  const darkMat = new THREE.MeshLambertMaterial({ color: spec.dark });
  const trimColor = new THREE.Color(spec.trim);
  const trimMat = new THREE.MeshLambertMaterial({
    color: spec.trim, emissive: trimColor.clone().multiplyScalar(0.28), emissiveIntensity: 0.6,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#17336e', metalness: 0.72, roughness: 0.16, emissive: '#0b2c58', emissiveIntensity: 0.7, flatShading: true,
  });

  const add = (mesh, x = 0, y = 0, z = 0) => {
    mesh.position.set(x, y, z);
    visual.add(mesh);
    return mesh;
  };

  // Fuselage, nose and tail.
  add(new THREE.Mesh(geo.fuselage, bodyMat), 0, 0, 0);
  add(new THREE.Mesh(geo.nose, bodyMat), 0, 0, 0);
  add(new THREE.Mesh(geo.tail, darkMat), 0, 0, 0);

  // Dark tip on the nose.
  const noseTip = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.55, 8), darkMat);
  noseTip.geometry.rotateX(-Math.PI / 2);
  add(noseTip, 0, 0, -3.58);

  // Canopy.
  const canopy = add(new THREE.Mesh(geo.canopy, canopyMat), 0, 0.47, -0.72);
  canopy.scale.set(0.56, 0.44, 1.22);

  // Wings + bright leading-edge stripes.
  add(new THREE.Mesh(geo.wing, bodyMat), 0, 0, 0);
  const stripeR = add(new THREE.Mesh(geo.stripe, trimMat), 1.63, 0.22, -0.275);
  stripeR.rotation.y = Math.atan2(2.3, 1.75);
  const stripeL = add(new THREE.Mesh(geo.stripe, trimMat), -1.63, 0.22, -0.275);
  stripeL.rotation.y = Math.atan2(-2.3, 1.75);

  // Wing number decals.
  const numberTex = createNumberTexture(spec.number, spec.trim, spec.isPlayer ? '#ffd45c' : spec.color);
  const decalMat = new THREE.MeshBasicMaterial({
    map: numberTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  for (const sx of [-1, 1]) {
    const decal = new THREE.Mesh(geo.numberPlane, decalMat);
    decal.position.set(sx * 1.58, 0.235, 0.45);
    decal.rotation.x = -Math.PI / 2;
    decal.renderOrder = 2;
    visual.add(decal);
  }

  // Side intakes and a dark belly plate.
  add(new THREE.Mesh(geo.intake, darkMat), 0.72, 0.06, 0.12);
  add(new THREE.Mesh(geo.intake, darkMat), -0.72, 0.06, 0.12);
  const belly = add(new THREE.Mesh(geo.belly, darkMat), 0, -0.36, 0.35);
  belly.rotation.x = Math.PI / 2;

  // Twin canted tail fins.
  const finR = add(new THREE.Mesh(geo.fin, bodyMat), 0.57, 0.68, 1.55);
  finR.rotation.z = -0.27;
  const finL = add(new THREE.Mesh(geo.fin, bodyMat), -0.57, 0.68, 1.55);
  finL.rotation.z = 0.27;
  const finStripeR = add(new THREE.Mesh(geo.tailStripe, trimMat), 0.72, 0.92, 0.9);
  finStripeR.rotation.z = -0.27;
  const finStripeL = add(new THREE.Mesh(geo.tailStripe, trimMat), -0.72, 0.92, 0.9);
  finStripeL.rotation.z = 0.27;

  // Twin engines.
  const engineXs = [-0.47, 0.47];
  const engineDiscMat = new THREE.MeshBasicMaterial({ color: '#ffb347', toneMapped: false });
  const flameMats = [];
  const flameOuters = [];
  const flameInners = [];
  for (const ex of engineXs) {
    add(new THREE.Mesh(geo.engine, darkMat), ex, 0.0, 2.2);
    const nozzle = add(new THREE.Mesh(geo.nozzle, trimMat), ex, 0.0, 2.83);
    nozzle.rotation.y = 0;
    const disc = add(new THREE.Mesh(geo.disc, engineDiscMat), ex, 0.0, 2.865);

    const outerMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      uniforms: {
        uColorA: { value: new THREE.Color('#fff0b8') },
        uColorB: { value: new THREE.Color('#ff7a2e') },
        uPower: { value: 0.7 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const innerMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      uniforms: {
        uColorA: { value: new THREE.Color('#ffffff') },
        uColorB: { value: new THREE.Color('#ffd27a') },
        uPower: { value: 0.8 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const outer = add(new THREE.Mesh(geo.flameOuter, outerMat), ex, 0.0, 2.88);
    outer.renderOrder = 3;
    const inner = add(new THREE.Mesh(geo.flameInner, innerMat), ex, 0.0, 2.88);
    inner.renderOrder = 4;
    flameMats.push(outerMat, innerMat);
    flameOuters.push(outer);
    flameInners.push(inner);
  }

  // Wingtip nav lights (red on the left, green-cyan on the right).
  const navLeftMat = new THREE.MeshBasicMaterial({ color: '#ff4d5e', toneMapped: false });
  const navRightMat = new THREE.MeshBasicMaterial({ color: '#65ffc6', toneMapped: false });
  const navLeft = add(new THREE.Mesh(geo.navLight, navLeftMat), -2.82, 0.24, 0.94);
  const navRight = add(new THREE.Mesh(geo.navLight, navRightMat), 2.82, 0.24, 0.94);

  // Exhaust glow sprite.
  const glowMat = new THREE.SpriteMaterial({
    map: sharedSoftTex, color: '#ffb347', transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0.08, 3.35);
  glow.scale.set(4.6, 4.6, 1);
  visual.add(glow);

  // Soft blob shadow kept on the canyon floor by the game loop.
  const shadow = new THREE.Mesh(
    geo.shadow,
    new THREE.MeshBasicMaterial({
      map: sharedSoftTex, color: '#0d0519', transparent: true, opacity: 0.46, depthWrite: false, toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;

  const colors = {
    normalOuterA: new THREE.Color('#fff0b8'),
    normalOuterB: new THREE.Color('#ff7a2e'),
    boostOuterA: new THREE.Color('#e8fdff'),
    boostOuterB: new THREE.Color('#3bb8ff'),
    normalInnerA: new THREE.Color('#ffffff'),
    normalInnerB: new THREE.Color('#ffd27a'),
    boostInnerA: new THREE.Color('#ffffff'),
    boostInnerB: new THREE.Color('#8cecff'),
    normalGlow: new THREE.Color(spec.glow),
    boostGlow: new THREE.Color('#55d8ff'),
    normalDisc: new THREE.Color('#ffb347'),
    boostDisc: new THREE.Color('#bff8ff'),
  };
  const tmpColor = new THREE.Color();

  function updateEngine({ power = 0.5, boostMix = 0, time = 0, idle = false }) {
    const flicker = 0.08 * Math.sin(time * 37 + (spec.isPlayer ? 0 : 1.7)) + 0.05 * Math.sin(time * 61 + 0.6);
    const outerLen = 0.34 + power * 1.18 + flicker + (idle ? 0.08 : 0);
    const innerLen = 0.32 + power * 1.1 + flicker * 0.7;
    for (const f of flameOuters) f.scale.set(1 + 0.08 * power, outerLen, 1 + 0.08 * power);
    for (const f of flameInners) f.scale.set(1, innerLen, 1);
    for (const mat of flameMats) mat.uniforms.uTime.value = time;
    const outMats = [flameMats[0], flameMats[2]];
    const inMats = [flameMats[1], flameMats[3]];
    for (const m of outMats) {
      m.uniforms.uColorA.value.copy(colors.normalOuterA).lerp(colors.boostOuterA, boostMix);
      m.uniforms.uColorB.value.copy(colors.normalOuterB).lerp(colors.boostOuterB, boostMix);
      m.uniforms.uPower.value = 0.55 + 0.45 * power;
    }
    for (const m of inMats) {
      m.uniforms.uColorA.value.copy(colors.normalInnerA).lerp(colors.boostInnerA, boostMix);
      m.uniforms.uColorB.value.copy(colors.normalInnerB).lerp(colors.boostInnerB, boostMix);
      m.uniforms.uPower.value = 0.62 + 0.38 * power;
    }
    tmpColor.copy(colors.normalGlow).lerp(colors.boostGlow, boostMix);
    glowMat.color.copy(tmpColor);
    glowMat.opacity = 0.34 + 0.34 * power + 0.1 * boostMix;
    const gs = 3.2 + 2.6 * power + 1.6 * boostMix + 0.3 * Math.sin(time * 29 + 1.2);
    glow.scale.set(gs, gs, 1);

    tmpColor.copy(colors.normalDisc).lerp(colors.boostDisc, boostMix);
    engineDiscMat.color.copy(tmpColor);

    // Blink the nav lights.
    const blink = 0.62 + 0.38 * Math.sin(time * 5.5 + (spec.isPlayer ? 0 : 2.0));
    navLeft.scale.setScalar(0.85 + blink * 0.35);
    navRight.scale.setScalar(1.2 - blink * 0.35);
  }

  return {
    spec, group, visual, shadow, updateEngine,
    setVisible(v) {
      group.visible = v;
      shadow.visible = v;
    },
  };
}
