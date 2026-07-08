// Makeup pass (B4). Paints lipstick, blush, eyeshadow and eyeliner into their
// landmark part regions. Each colour is applied at the base pixel's luminance so
// the skin's shading/texture shows through (not a flat sticker). Identity when
// every amount is 0. Intermediate pass (raw orientation).
export const MAKEUP_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;
uniform sampler2D u_partsA; // r lips
uniform sampler2D u_partsB; // r cheeks
uniform sampler2D u_partsC; // r lid  g lash

uniform vec3 u_lipColor;    uniform float u_lipAmt;
uniform vec3 u_blushColor;  uniform float u_blushAmt;
uniform vec3 u_shadowColor; uniform float u_shadowAmt;
uniform float u_linerAmt;

out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// Tint the base toward the makeup colour while preserving the base luminance,
// blended by coverage. Keeps facial shading under the makeup.
vec3 tint(vec3 base, vec3 color, float cov) {
  float l = dot(base, LUMA);
  vec3 at = color * (l / max(1e-3, dot(color, LUMA)));
  return mix(base, clamp(at, 0.0, 1.0), clamp(cov, 0.0, 1.0));
}

void main() {
  vec3 col = texture(u_image, v_uv).rgb;
  float lips = texture(u_partsA, v_uv).r;
  float cheeks = texture(u_partsB, v_uv).r;
  float lid = texture(u_partsC, v_uv).r;
  float lash = texture(u_partsC, v_uv).g;

  if (u_blushAmt > 0.0) col = tint(col, u_blushColor, cheeks * u_blushAmt * 0.5);
  if (u_shadowAmt > 0.0) col = tint(col, u_shadowColor, lid * u_shadowAmt * 0.6);

  if (u_lipAmt > 0.0) {
    col = tint(col, u_lipColor, lips * u_lipAmt * 0.8);
    // soft gloss: lift the already-bright part of the lips
    float l = dot(col, LUMA);
    col += lips * u_lipAmt * smoothstep(0.6, 0.9, l) * 0.16;
  }

  if (u_linerAmt > 0.0) {
    col = mix(col, col * 0.14, lash * u_linerAmt);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
