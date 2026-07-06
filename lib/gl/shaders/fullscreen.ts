// Shared vertex shader for every full-screen pass.
// Draws the quad scaled by u_scale (fit-contain letterbox in clip space)
// and passes uv through. Fixed attribute locations 0 (pos) / 1 (uv) match
// the single reusable VAO from glUtils.
export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_scale;

out vec2 v_uv;

void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * u_scale, 0.0, 1.0);
}
`;
