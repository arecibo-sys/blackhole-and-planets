/**
 * The planets themselves — solid worlds, their rings, and the way both come
 * apart when the hole gets hold of them.
 *
 * ── Why they are drawn as real meshes ──────────────────────────────────────
 * The black hole is a fullscreen ray-marched shader; the planets are ordinary
 * geometry composited on top of it. That split is deliberate: the worlds need
 * to be big, solid and unambiguous — you should be able to see a *planet*, with
 * a lit limb and a night side, being pulled into a stream. Ray-marching them
 * through the geodesic integrator would have made them lens correctly but cost
 * an order of magnitude more and read as mush at these sizes.
 *
 * What we keep from the relativistic picture:
 *   • the shadow correctly occludes anything behind it (see occlusion.js)
 *   • emission is redshifted and dimmed as the body approaches the horizon
 *   • the only light source is the accretion disk, so worlds are lit from
 *     below and from the hole side — never from a convenient off-screen sun
 *
 * ── Tidal deformation ──────────────────────────────────────────────────────
 * Disruption is applied as an ellipsoidal transform of the whole mesh: stretch
 * along the orbital tangent (the direction the tidal stream runs), squeeze in
 * the other two axes to conserve volume-ish, and let the surface shader open
 * glowing fissures as the crust fails. Because the texture is generated in
 * object space, it stretches with the body — the bands smear into the stream
 * exactly as they should.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { OCCLUSION_GLSL } from './occlusion.js';

const planetVert = /* glsl */ `
  varying vec3 vObj;        // position on the undeformed unit sphere
  varying vec3 vNormalW;
  varying vec3 vWorld;

  uniform float uDisrupt;
  uniform float uTime;
  uniform float uSeed;

  void main() {
    vObj = normalize(position);

    // As the crust fails the silhouette goes lumpy — low-frequency radial
    // displacement, scaled by disruption so an intact world stays a sphere.
    float lump = sin(vObj.x * 4.3 + uSeed * 31.0) * sin(vObj.y * 3.7 - uSeed * 17.0)
               * sin(vObj.z * 5.1 + uTime * 0.3);
    vec3 p = position * (1.0 + lump * 0.22 * uDisrupt);

    // Taper toward the ends of the stretch axis (local +X is the orbital
    // tangent, set on the CPU). A tidal stream is a spindle, not a capsule:
    // the ends draw out into thin filaments while the core stays fat.
    float taper = 1.0 - 0.62 * uDisrupt * vObj.x * vObj.x;
    p.yz *= taper;

    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const planetFrag = /* glsl */ `
  precision highp float;

  varying vec3 vObj;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  uniform vec3  uColorA;      // base / ocean / rock
  uniform vec3  uColorB;      // highlands / cloud tops
  uniform float uDisrupt;
  uniform float uAlive;
  uniform float uTime;
  uniform float uSeed;
  uniform vec3  uCamPos;
  uniform float uShadowB;
  uniform float uDiskInner;
  uniform float uDiskOuter;

  ${OCCLUSION_GLSL}

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i), n100 = hash13(i + vec3(1,0,0));
    float n010 = hash13(i + vec3(0,1,0)), n110 = hash13(i + vec3(1,1,0));
    float n001 = hash13(i + vec3(0,0,1)), n101 = hash13(i + vec3(1,0,1));
    float n011 = hash13(i + vec3(0,1,1)), n111 = hash13(i + vec3(1,1,1));
    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
               mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
  }
  float fbm3(vec3 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * vnoise3(p); p = p * 2.07 + 11.3; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 n = normalize(vNormalW);
    float r = length(vWorld);

    // ── surface: latitude bands warped by turbulence, plus continents ─────
    vec3 q = vObj * 2.6 + uSeed * 40.0;
    float warp = fbm3(q * 1.7);
    float bands = 0.5 + 0.5 * sin(vObj.y * 9.0 + warp * 4.0 + uSeed * 12.0);
    float land = smoothstep(0.48, 0.62, fbm3(q + warp));
    vec3 albedo = mix(uColorA, uColorB, bands * 0.55 + land * 0.45);
    // a cooler polar cap, because it costs two lines and sells the sphere
    albedo = mix(albedo, vec3(0.92, 0.95, 1.0), smoothstep(0.72, 0.95, abs(vObj.y)) * 0.7);

    // ── lighting: the accretion disk is the only light in the sky ─────────
    // Key light points from the world back toward the hole; the disk is an
    // extended annulus, so we flatten the direction toward the equatorial
    // plane and use wrap lighting for the huge apparent source size.
    vec3 toHole = normalize(-vWorld);
    vec3 key = normalize(vec3(toHole.x, toHole.y * 0.35 - 0.25, toHole.z));
    float wrap = clamp((dot(n, key) + 0.45) / 1.45, 0.0, 1.0);

    // Inverse-square-ish falloff from the disk, saturating once inside it.
    float diskDist = max(r - uDiskInner, 0.6);
    float lightFall = clamp(18.0 / (diskDist * diskDist), 0.12, 3.2);
    vec3 diskLight = vec3(1.0, 0.62, 0.28) * wrap * lightFall;

    // Hot inner disk sends a whiter, harsher light once you are close.
    diskLight = mix(diskLight, vec3(1.0, 0.92, 0.85) * wrap * lightFall,
                    smoothstep(uDiskOuter, uDiskInner, r));

    // Night side: only starlight, a hair of blue.
    vec3 ambient = vec3(0.05, 0.06, 0.09);

    vec3 col = albedo * (diskLight + ambient);

    // Limb: forward-scattered light through the atmosphere.
    vec3 viewDir = normalize(uCamPos - vWorld);
    float rim = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 2.5);
    col += mix(uColorB, vec3(1.0, 0.75, 0.5), 0.6) * rim * (0.25 + 0.9 * wrap);

    // ── tidal failure: glowing fissures, then a molten body ───────────────
    if (uDisrupt > 0.0) {
      float veins = fbm3(vObj * 7.0 + uSeed * 9.0 + vec3(0.0, uTime * 0.15, 0.0));
      float crack = smoothstep(0.62 - 0.32 * uDisrupt, 0.72, veins);
      vec3 magma = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.86, 0.62), uDisrupt);
      col += magma * crack * uDisrupt * 1.15;
      // the whole surface heats as it is torn — but stop short of blowing out
      // to white, or the shape of the stretched body is lost in the bloom
      col = mix(col, magma * 0.9, uDisrupt * uDisrupt * 0.4);
    }

    col = redshift(col, r);

    float vis = shadowVisibility(vWorld, uCamPos, uShadowB);

    // Near-camera fade. The camera orbits outside the system, but the user can
    // fly it inward, and a world drifting through the lens at two rs is a wall
    // of pixels that hides the whole scene. Dissolve it instead.
    float camDist = distance(vWorld, uCamPos);
    float nearFade = smoothstep(1.6, 5.0, camDist);

    float alpha = vis * uAlive * nearFade;
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

