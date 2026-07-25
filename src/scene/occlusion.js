/**
 * Shared GLSL: shadow occlusion for solid geometry.
 *
 * The black hole itself is drawn by a fullscreen shader that writes no depth,
 * so ordinary meshes (planets, rings, debris) would happily render *on top of*
 * the shadow even when they are physically behind it. This snippet gives every
 * such shader a cheap analytic occlusion test.
 *
 * For a world-space point P seen from the camera C, we walk the straight
 * segment C→P and find its closest approach to the origin (the hole). If that
 * closest approach happens *between* the camera and the point, and its impact
 * parameter b is smaller than the apparent shadow radius, the point sits behind
 * the shadow and is hidden.
 *
 * The apparent radius of a Schwarzschild shadow is b = 3√3/2 ≈ 2.598 rs — the
 * photon-sphere impact parameter — which is why SHADOW_B defaults to 2.6.
 *
 * The edge is smoothstepped rather than hard-cut: light bending around the rim
 * really does smear the boundary, and it saves us from aliasing the silhouette.
 */
export const OCCLUSION_GLSL = /* glsl */ `
  // 1.0 = fully visible, 0.0 = swallowed by the shadow
  float shadowVisibility(vec3 p, vec3 camPos, float shadowB) {
    vec3 d = p - camPos;
    float L = length(d);
    if (L < 1e-4) return 1.0;
    d /= L;

    // parameter of closest approach to the origin along the view segment
    float tc = dot(-camPos, d);
    if (tc <= 0.0 || tc >= L) return 1.0;   // hole is not between us and P

    float b = length(camPos + d * tc);      // impact parameter
    return smoothstep(shadowB * 0.90, shadowB * 1.10, b);
  }

  // Gravitational redshift / dimming for matter deep in the potential well.
  // Not a full ray trace — just the 1/√(1 − rs/r) falloff applied to emission,
  // which is what actually reads on screen: things go dark and red as they
  // approach the horizon.
  vec3 redshift(vec3 col, float r) {
    float g = sqrt(max(1.0 - 1.0 / max(r, 1.02), 0.0));  // 0 at horizon, →1 far
    col *= mix(vec3(0.85, 0.30, 0.12), vec3(1.0), g);    // redden
    return col * (0.25 + 0.75 * g);                      // and dim
  }
`;
