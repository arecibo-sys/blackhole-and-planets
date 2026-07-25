/**
 * Tidal debris streams — what is left of a world once the hole has hold of it.
 *
 * ── The physics being drawn ────────────────────────────────────────────────
 * When a body crosses the Roche radius, the difference in gravitational pull
 * across its diameter exceeds its own self-gravity and it is pulled into a long
 * thin stream. Because orbital period goes as r^1.5, the material torn off the
 * *inner* face ends up on a slightly tighter, faster orbit and races ahead;
 * material from the outer face falls behind. The result is the two-armed
 * structure seen in every real tidal disruption event: a leading arm that
 * plunges toward the horizon and a trailing arm flung out behind.
 *
 * That is exactly what the vertex shader computes. Each debris point carries a
 * signed position `s ∈ [−1, 1]` along the stream:
 *
 *      radius  r' = r · (1 + s · spread · disruption)
 *      angle   θ' = θ − s · shear · disruption          (inner ⇒ s<0 ⇒ leads)
 *
 * then the whole thing is tilted into the planet's orbital plane with the same
 * Rodrigues rotation the orbit itself uses, so the stream lies exactly on the
 * track the planet was following.
 *
 * Everything runs in the vertex shader from six uniforms per planet. The CPU
 * pushes the planet's orbital state each frame and touches nothing else, so a
 * five-world system with 30k debris points costs five draw calls.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { OCCLUSION_GLSL } from './occlusion.js';

const vertexShader = /* glsl */ `
  attribute float aStream;   // signed position along the stream, -1 → 1
  attribute float aSeed;     // decorrelates jitter, lifetime, size
  attribute vec3  aJitter;   // cross-section offset within the stream
  attribute float aSize;

  uniform float uTime;
  uniform float uRadius;
  uniform float uTheta;
  uniform float uIncl;
  uniform float uNode;
  uniform float uDisrupt;
  uniform float uAlive;
  uniform float uBodySize;
  uniform float uSpread;
  uniform float uShear;
  uniform float uBaseSize;
  uniform float uHorizon;

  varying float vHeat;
  varying float vAlpha;
  varying vec3  vWorld;

  void main() {
    float s = aStream;
    float d = uDisrupt;

    // Kepler shear: the arms only exist once the body starts coming apart.
    float rr = uRadius * (1.0 + s * uSpread * d) + aJitter.x * uBodySize * (0.5 + d);
    float th = uTheta - s * uShear * d * (0.6 + abs(s));

    // The stream also churns — slow differential twist, never periodic.
    th += sin(uTime * 0.23 + aSeed * 37.0) * 0.05 * d;

    // flat orbit position
    vec3 v = vec3(cos(th) * rr, 0.0, sin(th) * rr);
    // cross-section thickness: fat near the body, collapsing into the disk
    // plane as the material is ground flat
    v.y += aJitter.y * uBodySize * (0.55 + 0.9 * (1.0 - abs(s))) * (1.0 - d * 0.75);

    // Rodrigues rotation into the inclined orbital plane (see orbits.js)
    float ci = cos(uIncl), si = sin(uIncl);
    vec3 k = vec3(cos(uNode), 0.0, sin(uNode));
    vec3 pos = v * ci + cross(k, v) * si + k * dot(k, v) * (1.0 - ci);

    vWorld = pos;

    // Heat: everything glows hotter as it spirals in; the leading arm arrives
    // first and is therefore the brightest part of the stream.
    vHeat = clamp(1.0 - (rr - uHorizon) / 7.0, 0.0, 1.0);

    // Visibility: nothing until disruption starts, nothing below the horizon,
    // and the far end of each arm thins out.
    //
    // The per-particle weight is deliberately tiny. Thirty thousand additive
    // sprites converging on the same few cubic radii will blow the inner disk
    // out to a white disc at almost any higher value — the stream has to be
    // built from a very large number of very faint points, exactly like the
    // ambient dust it is joining.
    float fadeIn = smoothstep(0.02, 0.30, d);
    float tailFade = 1.0 - smoothstep(0.55, 1.0, abs(s));
    float eaten = smoothstep(uHorizon * 1.10, uHorizon * 2.20, rr);
    vAlpha = fadeIn * tailFade * eaten * uAlive * (0.06 + aSeed * 0.15);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = uBaseSize * aSize * (30.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision mediump float;
  varying float vHeat;
  varying float vAlpha;
  varying vec3  vWorld;

  uniform vec3  uCool;      // the planet's own colour, still recognisable
  uniform vec3  uHot;
  uniform vec3  uCamPos;
  uniform float uShadowB;

  ${OCCLUSION_GLSL}

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float dd = length(uv);
    float mask = exp(-dd * dd * 11.0) * step(dd, 0.5);

    // cool rock → orange → white-hot as it approaches the horizon
    vec3 col = mix(uCool, vec3(1.0, 0.45, 0.12), smoothstep(0.0, 0.55, vHeat));
    col = mix(col, uHot, smoothstep(0.55, 1.0, vHeat));
    col = redshift(col * (0.4 + vHeat * 1.5), length(vWorld));

    float vis = shadowVisibility(vWorld, uCamPos, uShadowB);
    gl_FragColor = vec4(col, mask * vAlpha * vis);
  }
`;

