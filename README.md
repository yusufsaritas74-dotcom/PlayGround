# RIDGELINE — Wild Recovery

A browser-based off-road recovery game built with Three.js. Drive a Nissan Patrol recovery rig along a forest trail at golden hour, find the stranded scout stuck in a muddy forest bog, and winch them out.

![RIDGELINE — Wild Recovery](game.png)

## Run it

```bash
npm start          # serves the static site at http://0.0.0.0:3000
PORT=8080 npm start
```

No build step is needed. The project is dependency-free static HTML/CSS/JS. Three.js is loaded from a CDN through the import map in `index.html`, and all art assets are served locally from `assets/`.

## How to play

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Drive and steer |
| `Space` / **DIFF LOCK** | Lock the differential for extra traction in deep mud |
| `E` / **DEPLOY WINCH** | Attach the winch within 32 m of the scout |
| `R` | Reset the run (vehicle, scout, churned mud, ruts and camera) |
| `P` / `Esc` | Pause, or close the credits panel |
| `M` | Mute/unmute field audio |
| Drag the scene | Orbit the chase camera |

On phones and tablets, the on-screen directional pad, diff-lock and winch buttons sit in their own edge-mounted control bar below the scene.

### Objective

1. Follow the trail and minimap marker through the 230 × 260 m basin to the stranded scout at the far end of the forest trail (the winch reaches up to 32 m).
2. In deep bog mud, lock the differential to stop open-diff wheelspin, or rock the rig in reverse. Watch the grip, sink depth and slip readouts in the telemetry panel; sustained digging trips the **BOGGED DOWN** alert.
3. Engage the winch within range. The line pulls the scout toward the rig and completes the recovery contract once the scout is clear of the bog.

## What's in the game

- **Mud & forest terrain model** — per-wheel surface sampling with churn memory, sinkage into soft bog mud, slip, open vs. locked differential traction, reduced lateral grip, and a mud coating on bodywork.
- **Deformable forest floor** — a churned-mud field plus painted ruts and tyre tracks drive a tangent-space normal map and a roughness map over Poly Haven forest-ground PBR textures; the gravel trail is a separate textured ribbon with pre-worn twin ruts.
- **Expanded lived-in forest world**
  - 230 × 260 m rolling basin with a 204 × 232 m drivable area, a long winding trail, a murky bog pond and layered forested ridges on the horizon.
  - Up to 520 instanced Sketchfab low-poly pines (single draw call, vertex-coloured, merged trunk + crown) plus Poly Haven ferns, shrubs, moss, rock sets, stumps and fallen trunks.
  - Up to 600 instanced Sketchfab grass clumps scattered in sunlit meadow patches.
  - Three ranger cabin sites built from the optimized Sketchfab log cabin model on stone plinths, each dressed with a campfire, flickering warm lights, rising smoke, log bench and stacked firewood.
  - Forest crew living in the world: a stranded driver waving beside the scout, campers and a ranger at the cabins, and hikers walking trail loops, plus drifting fireflies around the bog and fires.
  - Radial minimap showing the trail, bog, cabin sites and off-map objective marker.
- **Forest render pipeline**
  1. **Procedural forest-floor fallback** — tileable fBm leaf litter, moss and soil textures when Poly Haven ground maps are unavailable.
  2. **Rut normal map** — live height field pressed by the tyres and converted each upload into a tangent-space normal map.
  3. **Roughness maps** — damp ruts and bog mud turn glossy while dry loam stays matte; a pond mask separates open water from algae mats.
  4. **Ambient occlusion** — canopy occlusion baked into terrain vertex colours plus soft contact-shadow blobs under every pine.
  5. **Golden-hour HDRI lighting** — the Kloofendal HDRI is graded in linear radiance toward a warm forest evening, paired with a low warm sun and sky/ground hemisphere fill.
  6. **Soft shadows** — PCFSoft sun shadows throw long pine and cabin shadows across the trail.
  7. **Planar bog reflection** — the pond renders a mirrored camera pass distorted by travelling ripples and broken up by drifting algae mats.
  8. **Instanced vegetation shading** — merged pine template with per-instance colour variation and alpha-tested grass; both fall back to procedural pines if the GLB fails to load.
  9. **Mud spray & dust** — instanced mud clods and soft billboard dust puffs roost from the tyres under speed and wheelspin.
  10. **Volumetric headlights** — additive light-shaft cones with drifting dust-mote noise, lamp halos and real SpotLights ahead of both vehicles.
  11. **Cinematic color grading** — an HDR render target feeds a final fullscreen pass with teal/amber split toning, gentle S-curve, saturation lift, vignette, film grain and ACES output.
