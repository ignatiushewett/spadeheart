import { GRASS_N } from './grassmap.js';
import { gridOf } from './fargrass.js';
import { LITTER_VS, litterShader } from './litter.js';
// Forward HDR renderer with cascaded sun shadows and an OpenSpades-style cinematic post chain:
// SSAO, motion blur, depth of field, bloom, god rays, lens flare, ACES grading, grain and FXAA.
import * as SH from './shaders.js';
import { mat4, multiply, perspective, ortho, lookAt, invert, identity, frustumPlanes, aabbInFrustum, clamp } from './math.js';
import { CS, WX, WZ, CW, CD, STREET_Y, WATER_Y } from '../shared/constants.js';
import { RAIN_N } from './rainmap.js';
import { PALETTE } from '../shared/materials.js';

export const QUALITY = {
  // For old or weak machines: half resolution, small shadows, a short view, fewer of the dead about, and none of the extras (no grass
  // blades, nothing swaying in the wind, no dripping water).
  potato: { name: 'Potato', shadow: 512, cascades: 2, ssao: false, rays: false, motion: true, dof: false, volumetric: false, scale: .5, view: 128, cap: 4000, grass: false, sway: 0, drips: false, grassWave: false, grain: .05 },
  low: { name: 'Low', shadow: 1024, cascades: 2, ssao: false, rays: false, motion: false, dof: false, volumetric: false, scale: .85, view: 224, sway: 1, drips: true },
  medium: { name: 'Medium', shadow: 1536, cascades: 3, ssao: false, rays: false, motion: false, dof: true, volumetric: true, scale: 1, view: 288, sway: 1, drips: true },
  high: { name: 'High', shadow: 2048, cascades: 3, ssao: true, rays: false, motion: false, dof: true, volumetric: true, scale: 1, view: 320, sway: 1, drips: true },
  ultra: { name: 'Ultra', shadow: 4096, cascades: 3, ssao: true, rays: true, motion: false, dof: true, volumetric: true, scale: 1, view: 416, sway: 1, drips: true },
};
// The parts of it that are settings of their own (Settings > Graphics), as each level has them. `aa` is how edges are smoothed: off, fxaa
// (a pass over the finished picture) or super (drawn at twice the size as well, and averaged down).
const PARTS = { shadow: 2048, ssao: true, rays: true, volumetric: true, bloom: true, grass: true, aa: 'fxaa', scale: 1, view: 320, motion: false, dof: true };
export const qualityParts = (key) => { const q = QUALITY[key] || QUALITY.high; return Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [k, q[k] ?? v])); };

// The light through the day: the sun, the sky overhead, the horizon and what comes back off the ground, by day, at dusk and at night.
// `hours` is when it turns, by the evening clock (the morning is the same backwards; the sun sets at 18): the sun starts to fail, is gone,
// the sky starts to darken, and is as dark as it gets. Then the haze: how thick, how much of that is left at night (and of the mist near
// you, which the lamps need some of to show up in), and how much more there is in the rain. Rain takes away `sun` of the sunlight.
// Thicker than on a dry day, the haze lies over the sky as well (murk): how much of it, how far up it is at its thickest, and how much of
// the warmth in the sky it takes away.
export const SKY = {
  day: { sun: [1.75, 1.66, 1.5], sky: [.68, .71, .74], horizon: [.62, .63, .61], ground: [.32, .3, .27] },
  dusk: { sun: [1.9, .92, .42], sky: [.32, .27, .3], horizon: [.72, .42, .28], ground: [.15, .11, .1] },
  night: { sun: [0, 0, 0], sky: [.0014, .0017, .0026], horizon: [.0016, .002, .0032], ground: [.0006, .0006, .0009] },
  hours: { sunFails: 16.75, sunGone: 20, dusk: 17, dark: 21 },
  fog: { density: .004, night: 0, mist: .4, tint: .35, bright: .5 },
  rain: { sun: .86, fog: 2.7 },
  murk: { amount: .115, reach: .11, cool: .8 },
};
const CLEAR = .004;   // the haze of a dry day, which the sky is painted with as it is

// The picture as a whole: how much light it is exposed for, how bright it comes out after grading, and how much of the mist, and of each part
// of the rain (in the air, falling, on the ground, on what you are holding), there is against what the weather asks for. Falling rain is
// see-through by day (rainByDay), where at night the streaks are all there is to see of it.
export const PICTURE = { exposure: .748, gain: 1.2, mist: 1.25, rainMist: 2, rainFalling: .75, rainByDay: .75, rainGround: 1.25, handsWet: 2, handsRain: .75, handsEase: .34, handsNight: 1.7, handsShade: 1, lampVeil: 2, lampGlow: 14 };

// The sky you look at, as against the light it gives (SKY): how light it is and how much heat haze is in it, how much of it is cloud on a dry day, how much
// shape there is to them, and how fast they go over.
export const HEAVENS = { light: 1, warm: 1, cover: .5, shape: .95, drift: 5 };
const DOME = { w: 2048, h: 640, strips: 64, noise: 96 };   // the picture of the clouds, and how many frames it is spread over

// A night of hard rain has a look of its own, and the picture goes over to it as both come on: with it raining `from` or less there is none
// of it, by `full` all of it, and it comes with the dark. The first four are PICTURE's, for then; the next two SKY.fog's; `blue` is how cold
// the whole picture turns, and `vibrance` how much stronger the colours are. `amount` 0 does without.
export const WET_NIGHT = { amount: 1, from: .3, full: .8, mist: 2, rainMist: 3, rainFalling: 2.1, rainGround: 1.3, fog: 1, mistLeft: 2, blue: .617, vibrance: 1.2 };

const NONE = [0, 0, 0, 0];

class Program {
  constructor(gl, vs, fs, name) {
    this.gl = gl;
    const p = gl.createProgram();
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        console.error(`Shader ${name}:`, log);
        throw new Error(`Shader ${name} failed: ${log}`);
      }
      gl.attachShader(p, s);
      return s;
    };
    compile(gl.VERTEX_SHADER, vs);
    compile(gl.FRAGMENT_SHADER, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p);
      console.error(`Program ${name}:`, log);
      throw new Error(`Program ${name} failed: ${log}`);
    }
    this.p = p;
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      this.u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name);
    }
  }
  use() { this.gl.useProgram(this.p); return this; }
}

// The block shader with the rooms of a settlement lit in it (roomlight.js), which the game has and the building page does not.
const CHUNK_FS = SH.CHUNK_FS.replace('uniform int uGlassPass;', '#define ROOM_LIGHT\nuniform int uGlassPass;');

export class Renderer {
  // Painted faces on the blocks of one stretch of ground (facepaint.js): the two shaders that draw blocks, built again to look them up.
  // Nothing of this is there unless it is asked for.
  paintFaces(paint) {
    const gl = this.gl;
    // Both or neither: if one cannot be made, everything is left as it was.
    const chunk = new Program(gl, SH.CHUNK_VS, paint.chunkShader(CHUNK_FS), 'chunk, painted');
    const cube = new Program(gl, SH.CUBE_VS, paint.cubeShader(SH.CUBE_FS), 'cube, painted');
    paint.upload(gl);
    Object.assign(this, { paint, pChunk: chunk, pCube: cube });
    for (const p of [this.pChunk, this.pCube]) { p.use(); gl.uniform1i(p.u.uFaceIndex, 12); gl.uniform1i(p.u.uFaceTiles, 13); }
  }

  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is required to run this game.');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.quality = { ...QUALITY.high };

    const P = (v, f, n) => new Program(gl, v, f, n);
    this.pChunk = P(SH.CHUNK_VS, CHUNK_FS, 'chunk');
    this.pShadow = P(SH.SHADOW_VS, SH.SHADOW_FS, 'shadow');
    this.pEditShadow = P(SH.EDIT_SHADOW_VS, SH.EDIT_SHADOW_FS, 'editShadow');
    this.pFarShadow = P(SH.FAR_SHADOW_VS, SH.FAR_SHADOW_FS, 'farShadow');
    this.pFar = P(SH.FAR_VS, SH.FAR_FS, 'far');
    this.pTree = P(SH.TREE_VS, SH.TREE_FS, 'tree');
    this.pHorde = P(SH.HORDE_VS, SH.HORDE_FS, 'farhorde');
    this.pGrass = P(SH.GRASS_VS, SH.GRASS_FS, 'grass');
    this.pFarGrass = P(SH.FAR_GRASS_VS, SH.FAR_GRASS_FS, 'farGrass');
    this.pGround = P(SH.GROUND_VS, SH.GROUND_FS, 'ground');
    this.pWater = P(SH.WATER_VS, SH.WATER_FS, 'water');
    this.pSky = P(SH.FS_VS, SH.SKY_FS, 'sky');
    this.pClouds = P(SH.FS_VS, SH.CLOUDS_FS, 'clouds');
    this.pActor = P(SH.ACTOR_VS, SH.ACTOR_FS, 'actor');
    // The people's shadows are drawn by the same vertex shader that draws them, so they take the same pose (uDepthOnly).
    this.pActorShadow = P(SH.ACTOR_VS, SH.SHADOW_FS, 'actorShadow');
    this.pCube = P(SH.CUBE_VS, SH.CUBE_FS, 'cube');
    this.pCubeShadow = P(SH.CUBE_VS, SH.SHADOW_FS, 'cubeShadow');
    this.pLitter = P(LITTER_VS, litterShader(SH.CUBE_FS), 'litter');
    this.pSprite = P(SH.SPRITE_VS, SH.SPRITE_FS, 'sprite');
    this.pBox = P(SH.BOX_VS, SH.BOX_FS, 'box');
    this.pHeld = P(SH.BOX_VS, SH.HELD_FS, 'held');
    this.pHeldShadow = P(SH.HELD_SHADOW_VS, SH.SHADOW_FS, 'heldShadow');
    this.pSSAO = P(SH.FS_VS, SH.SSAO_FS, 'ssao');
    this.pBlurAO = P(SH.FS_VS, SH.BLUR_AO_FS, 'blurAO');
    this.pMotion = P(SH.FS_VS, SH.MOTION_DOF_FS, 'motion');
    this.pBright = P(SH.FS_VS, SH.BRIGHT_FS, 'bright');
    this.pDown = P(SH.FS_VS, SH.DOWN_FS, 'down');
    this.pUp = P(SH.FS_VS, SH.UP_FS, 'up');
    this.pRays = P(SH.FS_VS, SH.RAYS_FS, 'rays');
    this.pComposite = P(SH.FS_VS, SH.COMPOSITE_FS, 'composite');
    this.pFXAA = P(SH.FS_VS, SH.FXAA_FS, 'fxaa');
    this.pHistory = P(SH.FS_VS, SH.HISTORY_FS, 'history');
    this.pVolume = P(SH.FS_VS, SH.VOLUME_FS, 'volume');
    this.pVolBlit = P(SH.FS_VS, SH.VOLUME_BLIT_FS, 'volumeBlit');
    this.pRain = P(SH.RAIN_VS, SH.RAIN_FS, 'rain');
    this.pBeam = P(SH.BEAM_VS, SH.BEAM_FS, 'beam');
    this.spotN = 0;
    this.spotPos = new Float32Array(SH.MAX_SPOTS * 4);
    this.spotDir = new Float32Array(SH.MAX_SPOTS * 4);
    this.spotCol = new Float32Array(SH.MAX_SPOTS * 3);
    this.beams = [];
    this.waterBeamN = 0;
    this.waterBeamA = new Float32Array(18 * 4);
    this.waterBeamB = new Float32Array(18 * 4);
    this.waterBeamC = new Float32Array(18 * 3);
    this.flood = [0, 0, 0, 0];
    this.floodLamps = new Float32Array(16);

