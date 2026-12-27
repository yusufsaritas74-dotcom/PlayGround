// Asset library for RIDGELINE.
// Real CC0 assets from Poly Haven (https://polyhaven.com) are stored under /assets.
// Every loader is failure-tolerant: the game still boots with procedural fallbacks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

export const TEXTURES = {
  terrainDiff: 'assets/textures/terrain/terrain_diff.jpg',
  terrainNormal: 'assets/textures/terrain/terrain_nor_gl.jpg',
  terrainRough: 'assets/textures/terrain/terrain_rough.jpg',
  groundDiff: 'assets/textures/ground/ground_forest_diff.jpg',
  groundNormal: 'assets/textures/ground/ground_forest_nor_gl.jpg',
  groundRough: 'assets/textures/ground/ground_forest_rough.jpg',
  mudDiff: 'assets/textures/mud/mud_wet_diff.jpg',
  mudNormal: 'assets/textures/mud/mud_wet_nor_gl.jpg',
  mudRough: 'assets/textures/mud/mud_wet_rough.jpg',
  trailDiff: 'assets/textures/trail/trail_gravel_diff.jpg',
  trailNormal: 'assets/textures/trail/trail_gravel_nor_gl.jpg',
  trailRough: 'assets/textures/trail/trail_gravel_rough.jpg',
  rockDiff: 'assets/textures/rock/rock_moss_diff.jpg',
  rockNormal: 'assets/textures/rock/rock_moss_nor_gl.jpg',
  rockRough: 'assets/textures/rock/rock_moss_rough.jpg',
  barkDiff: 'assets/textures/bark/bark_pine_diff.jpg',
  barkNormal: 'assets/textures/bark/bark_pine_nor_gl.jpg',
  barkRough: 'assets/textures/bark/bark_pine_rough.jpg'
};

export const MODEL_PATHS = {
  boulder: 'assets/models/boulder_01/boulder_01_1k.gltf',
  rockSet: 'assets/models/rock_moss_set_01/rock_moss_set_01_1k.gltf',
  rock: 'assets/models/rock_09/rock_09_1k.gltf',
  grass: 'assets/models/grass_medium_01/grass_medium_01_1k.gltf',
  fern: 'assets/models/fern_02/fern_02_1k.gltf',
  shrub: 'assets/models/shrub_02/shrub_02_1k.gltf',
  stump: 'assets/models/tree_stump_01/tree_stump_01_1k.gltf',
  trunk: 'assets/models/dead_tree_trunk_02/dead_tree_trunk_02_1k.gltf',
  moss: 'assets/models/moss_01/moss_01_1k.gltf'
};

export const HDRI_PATH = 'assets/hdri/kloofendal_puresky_1k.hdr';

/**
 * 5 — Grade the CC0 daylight HDRI into a golden-hour evening sky in linear
 * radiance space: cool violet-blue zenith, peach/amber horizon band, a warm
 * sunset glow lobe and a deep dusk ground bounce. Cloud luminance detail is
 * preserved (multiplicative grade), only the lighting character changes.
 */
function gradeHdriToEvening(hdr) {
  const w = hdr.image.width;
  const h = hdr.image.height;
  const d = hdr.image.data;
  const sstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const sunU = 0.68;
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1); // 0 = zenith, 0.5 = horizon, 1 = nadir
    let mr, mg, mb;
    if (t < 0.5) {
      const k = Math.pow(t / 0.5, 1.9);
      mr = 0.22 + (1.38 - 0.22) * k;
      mg = 0.3 + (0.8 - 0.3) * k;
      mb = 0.64 + (0.52 - 0.64) * k;
    } else {
      const g = (t - 0.5) / 0.5;
      mr = 0.58 - 0.42 * g;
      mg = 0.48 - 0.3 * g;
      mb = 0.52 - 0.24 * g;
    }
    const horizonBand = Math.exp(-Math.pow((t - 0.49) / 0.075, 2));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let du = Math.abs(x / w - sunU);
      if (du > 0.5) du = 1 - du;
      const lobe = Math.exp(-Math.pow(du / 0.15, 2)) * horizonBand;
      const r = d[i] * mr + lobe * 1.55;
      const g = d[i + 1] * mg + lobe * 0.72;
      const b = d[i + 2] * mb + lobe * 0.3;
      // Soft highlight shoulder so the low sun/cloud edges stay silky.
      d[i] = r / (1 + r * 0.14);
      d[i + 1] = g / (1 + g * 0.14);
      d[i + 2] = b / (1 + b * 0.14);
      d[i + 3] = 1;
    }
  }
  hdr.needsUpdate = true;
}

