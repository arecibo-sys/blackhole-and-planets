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
 * ── Tidal deformation: spaghettification along the orbit ───────────────────
 * A stretched body is *not* a straight cigar. The material is still in orbit,
 * so as it draws out it follows the orbital track — the strand wraps around the
 * hole, and the classic image of spaghettification is that wrap.
 *
 * So the model matrix is left as the identity and every vertex is placed
 * directly in orbital coordinates by the vertex shader, exactly the way the
 * debris in debris.js is placed. A vertex of the unit sphere at (x, y, z) maps
 * to a point at
 *
 *      angle   θ' = θ + x · (size/r + disruption · tidalArc)
 *      radius  r' = r + z · pinch
 *      height  y' = y · pinch
 *
 * which is then tilted into the orbital plane. The along-stream extent is
 * expressed as an *angle* rather than a length, so the strand always wraps a
 * fixed fraction of its orbit no matter what radius it is disrupted at — and
 * because the same θ→position map generates the debris arms, the shredded body
 * and the stream it is turning into lie on exactly the same curve.
 *
 * The cross-section is pinched as the strand extends, and tapered toward both
 * ends: a tidal stream is a spindle drawn out to filaments, not a sausage.
 * Surface texture is generated on the undeformed sphere, so the bands smear
 * along the strand as it stretches, which is what sells the deformation.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { OCCLUSION_GLSL } from './occlusion.js';

const planetVert = /* glsl */ `
  varying vec3 vObj;        // position on the undeformed unit sphere
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying float vStream;    // -1 → 1 along the strand, for the surface shader

  uniform float uDisrupt;
  uniform float uTime;
  uniform float uSeed;

  // orbital state of this world (see orbits.js)
  uniform float uOrbitR;
  uniform float uTheta;
  uniform float uIncl;
  uniform float uNode;
  uniform float uSize;
  uniform float uSpin;
  uniform float uArc;       // half-extent along the orbit, radians, at full disruption
  uniform float uPinch;

  void main() {
    // Body frame: spin the sphere about the along-stream axis so the surface
    // still turns while the world is being drawn out.
    float cs = cos(uSpin), sn = sin(uSpin);
    vec3 u = normalize(position);
    u = vec3(u.x, u.y * cs - u.z * sn, u.y * sn + u.z * cs);

    // Crust failure: low-frequency lumps that only appear as it comes apart.
    float lump = sin(u.x * 4.3 + uSeed * 31.0) * sin(u.y * 3.7 - uSeed * 17.0)
               * sin(u.z * 5.1 + uTime * 0.3);
    u *= 1.0 + lump * 0.22 * uDisrupt;

    vObj = u;
    vStream = u.x;

    // ── shape the strand ────────────────────────────────────────────────
    // Cross-section shrinks as the body extends, and tapers to filaments at
    // both ends. The taper is raised to a low power so the thinning is
    // gradual along most of the strand and sharp only at the tips.
    float taper = 1.0 - 0.70 * uDisrupt * pow(abs(u.x), 1.5);
    float thick = uSize * (1.0 - uPinch * uDisrupt) * taper;   // 'cross' would shadow the GLSL builtin

    // Along-stream offset, expressed as an angle on the orbit — this is what
    // makes the strand curve around the hole instead of shooting off straight.
    float dTheta = u.x * (uSize / max(uOrbitR, 0.8) + uDisrupt * uArc);
    float th = uTheta + dTheta;
    // NOTE the sign: the body's local +z maps to the *inward* radial direction.
    // (tangent, up, outward-radial) is a LEFT-handed frame, and mapping the
    // sphere through it reverses every triangle's winding — the whole planet
    // renders inside-out, with normals pointing away from the camera. Using the
    // inward radial makes the frame right-handed and the mapping orientation-
    // preserving.
    float rr = uOrbitR - u.z * thick;

    vec3 v = vec3(cos(th) * rr, u.y * thick, sin(th) * rr);

    // ── analytic normal ─────────────────────────────────────────────────
    // In the local orbital frame the body is an ellipsoid with semi-axes
    // (a, b, c) = (along-stream length, cross, cross), whose normal is
    // (x/a², y/b², z/c²). Rotating that by the frame at θ' is exact for the
    // ellipsoid and close enough through the bend.
    float aLen = max(uSize + uDisrupt * uArc * uOrbitR, 0.02);
    // A surface point is (a·u.x, b·u.y, c·u.z), so the normal (X/a², Y/b², Z/c²)
    // reduces to (u.x/a, u.y/b, u.z/c) — one factor of the semi-axis, not two.
    vec3 nb = normalize(vec3(u.x / aLen, u.y / thick, u.z / thick));
    vec3 T = vec3(-sin(th), 0.0, cos(th));    // along the orbit
    vec3 U = vec3(0.0, 1.0, 0.0);             // out of the orbital plane
    vec3 Rin = vec3(-cos(th), 0.0, -sin(th)); // radially inward — T × U = Rin
    vec3 nrm = normalize(nb.x * T + nb.y * U + nb.z * Rin);

    // ── tilt both into the inclined orbital plane (Rodrigues, see orbits.js)
    float ci = cos(uIncl), si = sin(uIncl);
    vec3 k = vec3(cos(uNode), 0.0, sin(uNode));
    vec3 pos = v * ci + cross(k, v) * si + k * dot(k, v) * (1.0 - ci);
    vNormalW = normalize(nrm * ci + cross(k, nrm) * si + k * dot(k, nrm) * (1.0 - ci));

    vWorld = pos;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }
`;

