// Skin beauty pass (M3). Applies only where the mask is white; every effect
// folds the mask into its amount so non-skin pixels (mask=0) are untouched and
// eyes/brows/lips/hair keep their detail. Identity at all-zero sliders.
export const SKIN_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image; // original
uniform sampler2D u_blur;  // bilateral-blurred (or original if smoothing off)
uniform sampler2D u_mask;  // skin mask, white = skin

uniform float u_smooth;   // [0,1]
uniform float u_whiten;   // [0,1]
uniform float u_even;     // [0,1]
uniform float u_redness;  // [0,1] reduce skin redness (B2)
uniform float u_brighten; // [0,1] natural skin relight (frequency-aware)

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

  // 3) redness reduction: shrink the red excess over the green/blue average,
  //    then restore luminance so only hue/blotches change, not brightness.
  float rAmt = u_redness * m;
  if (rAmt > 0.0) {
    float mn = (col.g + col.b) * 0.5;
    float excess = max(0.0, col.r - mn);
    vec3 red2 = vec3(col.r - excess * 0.5 * rAmt, col.g, col.b);
    float l0 = dot(col, LUMA);
    float l1 = dot(red2, LUMA);
    col = red2 * (l0 / max(1e-4, l1));
  }

  // 4) brighten ("Sáng da"): relight rather than repaint. The gain is computed
  //    from the LOW-FREQUENCY luminance (blur), never the pixel's own — so a
  //    dark pore gets the same gain as the skin around it and texture survives
  //    (frequency separation). Weighting: shadows lift most (evens the lighting),
  //    rolls off toward highlights so speculars keep their sparkle (no clipping).
  //    Multiplicative, so chroma ratios are preserved — no grey/white paint look.
  float bAmt = u_brighten * m;
  if (bAmt > 0.0) {
    float lLow = dot(blur, LUMA);                      // texture-free lighting estimate
    float rolloff = 1.0 - smoothstep(0.6, 0.95, lLow); // protect speculars/highlights
    float shadowBoost = 1.0 + (1.0 - lLow) * 0.7;      // dark regions lift ~1.7x more
    col *= 1.0 + bAmt * 0.28 * rolloff * shadowBoost;
  }

  // 5) whiten: gentle lift toward white (stronger in shadows, tapers
  //    near highlights) + a touch of desaturation. Capped so it won't look fake.
  float wAmt = u_whiten * m;
  col += wAmt * 0.18 * (1.0 - col);
  col = mix(col, vec3(dot(col, LUMA)), wAmt * 0.08);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