// Hero recovery rig + stranded scout. Both are CC Attribution models from Sketchfab;
// attribution sidecars live next to the GLBs and are surfaced in the in-game credits.
export const SKETCHFAB_MODELS = {
  truck: 'assets/models/sketchfab/patrol_extreme.glb',
  scout: 'assets/models/sketchfab/rancher_80.glb'
};

const SRGB_KEYS = new Set(['terrainDiff', 'groundDiff', 'mudDiff', 'trailDiff', 'rockDiff', 'barkDiff']);
const NORMAL_KEYS = new Set(['mudNormal']);

export const ASSET_CREDITS = [
  { name: 'Nissan Patrol EXTREME — recovery rig', author: 'CursedCrown', license: 'CC BY', source: 'https://sketchfab.com/models/708ab81564854000af146e79282375be', provider: 'Sketchfab' },
  { name: "Rancher '80 Lifted — stranded scout", author: 'Daniel Zhabotinsky', license: 'CC BY', source: 'https://sketchfab.com/models/fbf1767c4c3a450caa59c6431af79263', provider: 'Sketchfab' },
  { name: 'Kloofendal 48d Partly Cloudy (Pure Sky) HDRI', author: 'Greg Zaal', license: 'CC0', source: 'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky' },
  { name: 'Aerial Grass Rock', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/aerial_grass_rock' },
  { name: 'Forest Ground 04', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/forest_ground_04' },
  { name: 'Brown Mud 02', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/brown_mud_02' },
  { name: 'Rocky Trail', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/rocky_trail' },
  { name: 'Mossy Rock', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/mossy_rock' },
  { name: 'Boulder 01', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/boulder_01' },
  { name: 'Rock Moss Set 01', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/rock_moss_set_01' },
  { name: 'Rock 09', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/rock_09' },
  { name: 'Grass Medium 01', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/grass_medium_01' },
  { name: 'Fern 02', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/fern_02' },
  { name: 'Shrub 02', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/shrub_02' },
  { name: 'Tree Stump 01', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/tree_stump_01' },
  { name: 'Dead Tree Trunk 02', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/dead_tree_trunk_02' },
  { name: 'Moss 01', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/moss_01' },
  { name: 'Pine Bark', author: 'Poly Haven', license: 'CC0', source: 'https://polyhaven.com/a/pine_bark' }
];

/** Clone a texture and return a tiled copy (shares the GPU image). */
export function tiled(tex, rx = 1, ry = 1, rotation = 0) {
  if (!tex) return null;
  const copy = tex.clone();
  copy.wrapS = copy.wrapT = THREE.RepeatWrapping;
  copy.repeat.set(rx, ry);
  copy.rotation = rotation;
  copy.needsUpdate = true;
  return copy;
}

/**
 * Turn a loaded glTF scene into a list of instancing templates.
 * Each variant is normalized so that its largest dimension is 1, its base sits at y=0
 * and its footprint is centered on the origin.
 */
function extractVariants(root) {
  root.updateMatrixWorld(true);
  const variants = [];
  const materialCache = new Map();

  root.traverse((object) => {
    if (!object.isMesh || !object.geometry) return;
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(object.matrixWorld);

    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox.clone();
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
    const normalize = new THREE.Matrix4()
      .makeScale(1 / maxDim, 1 / maxDim, 1 / maxDim)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
    geometry.applyMatrix4(normalize);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    let material = object.material;
    if (Array.isArray(material)) material = material[0];
    if (material) {
      const key = material.uuid;
      if (!materialCache.has(key)) {
        material = material.clone();
        // Poly Haven foliage models are modelled geometry with JPG diffuse maps.
        // Force them opaque and double sided so alpha sorting can never drop blades.
        material.transparent = false;
        material.depthWrite = true;
        material.alphaTest = 0.35;
        material.side = THREE.DoubleSide;
        material.envMapIntensity = 0.75;
        material.needsUpdate = true;
        materialCache.set(key, material);
      } else {
        material = materialCache.get(key);
      }
    }
    variants.push({ geometry, material, name: object.name || 'mesh' });
  });

  return variants;
}

async function loadTextureSet(loader, renderer, onOne, lowPower = false) {
  const entries = Object.entries(TEXTURES);
  const anisotropy = Math.min(lowPower ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  const out = {};
  await Promise.all(entries.map(async ([key, url]) => {
    try {
      const tex = await loader.loadAsync(url);
      tex.colorSpace = SRGB_KEYS.has(key) ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = anisotropy;
      if (key === 'mudNormal') tex.repeat.set(1, 1);
      out[key] = tex;
    } catch (error) {
      console.warn(`[assets] texture unavailable: ${url}`);
      out[key] = null;
    }
    onOne?.();
  }));
  return out;
}

async function loadModels(loader, onOne) {
  const out = {};
  const entries = Object.entries(MODEL_PATHS);
  await Promise.all(entries.map(async ([key, url]) => {
    try {
      const gltf = await loader.loadAsync(url);
      const variants = extractVariants(gltf.scene);
      out[key] = variants.length ? variants : null;
    } catch (error) {
      console.warn(`[assets] model unavailable: ${url}`, error?.message || error);
      out[key] = null;
    }
    onOne?.();
  }));
  return out;
}

async function loadSketchfabVehicles(loader, onOne) {
  const out = {};
  await Promise.all(
    Object.entries(SKETCHFAB_MODELS).map(async ([key, url]) => {
      try {
        const gltf = await loader.loadAsync(url);
        out[key] = gltf.scene || null;
      } catch (error) {
        console.warn(`[assets] Sketchfab vehicle unavailable: ${url}`, error?.message || error);
        out[key] = null;
      }
      onOne?.();
    })
  );
  return out;
}

/**
 * Load all textures, models, vehicles and the HDRI environment.
 * Resolves with whatever succeeded; missing items are simply null.
 */
export async function loadGameAssets({ renderer, onProgress, lowPower = false }) {
  const total =
    Object.keys(TEXTURES).length + Object.keys(MODEL_PATHS).length + Object.keys(SKETCHFAB_MODELS).length + 1;
  let loaded = 0;
  const report = (label) => {
    loaded++;
    onProgress?.(Math.min(1, loaded / total), label);
  };

  const textureLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();
  const rgbeLoader = new RGBELoader();

  const hdriPromise = (async () => {
    try {
      const hdr = await rgbeLoader.setDataType(THREE.FloatType).loadAsync(HDRI_PATH);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      gradeHdriToEvening(hdr);
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envMap = pmrem.fromEquirectangular(hdr).texture;
      pmrem.dispose();
      report('SKY');
      return { hdr, envMap };
    } catch (error) {
      console.warn('[assets] HDRI unavailable:', error?.message || error);
      report('SKY');
      return null;
    }
  })();

  const manifestPromise = fetch('assets/manifest.json')
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));

  const [textures, models, vehicles, sky, manifest] = await Promise.all([
    loadTextureSet(textureLoader, renderer, () => report('TEXTURES'), lowPower),
    loadModels(gltfLoader, () => report('MODELS')),
    loadSketchfabVehicles(gltfLoader, () => report('VEHICLES')),
    hdriPromise,
    manifestPromise
  ]);

  return { textures, models, vehicles, sky, manifest };
}

/** Optional custom GLB models. Drop a file into /assets/models and list it in assets/manifest.json. */
export const ASSET_REGISTRY = {
  truck: 'assets/models/truck.glb',
  scout: 'assets/models/scout.glb'
};

/** Fetch-and-parse an optional GLB. Returns null without noisy errors when the file is absent. */
export async function loadOptionalGLB(loader, url) {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    return await new Promise((resolve) => {
      try {
        loader.parse(buffer, url.slice(0, url.lastIndexOf('/') + 1), (gltf) => resolve(gltf.scene), () => resolve(null));
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

/** Create an InstancedMesh for one model variant. Returns null for missing assets. */
export function instanceVariant(variant, count) {
  if (!variant || !count) return null;
  const mesh = new THREE.InstancedMesh(variant.geometry, variant.material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}
