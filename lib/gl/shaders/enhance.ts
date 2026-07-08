// Detail-enhancement pass (B3). Reads the landmark part masks + hair coverage
// and, only inside each region, sharpens/contrasts eyes, pops lip colour, and
// adds hair sheen. Identity at all-zero. Intermediate pass (raw orientation).
export const ENHANCE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;
uniform sampler2D u_partsA; // r lips  g eye-opening  b iris
uniform sampler2D u_partsB; // r cheeks  g brows  b teeth
uniform sampler2D u_hair;   // r hair coverage
uniform vec2 u_texel;       // 1/width, 1/height
uniform float u_eye;   // [0,1]
uniform float u_lip;   // [0,1]
uniform float u_hairAmt; // [0,1]

out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 unsharp(vec2 uv, float amt) {
  vec3 c = texture(u_image, uv).rgb;
  vec3 blur = (texture(u_image, uv + vec2(u_texel.x, 0.0)).rgb +
               texture(u_image, uv - vec2(u_texel.x, 0.0)).rgb +
               texture(u_image, uv + vec2(0.0, u_texel.y)).rgb +
               texture(u_image, uv - vec2(0.0, u_texel.y)).rgb) * 0.25;
  return c + (c - blur) * amt;
}

void main() {
  vec3 col = texture(u_image, v_uv).rgb;
  vec4 a = texture(u_partsA, v_uv);
  float lips = a.r;
  float eyes = a.g;
  float iris = a.b;
  float teeth = texture(u_partsB, v_uv).b;
  float hair = texture(u_hair, v_uv).r;

  // Eyes: sharpen + contrast the iris; brighten the sclera (eye minus iris) and
  // teeth a touch. All bounded so it stays believable.
  if (u_eye > 0.0) {
    float sclera = clamp(eyes - iris, 0.0, 1.0);
    vec3 sharp = unsharp(v_uv, u_eye * 1.1);
    vec3 irisC = (sharp - 0.5) * (1.0 + 0.28 * u_eye) + 0.5;
    col = mix(col, irisC, iris);
    float wl = dot(col, LUMA);
    col = mix(col, vec3(min(1.0, wl + 0.10)), sclera * u_eye * 0.5);
    col = mix(col, vec3(min(1.0, wl + 0.08)), teeth * u_eye * 0.4);
  }

  // Lips: richer colour + a little definition.
  if (u_lip > 0.0) {
    float ll = dot(col, LUMA);
    vec3 sat = mix(vec3(ll), col, 1.0 + 0.5 * u_lip);
    vec3 shp = unsharp(v_uv, u_lip * 0.5);
    col = mix(col, mix(sat, shp, 0.3), lips);
  }

  // Hair: contrast + a soft sheen on the already-bright strands.
  if (u_hairAmt > 0.0) {
    vec3 hc = (col - 0.5) * (1.0 + 0.3 * u_hairAmt) + 0.5;
    float hl = smoothstep(0.5, 0.85, dot(col, LUMA));
    hc += hl * 0.12 * u_hairAmt;
    col = mix(col, hc, hair);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
