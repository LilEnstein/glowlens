/** Minimal WebGL2 helpers shared by the renderer. */

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Không tạo được shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Biên dịch shader lỗi: ${info}`);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
  const program = gl.createProgram();
  if (!program) throw new Error("Không tạo được program.");
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Link program lỗi: ${info}`);
  }
  return program;
}

/**
 * A unit full-screen quad (triangle strip) with interleaved pos+uv.
 * Attribute locations are fixed (0 = pos, 1 = uv) to match the shaders, so
 * this single VAO works for every pass/program.
 */
export function createFullscreenQuad(
  gl: WebGL2RenderingContext
): WebGLVertexArrayObject {
  // prettier-ignore
  const data = new Float32Array([
    // pos      uv
    -1, -1,     0, 0,
     1, -1,     1, 0,
    -1,  1,     0, 1,
     1,  1,     1, 1,
  ]);
  const vao = gl.createVertexArray();
  if (!vao) throw new Error("Không tạo được VAO.");
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = 4 * 4; // 4 floats * 4 bytes
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 2 * 4);
  gl.bindVertexArray(null);
  return vao;
}

/**
 * Create a texture from any image source (ImageBitmap, canvas, …).
 *
 * We upload RAW (no UNPACK_FLIP_Y) because that flag is unreliable for
 * ImageBitmap across browsers. Orientation is handled deterministically in the
 * final color pass instead (color.ts flips v). Image and mask upload the same
 * way, so identical uv samples the same location in both (mask alignment).
 */
export function createTexture(
  gl: WebGL2RenderingContext,
  source: TexImageSource,
  flipY = false
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("Không tạo được texture.");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export interface Framebuffer {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

/** Offscreen render target (RGBA8, LINEAR, clamp) for intermediate passes. */
export function createFramebuffer(
  gl: WebGL2RenderingContext,
  width: number,
  height: number
): Framebuffer {
  const tex = gl.createTexture();
  if (!tex) throw new Error("Không tạo được texture cho FBO.");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    width,
    height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  if (!fbo) throw new Error("Không tạo được framebuffer.");
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex,
    0
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, width, height };
}

export function deleteFramebuffer(
  gl: WebGL2RenderingContext,
  f: Framebuffer
): void {
  gl.deleteTexture(f.tex);
  gl.deleteFramebuffer(f.fbo);
}
