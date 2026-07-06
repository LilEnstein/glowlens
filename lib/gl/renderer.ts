import type { ColorParams, SkinParams } from "@/lib/adjustments";
import {
  createFramebuffer,
  createFullscreenQuad,
  createProgram,
  createTexture,
  deleteFramebuffer,
  type Framebuffer,
} from "./glUtils";
import { BLUR_FRAG } from "./shaders/blur";
import { COLOR_FRAG } from "./shaders/color";
import { FULLSCREEN_VERT } from "./shaders/fullscreen";
import { SKIN_FRAG } from "./shaders/skin";

const ZERO_COLOR: ColorParams = {
  brightness: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
};
const ZERO_SKIN: SkinParams = { smooth: 0, whiten: 0, even: 0 };

/**
 * GlRenderer — the full pipeline (plan §0.1, §3):
 *
 *   image ─(blur H)→(blur V)→ blurTex        [only if smoothing/even-tone > 0]
 *   image + blurTex + maskTex ─(skin)→ t     [only if a face mask + skin > 0]
 *   t ─(color)→ screen (fit-contain)
 *
 * Intermediate passes render into FBOs at image resolution with u_scale=(1,1);
 * only the final color pass letterboxes to the canvas. Passes are skipped when
 * their sliders are zero, so idle frames are cheap.
 */
export class GlRenderer {
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;

  private colorProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private skinProg: WebGLProgram;

  private tex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private imgW = 0;
  private imgH = 0;

  private fbos: Framebuffer[] = []; // [0],[1] = blur ping-pong; [2] = skin out
  private color: ColorParams = { ...ZERO_COLOR };
  private skin: SkinParams = { ...ZERO_SKIN };
  private zoom = 1;
  private panX = 0;
  private panY = 0;