const planetFrag = /* glsl */ `
  precision highp float;

  varying vec3 vObj;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying float vStream;      // -1 → 1 along the strand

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
      // The drawn-out ends are thinnest and hottest: the crust there has failed
      // completely and you are looking at the interior.
      float ends = 0.55 + 1.5 * vStream * vStream;
      col += magma * crack * uDisrupt * 1.15 * ends;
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
    // Banded structure: ringlets with one Cassini-style gap. The frequencies
    // are kept low on purpose — a ring only ever covers a few dozen pixels
    // here, and finely striped rings alias into a crawling zebra pattern.
    float bands = 0.72 + 0.28 * sin(t * 19.0) * sin(t * 7.0 + 1.7);
    float gap = smoothstep(0.0, 0.09, abs(t - 0.46) - 0.03);
    float dens = bands * gap * smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.80, 1.0, t));

    // Shredding: outer ringlets go first, and the survivors get gappy.
    float shred = smoothstep(1.0 - uDisrupt * 1.6, 1.0, t + hash(vUvR * 40.0) * 0.3);
    dens *= (1.0 - shred);
    // …and the ring is gone entirely well before the planet itself comes
    // apart. Without this hard kill the annulus survives into the ellipsoidal
    // stretch and reads as a rigid slab being dragged across the frame — the
    // one thing a ring made of loose ice absolutely does not do.
    dens *= 1.0 - smoothstep(0.55, 0.95, uDisrupt);

    // Lit by the disk like everything else — ice that glows in the dark would
    // read brighter than the planet it orbits.
    float r = length(vWorld);
    float lightFall = clamp(16.0 / max(r - 2.0, 0.8) / max(r - 2.0, 0.8), 0.10, 2.0);
    vec3 col = uTint * mix(vec3(1.0, 0.62, 0.30), vec3(1.0), 0.35) * lightFall;
    col += vec3(1.0, 0.55, 0.25) * uDisrupt * 0.5 * dens;
    col = redshift(col, r);

    float vis = shadowVisibility(vWorld, uCamPos, uShadowB);
    float a = dens * 0.55 * uAlive * vis;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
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
  const ringGeo = new THREE.RingGeometry(1.35, 2.00, 128, 3);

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
        // orbital state — the vertex shader does all the placement
        uOrbitR:    { value: p.radius },
        uTheta:     { value: p.theta },
        uIncl:      { value: p.inclination },
        uNode:      { value: p.node },
        uSize:      { value: p.size },
        uSpin:      { value: 0 },
        uArc:       { value: P.tidalArc },
        uPinch:     { value: P.tidalPinch },
      },
    });
    const mesh = new THREE.Mesh(sphere, mat);
    mesh.frustumCulled = false;   // its vertices are placed in the shader, so
                                  // the CPU-side bounding sphere means nothing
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
      // A sibling, not a child: the planet has no model matrix any more, so the
      // ring is positioned on the CPU. It is destroyed long before the strand
      // gets long, so it never needs the along-orbit bend.
      ring = new THREE.Mesh(ringGeo, rmat);
      ring.frustumCulled = false;
      group.add(ring);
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
      const { p, mat } = b;
      const d = p.disruption;

      const u = mat.uniforms;
      u.uOrbitR.value = p.radius;
      u.uTheta.value = p.theta;
      u.uIncl.value = p.inclination;
      u.uNode.value = p.node;
      u.uSize.value = p.size;
      u.uSpin.value = p.spinPhase;
      u.uDisrupt.value = d;
      u.uAlive.value = Math.min(p.alive, 1);
      u.uTime.value = time;
      u.uCamPos.value.copy(camera.position);
      u.uColorA.value.set(...p.palette.a);
      u.uColorB.value.set(...p.palette.b);
      u.uSeed.value = p.seed;

      if (b.ring) {
        // Place the ring flat in the planet's own equatorial plane: normal
        // along the orbital tangent tilted by the world's axial tilt.
        system.position(p, pos);
        system.positionAt(p, p.radius, p.theta + 0.01, nextPos);
        tangent.subVectors(nextPos, pos).normalize();

        b.ring.position.copy(pos);
        quat.setFromUnitVectors(X, tangent);
        b.ring.quaternion.copy(quat);
        b.ring.rotateZ(p.tiltAxis);
        b.ring.rotateY(Math.PI / 2);   // ring normal → the world's spin axis
        b.ring.scale.setScalar(p.size);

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
