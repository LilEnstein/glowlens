// Cinematic present pass (M4) — the single final pass to the screen.
//
// It is also the one place the image is flipped for display (v → 1-v), so every
// intermediate pass (blur/skin/color) works in raw texture orientation. The flip
// is gated by u_flip so the export path (M6) can render this same pass into an FBO
// in raw orientation (u_flip=0) — readPixels + putImageData then comes out upright.
// Letterbox + zoom/pan come from the vertex shader's u_scale/u_pan. On top it applies, in
// order: 3D-LUT grade → vignette → film grain. All three are identity at zero /
// no LUT bound, so with cinematic sliders at 0 this is a plain letterboxed blit.
export const LUT_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image; // processed image (raw orientation)
uniform sampler2D u_lut;   // 512x512 tiled 64^3 LUT
uniform float u_hasLut;    // 1 if a LUT texture is bound
uniform float u_lutAmount; // [0,1] mix original -> graded
uniform float u_vignette;  // [0,1]
uniform float u_grain;     // [0,1]
uniform float u_seed;      // per-image grain offset (keeps it stable per frame)
uniform float u_flip;      // 1 = flip v for on-screen display; 0 = raw (export)

out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// Classic tiled-LUT lookup: blue picks a 64x64 cell in an 8x8 grid, red/green
// index within the cell, with linear blend between the two nearest blue slices.
vec3 lutLookup(vec3 c) {
  float b = clamp(c.b, 0.0, 1.0) * 63.0;
  float bLo = floor(b);
  float bHi = ceil(b);
  vec2 cellLo = vec2(mod(bLo, 8.0), floor(bLo / 8.0));
  vec2 cellHi = vec2(mod(bHi, 8.0), floor(bHi / 8.0));
  vec2 uvIn = vec2(0.5 / 512.0 + (0.125 - 1.0 / 512.0) * clamp(c.r, 0.0, 1.0),
                   0.5 / 512.0 + (0.125 - 1.0 / 512.0) * clamp(c.g, 0.0, 1.0));
  vec3 lo = texture(u_lut, cellLo * 0.125 + uvIn).rgb;
  vec3 hi = texture(u_lut, cellHi * 0.125 + uvIn).rgb;
  return mix(lo, hi, fract(b));
}

// Cheap stable hash for grain.
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vec2(v_uv.x, mix(v_uv.y, 1.0 - v_uv.y, u_flip)); // display flip (single source of truth)
  vec3 c = texture(u_image, uv).rgb;

  if (u_hasLut > 0.5 && u_lutAmount > 0.0) {
    c = mix(c, lutLookup(c), u_lutAmount);
  }

  if (u_vignette > 0.0) {
    vec2 d = v_uv - 0.5;
    float r = dot(d, d) * 2.0;            // ~0 center → ~1 corners
    float v = 1.0 - u_vignette * 0.9 * smoothstep(0.2, 1.0, r);
    c *= v;
  }

  if (u_grain > 0.0) {
    // monochrome grain, slightly stronger in midtones (like film)
    float n = hash(v_uv * 1024.0 + u_seed) - 0.5;
    float l = dot(c, LUMA);
    float mid = 1.0 - abs(l - 0.5) * 1.4;
    c += n * u_grain * 0.11 * clamp(mid, 0.2, 1.0);
  }

  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
