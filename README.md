# RIDGELINE — Wild Recovery

A browser-based off-road recovery game built with Three.js. Drive a Nissan Patrol recovery rig down a rain-softened alpine trail, find the stranded scout bogged in the mud, and winch them out.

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
| `Space` / **DIFF LOCK** | Lock the differential for extra mud traction |
| `E` / **DEPLOY WINCH** | Attach the winch within 32 m of the scout |
| `R` | Reset the run (vehicle, scout, churned mud and camera) |
| `P` / `Esc` | Pause, or close the credits panel |
| `M` | Mute/unmute field audio |
| Drag the scene | Orbit the chase camera |

On phones and tablets, the on-screen directional pad, diff-lock and winch buttons replace the keyboard.

### Objective

1. Follow the trail and minimap marker to the stranded scout (the winch reaches up to 32 m).
2. In deep mud, lock the differential to stop open-diff wheelspin, or rock the rig in reverse. Watch the grip, sink depth and slip readouts in the telemetry panel; sustained digging trips the **BOGGED DOWN** alert.
3. Engage the winch within range. The line pulls the scout toward the rig and completes the recovery contract once the scout is clear.

## What's in the game

- **Realistic mud model** — per-wheel surface sampling with rut memory, sinkage, slip, open vs. locked differential traction, reduced lateral grip, and bodywork mud coating.
- **Deformable trail** — a churned-mud field plus a painted mud overlay that records ruts and tyre tracks.
- **Effects and feel** — mud particles, water splashes and ripples, winch cable, procedural engine/squelch audio, chase camera, and radial minimap.
- **Real assets** — 18 Poly Haven CC0 texture sets, 9 Poly Haven nature models, the Kloofendal HDRI sky, and two Sketchfab CC BY vehicles. Every asset loader is failure-tolerant and falls back to procedural geometry/materials.
- **Quality modes** — software rasterizers and touch devices automatically use a lightweight mode (no shadows, reduced render scale). Force it with `?quality=low` or `?lite`, or request full quality with `?quality=high`.
- **Responsive HUD** — layouts verified down to 280 px wide and in short landscape phone viewports.

## Project layout

```
index.html            HUD markup, import map, credits panel
styles.css            desktop + responsive/touch HUD styles
src/main.js           game loop, physics, world building, HUD, audio, camera
src/assets.js         Poly Haven / Sketchfab loaders, credits registry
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