export function createDebris(system) {
  const D = CONFIG.debris;
  const group = new THREE.Group();

  const streams = system.planets.map((p) => {
    const n = D.countPerPlanet;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(n * 3); // unused; the shader places them
    const stream = new Float32Array(n);
    const seed = new Float32Array(n);
    const jitter = new Float32Array(n * 3);
    const size = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      // Cube the uniform sample so debris piles up near the body and thins out
      // along the arms — the density profile of a real tidal stream.
      const u = Math.random() * 2 - 1;
      stream[i] = Math.sign(u) * Math.pow(Math.abs(u), 1.6);
      seed[i] = Math.random();
      jitter[i * 3 + 0] = (Math.random() - 0.5) * 1.6;
      jitter[i * 3 + 1] = (Math.random() - 0.5) * 1.6;
      jitter[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
      size[i] = 0.55 + Math.random() * 1.5;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aStream', new THREE.BufferAttribute(stream, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aJitter', new THREE.BufferAttribute(jitter, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime:     { value: 0 },
        uRadius:   { value: p.radius },
        uTheta:    { value: p.theta },
        uIncl:     { value: p.inclination },
        uNode:     { value: p.node },
        uDisrupt:  { value: 0 },
        uAlive:    { value: 1 },
        uBodySize: { value: p.size },
        uSpread:   { value: D.spread },
        uShear:    { value: D.shear },
        uBaseSize: { value: D.baseSize },
        uHorizon:  { value: CONFIG.planets.horizonRadius },
        uCool:     { value: new THREE.Vector3(...p.palette.a) },
        uHot:      { value: new THREE.Vector3(1.0, 0.94, 0.86) },
        uCamPos:   { value: new THREE.Vector3() },
        uShadowB:  { value: CONFIG.lensing.shadowRadius },
      },
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    group.add(points);
    return { p, material };
  });

  function update(time, camera) {
    for (const s of streams) {
      const u = s.material.uniforms;
      const p = s.p;
      u.uTime.value = time;
      u.uRadius.value = p.radius;
      u.uTheta.value = p.theta;
      u.uIncl.value = p.inclination;
      u.uNode.value = p.node;
      u.uBodySize.value = p.size;
      u.uDisrupt.value = p.disruption;
      // The stream outlives the body a little: keep it lit through the fade.
      u.uAlive.value = p.alive < 1 ? Math.max(p.alive, 0) : 1;
      u.uCool.value.set(...p.palette.a);
      u.uCamPos.value.copy(camera.position);
    }
  }

  return { group, update };
}
