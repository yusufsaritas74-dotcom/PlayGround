import * as THREE from 'three';
import { TAU, clamp, damp } from './config.js';
import { UP } from './track.js';
import { createSoftCircleTexture, createRadialGlowTexture } from './textures.js';

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uDensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float stripes = 0.5 + 0.5 * sin(vUv.y * uDensity - uTime * 5.2 + sin(vUv.x * 31.4 + uTime * 1.4) * 1.3);
    stripes = smoothstep(0.25, 0.95, stripes);
    float sweep = smoothstep(0.72, 1.0, sin(vUv.y * 10.0 - uTime * 2.6 + vUv.x * 12.566) * 0.5 + 0.5);
    float topFade = smoothstep(1.0, 0.86, vUv.y);
    float bottomFade = smoothstep(0.0, 0.10, vUv.y);
    float lengthFade = mix(0.38, 1.0, smoothstep(0.0, 0.9, vUv.y));
    vec3 col = mix(uColorB, uColorA, clamp(stripes * 0.72 + sweep * 0.38 + 0.1, 0.0, 1.0));
    float alpha = (0.10 + 0.26 * stripes + 0.22 * sweep) * lengthFade * topFade * bottomFade * uOpacity;
    gl_FragColor = vec4(col * (0.85 + 0.6 * stripes + 0.4 * sweep), alpha);
    #include <colorspace_fragment>
  }
