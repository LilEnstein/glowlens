import type {
  CinematicParams,
  ColorParams,
  EnhanceParams,
  SkinParams,
} from "@/lib/adjustments";
import type { MakeupParams } from "@/lib/makeup";
import type { WarpFieldPack } from "@/lib/face/warpFields";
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
import { ENHANCE_FRAG } from "./shaders/enhance";
import { FULLSCREEN_VERT } from "./shaders/fullscreen";
import { LUT_FRAG } from "./shaders/lut";
import { MAKEUP_FRAG } from "./shaders/makeup";
import { SKIN_FRAG } from "./shaders/skin";
import { WARP_FRAG } from "./shaders/warp";

const ZERO_COLOR: ColorParams = {
  brightness: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  shadowLift: 0,
  highlight: 0,
};
const ZERO_SKIN: SkinParams = {
  smooth: 0,
  whiten: 0,
  even: 0,
  redness: 0,
  brighten: 0,
};
const ZERO_ENHANCE: EnhanceParams = { eye: 0, lip: 0, hair: 0 };
const ZERO_MAKEUP: MakeupParams = {
  lip: [0, 0, 0],
  lipAmt: 0,
  blush: [0, 0, 0],
  blushAmt: 0,
  shadow: [0, 0, 0],
  shadowAmt: 0,
  linerAmt: 0,
};
const ZERO_CINE: CinematicParams = { lutAmount: 0, vignette: 0, grain: 0 };

/**
 * GlRenderer — the full multi-pass pipeline (plan §0.1, §3):
 *
 *   image ─(blur H)→(blur V)→ blurTex          [only if smoothing/even-tone > 0]
 *   image + blurTex + maskTex ─(skin)→ t0       [only if a face mask + skin > 0]
 *   t0 ─(color)→ t1                             [only if a color slider ≠ 0]
 *   t1 ─(warp)→ t2                              [only if geometry fields set — G1;
 *                                                last so masks stay pixel-aligned]
 *   t2 ─(lut/cinematic present)→ screen         [always: flip + letterbox + LUT]
 *
 * Intermediate passes render into FBOs at image resolution (u_scale=1). Only the
 * final present pass flips for display and letterboxes/zoom/pans to the canvas.
 * Passes are skipped when their inputs are neutral, so idle frames are cheap.
 */
export class GlRenderer {
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;

  private colorProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private skinProg: WebGLProgram;
  private enhanceProg: WebGLProgram;
  private makeupProg: WebGLProgram;
  private warpProg: WebGLProgram;
  private lutProg: WebGLProgram;

  private tex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private partsATex: WebGLTexture | null = null;
  private partsBTex: WebGLTexture | null = null;
  private partsCTex: WebGLTexture | null = null;
  private hairTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture | null = null;
  private blackTex: WebGLTexture; // 1×1 fallback so passes can always bind
  private imgW = 0;
  private imgH = 0;

