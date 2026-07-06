// Passthrough pass (M0): draw the image texture fit-contain into the canvas.
// GLSL ES 3.00. The full-screen quad uses fixed attribute locations 0 (pos)
// and 1 (uv) so a single VAO can be reused across every program later (M1+).

export const PASSTHROUGH_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_scale; // fit-contain letterbox scale in clip space

out vec2 v_uv;

void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * u_scale, 0.0, 1.0);
}
`;

export const PASSTHROUGH_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_image;
out vec4 fragColor;

void main() {
  fragColor = texture(u_image, v_uv);
}
`;
