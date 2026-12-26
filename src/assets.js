// Optional GLB asset registry. Add exported .glb files and matching textures under /assets.
// Procedural models remain the offline fallback.
export const ASSET_REGISTRY = {
  truck: 'assets/truck.glb',
  scout: 'assets/scout.glb',
  tree: 'assets/pine.glb',
  rock: 'assets/rock.glb',
  lods: {
    truck: ['assets/truck.glb', 'assets/truck_lod1.glb', 'assets/truck_lod2.glb'],
    forest: ['assets/pine.glb', 'assets/pine_lod1.glb']
  }
};

export async function loadOptionalGLB(loader, url) {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    if (!response.ok) return null;
    const result = await loader.loadAsync(url);
    result.scene.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    return result.scene;
  } catch {
    return null;
  }
}
