# Black Hole & Planets

A planetary system falls into a black hole, and is taken apart by it — in the browser, in real time, with no build step.

**▶ Live demo: [arecibo-sys.github.io/blackhole-and-planets](https://arecibo-sys.github.io/blackhole-and-planets/)** — drag to orbit, pinch or scroll to zoom, tap for ambient sound.

![](https://img.shields.io/badge/three.js-r160-black) ![](https://img.shields.io/badge/WebGL2-GPU%20shaders-orange)

Built on [arecibo-sys/black-hole](https://github.com/arecibo-sys/black-hole) — the same geodesic lensing engine, now with something in its path.

## What you're looking at

Five worlds are on decaying orbits around a Schwarzschild black hole. One at a time they cross the Roche limit, get pulled into a spindle, come apart into a two-armed debris stream, and disappear below the horizon. The panel top-left tracks each one until it is gone. Then a fresh world falls in from the dark, and it happens again.

The planets are deliberately **large** — the big gas giants are comparable in size to the shadow itself. That is not to scale for a stellar-mass hole, and that is the point: at true scale a planet would be an invisible speck and you would learn nothing from watching it vanish.

### The black hole

- **Real gravitational lensing** — every pixel integrates a null geodesic through the Schwarzschild metric (`a = −1.5 h² r̂ / r⁴`), producing the photon ring and the accretion disk wrapping above and below the shadow, exactly like *Interstellar*'s Gargantua.
- **Accretion disk** with Keplerian differential rotation (`ω ∝ r^-1.5`), sheared fbm filaments, a deep-orange → white temperature ramp, and relativistic doppler beaming.
- **Warped star field** sampled along the *bent* ray direction, so background stars smear around the shadow.
- **22,000 infalling dust particles** in one GPU draw call.

### The planetary system

- **Spaghettification along the orbit.** Each world's disruption radius scales with its own size, so the big gas giants come apart much further out than the small rocky ones. The body is then drawn out *along its orbital track*, not along a straight line — the strand wraps around the hole, which is what spaghettification actually looks like. Every vertex is placed in orbital coordinates by the vertex shader, the cross-section pinches as the strand extends, both ends taper to filaments, and glowing fissures open across the failing crust.
- **Two-armed debris streams.** Because orbital period goes as `r^1.5`, material torn from the inner face lands on a tighter, faster orbit and races *ahead* of the planet; material from the outer face falls behind. That leading/trailing structure is computed directly in the vertex shader — 8,000 points per world, five draw calls total.
- **A ring system that shreds first.** One world carries rings. They sit further out than its surface, so the tide reaches them first: the rings are gone while the planet below is still intact. It is the clearest demonstration in the scene that what kills you is not gravity but the *difference* in gravity across you.
- **Correct occlusion.** Anything that passes behind the shadow is hidden by it, using the photon-sphere impact parameter `b = 3√3/2` as the silhouette radius.
- **Gravitational redshift.** Emission from matter deep in the well is reddened and dimmed by the `√(1 − rs/r)` factor — worlds go dark and red as they arrive.
- **Orbital planes ground flat.** The system arrives inclined to the disk; as each world is disrupted its plane is dragged toward the equator and its remains join the disk. That is how accretion disks get fed.

## Where the simulation is honest, and where it isn't

Worth stating plainly, since the scene is meant to explain something:

- **Honest:** the lensing integration, the Keplerian rotation law, the Roche-limit scaling with body size, the direction and structure of the debris arms, the shadow silhouette radius, the redshift falloff.
- **Compressed:** the inspiral rate is capped (`planets.maxInspiral`). A real plunge from the Roche radius to the horizon takes a fraction of one orbit — uncapped, each disruption would be over inside a single frame. The cap keeps the whole cascade legible while leaving the distant approach untouched.
- **Staged for visibility:** disruption is set to complete at `fullDisruptRadius` ≈ 2.9 rs, just *outside* the 2.6 rs shadow. Physically a world would still be tearing apart well inside that radius — but the shadow would then hide the most interesting thing in the scene behind its own silhouette.
- **Approximated:** the planets are ordinary meshes composited over the lensing shader, so they are correctly *occluded* by the shadow but are not themselves lensed. Ray-marching them through the geodesic integrator would cost an order of magnitude more and read as mush at these sizes. Self-gravity of the debris is ignored; the streams are kinematic.

## Run it

Any static server works (ES modules need http):

```bash
npx serve .
# or
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Three.js loads from CDN — no build step, no dependencies.

## Tuning

Everything lives in [`src/config.js`](src/config.js). The knobs that change the story most:

| Parameter | Effect |
| --- | --- |
| `planets.sizeMin` / `sizeMax` | how big the worlds are relative to the shadow |
| `planets.tidalRadius` | how far out disruption begins |
| `planets.tidalArc` | how far around the hole the strand wraps (radians) |
| `planets.fullDisruptRadius` | where the world finishes coming apart |
| `planets.maxInspiral` | pacing — how long each disruption lasts |
| `debris.spread` / `debris.shear` | width and wrap of the two arms |
| `camera.radius` | framing; keep it outside `planets.outerRadius` |

## Architecture

```
index.html
src/
  config.js            all tunable parameters
  main.js              renderer + loop wiring
  scene/blackhole.js   fullscreen geodesic ray-marching shader
  scene/orbits.js      orbital state of the doomed planetary system
  scene/planets.js     the worlds and their rings, tidally deformed
  scene/debris.js      two-armed tidal streams
  scene/occlusion.js   shared GLSL: shadow occlusion + redshift
  scene/particles.js   GPU-animated infalling dust
  scene/camera.js      smoothed cinematic orbit
  post/composer.js     bloom → grade → ACES tone map
  ui/readout.js        live per-world status table
```

The shader and orbital math are documented inline in each module.
