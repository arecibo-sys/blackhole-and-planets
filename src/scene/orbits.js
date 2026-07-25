/**
 * Orbital state of the doomed planetary system — pure simulation, no rendering.
 *
 * ── What the model captures ────────────────────────────────────────────────
 * A planetary system has wandered inside the black hole's sphere of influence.
 * Each world is on a decaying orbit, and the physics that matter visually are:
 *
 *   1. **Keplerian rotation** — ω ∝ r^-1.5, so inner worlds whip around while
 *      outer ones crawl. This is the same law the accretion disk uses, so the
 *      planets visibly swim *with* the disk flow they are about to join.
 *
 *   2. **Orbital decay** — energy is bled off to gravitational radiation and
 *      drag through the disk. The real inspiral rate goes as r^-3, which is so
 *      violently non-linear that distant planets would appear frozen for
 *      minutes; we soften the exponent (see `decayExponent`) to keep the whole
 *      cascade legible while preserving the essential character: slow, slow,
 *      slow… then a plunge.
 *
 *   3. **Tidal disruption** — inside the Roche radius the hole pulls harder on
 *      the near face than the far face, and the planet is pulled into a stream.
 *      `disruption` ramps 0→1 across that zone and drives everything downstream:
 *      the ellipsoidal stretch of the mesh, the debris arms, the heating glow.
 *
 *   4. **Capture and recurrence** — below the horizon the world is gone. The
 *      slot then re-seeds far out with a fresh size, tilt and palette, so the
 *      cascade continues indefinitely without ever repeating exactly.
 *
 * Orbits are inclined: each planet keeps its own tilted plane, which precesses
 * slowly. As disruption sets in, the plane is dragged toward the equator — the
 * hole grinds the system flat and feeds it into the disk, which is exactly what
 * happens to real infalling material.
 */
import { CONFIG } from '../config.js';

const TAU = Math.PI * 2;

// Deliberately saturated, clearly distinguishable worlds — this is a diagram as
// much as a simulation, so the planets must read instantly against the disk.
const PALETTES = [
  { a: [0.42, 0.58, 0.86], b: [0.86, 0.93, 1.00], name: 'ocean giant' },
  { a: [0.78, 0.42, 0.24], b: [0.98, 0.82, 0.55], name: 'rust world' },
  { a: [0.34, 0.66, 0.48], b: [0.85, 0.95, 0.72], name: 'verdant' },
  { a: [0.68, 0.52, 0.85], b: [0.95, 0.88, 1.00], name: 'ice giant' },
  { a: [0.85, 0.72, 0.38], b: [1.00, 0.95, 0.78], name: 'banded giant' },
  { a: [0.45, 0.47, 0.55], b: [0.88, 0.90, 0.95], name: 'rock world' },
];

// Palettes are handed out in rotation rather than at random, so the five
// worlds on screen are always visually distinct — and a re-seeded slot comes
// back as a world you have not just watched die.
let paletteCursor = 0;

function seedPlanet(p, i, radius) {
  const P = CONFIG.planets;
  p.radius = radius;
  p.theta = Math.random() * TAU;
  p.inclination = (Math.random() - 0.5) * P.maxInclination;
  p.node = Math.random() * TAU;              // longitude of ascending node
  p.size = P.sizeMin + Math.random() * (P.sizeMax - P.sizeMin);
  p.spin = (0.35 + Math.random() * 0.5) * (Math.random() < 0.5 ? -1 : 1);
  p.spinPhase = Math.random() * TAU;
  p.tiltAxis = (Math.random() - 0.5) * 0.8;
  p.palette = PALETTES[paletteCursor++ % PALETTES.length];
  p.seed = Math.random();
  p.disruption = 0;
  p.alive = 1;
  // One world in the system carries a ring — it shreds first and makes the
  // tidal mechanism obvious before the planet itself comes apart.
  p.hasRing = i === P.ringedIndex;
  return p;
}