`;

export class UFO {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = 'ufo';
    this.craft = new THREE.Group();
    this.craft.scale.setScalar(1.18);
    this.root.add(this.craft);
    scene.add(this.root);

    this.targetPos = new THREE.Vector3(0, 60, -30);
    this.currentPos = new THREE.Vector3(0, 60, -30);
    this.emitter = new THREE.Vector3();
    this.beamDir = new THREE.Vector3(0, -1, 0);
    this.beamTarget = new THREE.Vector3();
    this.intensity = 0;
    this.smoothIntensity = 0;
    this.time = 0;

    const hullLow = new THREE.MeshStandardMaterial({ color: '#5948c4', metalness: 0.6, roughness: 0.3, flatShading: true });
    const hullMid = new THREE.MeshStandardMaterial({ color: '#2a1d63', metalness: 0.62, roughness: 0.28, flatShading: true });
    const hullTop = new THREE.MeshStandardMaterial({ color: '#7c63e6', metalness: 0.5, roughness: 0.3, flatShading: true });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#171037', metalness: 0.7, roughness: 0.35, flatShading: true });
    const glass = new THREE.MeshStandardMaterial({
      color: '#7ff6ff', transparent: true, opacity: 0.42, roughness: 0.05, metalness: 0.15,
      emissive: '#168fa8', emissiveIntensity: 0.9, depthWrite: false,
    });
    this.rimMat = new THREE.MeshBasicMaterial({ color: '#65f4ff', toneMapped: false });
    this.goldMat = new THREE.MeshBasicMaterial({ color: '#ffd45c', toneMapped: false });
    this.pinkMat = new THREE.MeshBasicMaterial({ color: '#ff6bd6', toneMapped: false });

    // Lower hull (inverted shallow cone).
    const low = new THREE.Mesh(new THREE.ConeGeometry(4.45, 1.9, 20, 1, true), hullLow);
    low.rotation.x = Math.PI;
    low.position.y = -0.95;
    this.craft.add(low);

    // Main saucer disc.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(5.55, 5.85, 1.05, 24, 1), hullMid);
    disc.position.y = 0.12;
    this.craft.add(disc);

    // Upper hull.
    const topHull = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 5.25, 1.25, 24, 1), hullTop);
    topHull.position.y = 1.23;
    this.craft.add(topHull);

    // Bright neon rim around the widest point.
    const rim = new THREE.Mesh(new THREE.TorusGeometry(5.84, 0.2, 8, 40), this.rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.12;
    this.craft.add(rim);

    const rimLow = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.12, 6, 32), this.goldMat);
    rimLow.rotation.x = Math.PI / 2;
    rimLow.position.y = -0.86;
    this.craft.add(rimLow);

    // Rotating ring of colored porthole lights.
    this.lightRing = new THREE.Group();
    this.lightRing.position.y = 0.12;
    const bulbGeo = new THREE.SphereGeometry(0.26, 10, 8);
    const bulbsData = [
      [-0.12, 0.62], [0.02, 0.7], [0.16, 0.62], [0.28, 0.5], [0.36, 0.34],
      [0.4, 0.16], [0.4, -0.16], [0.36, -0.34], [0.28, -0.5], [0.16, -0.62], [0.02, -0.7], [-0.12, -0.62],
    ];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const bulb = new THREE.Mesh(bulbGeo, i % 3 === 0 ? this.goldMat : i % 3 === 1 ? this.rimMat : this.pinkMat);
      bulb.position.set(Math.cos(a) * 5.94, bulbsData[i][0] * 0.9, Math.sin(a) * 5.94);
      bulb.scale.setScalar(bulbsData[i][1] * 1.35);
      this.lightRing.add(bulb);
    }
    this.craft.add(this.lightRing);

    // Glass dome with a little pilot silhouette inside.
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(2.35, 18, 12, 0, TAU, 0, Math.PI * 0.5),
      glass,
    );
    dome.position.y = 1.8;
    dome.scale.y = 0.9;
    dome.renderOrder = 3;
    this.craft.add(dome);

    const alienHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#9dffbf', toneMapped: false }),
    );
    alienHead.scale.set(0.9, 1.15, 0.82);
    alienHead.position.set(0, 2.45, -0.1);
    this.craft.add(alienHead);
    const alienEyeMat = new THREE.MeshBasicMaterial({ color: '#160c2e', toneMapped: false });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), alienEyeMat);
      eye.scale.set(0.75, 1.5, 0.6);
      eye.position.set(sx * 0.24, 2.5, -0.58);
      this.craft.add(eye);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 0.3, 14), darkMetal);
    collar.position.y = 1.92;
    this.craft.add(collar);

    // Underside emitter.
    const emitterBase = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.7, 0.55, 16), darkMetal);
    emitterBase.position.y = -1.78;
    this.craft.add(emitterBase);
    const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.16, 8, 28), this.rimMat);
    emitterRing.rotation.x = Math.PI / 2;
    emitterRing.position.y = -2.05;
    this.craft.add(emitterRing);
    this.emitterOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 14, 10),
      new THREE.MeshBasicMaterial({ color: '#c8fbff', toneMapped: false }),
    );
    this.emitterOrb.position.y = -2.12;
    this.craft.add(this.emitterOrb);

    // Soft aura sprites.
    const soft = createSoftCircleTexture();
    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: soft, color: '#6fdcff', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    aura.scale.set(24, 24, 1);
    aura.position.set(0, 0.2, 0);
    this.craft.add(aura);
    this.aura = aura;

    const emitterGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTexture(), color: '#9ff8ff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    emitterGlow.scale.set(7, 7, 1);
    emitterGlow.position.set(0, -2.2, 0);
    this.craft.add(emitterGlow);
    this.emitterGlow = emitterGlow;

    // Tractor beam: two nested, open cones sharing a shader.
    this.beamGroup = new THREE.Group();
    this.beamGroup.matrixAutoUpdate = true;
    this.beamGroup.visible = false;
    scene.add(this.beamGroup);

    const makeBeamMat = (density) => new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uDensity: { value: density },
        uColorA: { value: new THREE.Color('#a4f8ff') },
        uColorB: { value: new THREE.Color('#b78bff') },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.beamOuterMat = makeBeamMat(52);
    this.beamInnerMat = makeBeamMat(86);
    this.beamOuterMat.uniforms.uColorB.value.set('#7c6cff');
    this.beamInnerMat.uniforms.uColorB.value.set('#66e6ff');

    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 4.9, 1, 28, 1, true), this.beamOuterMat);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 2.7, 1, 24, 1, true), this.beamInnerMat);
    outer.renderOrder = 5;
    inner.renderOrder = 6;
    outer.frustumCulled = false;
    inner.frustumCulled = false;
    this.beamGroup.add(outer, inner);

    // Energy ring circling the beam's focal point.
    this.focusRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.3, 0.18, 8, 40),
      new THREE.MeshBasicMaterial({
        color: '#8df8ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    this.focusRing.visible = false;
    scene.add(this.focusRing);
    this.focusHalo = new THREE.Mesh(
      new THREE.RingGeometry(4.45, 5.7, 48),
      new THREE.MeshBasicMaterial({
        color: '#9ff8ff', transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    this.focusHalo.visible = false;
    scene.add(this.focusHalo);

    this.root.position.copy(this.currentPos);
  }

  setTarget(position, target, intensity) {
    this.targetPos.copy(position);
    this.beamTarget.copy(target);
    this.intensity = clamp(intensity, 0, 1);
  }

  update(dt, time) {
    this.time = time;
    // Glide toward the target point with a soft, heavy hover.
    this.currentPos.x = damp(this.currentPos.x, this.targetPos.x, 2.6, dt);
    this.currentPos.y = damp(this.currentPos.y, this.targetPos.y, 2.6, dt);
    this.currentPos.z = damp(this.currentPos.z, this.targetPos.z, 2.6, dt);
    this.smoothIntensity = damp(this.smoothIntensity, this.intensity, 5.0, dt);

    const bob = Math.sin(time * 1.35) * 0.65;
    this.root.position.copy(this.currentPos);
    this.craft.position.y = bob;
    this.craft.rotation.y = Math.sin(time * 0.32) * 0.14;
    this.craft.rotation.z = Math.sin(time * 0.78) * 0.045;
    this.craft.rotation.x = Math.cos(time * 0.63) * 0.035;
    this.lightRing.rotation.y += dt * 0.55;
    this.emitterOrb.scale.setScalar(1 + 0.12 * Math.sin(time * 6.5) + 0.25 * this.smoothIntensity);
    this.emitterGlow.scale.setScalar(7 + 3.5 * Math.sin(time * 5.2) + 5 * this.smoothIntensity);
    this.aura.material.opacity = 0.2 + 0.06 * Math.sin(time * 2.1) + 0.12 * this.smoothIntensity;

    // Emitter position in world space (craft scale is 1.18).
    this.emitter.set(
      this.currentPos.x + Math.sin(this.craft.rotation.y) * 0.5,
      this.currentPos.y + bob - 2.12 * 1.18,
      this.currentPos.z,
    );

    // Aim and scale the beam toward the current focus point.
    const target = this.beamTarget;
    this.beamDir.subVectors(this.emitter, target);
    const dist = Math.max(0.01, this.beamDir.length());
    this.beamDir.multiplyScalar(1 / dist);
    const mid = this.beamFocus || (this.beamFocus = new THREE.Vector3());
    mid.addVectors(this.emitter, target).multiplyScalar(0.5);

    const visible = this.smoothIntensity > 0.015;
    this.beamGroup.visible = visible;
    this.focusRing.visible = visible;
    this.focusHalo.visible = visible;
    if (visible) {
      this.beamGroup.position.copy(mid);
      this.beamGroup.quaternion.setFromUnitVectors(UP, this.beamDir);
      this.beamGroup.scale.set(1, dist, 1);
      this.beamOuterMat.uniforms.uTime.value = time;
      this.beamInnerMat.uniforms.uTime.value = time;
      const opacity = 0.16 + 0.95 * this.smoothIntensity;
      this.beamOuterMat.uniforms.uOpacity.value = opacity * 0.82;
      this.beamInnerMat.uniforms.uOpacity.value = opacity;

      // Pulse and slightly narrow the cone while idle.
      const width = 0.72 + 0.28 * this.smoothIntensity;
      this.beamGroup.scale.x = width;
      this.beamGroup.scale.z = width;

      const ringPos = this.focusRing.position;
      ringPos.copy(target).addScaledVector(this.beamDir, 0.9);
      this.focusHalo.position.copy(ringPos).addScaledVector(this.beamDir, 0.02);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.beamDir);
      this.focusRing.quaternion.copy(q);
      this.focusHalo.quaternion.copy(q);
      const pulse = 1 + 0.055 * Math.sin(time * 7.0);
      this.focusRing.scale.setScalar(pulse);
      this.focusHalo.scale.setScalar(0.94 + 0.07 * Math.sin(time * 4.0 + 1.2));
      const ringAlpha = 0.22 + 0.72 * this.smoothIntensity;
      this.focusRing.material.opacity = ringAlpha;
      this.focusHalo.material.opacity = ringAlpha * 0.32;
      this.focusRing.material.color.set(this.smoothIntensity > 0.4 ? '#8df8ff' : '#ffd45c');
      this.focusHalo.material.color.copy(this.focusRing.material.color);
      this.focusRing.rotation.z = 0;
    }
  }
}
