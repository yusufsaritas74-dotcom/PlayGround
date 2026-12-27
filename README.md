# RIDGELINE — Wild Recovery

A browser-based off-road recovery game built with Three.js. Drive a Nissan Patrol recovery rig down a snowbound alpine trail at golden hour, find the stranded scout stuck in a frozen tarn drift, and winch them out.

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
| `Space` / **DIFF LOCK** | Lock the differential for extra traction in deep snow |
| `E` / **DEPLOY WINCH** | Attach the winch within 32 m of the scout |
| `R` | Reset the run (vehicle, scout, churned snow, ruts and camera) |
| `P` / `Esc` | Pause, or close the credits panel |
| `M` | Mute/unmute field audio |
| Drag the scene | Orbit the chase camera |

On phones and tablets, the on-screen directional pad, diff-lock and winch buttons replace the keyboard.

### Objective

1. Follow the trail and minimap marker to the stranded scout (the winch reaches up to 32 m).
2. In deep powder, lock the differential to stop open-diff wheelspin, or rock the rig in reverse. Watch the grip, sink depth and slip readouts in the telemetry panel; sustained digging trips the **BOGGED DOWN** alert.
3. Engage the winch within range. The line pulls the scout toward the rig and completes the recovery contract once the scout is clear of the frozen tarn.

## What's in the game

- **Realistic snow model** — per-wheel surface sampling with churn memory, sinkage, slip, open vs. locked differential traction, reduced lateral grip, and a snow-dust coating on bodywork.
- **Deformable snow track** — a churned-snow field plus a painted overlay that records ruts and tyre tracks, driving both a tangent-space normal map and a roughness map.
- **Eleven-part winter renderer**
  1. **Procedural snow albedo** — tileable fBm drifts, sastrugi ridges, blue hollows and crystal glints.
  2. **Rut normal map** — live height field pressed by the tyres and converted each upload into a tangent-space normal map.
  3. **Roughness maps** — wind-glazed ice lanes and clear black tarn ice gleam while packed ruts and tyre rubber stay matte.
  4. **Ambient occlusion** — canopy occlusion baked into terrain vertex colours plus soft contact-shadow blobs under every pine.
  5. **Evening HDRI lighting** — the Kloofendal HDRI is graded in linear radiance to a golden-hour sky and paired with a low warm sun and cool dusk fill.
  6. **Soft shadows** — PCFSoft sun shadows throw long pine shadows across the trail.
  7. **Planar reflection** — the frozen tarn renders a mirrored camera pass, blended through the ice roughness mask with frost drifts and fresnel.
  8. **Subsurface scattering** — wrapped diffuse and backlit transmission make drift crests and snowy boughs glow when the sun is behind them.
  9. **Snow spray** — instanced ice clumps and soft billboard powder puffs roost from the tyres under speed and wheelspin.
  10. **Volumetric headlights** — additive light-shaft cones with drifting dust noise, lamp halos and real SpotLights pooling warm light ahead of both vehicles.
  11. **Cinematic color grading** — an HDR render target feeds a final fullscreen pass with teal/amber split toning, gentle S-curve, saturation lift, vignette, film grain and ACES output.
- **Effects and feel** — ice ripples, winch cable, procedural engine/squelch audio, chase camera, and radial minimap.
- **Real assets** — 6 Poly Haven CC0 PBR texture sets (18 maps), 9 Poly Haven nature models, the Kloofendal HDRI sky, and two Sketchfab CC BY vehicles. Every asset loader is failure-tolerant and falls back to procedural geometry/materials.
- **Quality modes** — lite mode keeps all 11 effects while reducing GPU cost; force it with `?quality=low` (or `?lite`), or request the full pipeline with `?quality=high`.
- **Responsive HUD** — layouts verified from 280 px phones through 1920 px desktops, including short landscape phone viewports.

## Quality modes

| Mode | When it is used | Render path |
| --- | --- | --- |
| **Lite** (`?quality=low` or `?lite`) | Forced by URL, or selected automatically on touch/coarse-pointer devices and software rasterizers (SwiftShader, llvmpipe) | 0.6 render scale on software GPUs, 1024 px soft shadow map, 512 px planar-reflection target without MSAA, lighter scenery scatter, and the same 11 visual effects. |
| **High** (`?quality=high`) | Forced by URL; otherwise used on desktop hardware GPUs | Up to 1.6× pixel ratio, 2048 px soft shadow map, 1024 px planar reflection with 4× MSAA, full scenery scatter, and the complete post-processing/render-target pipeline. |

`?quality=high` overrides touch and software-renderer detection, which is useful for inspection but can be slow under CPU-only rendering. The active mode, renderer pixel ratio and shadow state are available through `window.__gameDebug.quality`.

## Project layout

```
index.html            HUD markup, import map, credits panel
styles.css            desktop + responsive/touch HUD styles
src/main.js           game loop, physics, world building, effects, HUD, audio, camera
src/winter.js         procedural snow albedo / roughness / ice mask / AO & puff textures
src/assets.js         Poly Haven / Sketchfab loaders, evening HDRI grade, credits registry
assets/               textures, models, HDRI, manifest and attribution sidecars
server.mjs            zero-dependency static file server
```

## Asset credits

All Poly Haven assets are CC0. The vehicles are CC BY models from Sketchfab; attribution files are stored alongside each GLB in `assets/models/sketchfab/` and the full list is shown in-game via the **ⓘ** button.

- **Nissan Patrol EXTREME** — recovery rig by CursedCrown (CC BY), Sketchfab.
- **Rancher '80 Lifted** — stranded scout by Daniel Zhabotinsky (CC BY), Sketchfab.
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
