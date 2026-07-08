// Whole-image color pass (M1). Operates directly in sRGB/gamma space —
// not physically accurate, but matches how photo-filter sliders feel.
// Every uniform defaults to 0 → identity (no-op), so the base image is
// untouched until a slider moves. All inputs are normalized to [-1, 1] by
// lib/adjustments.ts.
//
// This is now an intermediate pass writing an image-res FBO (M4): it does NOT
// flip — the final cinematic present pass (lut.ts) owns display orientation.
export const COLOR_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;

uniform float u_brightness;  // [-1, 1]  additive exposure
uniform float u_contrast;    // [-1, 1]  factor 1+x around mid-gray
uniform float u_temperature; // [-1, 1]  cool(-) <-> warm(+)
uniform float u_tint;        // [-1, 1]  green(-) <-> magenta(+)
uniform float u_saturation;  // [-1, 1]  factor 1+x around luma
uniform float u_shadowLift;  // [0, 1]   raise shadows only
uniform float u_highlight;   // [0, 1]   pull down blown highlights

out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec4 src = texture(u_image, v_uv);
  vec3 c = src.rgb;

  // 1. brightness (additive)
  c += u_brightness * 0.5;

  // 2. white balance
  c.r += u_temperature * 0.15;
  c.b -= u_temperature * 0.15;
  c.g -= u_tint * 0.15;

  // 3. tonal recovery — lift shadows / recover highlights, luma-weighted so
  //    each only touches its end of the range (identity at 0).
  float lt = dot(clamp(c, 0.0, 1.0), LUMA);
  c += u_shadowLift * 0.35 * (1.0 - smoothstep(0.0, 0.45, lt));
  c -= u_highlight * 0.35 * smoothstep(0.55, 1.0, lt);

  // 4. contrast around mid-gray
  c = (c - 0.5) * (1.0 + u_contrast) + 0.5;

  // 5. saturation around luma
  float l = dot(clamp(c, 0.0, 1.0), LUMA);
  c = mix(vec3(l), c, 1.0 + u_saturation);

  fragColor = vec4(clamp(c, 0.0, 1.0), src.a);
}
`;
