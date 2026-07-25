/**
 * Central configuration — every tunable parameter of the simulation lives here.
 * Distances are expressed in Schwarzschild radii (rs = 1.0).
 */
export const CONFIG = {
  // ── Gravitational lensing ──────────────────────────────────────────────
  lensing: {
    strength: 1.0,      // multiplier on light bending (1.0 = physical)
    steps: 150,         // geodesic integration steps per ray (quality vs perf)
    horizonRadius: 1.0, // Schwarzschild radius, the event horizon
    shadowRadius: 2.6,  // apparent shadow radius, b = 3√3/2 — used to occlude
                        // solid geometry that passes behind the hole
  },

  // ── The doomed planetary system ────────────────────────────────────────
  // Sizes are in Schwarzschild radii, and they are deliberately large: the
  // point of this scene is to make the scale of what a black hole does to a
  // planet unmistakable, so a world is a sizeable fraction of the shadow.
  planets: {
    count: 5,
    sizeMin: 1.05,      // radius, rs units (shadow is ~2.6 rs across the b-plane,
    sizeMax: 1.95,      // so the big worlds are comparable to the shadow itself)
    startRadius: 3.5,   // innermost world at t=0 — the scene opens mid-disaster
    outerRadius: 15.0,  // where fresh worlds fall in from — kept inside the
                        // camera's orbit so a world never swings past the lens
                        // as an unreadable wall of pixels
    horizonRadius: 1.0,
    tidalRadius: 3.2,   // Roche radius coefficient; scaled by each world's size,
                        // so the big gas giants come apart much further out
    fullDisruptRadius: 2.9, // fully drawn out by here — just outside the 2.6 rs
                        // shadow, so the spaghettification happens in plain view
                        // rather than behind the silhouette
    tidalArc: 2.1,      // half-length of the strand at full disruption, in
                        // RADIANS of orbit — 2.1 wraps it most of the way round
                        // the hole. See the spaghettification note in planets.js
    tidalPinch: 0.62,   // how much the cross-section collapses as it draws out
    maxInclination: 0.75, // radians — the system arrives tilted to the disk
    decayRate: 1.10,    // inspiral speed at the reference radius (rs/s)
    decayScale: 8.0,    // reference radius for the decay law
    decayExponent: 0.9, // dr/dt = -rate·(scale/r)^exponent
    maxInspiral: 0.42,  // ceiling on |dr/dt| — see the note in orbits.js
    angularRate: 2.1,   // ω = rate·r^-1.5 — matches the disk's rotation law
    respawnFade: 1.1,   // seconds to fade a swallowed world before re-seeding
    ringedIndex: 1,     // which world carries a ring system
  },

  // ── Tidal debris streams ───────────────────────────────────────────────
  debris: {
    countPerPlanet: 8000,
    spread: 0.44,       // radial half-width of the arms, as a fraction of r
    shear: 3.2,         // angular lead/lag of the arms (radians at full spread)
    baseSize: 2.4,      // px at reference distance
  },

  // ── Accretion disk ─────────────────────────────────────────────────────
  disk: {
    innerRadius: 2.6,   // ISCO-ish inner edge (rs units)
    outerRadius: 9.0,
    speed: 0.35,        // global rotation speed multiplier
    thickness: 0.18,    // vertical falloff of disk volume
    dopplerStrength: 0.55, // relativistic beaming (brighter approaching side)
    // Palette: temperature ramp from cold outer rim to hot inner edge
    colorOuter: [1.00, 0.36, 0.06], // deep orange
    colorMid:   [1.00, 0.72, 0.30], // golden
    colorInner: [1.00, 0.96, 0.92], // near-white
    colorBlue:  [0.55, 0.68, 1.00], // high-energy blue tint at inner edge
  },

  // ── Infalling dust / gas particles ─────────────────────────────────────
  particles: {
    count: 22000,       // instanced points — cheap on GPU
    minRadius: 1.4,
    maxRadius: 13.0,
    inspiralRate: 0.16, // how fast particles drift inward
    turbulence: 0.35,   // amplitude of non-repeating orbital wobble
    baseSize: 2.2,      // px at reference distance
  },

  // ── Star field (procedural, inside the lensing shader) ─────────────────
  stars: {
    density: 0.14,      // fraction of cells that host a star
    layers: 3,          // depth layers for parallax
    twinkleSpeed: 1.2,
    brightness: 1.0,
  },

  // ── Cinematic camera ───────────────────────────────────────────────────
  camera: {
    speed: 0.055,       // orbital angular velocity (rad/s)
    radius: 24.0,       // mean orbit distance (rs units) — pulled back from the
                        // original framing so the whole doomed system is in shot,
                        // and outside the planets' own orbits
    maxDistance: 70,    // zoom-out limit: far enough to see the whole system
    radiusDrift: 1.6,   // slow breathing in/out
    elevation: 0.30,    // mean height above disk plane (radians of tilt)
    elevationDrift: 0.10,
    fov: 60,
    smoothing: 0.55,    // exponential smoothing time-constant (s)
  },

  // ── Post-processing ────────────────────────────────────────────────────
  post: {
    bloomStrength: 0.55,
    bloomRadius: 0.8,
    bloomThreshold: 0.88,
    vignetteStrength: 0.42,
    vignetteSoftness: 0.62,
    saturation: 1.06,
    contrast: 1.04,
    exposure: 1.0,
  },
};
