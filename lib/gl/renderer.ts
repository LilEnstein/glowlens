import type { ColorParams } from "@/lib/adjustments";
import {
  createFullscreenQuad,
  createImageTexture,
  createProgram,
} from "./glUtils";
import { COLOR_FRAG } from "./shaders/color";
import { FULLSCREEN_VERT } from "./shaders/fullscreen";

const ZERO_COLOR: ColorParams = {
  brightness: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
};

/**
 * GlRenderer — M1: single whole-image color pass drawn fit-contain to the
 * canvas, driven by uniforms updated every rAF frame.
 *
 * This is the seed of the multi-pass pipeline (plan §0.1). M3 introduces the
 * blur/skin passes with FBO ping-pong; M4 adds the LUT/cinematic pass. The
 * quad VAO, helpers, and uniform-update pattern are shaped to grow into that.
 */
export class GlRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture | null = null;
  private imgW = 0;
  private imgH = 0;
  private color: ColorParams = { ...ZERO_COLOR };

  private u: {
    scale: WebGLUniformLocation | null;
    image: WebGLUniformLocation | null;
    brightness: WebGLUniformLocation | null;
    contrast: WebGLUniformLocation | null;
    temperature: WebGLUniformLocation | null;
    tint: WebGLUniformLocation | null;
    saturation: WebGLUniformLocation | null;
  };

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, FULLSCREEN_VERT, COLOR_FRAG);
    this.vao = createFullscreenQuad(gl);
    this.u = {
      scale: gl.getUniformLocation(this.program, "u_scale"),
      image: gl.getUniformLocation(this.program, "u_image"),
      brightness: gl.getUniformLocation(this.program, "u_brightness"),
      contrast: gl.getUniformLocation(this.program, "u_contrast"),
      temperature: gl.getUniformLocation(this.program, "u_temperature"),
      tint: gl.getUniformLocation(this.program, "u_tint"),
      saturation: gl.getUniformLocation(this.program, "u_saturation"),
    };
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

  setColorParams(params: ColorParams): void {
    this.color = params;
  }

  /** Render one frame at the given drawing-buffer size (device pixels). */
  render(viewW: number, viewH: number): void {
    const gl = this.gl;
    gl.viewport(0, 0, viewW, viewH);
    gl.clearColor(0.067, 0.067, 0.067, 1); // ~#111
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!this.tex || this.imgW === 0 || this.imgH === 0) return;

    // Fit-contain: scale the quad so the image fits, preserving aspect ratio.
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

    gl.uniform1i(this.u.image, 0);
    gl.uniform2f(this.u.scale, sx, sy);
    gl.uniform1f(this.u.brightness, this.color.brightness);
    gl.uniform1f(this.u.contrast, this.color.contrast);
    gl.uniform1f(this.u.temperature, this.color.temperature);
    gl.uniform1f(this.u.tint, this.color.tint);
    gl.uniform1f(this.u.saturation, this.color.saturation);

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