  private u: {
    color: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      brightness: WebGLUniformLocation | null;
      contrast: WebGLUniformLocation | null;
      temperature: WebGLUniformLocation | null;
      tint: WebGLUniformLocation | null;
      saturation: WebGLUniformLocation | null;
    };
    blur: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      step: WebGLUniformLocation | null;
    };
    skin: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      blur: WebGLUniformLocation | null;
      mask: WebGLUniformLocation | null;
      smooth: WebGLUniformLocation | null;
      whiten: WebGLUniformLocation | null;
      even: WebGLUniformLocation | null;
    };
  };

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vao = createFullscreenQuad(gl);
    this.colorProg = createProgram(gl, FULLSCREEN_VERT, COLOR_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
    this.skinProg = createProgram(gl, FULLSCREEN_VERT, SKIN_FRAG);

    const loc = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
    this.u = {
      color: {
        scale: loc(this.colorProg, "u_scale"),
        pan: loc(this.colorProg, "u_pan"),
        image: loc(this.colorProg, "u_image"),
        brightness: loc(this.colorProg, "u_brightness"),
        contrast: loc(this.colorProg, "u_contrast"),
        temperature: loc(this.colorProg, "u_temperature"),
        tint: loc(this.colorProg, "u_tint"),
        saturation: loc(this.colorProg, "u_saturation"),
      },
      blur: {
        scale: loc(this.blurProg, "u_scale"),
        pan: loc(this.blurProg, "u_pan"),
        image: loc(this.blurProg, "u_image"),
        step: loc(this.blurProg, "u_step"),
      },
      skin: {
        scale: loc(this.skinProg, "u_scale"),
        pan: loc(this.skinProg, "u_pan"),
        image: loc(this.skinProg, "u_image"),
        blur: loc(this.skinProg, "u_blur"),
        mask: loc(this.skinProg, "u_mask"),
        smooth: loc(this.skinProg, "u_smooth"),
        whiten: loc(this.skinProg, "u_whiten"),
        even: loc(this.skinProg, "u_even"),
      },
    };
  }

  setImage(bitmap: ImageBitmap): void {
    if (this.tex) this.gl.deleteTexture(this.tex);
    this.tex = createTexture(this.gl, bitmap);
    if (this.imgW !== bitmap.width || this.imgH !== bitmap.height) {
      this.imgW = bitmap.width;
      this.imgH = bitmap.height;
      this.resizeFbos();
    }
  }

  clearImage(): void {
    if (this.tex) {
      this.gl.deleteTexture(this.tex);
      this.tex = null;
    }
    this.imgW = 0;
    this.imgH = 0;
  }

  setMask(source: TexImageSource | null): void {
    if (this.maskTex) {
      this.gl.deleteTexture(this.maskTex);
      this.maskTex = null;
    }
    if (source) this.maskTex = createTexture(this.gl, source);
  }

  setColorParams(params: ColorParams): void {
    this.color = params;
  }

  setSkinParams(params: SkinParams): void {
    this.skin = params;
  }

  /** View transform for the final display pass (does not affect processing). */
  setViewParams(zoom: number, panX: number, panY: number): void {
    this.zoom = zoom;
    this.panX = panX;
    this.panY = panY;
  }

  private resizeFbos(): void {
    const gl = this.gl;
    for (const f of this.fbos) deleteFramebuffer(gl, f);
    this.fbos = [];
    if (this.imgW > 0 && this.imgH > 0) {
      for (let i = 0; i < 3; i++) {
        this.fbos.push(createFramebuffer(gl, this.imgW, this.imgH));
      }
    }
  }

  /** Draw the bound quad into `target` (null = screen) at the given size. */
  private drawInto(target: Framebuffer | null, w: number, h: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Render one frame at the given drawing-buffer size (device pixels). */
  render(viewW: number, viewH: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, viewW, viewH);
    gl.clearColor(0.067, 0.067, 0.067, 1); // ~#111
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!this.tex || this.imgW === 0 || this.imgH === 0) return;

    gl.bindVertexArray(this.vao);

    let colorInput = this.tex;

    const skinNeeded =
      !!this.maskTex &&
      this.fbos.length === 3 &&
      (this.skin.smooth > 0 || this.skin.whiten > 0 || this.skin.even > 0);

    if (skinNeeded) {
      // Blur is only required for smoothing / even-tone; whiten alone skips it.
      let blurTex = this.tex;
      if (this.skin.smooth > 0 || this.skin.even > 0) {
        gl.useProgram(this.blurProg);
        gl.uniform2f(this.u.blur.scale, 1, 1);
        gl.uniform2f(this.u.blur.pan, 0, 0);
        gl.uniform1i(this.u.blur.image, 0);
        // horizontal: image -> fbo0
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.uniform2f(this.u.blur.step, 1 / this.imgW, 0);
        this.drawInto(this.fbos[0], this.imgW, this.imgH);
        // vertical: fbo0 -> fbo1
        gl.bindTexture(gl.TEXTURE_2D, this.fbos[0].tex);
        gl.uniform2f(this.u.blur.step, 0, 1 / this.imgH);
        this.drawInto(this.fbos[1], this.imgW, this.imgH);
        blurTex = this.fbos[1].tex;
      }

      // skin: image(0) + blur(1) + mask(2) -> fbo2
      gl.useProgram(this.skinProg);
      gl.uniform2f(this.u.skin.scale, 1, 1);
      gl.uniform2f(this.u.skin.pan, 0, 0);
      gl.uniform1i(this.u.skin.image, 0);
      gl.uniform1i(this.u.skin.blur, 1);
      gl.uniform1i(this.u.skin.mask, 2);
      gl.uniform1f(this.u.skin.smooth, this.skin.smooth);
      gl.uniform1f(this.u.skin.whiten, this.skin.whiten);
      gl.uniform1f(this.u.skin.even, this.skin.even);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, blurTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      this.drawInto(this.fbos[2], this.imgW, this.imgH);
      colorInput = this.fbos[2].tex;
    }

    // color -> screen (fit-contain letterbox, then zoom + clamped pan)
    const canvasAspect = viewW / viewH;
    const imgAspect = this.imgW / this.imgH;
    let sx = 1;
    let sy = 1;
    if (imgAspect > canvasAspect) sy = canvasAspect / imgAspect;
    else sx = imgAspect / canvasAspect;

    const zx = sx * this.zoom;
    const zy = sy * this.zoom;
    // clamp pan so you can't drag past the image edge (0 at zoom 1)
    const maxPanX = Math.max(0, zx - sx);
    const maxPanY = Math.max(0, zy - sy);
    const px = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    const py = Math.max(-maxPanY, Math.min(maxPanY, this.panY));

    gl.useProgram(this.colorProg);
    gl.uniform2f(this.u.color.scale, zx, zy);
    gl.uniform2f(this.u.color.pan, px, py);
    gl.uniform1i(this.u.color.image, 0);
    gl.uniform1f(this.u.color.brightness, this.color.brightness);
    gl.uniform1f(this.u.color.contrast, this.color.contrast);
    gl.uniform1f(this.u.color.temperature, this.color.temperature);
    gl.uniform1f(this.u.color.tint, this.color.tint);
    gl.uniform1f(this.u.color.saturation, this.color.saturation);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, colorInput);
    this.drawInto(null, viewW, viewH);

    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.maskTex) gl.deleteTexture(this.maskTex);
    for (const f of this.fbos) deleteFramebuffer(gl, f);
    gl.deleteProgram(this.colorProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.skinProg);
    gl.deleteVertexArray(this.vao);
    this.tex = null;
    this.maskTex = null;
    this.fbos = [];
  }
}
