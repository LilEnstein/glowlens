// Separable "bilateral-ish" blur (M3). Run twice (horizontal, then vertical)
// via u_step. Weights combine a spatial Gaussian with a range term on
// luminance, so it smooths blemishes but backs off across strong edges
// (nose/eye/lip boundaries) — a cheap detail-preserving low-pass for skin.
// 13 taps/pass. Kernel can shrink later if FPS drops (plan §9).
export const BLUR_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_step; // texel step along the blur axis, e.g. (1/w, 0)

out vec4 fragColor;

const int RADIUS = 6;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec3 center = texture(u_image, v_uv).rgb;
  float centerL = dot(center, LUMA);

  float sigmaS = float(RADIUS) * 0.5;
  float sigmaR = 0.12;

  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int i = -RADIUS; i <= RADIUS; i++) {
    float fi = float(i);
    vec3 s = texture(u_image, v_uv + u_step * fi).rgb;
    float dr = dot(s, LUMA) - centerL;
    float ws = exp(-(fi * fi) / (2.0 * sigmaS * sigmaS));
    float wr = exp(-(dr * dr) / (2.0 * sigmaR * sigmaR));
    float w = ws * wr;
    sum += s * w;
    wsum += w;
  }

  fragColor = vec4(sum / max(wsum, 1e-4), 1.0);
}
`;