- **Effects and feel** — pond ripples, winch cable, flickering lights, drifting smoke, fireflies, procedural engine/squelch audio, chase camera and radial minimap.
- **Real assets** — 18 Poly Haven CC0 PBR texture maps (6 sets), 9 Poly Haven CC0 nature models, the Kloofendal HDRI sky, 2 Sketchfab CC BY vehicles, and 3 Sketchfab CC BY scenery models (pine, grass, log cabin). Every asset loader is failure-tolerant and falls back to procedural geometry/materials.
- **Responsive HUD** — layouts verified from 280 px phones through 1920 px desktops, including short landscape phone viewports.

## Quality modes

| Mode | When it is used | Render path |
| --- | --- | --- |
| **Lite** (`?quality=low` or `?lite`) | Forced by URL, or selected automatically on touch/coarse-pointer devices and software rasterizers (SwiftShader, llvmpipe) | 0.6 render scale on software GPUs, 1024 px soft shadow map, 512 px planar-reflection target without MSAA, lighter scenery scatter (150 pines, 110 grass clumps, 2 cabin sites), and the same visual effects. |
| **High** (`?quality=high`) | Forced by URL; otherwise used on desktop hardware GPUs | Up to 1.6× pixel ratio, 2048 px soft shadow map, 1024 px planar reflection with 4× MSAA, full scenery scatter (520 pines, 600 grass clumps, 3 cabin sites with lights and smoke), and the complete post-processing/render-target pipeline. |

`?quality=high` overrides touch and software-renderer detection, which is useful for inspection but can be slow under CPU-only rendering. The active mode, renderer pixel ratio, collider count and loaded scenery are available through `window.__gameDebug.quality` / `window.__gameDebug.assets`.

## Project layout

```
index.html            HUD markup, import map, credits panel
styles.css            desktop + responsive/touch HUD styles
src/main.js           game loop, physics, world building, NPCs, effects, HUD, audio, camera
src/forest.js         procedural forest-floor / roughness / pond mask / puff & glow textures
src/assets.js         Poly Haven / Sketchfab loaders, scenery normalization, HDR grade, credits registry
assets/               textures, models, scenery GLBs, HDRI, manifest and attribution sidecars
server.mjs            zero-dependency static file server
```

## Asset credits

All Poly Haven assets are CC0. Vehicles and forest scenery are CC BY models from Sketchfab; attribution files are stored alongside each GLB in `assets/models/sketchfab/` and the full list is shown in-game via the **ⓘ** button.

- **Nissan Patrol EXTREME** — recovery rig by CursedCrown (CC BY), Sketchfab.
- **Rancher '80 Lifted** — stranded scout by Daniel Zhabotinsky (CC BY), Sketchfab.
- **Low Poly pine tree** — forest pines by eucalyp555 (CC BY), Sketchfab.
- **Low-Poly Grass** — forest ground cover by Talaei-dev (CC BY), Sketchfab.
- **Low Poly Log Cabin – Cozy Wooden House** — ranger cabins by Gunpark010 (CC BY), Sketchfab.
- **Environment textures, nature models and HDRI** — Poly Haven (CC0).

## Debug API

While the game is running, `window.__gameDebug` exposes `assets`, `quality`, `stats`, `vehicles`, `state`, and `teleport(x, z, yaw)` for automated checks.

## Built with OMGithub

<!-- omgithub:readme:start -->
- 🎮 [Open the project](https://go.ondev.store/yusufsaritas74-dotcom/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/yusufsaritas74-dotcom/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/yusufsaritas74-dotcom/PlayGround).
- 🛠️ [Check build runs](https://github.com/yusufsaritas74-dotcom/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/yusufsaritas74-dotcom/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/yusufsaritas74-dotcom).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->
