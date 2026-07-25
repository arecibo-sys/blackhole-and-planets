/**
 * Entry point — wires renderer, scene modules, camera, and post pipeline.
 *
 * Architecture:
 *   config.js            all tunable parameters
 *   scene/blackhole.js   fullscreen geodesic ray-marching shader
 *                        (lensing, shadow, accretion disk, star field)
 *   scene/orbits.js      orbital state of the doomed planetary system
 *   scene/planets.js     the worlds and their rings, tidally deformed
 *   scene/debris.js      two-armed tidal streams shed by each world
 *   scene/occlusion.js   shared GLSL: hide geometry behind the shadow
 *   scene/particles.js   GPU-animated infalling dust (single draw call)
 *   scene/camera.js      smoothed cinematic orbit
 *   post/composer.js     bloom → grade → ACES tone map
 *   ui/readout.js        live per-world status table
 *
 * Draw order matters: the black hole shader writes no depth and draws first
 * (renderOrder −1); the planets are ordinary depth-tested geometry composited
 * over it; the additive dust and debris go last.
 */
import * as THREE from 'three';
import { createBlackHole } from './scene/blackhole.js';
import { createParticles } from './scene/particles.js';
import { createSystem } from './scene/orbits.js';
import { createPlanets } from './scene/planets.js';
import { createDebris } from './scene/debris.js';
import { createCinematicCamera } from './scene/camera.js';
import { createComposer } from './post/composer.js';
import { createAmbientAudio } from './audio.js';
import { createReadout } from './ui/readout.js';

const renderer = new THREE.WebGLRenderer({
  antialias: false, // the geodesic shader supersamples poorly; bloom + dither hide aliasing
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
// Cap pixel ratio: the lensing shader is fragment-bound, and >1.5x DPR
// buys little visible quality for a large fill-rate cost.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const { camera, update: updateCamera } = createCinematicCamera(
  window.innerWidth / window.innerHeight, renderer.domElement);

const blackHole = createBlackHole();
scene.add(blackHole.mesh);

const system = createSystem();

const planets = createPlanets(system);
planets.group.renderOrder = 0;
scene.add(planets.group);

const debris = createDebris(system);
debris.group.renderOrder = 1;
scene.add(debris.group);

const particles = createParticles();
particles.points.renderOrder = 2;
scene.add(particles.points);

const readout = createReadout(system, document.getElementById('readout'));

const post = createComposer(renderer, scene, camera);

// ── ambient audio: starts on first gesture, speaker button toggles ──────
const audio = createAmbientAudio();
// not {once}: iOS re-suspends the context (tab switch, lock screen),
// and start() doubles as a resume on every gesture
window.addEventListener('pointerdown', () => audio.start());
window.addEventListener('keydown', () => audio.start());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) audio.start();
});

const soundBtn = document.getElementById('sound');
soundBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.start();
  const nowMuted = audio.toggle();
  soundBtn.textContent = nowMuted ? '🔇' : '🔊';
  soundBtn.title = nowMuted ? 'unmute' : 'mute';
});

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post.composer.setSize(w, h);
});

const clock = new THREE.Clock();
let elapsed = 0;

renderer.setAnimationLoop(() => {
  // clamp dt so a background-tab pause doesn't lurch the camera
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  updateCamera(elapsed, dt);
  blackHole.update(elapsed, camera);
  system.update(dt);
  planets.update(elapsed, camera);
  debris.update(elapsed, camera);
  particles.update(elapsed);
  readout.update(dt);
  post.update(elapsed);

  post.composer.render();
});