// ── Ring system ────────────────────────────────────────────────────────────
// Flat annulus of ice and rock. It sits well outside the planet's own radius,
// so the tide reaches it first: the ring shreds while the world below is still
// intact, which is the clearest possible illustration of a differential pull.
const ringFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUvR;
  varying vec3 vWorld;

  uniform float uDisrupt;
  uniform float uAlive;
  uniform vec3  uCamPos;
  uniform float uShadowB;
  uniform vec3  uTint;

  ${OCCLUSION_GLSL}

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    // vUvR.x = normalized radius across the ring, vUvR.y = angle
    float t = vUvR.x;
    // banded structure: dense ringlets with Cassini-style gaps
    float bands = 0.55 + 0.45 * sin(t * 78.0) * sin(t * 23.0 + 1.7);
    float gap = smoothstep(0.02, 0.07, abs(fract(t * 3.0 + 0.35) - 0.5) * 2.0 - 0.15);
    float dens = bands * gap * smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.85, 1.0, t));

    // Shredding: outer ringlets go first, and the survivors get gappy.
    float shred = smoothstep(1.0 - uDisrupt * 1.6, 1.0, t + hash(vUvR * 40.0) * 0.3);
    dens *= (1.0 - shred);
    // …and the ring is gone entirely well before the planet itself comes
    // apart. Without this hard kill the annulus survives into the ellipsoidal
    // stretch and reads as a rigid slab being dragged across the frame — the
    // one thing a ring made of loose ice absolutely does not do.
    dens *= 1.0 - smoothstep(0.55, 0.95, uDisrupt);

    vec3 col = uTint * (0.35 + 0.9 * dens);
    col += vec3(1.0, 0.55, 0.25) * uDisrupt * 0.6 * dens;

    float vis = shadowVisibility(vWorld, uCamPos, uShadowB);
    float a = dens * 0.85 * uAlive * vis;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * 1.2, a);
  }