export function createSystem() {
  const P = CONFIG.planets;
  const planets = [];

  for (let i = 0; i < P.count; i++) {
    // Stagger the initial radii geometrically so the very first frame already
    // shows the whole story: one world mid-disruption, one on the disk's edge,
    // the rest still falling in from the dark.
    const t = i / Math.max(P.count - 1, 1);
    const r0 = P.startRadius * Math.pow(P.outerRadius / P.startRadius, t);
    planets.push(seedPlanet({ index: i }, i, r0));
  }

  function update(dt) {
    for (const p of planets) {
      if (p.alive < 1) {
        // Consumed: fade the remnant out, then re-seed the slot far away.
        p.alive -= dt / P.respawnFade;
        if (p.alive <= 0) seedPlanet(p, p.index, P.outerRadius * (0.9 + Math.random() * 0.25));
        continue;
      }

      // ── inspiral ────────────────────────────────────────────────────────
      // dr/dt = -k (r0/r)^n : gentle far out, faster as the orbit tightens.
      //
      // The rate is then capped. A real plunge from the Roche radius to the
      // horizon takes a fraction of an orbit — blink and the world is gone —
      // and an uncapped rate here reduced the disruption to a single frame of
      // white. The ceiling stretches the interesting part to roughly half a
      // minute per world while leaving the far approach untouched.
      const rate = Math.min(
        P.decayRate * Math.pow(P.decayScale / p.radius, P.decayExponent),
        P.maxInspiral,
      );
      p.radius -= dt * rate;

      // ── Keplerian sweep (same constant as the disk shader) ───────────────
      p.theta += dt * P.angularRate * Math.pow(p.radius, -1.5);
      p.spinPhase += dt * p.spin;

      // ── tidal disruption ramp ───────────────────────────────────────────
      // Bigger, puffier worlds are torn apart further out: the Roche radius
      // scales with the body's own size.
      //
      // The ramp finishes at `fullDisruptRadius`, not at the horizon. That is
      // the difference between a simulation you can see and one you can't: the
      // apparent shadow is 2.6 rs across, so a world that only reaches full
      // extension at r ≈ 1 does all of its spaghettification *behind* the
      // silhouette. Completing it just outside the shadow means the strand is
      // fully drawn out, wrapped around the hole, and in plain view before it
      // starts disappearing over the edge.
      const roche = P.tidalRadius * (0.75 + p.size);
      const t = (roche - p.radius) / Math.max(roche - P.fullDisruptRadius, 0.1);
      const d = Math.min(1, Math.max(0, t));
      p.disruption = d * d * (3 - 2 * d);   // smooth onset and a soft landing

      // Orbital plane is dragged toward the disk as the world comes apart.
      p.inclination *= 1 - Math.min(1, dt * 0.9 * p.disruption);
      p.node += dt * 0.05 * Math.pow(p.radius, -1.5) * 6; // slow precession

      if (p.radius <= P.horizonRadius) {
        p.radius = P.horizonRadius;
        p.alive = 0.999; // start the swallow fade
      }
    }
  }

  /**
   * World-space position of a planet at an arbitrary angle on its orbit.
   *
   * The flat orbit (r cosθ, 0, r sinθ) is tilted by the inclination about the
   * line of nodes k = (cosΩ, 0, sinΩ) using Rodrigues' rotation:
   *
   *     v' = v cos i + (k × v) sin i + k (k·v)(1 − cos i)
   *
   * `theta` defaults to the planet's current angle; passing an explicit angle
   * is what lets the debris arms trail along the same orbital track.
   */
  function positionAt(p, r, theta, out) {
    const ci = Math.cos(p.inclination), si = Math.sin(p.inclination);
    const cn = Math.cos(p.node), sn = Math.sin(p.node);

    const vx = r * Math.cos(theta), vz = r * Math.sin(theta);
    const kdotv = vx * cn + vz * sn;                 // = r cos(θ − Ω)
    const crossY = -r * Math.sin(theta - p.node);    // (k × v) has only a y term
    const w = kdotv * (1 - ci);

    out.set(vx * ci + cn * w, crossY * si, vz * ci + sn * w);
    return out;
  }

  function position(p, out) {
    return positionAt(p, p.radius, p.theta, out);
  }

  return { planets, update, position, positionAt };
}