    this.emptyVAO = gl.createVertexArray();

    // Shared quad index buffer for all chunk meshes.
    this.quadIndex = gl.createBuffer();
    this.quadCap = 0;
    this.ensureQuadIndex(160000);

    // Palette
    this.texPalette = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, PALETTE);
    this.nearest();

    // Load mask
    this.texMask = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, CW, CD, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(CW * CD));
    this.nearest();
    this.shadowCells = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowCells);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, CS, CS * CS);
    this.nearest();

    // Water / ground proxy quads
    const planeVerts = new Float32Array([-6000, -6000, WX + 6000, -6000, WX + 6000, WZ + 6000, -6000, WZ + 6000]);
    this.planeVAO = gl.createVertexArray();
    gl.bindVertexArray(this.planeVAO);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, planeVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.landVAO = gl.createVertexArray();
    gl.bindVertexArray(this.landVAO);
    const lb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, WX, 0, WX, WZ, 0, WZ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.view = mat4(); this.proj = mat4(); this.viewProj = mat4(); this.invViewProj = mat4();
    this.prevViewProj = mat4(); this.invProj = mat4();
    this.vmProj = mat4();
    // A ray from the eye through a point on the screen (-1..1 each way), in world space.
    this.screenRay = (nx, ny) => {
      const m = this.invViewProj, w = m[3] * nx + m[7] * ny + m[11] * .5 + m[15];
      const x = (m[0] * nx + m[4] * ny + m[8] * .5 + m[12]) / w - this.camPos[0];
      const y = (m[1] * nx + m[5] * ny + m[9] * .5 + m[13]) / w - this.camPos[1];
      const z = (m[2] * nx + m[6] * ny + m[10] * .5 + m[14]) / w - this.camPos[2];
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    this.shadowMats = [mat4(), mat4(), mat4()];
    this.shadowFlat = new Float32Array(48);
    this.shadowFrame = 0;
    this.planes = new Float32Array(24);
    this.tmpPlanes = new Float32Array(24);
    this.lightPos = new Float32Array(SH.MAX_LIGHTS * 4);
    this.lightCol = new Float32Array(SH.MAX_LIGHTS * 3);
    this.lightCount = 0;
    this.time = 0;
    this.width = 0;
    this.height = 0;
    this.fbos = null;
    // The sharp cascade reaches well past the buildings round you; the others pick up from there.
    this.ranges = [60, 170, 560];
    this.sky = {};
    // Set by the weather each frame; fogK thickens the air on the title screen.
    this.rain = 0; this.wet = 0; this.windX = 0; this.windZ = 0; this.lightning = 0; this.rainVis = 1; this.fogK = 1; this.rainDriftX = 0; this.rainDriftZ = 0;
    this.initCityLights();
    this.setRooms(null);
    this.setTimeOfDay(.42);
    this.exposure = 1;
    this.focus = 40;
    this.aperture = 0;
    this.stats = { draws: 0, tris: 0 };
    this.sunUV = [0, 0, 0];
    this.createShadowMaps();
  }

  nearest() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  linear() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  ensureQuadIndex(quads) {
    if (quads <= this.quadCap) return;
    const gl = this.gl;
    const cap = Math.max(quads, this.quadCap * 2);
    const idx = new Uint32Array(cap * 6);
    for (let i = 0, v = 0, k = 0; i < cap; i++, v += 4) {
      idx[k++] = v; idx[k++] = v + 1; idx[k++] = v + 2; idx[k++] = v; idx[k++] = v + 2; idx[k++] = v + 3;
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIndex);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.quadCap = cap;
  }

  applyQuality(key, overrides = {}) {
    this.quality = { ...QUALITY[key], ...overrides };
    // Small shadow maps are spread over two distances rather than three: a third would be too coarse to be worth drawing.
    if (overrides.shadow) this.quality.cascades = overrides.shadow <= 1024 ? 2 : 3;
    this.createShadowMaps();
    this.width = 0; // force target rebuild
  }

  createShadowMaps() {
    const gl = this.gl;
    const size = this.quality.shadow;
    if (this.shadowTex && this.shadowSize === size) return;
    if (this.shadowTex) { gl.deleteTexture(this.shadowTex); this.shadowFBOs.forEach((f) => gl.deleteFramebuffer(f)); }
    this.shadowSize = size;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shadowTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, size, size, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFBOs = [0, 1, 2].map((layer) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, layer);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      return f;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowFrame = 0;
    this.shadowInitFrames = 3;
  }

  makeTarget(w, h, internal, format, type, filter, depthTex) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    if (filter === 'linear') this.linear(); else this.nearest();
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depthTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
    return { tex, fbo, w, h };
  }

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // A minimised window reports no size at all, and the post chain still needs something to work with.
    const cw = Math.max(64, Math.floor(this.canvas.clientWidth * dpr));
    const ch = Math.max(64, Math.floor(this.canvas.clientHeight * dpr));
    // Supersampled when asked (the title screen): drawn at twice the size and averaged down on the way to the screen, which smooths every
    // edge far better than FXAA can alone. Exactly twice, so the last pass's filtering is a clean average of four. Held back on a screen
    // big enough that it would be more than the card could take.
    const ssk = this.superK > 1 ? (cw * ch * 4 <= 1e7 ? 2 : cw * ch * 2.25 <= 1e7 ? 1.5 : 1) : 1;
    this.over = ssk;
    // A resolution of its own (Settings > Display): the world is drawn that tall, and stretched to fill the window. The interface stays sharp.
    const rk = this.quality.lines ? Math.min(1, this.quality.lines / ch) : 1;
    const sw = Math.max(64, Math.floor(cw * this.quality.scale * rk * ssk));
    const sh = Math.max(64, Math.floor(ch * this.quality.scale * rk * ssk));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    if (sw === this.width && sh === this.height) return;
    this.width = sw; this.height = sh;
    if (this.fbos) this.destroyTargets();
    const HF = this.hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    const LDR = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    const makeDepth = (w, h) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, w, h);
      this.nearest();
      return t;
    };
    const depth = makeDepth(sw, sh);
    const depthCopy = makeDepth(sw, sh);
    const f = {
      depth, depthCopy,
      scene: this.makeTarget(sw, sh, ...HF, 'linear', depth),
      cine: null,
      composite: this.makeTarget(sw, sh, ...LDR, 'linear'),
      ao: this.makeTarget(sw >> 1, sh >> 1, ...LDR, 'linear'),
      aoB: this.makeTarget(sw >> 1, sh >> 1, ...LDR, 'linear'),
      rays: this.makeTarget(sw >> 1, sh >> 1, ...LDR, 'linear'),
      vol: this.makeTarget(sw >> 1, sh >> 1, ...HF, 'linear'),
      bloom: [],
      depthCopyFBO: gl.createFramebuffer(),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.depthCopyFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthCopy, 0);
    // The view model draws over the cinematic buffer with its own depth.
    f.cineDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, f.cineDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, sw, sh);
    f.cine = this.makeTarget(sw, sh, ...HF, 'linear');
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, f.cineDepth);
    let bw = sw >> 1, bh = sh >> 1;
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) {
      f.bloom.push(this.makeTarget(bw, bh, ...HF, 'linear'));
      bw >>= 1; bh >>= 1;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.ao.fbo);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fbos = f;
  }

  destroyTargets() {
    const gl = this.gl, f = this.fbos;
    const kill = (t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };
    [f.scene, f.cine, f.composite, f.ao, f.aoB, f.rays, f.vol, ...f.bloom].forEach(kill);
    (f.hist || []).forEach(kill);
    gl.deleteTexture(f.depth); gl.deleteTexture(f.depthCopy);
    gl.deleteRenderbuffer(f.cineDepth);
    gl.deleteFramebuffer(f.depthCopyFBO);
  }

  updateLoadMask(mask) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CW, CD, gl.RED, gl.UNSIGNED_BYTE, mask.map ? mask.map((v) => v * 255) : mask);
  }

  // All the world's fixed lights live in one low-res map, so a camp can have hundreds of them.
  initCityLights() {
    const gl = this.gl;
    this.lightW = WX >> 2; this.lightH = WZ >> 2;
    this.lightData = new Uint8Array(this.lightW * this.lightH * 4);
    this.texLights = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texLights);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.lightW, this.lightH, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.lightData);
    this.linear();
  }

  // The light in the rooms of the settlement you are by: all of it, or a stretch of it that has changed. None, and there is none.
  setRooms(r, part) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE14);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (!this.texRooms) {
      this.texRooms = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, this.texRooms);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, s, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_3D, this.texRooms);
    if (!r) gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 1, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2));
    else {
      // Two to a block: all the light there is, and again if it is from upstairs.
      const [x, z, w, d] = part || [0, 0, r.w, r.d], buf = new Uint8Array(2 * w * r.h * d);
      for (let k = 0, n = 0; k < d; k++) for (let y = 0; y < r.h; y++) for (let o = x + r.w * (y + r.h * (z + k)), e = o + w; o < e; o++, n += 2) { const v = r.data[o]; if (v) { buf[n] = v; if (v & 1) buf[n + 1] = v; } }
      if (part) gl.texSubImage3D(gl.TEXTURE_3D, 0, x, 0, z, w, r.h, d, gl.RG, gl.UNSIGNED_BYTE, buf);
      else gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, w, r.h, d, 0, gl.RG, gl.UNSIGNED_BYTE, buf);
    }
    this.roomBox = r ? [r.x0, r.y0, r.z0, r.w, r.h, r.d, r.camp.amber ? 2 : 1] : null;
    gl.activeTexture(gl.TEXTURE0);
  }

  paintCityLights(lights) {
    const d = this.lightData, W = this.lightW, H = this.lightH;
    d.fill(0);
    const COL = [[1, .74, .47], [1, .62, .32], [.8, .85, 1], [.85, .4, .5], [1, .55, .22]];
    for (const l of lights) {
      const col = COL[l.k || 0];
      const R = l.r / 4, cx = l.x / 4, cz = l.z / 4;
      for (let z = Math.max(0, Math.floor(cz - R)); z <= Math.min(H - 1, Math.ceil(cz + R)); z++) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
          const dd = Math.hypot(x - cx, z - cz) / R;
          if (dd >= 1) continue;
          const v = (1 - dd) * (1 - dd) * 255 * (l.i ?? 1);
          const o = (x + z * W) * 4;
          d[o] = Math.min(255, d[o] + v * col[0]);
          d[o + 1] = Math.min(255, d[o + 1] + v * col[1]);
          d[o + 2] = Math.min(255, d[o + 2] + v * col[2]);
          d[o + 3] = 255;
        }
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texLights);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, d);
    // The same lights as a picture the maps can lay over themselves at night, so the lit places show where they really are.
    const lc = this.lightCanvas || (this.lightCanvas = document.createElement('canvas'));
    lc.width = W; lc.height = H;
    const img = new ImageData(W, H), p = img.data;
    for (let i = 0; i < d.length; i += 4) { p[i] = d[i]; p[i + 1] = d[i + 1]; p[i + 2] = d[i + 2]; p[i + 3] = Math.max(d[i], d[i + 1], d[i + 2]); }
    lc.getContext('2d').putImageData(img, 0, 0);
  }

  // How much fixed light is falling on a point, for things that are not drawn with the map. Read between the map's cells, as the shaders
  // read it (cityGlow), so it rises and falls smoothly as you go. With a height, the glow itself: thinning out over the rooftops, by day too.
  lightAt(x, z, y) {
    const d = this.lightData, W = this.lightW, H = this.lightH;
    if (!d) return [0, 0, 0];
    const fx = x / 4 - .5, fz = z / 4 - .5, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, out = [0, 0, 0];
    if (ix < -1 || iz < -1 || ix >= W || iz >= H) return out;
    const cell = (a, b) => (Math.max(0, Math.min(W - 1, a)) + Math.max(0, Math.min(H - 1, b)) * W) * 4;
    const a = cell(ix, iz), b = cell(ix + 1, iz), e = cell(ix, iz + 1), g = cell(ix + 1, iz + 1);
    const h = y === undefined ? 0 : Math.max(0, Math.min(1, 1 - (y - 12) / 34)), k = (y === undefined ? this.sky.cityLightK : h * h) * 5.5 / 65025;
    for (let i = 0; i < 3; i++) { const l = (d[a + i] * (1 - u) + d[b + i] * u) * (1 - v) + (d[e + i] * (1 - u) + d[g + i] * u) * v; out[i] = l * l * k; }
    return out;
  }

  setCityMap(rgba, w, h) {
    const gl = this.gl;
    this.texCity = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texCity);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  // t in [0,1): 0 midnight, .25 sunrise, .5 noon, .75 sunset.
  setTimeOfDay(t) {
    const a = (t - .25) * Math.PI * 2;
    const elev = Math.sin(a);
    const s = this.sky;
    let x = Math.cos(a) * .72, y = elev, z = .42;
    const len = Math.hypot(x, y, z);
    x /= len; y /= len; z /= len;
    const ss = (e0, e1, v) => { const k = clamp((v - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
    // Everything goes by the sun's angle, which turns at the same rate all day, not its height, which races through the horizon.
    const ang = Math.asin(clamp(elev, -1, 1)), H = SKY.hours, at = (hour) => (18 - hour) * Math.PI / 12;
    // Through twilight the light still comes from where the sun is, just under the horizon. The moon takes over only once the sun gives no
    // light at all, so there is nothing to see jump from one side of the sky to the other.
    const up = ang > at(H.sunGone);
    s.sunDir = up ? [x, Math.max(y, .06), z] : [-x, Math.max(-y, .12), -z * .6];
    s.sunUp = clamp((elev + .04) / .07, 0, 1);   // how much of the disc itself is above the horizon
    const l2 = Math.hypot(...s.sunDir);
    s.sunDir = s.sunDir.map((v) => v / l2);
    // Slow ends to the day: a long golden hour going down into a long dusk, and the same back up in the morning.
    const day = ss(-.22, .7, ang), night = 1 - ss(-.74, .4, ang), warm = ang > 0 ? ss(.85, .06, ang) : 1;
    const mix3 = (a0, b0, k) => [a0[0] + (b0[0] - a0[0]) * k, a0[1] + (b0[1] - a0[1]) * k, a0[2] + (b0[2] - a0[2]) * k];
    // From one light to the next at the same rate the whole way, with only the ends of it eased. Measured on the finished picture, where a
    // like step of light is a like step on the screen: any more of a curve puts most of nightfall into half an hour.
    const even = (h0, h1) => { const k = clamp((ang - at(h0)) / (at(h1) - at(h0)), 0, 1), e = .25, p = 1 / (1 - e); return k < e ? p * k * k / (2 * e) : k > 1 - e ? 1 - p * (1 - k) ** 2 / (2 * e) : p * (k - e / 2); };
    // A sun that seldom breaks through, under a low dirty ceiling. After dark there is no fill at all.
    const dark = even(H.dusk, H.dark), light = (k) => mix3(mix3(SKY.day[k], SKY.dusk[k], warm), SKY.night[k], dark);
    const sunCol = up ? mix3(mix3(SKY.day.sun, SKY.dusk.sun, warm), [0, 0, 0], even(H.sunFails, H.sunGone)) : mix3([0, 0, 0], SKY.night.sun, even(H.sunGone, H.sunGone + 1));
    const skyCol = light('sky'), hor = light('horizon'), gnd = light('ground');
    s.sunCol = sunCol;
    s.skyCol = skyCol;
    s.horizon = hor;
    s.ground = gnd;
    s.fog = mix3(hor, skyCol, SKY.fog.tint).map((v) => v * SKY.fog.bright);
    // Rain takes the sun away by degrees. A light shower still leaves a decent day.
    const wet = this.rain || 0;
    const dim = 1 - wet * SKY.rain.sun, flash = this.lightning || 0;
    s.sunCol = sunCol.map((v) => v * dim);
    const overcast = (c, keep) => mix3(c, [c[1] * keep, c[1] * keep * 1.01, c[1] * keep * 1.05], wet);
    s.skyCol = overcast(skyCol, .62).map((v, i) => v + [.72, .78, 1][i] * flash * .9);
    s.horizon = overcast(hor, .68).map((v, i) => v + [.6, .65, .85][i] * flash * .55);
    s.ground = gnd.map((v) => v * (1 - wet * .3));
    s.fog = overcast(s.fog, .72).map((v, i) => v + [.4, .44, .6][i] * flash * .5);
    s.wet = this.wet || 0;
    s.night = night;
    s.day = day;
    const W = WET_NIGHT, wn = s.wetNight = W.amount * ss(W.from, W.full, wet) * ss(.35, .95, night), to = (a0, b0) => a0 + (b0 - a0) * wn;
    s.picture = { mist: to(PICTURE.mist, W.mist), rainMist: to(PICTURE.rainMist, W.rainMist), rainFalling: to(PICTURE.rainFalling, W.rainFalling), rainGround: to(PICTURE.rainGround, W.rainGround) };
    s.fogDensity = SKY.fog.density * (1 + night * (to(SKY.fog.night, W.fog) - 1)) * (1 + wet * SKY.rain.fog) * (this.fogK || 1);
    s.mist = 1 + night * (to(SKY.fog.mist, W.mistLeft) - 1);
    s.cityLightK = ss(.5, -.2, ang);
    // How strongly it throws shafts and flares: the sun's go with its light, the moon's come up faint once it is out.
    s.isSun = up;
    s.shafts = up ? ss(at(H.sunGone), .03, ang) : .15 * ss(at(H.sunGone), at(H.sunGone) - .3, ang);
    this.nightGlow = night;
  }

  beginFrame(dt, cam) {
    this.time += dt;
    this.frameDt = dt;
    // Water runs down glass and walls at its own pace: a slow crawl in a drizzle, quick in a downpour. Kept as its own clock so a change
    // in the rain changes the speed, not where every run is.
    const rn = this.rain || 0;
    this.runTime = (this.runTime || 0) + dt * (.35 + .65 * Math.min(1, Math.max(0, (rn - .12) / .6)));
    this.resize();
    const asp = this.width / this.height;
    this.prevViewProj.set(this.viewProj);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    // yaw 0 faces -z (north); yaw grows to the right.
    const fx = sy * cp, fy = sp, fz = -cy * cp;
    this.camForward = [fx, fy, fz];
    this.camPos = [cam.x, cam.y, cam.z];
    const rollX = Math.cos(cam.yaw) * Math.sin(cam.roll || 0), rollZ = Math.sin(cam.yaw) * Math.sin(cam.roll || 0);
    lookAt(this.view, cam.x, cam.y, cam.z, cam.x + fx, cam.y + fy, cam.z + fz, rollX, Math.cos(cam.roll || 0), rollZ);
    // (The title screen's camera is up in the air with nothing near it: a nearer plane further out buys the depth precision that keeps
    // the far shore and the sea from fighting on the horizon as it moves.)
    perspective(this.proj, cam.fov, asp, this.zNear || .2, 9000);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
    invert(this.invProj, this.proj);
    frustumPlanes(this.planes, this.viewProj);
    perspective(this.vmProj, 1.22, asp, .05, 20);
    this.asp = asp;
    this.stats.draws = 0;
    this.stats.tris = 0;
    this.spot = this.spot || 0;
  }

  addLight(x, y, z, radius, r, g, b) {
    if (this.lightCount >= SH.MAX_LIGHTS) return;
    const i = this.lightCount++;
    this.lightPos[i * 4] = x; this.lightPos[i * 4 + 1] = y; this.lightPos[i * 4 + 2] = z; this.lightPos[i * 4 + 3] = radius;
    this.lightCol[i * 3] = r; this.lightCol[i * 3 + 1] = g; this.lightCol[i * 3 + 2] = b;
  }

  // Someone else's torch, on whatever it reaches. Only a few light the world; every one of them gets a beam.
  addSpot(x, y, z, dx, dy, dz, range, k, r, g, b) {
    if (this.spotN >= SH.MAX_SPOTS) return;
    const i = this.spotN++;
    this.spotPos.set([x, y, z, k], i * 4);
    this.spotDir.set([dx, dy, dz, range], i * 4);
    this.spotCol.set([r, g, b], i * 3);
  }

  addBeam(x, y, z, dx, dy, dz, len, wide, r, g, b) {
    this.beams.push({ x, y, z, dx, dy, dz, len, wide, r, g, b });
  }

  // The ones the water can see. Only some can: a beam behind a wall has no reflection, whatever the sums say.
  addWaterBeam(x, y, z, dx, dy, dz, len, wide, r, g, b) {
    if (this.waterBeamN >= 18) return;
    const i = this.waterBeamN++;
    this.waterBeamA.set([x, y, z, wide], i * 4);
    this.waterBeamB.set([dx, dy, dz, len], i * 4);
    this.waterBeamC.set([r, g, b], i * 3);
  }

  // The block of noise the clouds are cut from, and three pictures of the sky: two to show, and the next one, being drawn.
  makeClouds() {
    const gl = this.gl, N = DOME.noise, noise = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, noise);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    gl.bindTexture(gl.TEXTURE_3D, null);
    const p = new Program(gl, SH.FS_VS, SH.CLOUD_NOISE_FS, 'cloudNoise').use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, N, N);
    gl.bindVertexArray(this.emptyVAO);
    for (let z = 0; z < N; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, noise, 0, z);
      gl.uniform1f(p.u.uZ, (z + .5) / N);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.deleteFramebuffer(fbo);
    const HF = this.hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    const maps = [0, 1, 2].map(() => {
      const m = this.makeTarget(DOME.w, DOME.h, ...HF, 'linear');
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);   // it joins up behind you
      return m;
    });
    return { noise, maps, x: 0, z: 0, turn: 0, from: 0, to: 0, next: 1, strip: 0, now: null, since: 9 };
  }

  // A strip of the next picture of the clouds, each frame. The one showing fades over to the last one finished meanwhile, so they drift
  // and turn over smoothly though the whole sky is only drawn afresh about once a second.
  drawClouds() {
    const gl = this.gl, s = this.sky, H = HEAVENS, dt = Math.min(.1, this.frameDt || 0), wet = this.rain || 0;
    const c = this.clouds || (this.clouds = this.makeClouds());
    const v = dt * H.drift * (1 + wet * 1.2);
    c.x += v * .82; c.z += v * .57; c.turn += v * .16; c.since += dt;
    const state = () => ({ sun: s.sunDir.slice(), heavy: wet, cover: H.cover + (1 - H.cover) * Math.min(1, wet * 1.5) * .6 - .1 * s.night * (1 - wet), drift: [c.x, c.z, c.turn] });
    // A sky that has changed all at once (a save loaded, a night slept through) is drawn whole there and then, and faded over to like any
    // other: what you are looking at never cuts from one lot of clouds to another. The sun handing over to the moon is no such change,
    // since by then neither gives them any light.
    const want = state(), n = c.now, lit = s.sunCol[0] > .05;
    const jump = !n || (c.since > .5 && (Math.abs(want.heavy - n.heavy) > .3 || Math.abs(want.cover - n.cover) > .2 || (lit && want.sun[0] * n.sun[0] + want.sun[1] * n.sun[1] + want.sun[2] * n.sun[2] < .994)));
    if (jump) { c.now = want; c.strip = 0; c.since = 0; } else if (!c.strip) c.now = want;
    const p = this.pClouds.use(), m = c.now, w = DOME.w / DOME.strips;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.maps[c.next].fbo);
    gl.viewport(0, 0, DOME.w, DOME.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(jump ? 0 : c.strip * w, 0, jump ? DOME.w : w, DOME.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, c.noise);
    gl.uniform1i(p.u.uNoise, 0);
    gl.uniform3fv(p.u.uSun, m.sun);
    gl.uniform4f(p.u.uDrift, m.drift[0], m.drift[1], m.drift[2], m.cover);
    gl.uniform1f(p.u.uHeavy, m.heavy);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindTexture(gl.TEXTURE_3D, null);
    if (!jump && ++c.strip < DOME.strips) return;
    c.strip = 0;
    c.from = n ? c.to : c.next;
    c.to = c.next;
    c.next = [0, 1, 2].find((i) => i !== c.from && i !== c.to);
  }

  // What thick air does to the sky (skyMurk in shaders.js). It goes by how much thicker than on a dry day the haze is, so it comes and goes with it.
  murk() {
    const M = SKY.murk, k = Math.max(0, (this.sky.fogDensity || 0) / CLEAR - 1);
    return [1 - M.cool * (1 - Math.exp(-k * 1.2)), M.amount * k, Math.max(.01, M.reach)];
  }

  // The haze a long way off, which goes over to the colour of the sky behind it (applyFog): what that is along the very bottom of the sky, and a
  // little way up it, clouds and all. The same sums as the sky itself is painted with (skyOpen, skyClouds, skyMurk and SKY_FS in shaders.js), taken
  // at one height and over an even spread of cloud. After dark there is nothing in the sky to go into, and it is the haze's own colour.
  farHaze() {
    const s = this.sky, fog = this.underwater ? [.01, .06, .08] : s.fog, F = this.hazeAt || (this.hazeAt = { low: [0, 0, 0], sky: [0, 0, 0] });
    const H = HEAVENS, M = this.murk(), rain = this.rain || 0, day = this.underwater ? 0 : 1 - (s.night || 0), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const lowSun = 1 - ss(.08, .62, s.sunDir[1]), heat = H.warm * M[0], warm = heat * (1 - .45 * lowSun) * (1 - .2 * rain), light = H.light / Math.max(1, this.exposure || 1);
    const mix = (a, b, k) => a + (b - a) * k, COOL = [.46, .49, .51], HOT = [.68, .52, .31], TINT = [1.16, 1, .76], clear = Math.exp(-M[1] / (.08 + M[2]));
    const SUN = [[.93, 1, 1.08], [1.24, .96, .62]], SKYLIT = [1.2, .92, .68], edge = (1 - ss(.08, .5, s.sunDir[1])) * .012;
    for (let i = 0; i < 3; i++) {
      const open = s.horizon[i] * mix(COOL[i], HOT[i], warm) + s.sunCol[i] * edge;
      const cloud = (s.sunCol[i] * mix(SUN[0][i], SUN[1][i], warm) * .1 + s.skyCol[i] * mix(1, SKYLIT[i], warm) * (.27 + .17 * rain)) * (1 + 1.1 * lowSun) * .8;
      F.low[i] = fog[i] * mix(1, TINT[i], heat * (1 - .4 * rain) * day);
      F.sky[i] = mix(fog[i], mix(fog[i], (open * .55 + cloud * .45) * light, clear), day);
    }
    return F;
  }

  bindClouds(p) {
    const gl = this.gl, c = this.clouds, H = HEAVENS;
    if (!p.u.uHeaven) return;
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, c.maps[c.from].tex); gl.uniform1i(p.u.uDomeA, 4);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, c.maps[c.to].tex); gl.uniform1i(p.u.uDomeB, 5);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(p.u.uDomeMix, c.strip / DOME.strips);
    if (p.u.uMoon) gl.uniform1f(p.u.uMoon, this.sky.isSun ? 0 : 1);
    if (p.u.uRainSky) gl.uniform1f(p.u.uRainSky, this.rain || 0);
    if (p.u.uMurk) gl.uniform3fv(p.u.uMurk, this.murk());
    if (p.u.uDawn) gl.uniform4fv(p.u.uDawn, this.dawn || NONE);
    // Your eyes opening up indoors do not touch it: the sky stays as it is, whatever you are standing under.
    gl.uniform4f(p.u.uHeaven, H.light / Math.max(1, this.exposure || 1), H.warm, H.shape, 1);
  }

  drawBeams() {
    const gl = this.gl;
    if (!this.beams.length) return;
    const p = this.pBeam.use();
    this.frameUniforms(p, false);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.fbos.depthCopy);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uDepth, 4);
    gl.uniform2f(p.u.uResolution, this.width, this.height);
    gl.uniform2f(p.u.uNearFar, this.zNear || .2, 9000);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVAO);
    for (const b of this.beams) {
      gl.uniform3f(p.u.uBeamPos, b.x, b.y, b.z);
      gl.uniform4f(p.u.uBeamDir, b.dx, b.dy, b.dz, b.len);
      gl.uniform1f(p.u.uBeamWide, b.wide);
      gl.uniform3f(p.u.uBeamCol, b.r, b.g, b.b);
      gl.drawArrays(gl.TRIANGLES, 0, 18 * 6);
    }
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.stats.draws += this.beams.length;
  }

  frameUniforms(p, withLighting = true) {
    const gl = this.gl, u = p.u, s = this.sky;
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
    if (u.uCam) gl.uniform3fv(u.uCam, this.camPos);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, s.sunDir);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, s.sunCol);
    if (u.uSkyCol) gl.uniform3fv(u.uSkyCol, s.skyCol);
    if (u.uHorizon) gl.uniform3fv(u.uHorizon, s.horizon);
    if (u.uGroundCol) gl.uniform3fv(u.uGroundCol, s.ground);
    if (u.uFogCol) gl.uniform3fv(u.uFogCol, this.underwater ? [.01, .06, .08] : s.fog);
    if (u.uFogLow) { const h = this.farHaze(); gl.uniform3fv(u.uFogLow, h.low); gl.uniform3fv(u.uFogSky, h.sky); }
    if (u.uFogDensity) gl.uniform1f(u.uFogDensity, this.underwater ? .09 : s.fogDensity);
    if (u.uAir) {
      // The same mist drawMist lays down, taken as even: its banks come to about two fifths of their full thickness, more where rain fills the gaps.
      const a = this.airNow(), k = a.dens * (.42 + .4 * Math.min(1, a.haze)), on = this.quality.volumetric ? 1 : 0;
      gl.uniform3f(u.uAir, k * on, k * (PICTURE.lampVeil + 1 - on), PICTURE.lampGlow);
    }
    if (u.uTime) gl.uniform1f(u.uTime, this.time);
    if (u.uWet) gl.uniform1f(u.uWet, s.wet || 0);
    if (u.uRainNow) gl.uniform1f(u.uRainNow, (this.rain || 0) * this.sky.picture.rainGround);
    if (u.uRunTime) gl.uniform1f(u.uRunTime, (this.runTime || 0) % 10000);
    if (u.uCrackPts) gl.uniform4fv(u.uCrackPts, this.crackPts || (this.crackPts = new Float32Array(64).fill(-1)));
    if (u.uNightGlow) gl.uniform1f(u.uNightGlow, this.nightGlow);
    if (u.uMovers) {
      // Each mover: box corner and material, far corner and rise, then the shade offset (the rise itself, unless given).
      const m = this.movers || [], buf = this.moverBuf || (this.moverBuf = new Float32Array(192)), n = Math.min(16, m.length);
      for (let i = 0; i < n; i++) { buf.set(m[i].slice(0, 8), i * 12); buf[i * 12 + 8] = m[i].length > 8 ? m[i][8] : m[i][7]; }
      gl.uniform4fv(u.uMovers, buf);
      gl.uniform1i(u.uMoverN, n);
    }
    if (!withLighting) return;
    if (u.uShadow) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shadowTex);
      gl.uniform1i(u.uShadow, 7);
      gl.uniformMatrix4fv(u.uShadowMat, false, this.shadowFlat);
      gl.uniform3f(u.uShadowRange, this.ranges[0] * .9, this.ranges[1] * .9, this.quality.cascades === 2 ? this.ranges[1] : this.ranges[2]);
      gl.uniform1i(u.uShadowOn, this.sky.night > .97 ? 0 : 1);
    }
    if (u.uCityLight) {
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, this.texLights);
      gl.uniform1i(u.uCityLight, 6);
      gl.uniform1f(u.uCityLightK, s.cityLightK);
    }
    if (u.uRooms) {
      const b = this.roomBox;
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_3D, this.texRooms);
      gl.uniform1i(u.uRooms, 14);
      gl.uniform4f(u.uRoomO, b ? b[0] : 0, b ? b[1] : 0, b ? b[2] : 0, b ? b[6] : 0);
      gl.uniform3f(u.uRoomS, b ? b[3] : 1, b ? b[4] : 1, b ? b[5] : 1);
    }
    if (u.uFlood) {
      gl.uniform4fv(u.uFlood, this.flood);
      if (this.flood[3] > 0) gl.uniform4fv(u.uFloodLamp, this.floodLamps);
    }
    if (u.uLightCount !== undefined && u.uLightCount !== null) {
      gl.uniform1i(u.uLightCount, this.lightCount);
      if (this.lightCount) {
        gl.uniform4fv(u.uLightPos, this.lightPos);
        gl.uniform3fv(u.uLightCol, this.lightCol);
      }
      // Your torch: from your eyes, or in third person from your chest (spotFrom, spotAim).
      const sf = this.spotFrom || this.camPos;
      gl.uniform4f(u.uSpotPos, sf[0], sf[1], sf[2], this.spot);
      gl.uniform3fv(u.uSpotDir, this.spotFrom && this.spotAim ? this.spotAim : this.camForward);
      gl.uniform1i(u.uSpotN, this.spotN);
      if (this.spotN) {
        gl.uniform4fv(u.uSpots, this.spotPos);
        gl.uniform4fv(u.uSpotDirs, this.spotDir);
        gl.uniform3fv(u.uSpotCols, this.spotCol);
      }
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  cascadeMatrix(i, range) {
    const s = this.sky.sunDir;
    const cam = this.camPos, f = this.camForward;
    const cx0 = cam[0] + f[0] * range * .35, cz0 = cam[2] + f[2] * range * .35;
    const cy0 = Math.max(STREET_Y, cam[1]);
    const depth = 900;
    const tmp = this.tmpMat || (this.tmpMat = mat4());
    lookAt(tmp, cx0 + s[0] * depth * .5, cy0 + s[1] * depth * .5, cz0 + s[2] * depth * .5, cx0, cy0, cz0, 0, 1, 0);
    // Snap the light-space origin to whole texels so shadow edges do not shimmer.
    const texel = (range * 2) / this.shadowSize;
    const lx = tmp[0] * cx0 + tmp[4] * cy0 + tmp[8] * cz0 + tmp[12];
    const ly = tmp[1] * cx0 + tmp[5] * cy0 + tmp[9] * cz0 + tmp[13];
    tmp[12] += Math.round(lx / texel) * texel - lx;
    tmp[13] += Math.round(ly / texel) * texel - ly;
    const pr = this.tmpOrtho || (this.tmpOrtho = mat4());
    ortho(pr, -range, range, -range, range, 1, depth * 1.6);
    multiply(this.shadowMats[i], pr, tmp);
    this.shadowFlat.set(this.shadowMats[i], i * 16);
  }

  // The prepared cube batch shares its transforms with the colour pass.
  renderShadows(world, far, actors, force, cubes) {
    const gl = this.gl;
    if (this.sky.night > .97) return;   // no moonlight: nothing to cast from
    const count = this.quality.cascades;
    this.shadowFrame++;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2.5);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    for (let i = 0; i < count; i++) {
      if (!force && this.shadowInitFrames <= 0) {
        if (i === 1 && this.shadowFrame % 3 !== 0) continue;
        if (i === 2 && this.shadowFrame % 40 !== 7) continue;
      }
      const range = this.ranges[i];
      this.cascadeMatrix(i, range);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBOs[i]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      frustumPlanes(this.tmpPlanes, this.shadowMats[i]);
      // The shadow frustum's near plane must not clip casters; drop it.
      this.tmpPlanes[16] = 0; this.tmpPlanes[17] = 0; this.tmpPlanes[18] = 0; this.tmpPlanes[19] = 1;
      this.pShadow.use();
      gl.uniformMatrix4fv(this.pShadow.u.uMat, false, this.shadowMats[i]);
      let shadow = this.pShadow;
      world.forEachMesh((c) => {
        if (!c.oq) return;
        const x = c.cx * CS, y = c.cy * CS, z = c.cz * CS;
        if (!aabbInFrustum(this.tmpPlanes, x, y, z, x + CS, y + CS, z + CS)) return;
        const program = c.shadowAfter && c.data ? this.pEditShadow : this.pShadow;
        if (shadow !== program) {
          shadow = program.use();
          gl.uniformMatrix4fv(shadow.u.uMat, false, this.shadowMats[i]);
        }
        if (shadow === this.pEditShadow) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.shadowCells);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CS, CS * CS, gl.RED, gl.UNSIGNED_BYTE, c.data);
        }
        gl.uniform3f(shadow.u.uOrigin, x, y, z);
        gl.bindVertexArray(c.vao);
        gl.drawElements(gl.TRIANGLES, c.oq * 6, gl.UNSIGNED_INT, 0);
        this.stats.draws++;
      });
      if (i >= 1 && far) {
        this.pFarShadow.use();
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.texMask);
        gl.uniform1i(this.pFarShadow.u.uLoadMask, 2);
        gl.uniform2f(this.pFarShadow.u.uWorldSize, WX, WZ);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniformMatrix4fv(this.pFarShadow.u.uMat, false, this.shadowMats[i]);
        far.drawShadow(gl, this.tmpPlanes);
      }
      if (i === 0 && actors) {
        const pa = this.pActorShadow.use();
        this.frameUniforms(pa, false);
        gl.uniform1i(pa.u.uDepthOnly, 1);
        gl.uniformMatrix4fv(pa.u.uShadowOverride, false, this.shadowMats[0]);
        if (pa.u.uVariants && actors.variantTex) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, actors.variantTex); gl.uniform1i(pa.u.uVariants, 5); gl.activeTexture(gl.TEXTURE0); }
        actors.drawShadow(gl);
      }
      // Keep moving debris out of the distant map, which can hold a pose for 40 frames.
      const n = cubes && i < 2 && cubes.shadowCount(i, this.tmpPlanes);
      if (n) {
        const pc = this.pCubeShadow.use();
        gl.uniform1i(pc.u.uDepthOnly, 1);
        gl.uniformMatrix4fv(pc.u.uShadowOverride, false, this.shadowMats[i]);
        cubes.drawShadow(gl, this, i, n);
      }
    }
    this.shadowInitFrames--;
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
  }

  renderWorld(world, far, drawOpaqueExtras, drawTransparentExtras, drawFinalLayer, opts) {
    const gl = this.gl, f = this.fbos;
    this.drawClouds();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Chunks (front to back for early-z)
    if (this.paint) this.paint.flush(gl);
    const p = this.pChunk.use();
    this.frameUniforms(p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.uniform1i(p.u.uPalette, 1);
    const sway = (1 + Math.min(1.6, Math.hypot(this.windX || 0, this.windZ || 0) * .25 + (this.rain || 0) * .8)) * (this.swayK ?? 1);
    if (p.u.uSway) gl.uniform1f(p.u.uSway, sway);
    // The grass waves run on their own clock, which goes faster the harder the weather: wound on a frame at a time, so a change in the
    // wind speeds them up or slows them down without them jumping.
    const gdt = Math.max(0, Math.min(.1, this.time - (this.grassLast ?? this.time)));
    this.grassLast = this.time;
    this.grassT = ((this.grassT || 0) + gdt * Math.max(.3, sway)) % 6283.18;
    if (p.u.uGrassT) gl.uniform1f(p.u.uGrassT, this.grassT);
    // Leaves and cloth sway on a clock of their own too: a little quicker than real time, and quicker still in a downpour.
    this.swayT = ((this.swayT || 0) + gdt * (1.15 + (this.rain || 0) * .75 + Math.min(.4, Math.hypot(this.windX || 0, this.windZ || 0) * .08))) % 6283.18;
    if (p.u.uSwayT) gl.uniform1f(p.u.uSwayT, this.swayT);
    if (p.u.uFlagPoles && this.flagPoles) { gl.uniform3fv(p.u.uFlagPoles, this.flagPoles); gl.uniform1i(p.u.uFlagN, this.flagPoles.length / 3); }
    if (p.u.uGrassWave) gl.uniform1f(p.u.uGrassWave, this.grassWave ? 1 : 0);
    gl.uniform1i(p.u.uGlassPass, 0);
    this.bindRainMap(p); this.bindBlood(p);
    gl.activeTexture(gl.TEXTURE0);
    const visible = this.visible || (this.visible = []);
    visible.length = 0;
    const cam = this.camPos;
    world.forEachMesh((c) => {
      const x = c.cx * CS, y = c.cy * CS, z = c.cz * CS;
      if (!aabbInFrustum(this.planes, x, y, z, x + CS, y + CS, z + CS)) return;
      const dx = x + 16 - cam[0], dy = y + 16 - cam[1], dz = z + 16 - cam[2];
      c.camDist = dx * dx + dy * dy + dz * dz;
      visible.push(c);
    });
    visible.sort((a, b) => a.camDist - b.camDist);
    for (const c of visible) {
      if (!c.oq) continue;
      gl.uniform3f(p.u.uOrigin, c.cx * CS, c.cy * CS, c.cz * CS);
      gl.bindVertexArray(c.vao);
      gl.drawElements(gl.TRIANGLES, c.oq * 6, gl.UNSIGNED_INT, 0);
      this.stats.draws++;
      this.stats.tris += c.oq * 2;
    }

    // Strands of grass, near you.
    this.drawGrass(sway);

    // Far proxies
    if (far) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texMask);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texCity);
      gl.activeTexture(gl.TEXTURE0);
      const pf = this.pFar.use();
      this.frameUniforms(pf);
      gl.uniform1i(pf.u.uLoadMask, 2);
      gl.uniform2f(pf.u.uWorldSize, WX, WZ);
      // Both sides: where the built blocks have taken over half of something, the inside of the rest shows through the cut.
      gl.disable(gl.CULL_FACE);
      far.draw(gl, this.planes);
      gl.enable(gl.CULL_FACE);
      // The trees out there, as pictures, wherever the real ones are not built yet.
      if (far.trees) {
        const pt = this.pTree.use();
        this.frameUniforms(pt);
        gl.uniform1i(pt.u.uLoadMask, 2);
        gl.uniform2f(pt.u.uWorldSize, WX, WZ);
        far.trees.draw(gl, pt);
      }
      // The grass out there, past the strands, wherever it grows: built or not, nothing else is drawn of it that far off.
      this.drawTufts(far.grass, sway);
      // And the dead out there, past the real ones.
      if (far.horde && far.horde.count && far.horde.show) {
        const ph = this.pHorde.use();
        this.frameUniforms(ph);
        far.horde.draw(gl, ph);
      }
      const pg = this.pGround.use();
      this.frameUniforms(pg);
      gl.uniform1i(pg.u.uLoadMask, 2);
      gl.uniform1i(pg.u.uCityMap, 3);
      gl.uniform2f(pg.u.uWorldSize, WX, WZ);
      // At the street, where the built street is, so the two meet level.
      gl.uniform1f(pg.u.uY, STREET_Y - .04);
      gl.bindVertexArray(this.landVAO);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
      gl.enable(gl.CULL_FACE);
    }

    if (drawOpaqueExtras) drawOpaqueExtras(gl);

    // Sky fills what is left, drawn at the far plane.
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    const ps = this.pSky.use();
    this.frameUniforms(ps, false);
    gl.uniformMatrix4fv(ps.u.uInvViewProj, false, this.invViewProj);
    gl.uniform1f(ps.u.uNight, this.sky.night);
    if (ps.u.uSunUp) gl.uniform1f(ps.u.uSunUp, this.sky.sunUp ?? 1);
    gl.uniform1f(ps.u.uStars, this.stars ?? 1);
    if (ps.u.uCloud) gl.uniform1f(ps.u.uCloud, 1.05 + this.rain * 1.1);
    this.bindClouds(ps);
    gl.bindVertexArray(this.emptyVAO);
    gl.depthFunc(gl.LEQUAL);
    this.drawFullscreenAtFar(gl);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    // Water
    if (!this.underwater) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const pw = this.pWater.use();
      this.frameUniforms(pw);
      this.bindClouds(pw);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texCity);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texMask);
      gl.activeTexture(gl.TEXTURE0);
      if (pw.u.uCityMap) gl.uniform1i(pw.u.uCityMap, 3);
      if (pw.u.uLoadMask) gl.uniform1i(pw.u.uLoadMask, 2);
      if (pw.u.uWorldSize) gl.uniform2f(pw.u.uWorldSize, WX, WZ);
      // A hair under the level, so a block top at the waterline never fights the surface for the same place.
      gl.uniform1f(pw.u.uY, WATER_Y - .12);
      gl.uniform1i(pw.u.uWaterBeamN, this.waterBeamN);
      if (this.waterBeamN) {
        gl.uniform4fv(pw.u.uWaterBeamA, this.waterBeamA);
        gl.uniform4fv(pw.u.uWaterBeamB, this.waterBeamB);
        gl.uniform3fv(pw.u.uWaterBeamC, this.waterBeamC);
      }
      gl.bindVertexArray(this.planeVAO);
      gl.disable(gl.CULL_FACE);
      // Pulled a little towards you in the depth test, more the flatter you look across it: a long way off, the sand a hand under the
      // surface and the surface itself come out at the same depth, and they flickered between each other.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -8);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.CULL_FACE);
    }

    // The painted frames and bars of the windows are solid, though they are drawn with the glass: they go into the depth first, or the mist
    // and everything else worked out from it would take them for whatever is a long way off behind them.
    if (this.paint) {
      const pf = this.pChunk.use();
      this.frameUniforms(pf);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(pf.u.uGlassPass, 2);
      gl.colorMask(false, false, false, false);
      for (const c of visible) {
        if (!c.gq) continue;
        gl.uniform3f(pf.u.uOrigin, c.cx * CS, c.cy * CS, c.cz * CS);
        gl.bindVertexArray(c.vao);
        gl.drawElements(gl.TRIANGLES, c.gq * 6, gl.UNSIGNED_INT, c.oq * 6 * 4);
      }
      gl.colorMask(true, true, true, true);
    }

    // Copy depth for soft particles and post effects.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.scene.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.depthCopyFBO);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene.fbo);

    // Glass, back to front
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const pg2 = this.pChunk.use();
    this.frameUniforms(pg2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(pg2.u.uGlassPass, 1);
    this.bindRainMap(pg2); this.bindBlood(pg2);
    // Both sides of glass: the back of a pane only ever shows the rain on its outside, and is thrown away otherwise.
    gl.disable(gl.CULL_FACE);
    for (let i = visible.length - 1; i >= 0; i--) {
      const c = visible[i];
      if (!c.gq) continue;
      gl.uniform3f(pg2.u.uOrigin, c.cx * CS, c.cy * CS, c.cz * CS);
      gl.bindVertexArray(c.vao);
      gl.drawElements(gl.TRIANGLES, c.gq * 6, gl.UNSIGNED_INT, c.oq * 6 * 4);
    }
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    this.settleHistory();
    this.drawMist();
    if (drawTransparentExtras) drawTransparentExtras(gl);
    gl.bindVertexArray(null);
  }

  // The mist and the spray in the air: how thick a block of it is where there is a bank of it, and how much of that is there everywhere in rain.
  airNow() {
    const s = this.sky, P = s.picture, day = 1 - s.night;
    return { dens: P.mist * (.0052 + this.rain * .0085) * s.mist * (this.fogK || 1), haze: P.rainMist * Math.min(.2 + .06 * day, this.rain * (.22 + .07 * day)) * (this.rainVis ?? 1) };
  }

  // Mist in the air, laid over the solid scene. The rain, the smoke, sparks, beams and falling glass go on over it afterwards, each dimmed
  // by the air in front of it (airClear in shaders.js): laid over them too, it dimmed them by however far off the thing behind them was,
  // and the same drop was bright against a wall and gone against the sky beside it.
  drawMist() {
    const gl = this.gl, f = this.fbos, w = this.width, h = this.height;
    if (!this.quality.volumetric) return;
    const air = this.airNow(), bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVAO);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.vol.fbo);
    gl.viewport(0, 0, f.vol.w, f.vol.h);
    const pv = this.pVolume.use();
    this.frameUniforms(pv);
    this.bindRainMap(pv);
    // (The copy of the depth: the scene's own is on the buffer this goes into.)
    bind(0, f.depthCopy);
    gl.uniform1i(pv.u.uDepth, 0);
    gl.uniformMatrix4fv(pv.u.uInvViewProj, false, this.invViewProj);
    gl.uniform1f(pv.u.uVolDensity, air.dens);
    gl.uniform2f(pv.u.uWind, this.windX, this.windZ);
    gl.uniform1f(pv.u.uRainHaze, air.haze);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene.fbo);
    gl.viewport(0, 0, w, h);
    const pb = this.pVolBlit.use();
    bind(0, f.vol.tex);
    bind(1, f.depthCopy);
    gl.uniform1i(pb.u.uTex, 0);
    gl.uniform1i(pb.u.uDepth, 1);
    gl.uniform2f(pb.u.uNearFar, this.zNear || .2, 9000);
    gl.uniform2f(pb.u.uTexel, 1 / f.vol.w, 1 / f.vol.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
  }

  // On the title screen, the solid scene laid over the frames before it (HISTORY_FS) and put back, before the rain and the sprites go on
  // over it: those are drawn fresh every frame, never smeared. Off everywhere else, and the history let go of, so coming back to it never
  // starts from a stale picture.
  settleHistory() {
    const gl = this.gl, f = this.fbos, w = this.width, h = this.height;
    const kill = (t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };
    if (!this.history) { if (f.hist) { f.hist.forEach(kill); f.hist = null; } return; }
    if (!f.hist) { const HF = this.hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]; f.hist = [this.makeTarget(w, h, ...HF, 'linear'), this.makeTarget(w, h, ...HF, 'linear')]; f.histOk = false; }
    const [prev, next] = f.hist;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fbo);
    gl.viewport(0, 0, w, h);
    const p = this.pHistory.use();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.scene.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prev.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uTex, 0);
    gl.uniform1i(p.u.uHist, 1);
    gl.uniform2f(p.u.uTexel, 1 / w, 1 / h);
    // As much of the new frame in each time as makes the same blend over the same time whatever the frame rate.
    gl.uniform1f(p.u.uK, f.histOk ? 1 - Math.exp(-Math.max(this.frameDt || .016, .001) / .05) : 1);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    f.hist = [next, prev];
    f.histOk = true;
    // Back into the scene, colour only: its depth stays for what is drawn next.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, next.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.scene.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
  }

  // Blood on the ground round the camera: how much (r) and the height of the surface it is on (g), a block to a texel.
  bindBlood(p) {
    const gl = this.gl, b = this.blood;
    if (!p.u.uBloodO) return;
    if (!b) { gl.uniform3f(p.u.uBloodO, 0, 0, 0); return; }
    if (!this.texBlood) {
      this.texBlood = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texBlood);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, b.N, b.N, 0, gl.RG, gl.UNSIGNED_BYTE, b.data);
      this.bloodV = b.version;
    }
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, this.texBlood);
    if (this.bloodV !== b.version) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, b.N, b.N, gl.RG, gl.UNSIGNED_BYTE, b.data);
      this.bloodV = b.version;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uBlood, 9);
    gl.uniform3f(p.u.uBloodO, b.x0, b.z0, b.N);
  }

  bindRainMap(p) {
    const gl = this.gl, m = this.rainMap;
    if (!p.u.uRainMapO) return;
    if (!m) { gl.uniform3f(p.u.uRainMapO, 0, 0, 0); return; }
    if (!this.texRainMap) {
      this.texRainMap = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texRainMap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, RAIN_N, RAIN_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, m.packed());
      this.rainMapV = m.version;
    }
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.texRainMap);
    if (this.rainMapV !== m.version) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RAIN_N, RAIN_N, gl.RGBA, gl.UNSIGNED_BYTE, m.packed());
      this.rainMapV = m.version;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uRainMap, 8);
    gl.uniform3f(p.u.uRainMapO, m.x0, m.z0, RAIN_N);
  }

  // Grass in the distance (FarGrass).
  drawTufts(grass, sway, band, see) {
    if (!grass || this.grassStrands === false || this.quality.grass === false || this.underwater) return;
    const gl = this.gl, p = this.pFarGrass.use();
    this.frameUniforms(p);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.uniform1i(p.u.uLoadMask, 2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uPalette, 1);
    gl.uniform3f(p.u.uCamForward, this.camForward[0], this.camForward[1], this.camForward[2]);
    gl.uniform1f(p.u.uGrassT, this.grassT || 0);
    gl.uniform1f(p.u.uSway, sway);
    grass.draw(gl, p, band, see);
  }

  // A blade of grass is three corners: two at the root, one at the tip. Drawn for a square of ground round you, one blade to each spot
  // on a fixed grid; the shader leaves out the ones that are not on grass, or too far off.
  drawGrass(sway) {
    const gl = this.gl, gm = this.grassMap;
    if (!gm || this.grassStrands === false || this.quality.grass === false || this.underwater) return;
    if (!this.grassVAO) {
      this.grassVAO = gl.createVertexArray();
      gl.bindVertexArray(this.grassVAO);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, -.5, 1, .5, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }
    const p = this.pGrass.use();
    this.frameUniforms(p);
    this.bindRainMap(p);
    // The map of where grass grows, one pixel a column.
    if (!this.texGrass) {
      this.texGrass = gl.createTexture();
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, this.texGrass);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GRASS_N, GRASS_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, gm.rgba);
      this.grassV = gm.version; this.grassOf = gm;
    }
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, this.texGrass);
    // Only the rows that changed; all of them if it is a different map from the last one (the prologue has its own).
    if (this.grassV !== gm.version || this.grassOf !== gm) {
      const some = gm.takeRows(), rows = this.grassOf === gm ? some : [0, GRASS_N - 1];
      this.grassOf = gm;
      if (rows) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, rows[0], GRASS_N, rows[1] - rows[0] + 1, gl.RGBA, gl.UNSIGNED_BYTE, gm.rgba.subarray(rows[0] * GRASS_N * 4, (rows[1] + 1) * GRASS_N * 4)); }
      this.grassV = gm.version;
    }
    gl.uniform1i(p.u.uGrassMap, 9);
    gl.uniform3f(p.u.uGrassMapO, gm.x0, gm.z0, GRASS_N);
    gl.uniform3f(p.u.uCamForward, this.camForward[0], this.camForward[1], this.camForward[2]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.uniform1i(p.u.uPalette, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(p.u.uGrassT, this.grassT || 0);
    gl.uniform1f(p.u.uSway, sway);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.grassVAO);
    // Close in, thick and fine; further out, fewer and broader, and on out to the edge of the map of it.
    // Three grids, each sparser than the last, laid over each other: how many blades there are thins out smoothly with distance and
    // each grid only carries what the one before it cannot, so there is no ring where one stops and the next starts.
    const k = gm.reach || 1;
    gl.uniform1f(p.u.uReach, k);
    for (const [a, b, c, d, space, scale] of [[0, 0, 56, 70, .3, 1], [56, 70, 115, 130, .6, 1.2], [115, 130, 190, 210, 1.2, 1.6]]) {
      const [side, all, over, down] = gridOf(d * k, space, gm.see);
      gl.uniform2f(p.u.uAhead, over, down);
      gl.uniform4f(p.u.uBand, a * k, b * k, c * k, d * k);
      gl.uniform1f(p.u.uScale, scale);
      gl.uniform1i(p.u.uSide, side);
      gl.uniform1f(p.u.uSpace, space);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all);
    }
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
    this.stats.draws++;
  }

  drawRain() {
    const gl = this.gl, k = this.rain * this.rainVis;
    if (k < .01 || this.underwater) return;
    const p = this.pRain.use();
    this.frameUniforms(p);
    gl.uniform3f(p.u.uWindRain, this.windX, this.windZ, Math.min(1, this.rain * 1.4));
    gl.uniform2f(p.u.uRainDrift, this.rainDriftX, this.rainDriftZ);
    // Light rain gets a little more body than its share; a downpour is left as it is.
    const light = Math.min(1, this.rain / .3) * (1 - Math.min(1, Math.max(0, (this.rain - .3) / .45)));
    const day = 1 - (1 - PICTURE.rainByDay) * (1 - Math.min(1, this.sky.night || 0));
    gl.uniform1f(p.u.uRainAlpha, this.sky.picture.rainFalling * day * (.22 + this.rain * .4 + light * .09) * (1 + Math.max((this.rainIndoor || 0) * 1.6, this.rainNight || 0)));
    gl.uniform1f(p.u.uRainFloor, this.rainFloor || 0);
    if (p.u.uRainFloorV) gl.uniform1f(p.u.uRainFloorV, this.rainFloor || 0);
    this.bindRainMap(p); this.bindBlood(p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVAO);
    if (p.u.uRainFar) gl.uniform1f(p.u.uRainFar, 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.floor(this.rain * 6500 + (Math.min(1, this.rain / .3) * (1 - Math.min(1, Math.max(0, (this.rain - .3) / .45)))) * 700) + 200);
    // And the rain further off, out to a hundred blocks or so: a wider box, thinner on the ground, only drawn past where the near one fades.
    if (p.u.uRainFar) {
      gl.uniform1f(p.u.uRainFar, 1);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.floor(this.rain * 9000) + 300);
    }
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawFullscreenAtFar(gl) {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  bindSpriteUniforms(p) {
    const gl = this.gl;
    // With the lights: smoke is lit by the fire under it and the lamps around it, worked out once per puff.
    this.frameUniforms(p, true);
    const v = this.view;
    gl.uniform3f(p.u.uRight, v[0], v[4], v[8]);
    gl.uniform3f(p.u.uUp, v[1], v[5], v[9]);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.fbos.depthCopy);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uDepth, 4);
    gl.uniform2f(p.u.uResolution, this.width, this.height);
    gl.uniform2f(p.u.uNearFar, this.zNear || .2, 9000);
  }

  post(viewModelDraw, fx) {
    const gl = this.gl, f = this.fbos, q = this.quality;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVAO);
    const fs = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    const target = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h); };
    const w = this.width, h = this.height;

    // Screen-space AO
    if (q.ssao) {
      target(f.aoB);
      const p = this.pSSAO.use();
      bind(0, f.depth);
      gl.uniform1i(p.u.uDepth, 0);
      gl.uniformMatrix4fv(p.u.uProj, false, this.proj);
      gl.uniformMatrix4fv(p.u.uInvProj, false, this.invProj);
      fs();
      const pb = this.pBlurAO.use();
      gl.uniform1i(pb.u.uTex, 1);
      gl.uniform1i(pb.u.uDepth, 0);
      gl.uniform2f(pb.u.uNearFar, this.zNear || .2, 9000);
      target(f.ao);
      bind(1, f.aoB.tex);
      gl.uniform2f(pb.u.uDir, 2 / w, 0);
      fs();
      target(f.aoB);
      bind(1, f.ao.tex);
      gl.uniform2f(pb.u.uDir, 0, 2 / h);
      fs();
    }

    // Motion blur and depth of field
    target(f.cine);
    {
      const p = this.pMotion.use();
      bind(0, f.scene.tex);
      bind(1, f.depth);
      gl.uniform1i(p.u.uScene, 0);
      gl.uniform1i(p.u.uDepth, 1);
      gl.uniformMatrix4fv(p.u.uInvViewProj, false, this.invViewProj);
      gl.uniformMatrix4fv(p.u.uPrevViewProj, false, this.prevViewProj);
      gl.uniform1f(p.u.uMotion, q.motion ? (fx.motion ?? .55) : 0);
      gl.uniform1f(p.u.uFocus, this.focus);
      gl.uniform1f(p.u.uAperture, q.dof ? this.aperture : 0);
      gl.uniform2f(p.u.uTexel, 1 / w, 1 / h);
      gl.uniform2f(p.u.uNearFar, this.zNear || .2, 9000);
      fs();
    }

    // View model sits on top of the blurred world, with its own depth.
    if (viewModelDraw) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      viewModelDraw(gl);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.bindVertexArray(this.emptyVAO);
    }

    const sceneTex = f.cine.tex;

    // Bloom pyramid
    const chain = f.bloom, glow = q.bloom !== false;
    if (glow) {
      target(chain[0]);
      const p = this.pBright.use();
      bind(0, sceneTex);
      bind(1, f.scene.tex);
      gl.uniform1i(p.u.uTex, 0);
      gl.uniform1i(p.u.uGlowing, 1);
      gl.uniform1f(p.u.uThreshold, 1.0);
      fs();
      const pd = this.pDown.use();
      gl.uniform1i(pd.u.uTex, 0);
      for (let i = 1; i < chain.length; i++) {
        target(chain[i]);
        bind(0, chain[i - 1].tex);
        gl.uniform2f(pd.u.uTexel, .5 / chain[i - 1].w, .5 / chain[i - 1].h);
        fs();
      }
      const pu = this.pUp.use();
      gl.uniform1i(pu.u.uTex, 0);
      gl.uniform1f(pu.u.uWeight, 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = chain.length - 1; i >= 1; i--) {
        target(chain[i - 1]);
        bind(0, chain[i].tex);
        gl.uniform2f(pu.u.uTexel, 1 / chain[i - 1].w, 1 / chain[i - 1].h);
        fs();
      }
      gl.disable(gl.BLEND);
    }

    // Sun position on screen, for rays and the lens flare.
    const s = this.sky.sunDir;
    const c = this.camPos, vp = this.viewProj;
    const sx = c[0] + s[0] * 4000, sy = c[1] + s[1] * 4000, sz = c[2] + s[2] * 4000;
    const cw = vp[3] * sx + vp[7] * sy + vp[11] * sz + vp[15];
    let sunVis = 0, su = 0, sv = 0;
    if (cw > 0) {
      su = (vp[0] * sx + vp[4] * sy + vp[8] * sz + vp[12]) / cw * .5 + .5;
      sv = (vp[1] * sx + vp[5] * sy + vp[9] * sz + vp[13]) / cw * .5 + .5;
      // Fades out as the sun nears the edge of the view. It used to snap, and the whole picture changed with it.
      const off = Math.max(Math.abs(su - .5), Math.abs(sv - .5));
      sunVis = clamp((1 - off) / .55, 0, 1);
      sunVis *= sunVis;
    }
    this.sunUV[0] = su; this.sunUV[1] = sv;
    const sunStrength = this.sky.shafts;
    target(f.rays);
    if (q.rays && sunVis > .002) {
      const p = this.pRays.use();
      bind(0, f.depth);
      bind(1, sceneTex);
      gl.uniform1i(p.u.uDepth, 0);
      gl.uniform1i(p.u.uScene, 1);
      gl.uniform2f(p.u.uSunUV, su, sv);
      // The sun throws real shafts, stronger the more of the view it is in. The moon's stay faint.
      gl.uniform1f(p.u.uStrength, (this.sky.isSun ? .3 + .22 * sunVis : .2) * sunStrength * sunVis * (1 - this.rain * .85));
      fs();
    } else {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    // Soft flare visibility: is there sky at the sun's pixel? Sampled from depth via fx.sunOccluded.
    const flareVis = (fx.flareVis ?? 0) * sunStrength * sunVis * .35;
    // Looking straight into the sun, with nothing in the way: it blinds. Only the sun, only near the middle of the view, worse the more
    // directly you look, and it comes on over a moment rather than in a frame, the way eyes take it.
    const centred = Math.max(0, 1 - Math.hypot((su - .5) * w / h, sv - .5) / .42);
    const glareTo = this.sky.isSun && cw > 0 ? (fx.flareVis ?? 0) * this.sky.sunUp * centred * centred * Math.max(0, 1 - this.rain * 1.6) * Math.min(1, Math.max(0, this.sky.sunDir[1] * 6 + .2)) : 0;
    this.glare = (this.glare ?? 0) + (glareTo - (this.glare ?? 0)) * (glareTo > (this.glare ?? 0) ? .045 : .12);

    // Composite to LDR
    target(f.composite);
    {
      const p = this.pComposite.use();
      bind(0, sceneTex);
      bind(1, chain[0].tex);
      bind(2, q.ssao ? f.aoB.tex : f.ao.tex);
      bind(3, f.rays.tex);
      gl.uniform1i(p.u.uScene, 0);
      gl.uniform1i(p.u.uBloom, 1);
      gl.uniform1i(p.u.uAO, 2);
      gl.uniform1i(p.u.uRays, 3);
      gl.uniform1f(p.u.uExposure, this.exposure * PICTURE.exposure * (this.brightness || 1));
      if (p.u.uGrain) gl.uniform1f(p.u.uGrain, this.grain ?? .3);
      gl.uniform1f(p.u.uBloomAmt, glow ? .075 : 0);
      gl.uniform3fv(p.u.uSunCol, this.sky.sunCol);
      gl.uniform3f(p.u.uFlareData, su, sv, flareVis);
      gl.uniform1f(p.u.uAspect, w / h);
      gl.uniform1f(p.u.uHurt, fx.hurt || 0);
      gl.uniform1f(p.u.uSat, fx.sat ?? .74);
      if (p.u.uVibrance) gl.uniform1f(p.u.uVibrance, (this.vibrance ?? 1) * (1 + this.sky.wetNight * (WET_NIGHT.vibrance - 1)));
      if (p.u.uGradeMode) gl.uniform1i(p.u.uGradeMode, this.gradeMode | 0);
      if (p.u.uGradeAmt) gl.uniform1f(p.u.uGradeAmt, this.gradeAmt ?? 1);
      gl.uniform1f(p.u.uTime, this.time);
      gl.uniform1f(p.u.uFlash, fx.flash || 0);
      if (p.u.uGlare) gl.uniform1f(p.u.uGlare, this.glare || 0);
      gl.uniform1f(p.u.uFade, (fx.fade ?? 1) * PICTURE.gain);
      gl.uniform1f(p.u.uInfected, fx.infected || 0);
      if (p.u.uRainTint) gl.uniform1f(p.u.uRainTint, Math.min(1, (fx.rainTint || 0) + this.sky.wetNight * WET_NIGHT.blue));
      fs();
    }

    // FXAA to the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const p = this.pFXAA.use();
    bind(0, f.composite.tex);
    gl.uniform1i(p.u.uTex, 0);
    gl.uniform2f(p.u.uTexel, 1 / w, 1 / h);
    gl.uniform1f(p.u.uSmooth, q.aa === 'off' ? 0 : 1);
    fs();
    gl.activeTexture(gl.TEXTURE0);
    gl.depthMask(true);
  }

  // How much sky is at a world point on screen (used to gate the lens flare).
  sunOcclusion(world) {
    const s = this.sky.sunDir, c = this.camPos;
    const hit = world.raycast(c[0], c[1], c[2], s[0], s[1], s[2], 220, true);
    return hit ? 0 : 1;
  }
}
