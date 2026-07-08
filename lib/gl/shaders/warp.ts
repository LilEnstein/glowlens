/** Max deformation fields per frame (shader uniform array size). ~14 per face. */
export const MAX_WARP_FIELDS = 64;

// Geometry warp pass (G1). Inverse-mapped local deformation fields built from
// face landmarks (lib/face/warpFields.ts): radial scale (eye enlarge) and
// directional shift (nose slim/lift, face slim, V-line chin). Runs at image
// resolution AFTER every masked pass so skin/part masks stay aligned with the
// pixels they were applied to. Distances use aspect-corrected units (x·aspect)
// so fields are circular in image space; radius/strength are in y-units
// (fractions of image height). Identity when u_count == 0 (pass is skipped).
export const WARP_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;
uniform float u_aspect; // imgW / imgH
uniform int u_count;
uniform vec4 u_fieldA[${MAX_WARP_FIELDS}]; // cx, cy (uv) · radius, strength (y-units)
uniform vec4 u_fieldB[${MAX_WARP_FIELDS}]; // dir.xy (unit, aspect-corrected) · type · 0

out vec4 fragColor;

void main() {
  vec2 uv = v_uv;
  for (int i = 0; i < ${MAX_WARP_FIELDS}; i++) {
    if (i >= u_count) break;
    vec4 A = u_fieldA[i];
    vec2 d = vec2((uv.x - A.x) * u_aspect, uv.y - A.y);
    float t2 = dot(d, d) / (A.z * A.z); // (dist/radius)^2
    if (t2 >= 1.0) continue;
    float f = 1.0 - t2; // falloff (1 - t^2)^2: 1 at centre, smooth 0 at edge
    f *= f;
    vec4 B = u_fieldB[i];
    if (B.z < 0.5) {
      // radial: sample toward the centre = magnify content (strength < 0 shrinks)
      uv += (A.xy - uv) * (A.w * f);
    } else {
      // shift: content appears moved along +dir by strength·falloff
      uv -= vec2(B.x / u_aspect, B.y) * (A.w * f);
    }
  }
  fragColor = texture(u_image, uv);
}
`;