`;

const ringVert = /* glsl */ `
  varying vec2 vUvR;
  varying vec3 vWorld;
  void main() {
    vUvR = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export function createPlanets(system) {
  const P = CONFIG.planets;
  const group = new THREE.Group();

  // One shared sphere; 40×28 is plenty at these screen sizes and keeps the
  // whole system inside a handful of draw calls.
  const sphere = new THREE.SphereGeometry(1, 40, 28);
  // RingGeometry's uv.x already runs 0→1 across the radius, which is exactly
  // the coordinate the ring shader wants.
  const ringGeo = new THREE.RingGeometry(1.45, 2.25, 96, 3);

  const bodies = system.planets.map((p) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: planetVert,
      fragmentShader: planetFrag,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uColorA:    { value: new THREE.Vector3(...p.palette.a) },
        uColorB:    { value: new THREE.Vector3(...p.palette.b) },
        uDisrupt:   { value: 0 },
        uAlive:     { value: 1 },
        uTime:      { value: 0 },
        uSeed:      { value: p.seed },
        uCamPos:    { value: new THREE.Vector3() },
        uShadowB:   { value: CONFIG.lensing.shadowRadius },
        uDiskInner: { value: CONFIG.disk.innerRadius },
        uDiskOuter: { value: CONFIG.disk.outerRadius },
      },
    });
    const mesh = new THREE.Mesh(sphere, mat);
    mesh.frustumCulled = false;
    group.add(mesh);

    let ring = null;
    if (p.hasRing) {
      const rmat = new THREE.ShaderMaterial({
        vertexShader: ringVert,
        fragmentShader: ringFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uDisrupt: { value: 0 },
          uAlive:   { value: 1 },
          uCamPos:  { value: new THREE.Vector3() },
          uShadowB: { value: CONFIG.lensing.shadowRadius },
          uTint:    { value: new THREE.Vector3(0.82, 0.76, 0.66) },
        },
      });
      ring = new THREE.Mesh(ringGeo, rmat);
      ring.rotation.x = -Math.PI / 2;   // lie in the planet's equatorial plane
      mesh.add(ring);                   // child: inherits the tidal transform
    }

    return { p, mesh, mat, ring };
  });

  const pos = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const nextPos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);

  function update(time, camera) {
    for (const b of bodies) {
      const { p, mesh, mat } = b;
      system.position(p, pos);

      // Orbital tangent, by finite difference along the actual orbit track —
      // this is the axis the tide stretches the body along.
      system.positionAt(p, p.radius, p.theta + 0.01, nextPos);
      tangent.subVectors(nextPos, pos).normalize();

      mesh.position.copy(pos);
      // Align the body's local +X with the tangent, then add its own spin about
      // that axis so the surface still rotates while it is being drawn out.
      quat.setFromUnitVectors(X, tangent);
      mesh.quaternion.copy(quat);
      mesh.rotateX(p.spinPhase);
      mesh.rotateZ(p.tiltAxis);

      // Ellipsoidal tidal transform: elongate along the stream, pinch across.
      const d = p.disruption;
      const stretch = 1 + d * P.tidalStretch;
      const pinch = 1 - d * 0.55;
      mesh.scale.set(p.size * stretch, p.size * pinch, p.size * pinch);

      mat.uniforms.uDisrupt.value = d;
      mat.uniforms.uAlive.value = Math.min(p.alive, 1);
      mat.uniforms.uTime.value = time;
      mat.uniforms.uCamPos.value.copy(camera.position);

      if (b.ring) {
        // The ring is torn apart well before the planet is: bias its disruption
        // up so the sequence reads outer-ring → inner-ring → world.
        b.ring.material.uniforms.uDisrupt.value = Math.min(1, d * 2.6 + 0.05);
        b.ring.material.uniforms.uAlive.value = Math.min(p.alive, 1);
        b.ring.material.uniforms.uCamPos.value.copy(camera.position);
      }
    }
  }

  return { group, update };
}