  // [0],[1] blur ping-pong; [2] skin; [3] color; [4] enhance; [5] makeup; [6] warp
  private fbos: Framebuffer[] = [];
  private lastFbo: Framebuffer | null = null; // FBO the last processed tex lives in
  private color: ColorParams = { ...ZERO_COLOR };
  private skin: SkinParams = { ...ZERO_SKIN };
  private enhance: EnhanceParams = { ...ZERO_ENHANCE };
  private makeup: MakeupParams = { ...ZERO_MAKEUP };
  private warp: WarpFieldPack | null = null;
  private cine: CinematicParams = { ...ZERO_CINE };
  private grainSeed = 0;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  // Scales the fixed-tap kernels (blur, enhance unsharp) so their radius covers
  // the same image fraction regardless of the base texture's resolution. 1 for
  // the live preview; set to full/preview during export so the smoothing and
  // sharpening match what the user tuned on the preview (M6).
  private detailScale = 1;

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
      shadowLift: WebGLUniformLocation | null;
      highlight: WebGLUniformLocation | null;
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
      redness: WebGLUniformLocation | null;
      brighten: WebGLUniformLocation | null;
    };
    enhance: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      partsA: WebGLUniformLocation | null;
      partsB: WebGLUniformLocation | null;
      hair: WebGLUniformLocation | null;
      texel: WebGLUniformLocation | null;
      eye: WebGLUniformLocation | null;
      lip: WebGLUniformLocation | null;
      hairAmt: WebGLUniformLocation | null;
    };
    makeup: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      partsA: WebGLUniformLocation | null;
      partsB: WebGLUniformLocation | null;
      partsC: WebGLUniformLocation | null;
      lipColor: WebGLUniformLocation | null;
      lipAmt: WebGLUniformLocation | null;
      blushColor: WebGLUniformLocation | null;
      blushAmt: WebGLUniformLocation | null;
      shadowColor: WebGLUniformLocation | null;
      shadowAmt: WebGLUniformLocation | null;
      linerAmt: WebGLUniformLocation | null;
    };
    warp: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      aspect: WebGLUniformLocation | null;
      count: WebGLUniformLocation | null;
      fieldA: WebGLUniformLocation | null;
      fieldB: WebGLUniformLocation | null;
    };
    lut: {
      scale: WebGLUniformLocation | null;
      pan: WebGLUniformLocation | null;
      image: WebGLUniformLocation | null;
      lut: WebGLUniformLocation | null;
      hasLut: WebGLUniformLocation | null;
      lutAmount: WebGLUniformLocation | null;
      vignette: WebGLUniformLocation | null;
      grain: WebGLUniformLocation | null;
      seed: WebGLUniformLocation | null;
      flip: WebGLUniformLocation | null;
    };
  };

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vao = createFullscreenQuad(gl);
    this.colorProg = createProgram(gl, FULLSCREEN_VERT, COLOR_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
    this.skinProg = createProgram(gl, FULLSCREEN_VERT, SKIN_FRAG);
    this.enhanceProg = createProgram(gl, FULLSCREEN_VERT, ENHANCE_FRAG);
    this.makeupProg = createProgram(gl, FULLSCREEN_VERT, MAKEUP_FRAG);
    this.warpProg = createProgram(gl, FULLSCREEN_VERT, WARP_FRAG);
    this.lutProg = createProgram(gl, FULLSCREEN_VERT, LUT_FRAG);
    this.blackTex = this.makeBlackTexture();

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
        shadowLift: loc(this.colorProg, "u_shadowLift"),
        highlight: loc(this.colorProg, "u_highlight"),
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
        redness: loc(this.skinProg, "u_redness"),
        brighten: loc(this.skinProg, "u_brighten"),
      },
      enhance: {
        scale: loc(this.enhanceProg, "u_scale"),
        pan: loc(this.enhanceProg, "u_pan"),
        image: loc(this.enhanceProg, "u_image"),
        partsA: loc(this.enhanceProg, "u_partsA"),
        partsB: loc(this.enhanceProg, "u_partsB"),
        hair: loc(this.enhanceProg, "u_hair"),
        texel: loc(this.enhanceProg, "u_texel"),
        eye: loc(this.enhanceProg, "u_eye"),
        lip: loc(this.enhanceProg, "u_lip"),
        hairAmt: loc(this.enhanceProg, "u_hairAmt"),
      },
      makeup: {
        scale: loc(this.makeupProg, "u_scale"),
        pan: loc(this.makeupProg, "u_pan"),
        image: loc(this.makeupProg, "u_image"),
        partsA: loc(this.makeupProg, "u_partsA"),
        partsB: loc(this.makeupProg, "u_partsB"),
        partsC: loc(this.makeupProg, "u_partsC"),
        lipColor: loc(this.makeupProg, "u_lipColor"),
        lipAmt: loc(this.makeupProg, "u_lipAmt"),
        blushColor: loc(this.makeupProg, "u_blushColor"),
        blushAmt: loc(this.makeupProg, "u_blushAmt"),
        shadowColor: loc(this.makeupProg, "u_shadowColor"),
        shadowAmt: loc(this.makeupProg, "u_shadowAmt"),
        linerAmt: loc(this.makeupProg, "u_linerAmt"),
      },
      warp: {
        scale: loc(this.warpProg, "u_scale"),
        pan: loc(this.warpProg, "u_pan"),
        image: loc(this.warpProg, "u_image"),
        aspect: loc(this.warpProg, "u_aspect"),
        count: loc(this.warpProg, "u_count"),
        fieldA: loc(this.warpProg, "u_fieldA"),
        fieldB: loc(this.warpProg, "u_fieldB"),
      },
      lut: {
        scale: loc(this.lutProg, "u_scale"),
        pan: loc(this.lutProg, "u_pan"),
        image: loc(this.lutProg, "u_image"),
        lut: loc(this.lutProg, "u_lut"),
        hasLut: loc(this.lutProg, "u_hasLut"),
        lutAmount: loc(this.lutProg, "u_lutAmount"),
        vignette: loc(this.lutProg, "u_vignette"),
        grain: loc(this.lutProg, "u_grain"),
        seed: loc(this.lutProg, "u_seed"),
        flip: loc(this.lutProg, "u_flip"),
      },
    };
  }

  private makeBlackTexture(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error("Không tạo được texture nền.");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }

  setImage(bitmap: ImageBitmap): void {
    if (this.tex) this.gl.deleteTexture(this.tex);
    this.tex = createTexture(this.gl, bitmap);
    this.grainSeed = Math.random() * 1000;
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

  /** Upload (or clear) the packed part-mask textures (B1). */
  setParts(
    partsA: TexImageSource | null,
    partsB: TexImageSource | null,
    partsC: TexImageSource | null
  ): void {
    for (const t of [this.partsATex, this.partsBTex, this.partsCTex]) {
      if (t) this.gl.deleteTexture(t);
    }
    this.partsATex = partsA ? createTexture(this.gl, partsA) : null;
    this.partsBTex = partsB ? createTexture(this.gl, partsB) : null;
    this.partsCTex = partsC ? createTexture(this.gl, partsC) : null;
  }

  /** Upload (or clear) the hair coverage texture (B1). */
  setHair(source: TexImageSource | null): void {
    if (this.hairTex) {
      this.gl.deleteTexture(this.hairTex);
      this.hairTex = null;
    }
    if (source) this.hairTex = createTexture(this.gl, source);
  }

  setEnhanceParams(params: EnhanceParams): void {
    this.enhance = params;
  }

  setMakeupParams(params: MakeupParams): void {
    this.makeup = params;
  }

  /** Set (or clear) the geometry-warp deformation fields (G1). */
  setWarpFields(pack: WarpFieldPack | null): void {
    this.warp = pack;
  }

  /** Upload (or clear) the active cinematic LUT texture. */
  setLut(source: TexImageSource | null): void {
    if (this.lutTex) {
      this.gl.deleteTexture(this.lutTex);
      this.lutTex = null;
    }
    if (source) this.lutTex = createTexture(this.gl, source);
  }

  setColorParams(params: ColorParams): void {
    this.color = params;
  }

  setSkinParams(params: SkinParams): void {
    this.skin = params;
  }

  setCinematicParams(params: CinematicParams): void {
    this.cine = params;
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
      for (let i = 0; i < 7; i++) {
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

  /**
   * Run the image-resolution processing chain (skin → enhance → makeup →
   * [color] → warp) and return the final texture in raw (unflipped) orientation.
   * `includeColor` is false when baking a per-person commit — global colour and
   * cinematic are whole-photo finishing effects, not baked into one face.
   * Records the framebuffer the result lives in (`lastFbo`, null = untouched
   * base) so bake() can read it straight back.
   */
  private runProcessing(includeColor: boolean): WebGLTexture {
    const gl = this.gl;
    let input = this.tex as WebGLTexture;
    this.lastFbo = null;

    // ── skin pass (image-res, raw orientation) ──
    const skinNeeded =
      !!this.maskTex &&
      (this.skin.smooth > 0 ||
        this.skin.whiten > 0 ||
        this.skin.even > 0 ||
        this.skin.redness > 0 ||
        this.skin.brighten > 0);

    if (skinNeeded) {
      let blurTex = this.tex as WebGLTexture;
      // brighten needs the real low-pass too (its gain reads blur luminance)
      if (this.skin.smooth > 0 || this.skin.even > 0 || this.skin.brighten > 0) {
        gl.useProgram(this.blurProg);
        gl.uniform2f(this.u.blur.scale, 1, 1);
        gl.uniform2f(this.u.blur.pan, 0, 0);
        gl.uniform1i(this.u.blur.image, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.uniform2f(this.u.blur.step, this.detailScale / this.imgW, 0);
        this.drawInto(this.fbos[0], this.imgW, this.imgH);
        gl.bindTexture(gl.TEXTURE_2D, this.fbos[0].tex);
        gl.uniform2f(this.u.blur.step, 0, this.detailScale / this.imgH);
        this.drawInto(this.fbos[1], this.imgW, this.imgH);
        blurTex = this.fbos[1].tex;
      }

      gl.useProgram(this.skinProg);
      gl.uniform2f(this.u.skin.scale, 1, 1);
      gl.uniform2f(this.u.skin.pan, 0, 0);
      gl.uniform1i(this.u.skin.image, 0);
      gl.uniform1i(this.u.skin.blur, 1);
      gl.uniform1i(this.u.skin.mask, 2);
      gl.uniform1f(this.u.skin.smooth, this.skin.smooth);
      gl.uniform1f(this.u.skin.whiten, this.skin.whiten);
      gl.uniform1f(this.u.skin.even, this.skin.even);
      gl.uniform1f(this.u.skin.redness, this.skin.redness);
      gl.uniform1f(this.u.skin.brighten, this.skin.brighten);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, blurTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      this.drawInto(this.fbos[2], this.imgW, this.imgH);
      input = this.fbos[2].tex;
      this.lastFbo = this.fbos[2];
    }

    // ── enhance pass: eyes / lips / hair via part masks (image-res, raw) ──
    const enhanceNeeded =
      (this.partsATex || this.partsBTex || this.hairTex) &&
      (this.enhance.eye > 0 || this.enhance.lip > 0 || this.enhance.hair > 0);

    if (enhanceNeeded) {
      gl.useProgram(this.enhanceProg);
      gl.uniform2f(this.u.enhance.scale, 1, 1);
      gl.uniform2f(this.u.enhance.pan, 0, 0);
      gl.uniform1i(this.u.enhance.image, 0);
      gl.uniform1i(this.u.enhance.partsA, 1);
      gl.uniform1i(this.u.enhance.partsB, 2);
      gl.uniform1i(this.u.enhance.hair, 3);
      gl.uniform2f(
        this.u.enhance.texel,
        this.detailScale / this.imgW,
        this.detailScale / this.imgH
      );
      gl.uniform1f(this.u.enhance.eye, this.enhance.eye);
      gl.uniform1f(this.u.enhance.lip, this.enhance.lip);
      gl.uniform1f(this.u.enhance.hairAmt, this.enhance.hair);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.partsATex ?? this.blackTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.partsBTex ?? this.blackTex);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.hairTex ?? this.blackTex);
      this.drawInto(this.fbos[4], this.imgW, this.imgH);
      input = this.fbos[4].tex;
      this.lastFbo = this.fbos[4];
    }

    // ── makeup pass: lipstick / blush / eyeshadow / eyeliner (image-res, raw) ──
    const m = this.makeup;
    const makeupNeeded =
      (this.partsATex || this.partsBTex || this.partsCTex) &&
      (m.lipAmt > 0 || m.blushAmt > 0 || m.shadowAmt > 0 || m.linerAmt > 0);

    if (makeupNeeded) {
      gl.useProgram(this.makeupProg);
      gl.uniform2f(this.u.makeup.scale, 1, 1);
      gl.uniform2f(this.u.makeup.pan, 0, 0);
      gl.uniform1i(this.u.makeup.image, 0);
      gl.uniform1i(this.u.makeup.partsA, 1);
      gl.uniform1i(this.u.makeup.partsB, 2);
      gl.uniform1i(this.u.makeup.partsC, 3);
      gl.uniform3fv(this.u.makeup.lipColor, m.lip);
      gl.uniform1f(this.u.makeup.lipAmt, m.lipAmt);
      gl.uniform3fv(this.u.makeup.blushColor, m.blush);
      gl.uniform1f(this.u.makeup.blushAmt, m.blushAmt);
      gl.uniform3fv(this.u.makeup.shadowColor, m.shadow);
      gl.uniform1f(this.u.makeup.shadowAmt, m.shadowAmt);
      gl.uniform1f(this.u.makeup.linerAmt, m.linerAmt);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.partsATex ?? this.blackTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.partsBTex ?? this.blackTex);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.partsCTex ?? this.blackTex);
      this.drawInto(this.fbos[5], this.imgW, this.imgH);
      input = this.fbos[5].tex;
      this.lastFbo = this.fbos[5];
    }

    // ── color pass (image-res, raw orientation) — skipped when baking ──
    const colorNeeded =
      includeColor &&
      (this.color.brightness !== 0 ||
        this.color.contrast !== 0 ||
        this.color.temperature !== 0 ||
        this.color.tint !== 0 ||
        this.color.saturation !== 0 ||
        this.color.shadowLift !== 0 ||
        this.color.highlight !== 0);

    if (colorNeeded) {
      gl.useProgram(this.colorProg);
      gl.uniform2f(this.u.color.scale, 1, 1);
      gl.uniform2f(this.u.color.pan, 0, 0);
      gl.uniform1i(this.u.color.image, 0);
      gl.uniform1f(this.u.color.brightness, this.color.brightness);
      gl.uniform1f(this.u.color.contrast, this.color.contrast);
      gl.uniform1f(this.u.color.temperature, this.color.temperature);
      gl.uniform1f(this.u.color.tint, this.color.tint);
      gl.uniform1f(this.u.color.saturation, this.color.saturation);
      gl.uniform1f(this.u.color.shadowLift, this.color.shadowLift);
      gl.uniform1f(this.u.color.highlight, this.color.highlight);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      this.drawInto(this.fbos[3], this.imgW, this.imgH);
      input = this.fbos[3].tex;
      this.lastFbo = this.fbos[3];
    }

    // ── geometry warp pass (G1, image-res, raw) — last, so the masks the
    //    passes above consumed stay aligned with the pixels they touched ──
    if (this.warp && this.warp.count > 0) {
      gl.useProgram(this.warpProg);
      gl.uniform2f(this.u.warp.scale, 1, 1);
      gl.uniform2f(this.u.warp.pan, 0, 0);
      gl.uniform1i(this.u.warp.image, 0);
      gl.uniform1f(this.u.warp.aspect, this.imgW / this.imgH);
      gl.uniform1i(this.u.warp.count, this.warp.count);
      gl.uniform4fv(this.u.warp.fieldA, this.warp.a);
      gl.uniform4fv(this.u.warp.fieldB, this.warp.b);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      this.drawInto(this.fbos[6], this.imgW, this.imgH);
      input = this.fbos[6].tex;
      this.lastFbo = this.fbos[6];
    }

    return input;
  }

  /**
   * Bake the per-person passes (skin → enhance → makeup → warp, no global
   * colour/cinematic) into an upright canvas at image resolution — used to
   * commit one face's edits into the pixels (multi-person workflow). Returns
   * null if nothing is bakeable. Orientation: the FBO holds the image flipped
   * the same way the base texture is (glUtils note), so readPixels (bottom-up)
   * copied straight into ImageData (top-down) comes out upright — no manual flip.
   */
  bakeFacePasses(): HTMLCanvasElement | null {
    const gl = this.gl;
    if (!this.tex || this.imgW === 0 || this.imgH === 0 || this.fbos.length < 7)
      return null;
    gl.bindVertexArray(this.vao);
    this.runProcessing(false);
    gl.bindVertexArray(null);
    if (!this.lastFbo) return null; // no face edit was active

    const w = this.imgW;
    const h = this.imgH;
    const pixels = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lastFbo.fbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), w, h), 0, 0);
    return canvas;
  }

  /**
   * M6: render the entire pipeline (per-person passes → global colour →
   * cinematic present) at full resolution and read it back into an upright
   * canvas for export. Reuses the live masks/params — they are derived from
   * normalized landmarks / sampled by UV, so they are resolution-independent and
   * just upscale via bilinear. The preview base texture + FBO set are swapped out
   * for full-res ones and restored in `finally`, so the on-screen loop is
   * untouched. Runs synchronously (no await) so it never interleaves with a rAF
   * frame that would see the swapped-in state. Returns null if no image is loaded
   * or a GPU resource could not be created (caller falls back to a passthrough).
   */
  exportFullRes(
    source: TexImageSource,
    fullW: number,
    fullH: number
  ): HTMLCanvasElement | null {
    const gl = this.gl;
    if (this.imgW === 0 || this.imgH === 0) return null; // no image loaded

    // Clamp to the GPU texture limit (low on iOS/old GPUs), preserving aspect.
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    let w = fullW;
    let h = fullH;
    if (w > maxTex || h > maxTex) {
      const s = maxTex / Math.max(w, h);
      w = Math.max(1, Math.floor(w * s));
      h = Math.max(1, Math.floor(h * s));
    }

    // Swap the live preview state for full-res resources.
    const saved = {
      tex: this.tex,
      imgW: this.imgW,
      imgH: this.imgH,
      fbos: this.fbos,
    };

    let exportTex: WebGLTexture | null = null;
    let presentFbo: Framebuffer | null = null;
    const exportFbos: Framebuffer[] = [];
    let out: HTMLCanvasElement | null = null;

    try {
      exportTex = createTexture(gl, source);
      for (let i = 0; i < 7; i++) exportFbos.push(createFramebuffer(gl, w, h));
      presentFbo = createFramebuffer(gl, w, h);

      this.tex = exportTex;
      this.imgW = w;
      this.imgH = h;
      this.fbos = exportFbos;
      // Keep fixed-tap kernels covering the same image fraction as the preview.
      this.detailScale = w / saved.imgW;

      gl.bindVertexArray(this.vao);
      const input = this.runProcessing(true);

      // Cinematic present pass into an FBO — raw orientation (u_flip=0), no
      // letterbox/zoom/pan (scale=1, pan=0) so it fills the full-res frame.
      gl.useProgram(this.lutProg);
      gl.uniform2f(this.u.lut.scale, 1, 1);
      gl.uniform2f(this.u.lut.pan, 0, 0);
      gl.uniform1i(this.u.lut.image, 0);
      gl.uniform1i(this.u.lut.lut, 1);
      gl.uniform1f(this.u.lut.hasLut, this.lutTex ? 1 : 0);
      gl.uniform1f(this.u.lut.lutAmount, this.cine.lutAmount);
      gl.uniform1f(this.u.lut.vignette, this.cine.vignette);
      gl.uniform1f(this.u.lut.grain, this.cine.grain);
      gl.uniform1f(this.u.lut.seed, this.grainSeed);
      gl.uniform1f(this.u.lut.flip, 0); // raw: readPixels + putImageData = upright
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
      this.drawInto(presentFbo, w, h);
      gl.bindVertexArray(null);

      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, presentFbo.fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.putImageData(
          new ImageData(new Uint8ClampedArray(pixels.buffer), w, h),
          0,
          0
        );
        out = canvas;
      }
    } catch (err) {
      console.error("Full-res export failed:", err);
      out = null;
    } finally {
      if (exportTex) gl.deleteTexture(exportTex);
      for (const f of exportFbos) deleteFramebuffer(gl, f);
      if (presentFbo) deleteFramebuffer(gl, presentFbo);
      this.tex = saved.tex;
      this.imgW = saved.imgW;
      this.imgH = saved.imgH;
      this.fbos = saved.fbos;
      this.detailScale = 1;
    }

    return out;
  }

  /** Render one frame at the given drawing-buffer size (device pixels). */
  render(viewW: number, viewH: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, viewW, viewH);
    gl.clearColor(0.067, 0.067, 0.067, 1); // ~#111
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!this.tex || this.imgW === 0 || this.imgH === 0 || this.fbos.length < 7)
      return;

    gl.bindVertexArray(this.vao);
    const input = this.runProcessing(true);

    // ── cinematic present pass → screen (flip + letterbox + zoom/pan + LUT) ──
    const canvasAspect = viewW / viewH;
    const imgAspect = this.imgW / this.imgH;
    let sx = 1;
    let sy = 1;
    if (imgAspect > canvasAspect) sy = canvasAspect / imgAspect;
    else sx = imgAspect / canvasAspect;

    const zx = sx * this.zoom;
    const zy = sy * this.zoom;
    const maxPanX = Math.max(0, zx - sx);
    const maxPanY = Math.max(0, zy - sy);
    const px = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    const py = Math.max(-maxPanY, Math.min(maxPanY, this.panY));

    gl.useProgram(this.lutProg);
    gl.uniform2f(this.u.lut.scale, zx, zy);
    gl.uniform2f(this.u.lut.pan, px, py);
    gl.uniform1i(this.u.lut.image, 0);
    gl.uniform1i(this.u.lut.lut, 1);
    gl.uniform1f(this.u.lut.hasLut, this.lutTex ? 1 : 0);
    gl.uniform1f(this.u.lut.lutAmount, this.cine.lutAmount);
    gl.uniform1f(this.u.lut.vignette, this.cine.vignette);
    gl.uniform1f(this.u.lut.grain, this.cine.grain);
    gl.uniform1f(this.u.lut.seed, this.grainSeed);
    gl.uniform1f(this.u.lut.flip, 1); // flip for display
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    this.drawInto(null, viewW, viewH);

    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.maskTex) gl.deleteTexture(this.maskTex);
    if (this.partsATex) gl.deleteTexture(this.partsATex);
    if (this.partsBTex) gl.deleteTexture(this.partsBTex);
    if (this.partsCTex) gl.deleteTexture(this.partsCTex);
    if (this.hairTex) gl.deleteTexture(this.hairTex);
    if (this.lutTex) gl.deleteTexture(this.lutTex);
    gl.deleteTexture(this.blackTex);
    for (const f of this.fbos) deleteFramebuffer(gl, f);
    gl.deleteProgram(this.colorProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.skinProg);
    gl.deleteProgram(this.enhanceProg);
    gl.deleteProgram(this.makeupProg);
    gl.deleteProgram(this.warpProg);
    gl.deleteProgram(this.lutProg);
    gl.deleteVertexArray(this.vao);
    this.tex = null;
    this.maskTex = null;
    this.partsATex = null;
    this.partsBTex = null;
    this.partsCTex = null;
    this.hairTex = null;
    this.lutTex = null;
    this.fbos = [];
  }
}
