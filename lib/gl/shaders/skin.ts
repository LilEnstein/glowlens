// Skin beauty pass (M3). Applies only where the mask is white; every effect
// folds the mask into its amount so non-skin pixels (mask=0) are untouched and
// eyes/brows/lips/hair keep their detail. Identity at all-zero sliders.
export const SKIN_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image; // original
uniform sampler2D u_blur;  // bilateral-blurred (or original if smoothing off)
uniform sampler2D u_mask;  // skin mask, white = skin

uniform float u_smooth; // [0,1]
uniform float u_whiten; // [0,1]
uniform float u_even;   // [0,1]

out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  float m = texture(u_mask, v_uv).r;
  vec3 base = texture(u_image, v_uv).rgb;
  vec3 blur = texture(u_blur, v_uv).rgb;

  // 1) smoothing: blend toward the edge-aware low-pass, then add back a hint
  //    of high-frequency so skin keeps texture (not plastic).
  float sAmt = u_smooth * m;
  vec3 col = mix(base, blur, sAmt);
  col += (base - blur) * (0.18 * sAmt);

  // 2) even tone: take chroma from the blurred neighbourhood at the current
  //    luminance → fades local redness/blotches without flattening shading.
  float eAmt = u_even * m;
  float lc = dot(col, LUMA);
  float lb = dot(blur, LUMA);
  col = mix(col, blur + (lc - lb), eAmt);

  // 3) whiten/brighten: gentle lift toward white (stronger in shadows, tapers
  //    near highlights) + a touch of desaturation. Capped so it won't look fake.
  float wAmt = u_whiten * m;
  col += wAmt * 0.18 * (1.0 - col);
  col = mix(col, vec3(dot(col, LUMA)), wAmt * 0.08);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
