import {
  createFullscreenQuad,
  createImageTexture,
  createProgram,
} from "./glUtils";
import { PASSTHROUGH_FRAG, PASSTHROUGH_VERT } from "./shaders/passthrough";

/**
 * GlRenderer — M0: a single passthrough pass that draws the image texture
 * fit-contain into the canvas.
 *
 * This is intentionally the seed of the multi-pass pipeline from the plan
 * (§0.1). M1 adds the color pass + rAF loop; M3 adds blur/skin passes with
 * FBO ping-pong; M4 adds LUT/cinematic. The quad VAO and helpers are already
 * shaped to be reused across those passes.
 */
export class GlRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture | null = null;
  private imgW = 0;
  private imgH = 0;
  private uScale: WebGLUniformLocation | null;
  private uImage: WebGLUniformLocation | null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, PASSTHROUGH_VERT, PASSTHROUGH_FRAG);
    this.vao = createFullscreenQuad(gl);
    this.uScale = gl.getUniformLocation(this.program, "u_scale");
    this.uImage = gl.getUniformLocation(this.program, "u_image");
  }

  setImage(bitmap: ImageBitmap): void {
    if (this.tex) this.gl.deleteTexture(this.tex);
    this.tex = createImageTexture(this.gl, bitmap);
    this.imgW = bitmap.width;
    this.imgH = bitmap.height;
  }

  clearImage(): void {
    if (this.tex) {
      this.gl.deleteTexture(this.tex);
      this.tex = null;
    }
    this.imgW = 0;
    this.imgH = 0;
  }

  /** Render one frame at the given drawing-buffer size (device pixels). */
  render(viewW: number, viewH: number): void {
    const gl = this.gl;
    gl.viewport(0, 0, viewW, viewH);
    gl.clearColor(0.067, 0.067, 0.067, 1); // ~#111
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!this.tex || this.imgW === 0 || this.imgH === 0) return;

    // Fit-contain: scale the quad so the image fits within the canvas,
    // preserving aspect ratio (letterboxed by the clear color).
    const canvasAspect = viewW / viewH;
    const imgAspect = this.imgW / this.imgH;
    let sx = 1;
    let sy = 1;
    if (imgAspect > canvasAspect) {
      sy = canvasAspect / imgAspect;
    } else {
      sx = imgAspect / canvasAspect;
    }

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.uImage, 0);
    gl.uniform2f(this.uScale, sx, sy);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    if (this.tex) gl.deleteTexture(this.tex);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    this.tex = null;
  }
}
