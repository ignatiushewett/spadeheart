// The builder's renderer: a small one of its own, but drawing the blocks with the game's own mesher, chunk shaders, sky and final
// colour grade, so a structure looks here as it will in the street. Nothing from the game's Renderer class is used (it wants a whole
// city behind it); the shaders are imported as they are and every uniform the game would feed them from the world is left neutral.
import { GRASS_VS, GRASS_FS, CHUNK_VS, CHUNK_FS, SHADOW_VS, SHADOW_FS, FS_VS, SKY_FS, COMPOSITE_FS } from '../../src/engine/shaders.js';
import { makeMesher } from '../../src/shared/mesher.js';
import { PALETTE, M, FLAGS, F_LEAF, F_CLOTH, F_GLASS } from '../../src/shared/materials.js';

// The game's grass strands on the grass blocks, as in the street: the game's own blade shader, fed a map of where the grass is (one
// pixel a column: the height of the grass block, which grass, and whether anything is over it), worked out here from the structure.
const GN = 128;
const GKIND = new Uint8Array(256);
GKIND[M.GRASS] = 1; GKIND[M.GRASS2] = 2; GKIND[M.GRASS_DRY] = 3;
const GSEE = (id) => (FLAGS[id] & (F_LEAF | F_CLOTH | F_GLASS)) !== 0;
import { CS, WX, STREET_Y } from '../../src/shared/constants.js';
import { mat4, multiply, perspective, ortho, lookAt, invert } from '../../src/engine/math.js';

// The plate sits where the street does in the game, so the shaders' grime near the ground and fog low down come out as they would.
export const OY = STREET_Y;

const GROUND_VS = `#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform vec4 uRect;
uniform float uY;
out vec3 vWorld;
void main(){
  int i=gl_VertexID;
  vec2 c=vec2((i==1||i==2||i==4)?1.:0.,(i==2||i==4||i==5)?1.:0.);
  vec3 p=vec3(mix(uRect.x,uRect.z,c.x),uY,mix(uRect.y,uRect.w,c.y));
  vWorld=p;
  gl_Position=uViewProj*vec4(p,1.);
}`;

// The ground round the plate: dark tarmac on the plate, with a block grid and a heavier line every eight; trodden earth beyond. Lit by
// the same sun and sky as the blocks, and in their shadows.
const GROUND_FS = `#version 300 es
precision highp float;
precision highp sampler2DArrayShadow;
in vec3 vWorld;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform vec2 uPlate;
uniform float uGrid;
uniform mat4 uShadowM;
uniform sampler2DArrayShadow uShadowMap;
uniform sampler2D uCover;   // the first air over each column of the plate: the ground under a roof is lit as a floor indoors is
uniform float uCoverOn;
out vec4 outCol;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float line(vec2 p,float every,float w){
  vec2 q=p/every, f=abs(fract(q-.5)-.5)/max(fwidth(q),vec2(1e-4));
  return 1.-clamp(min(f.x,f.y)-w,0.,1.);
}
void main(){
  vec2 p=vWorld.xz;
  bool on=p.x>=0.&&p.y>=0.&&p.x<=uPlate.x&&p.y<=uPlate.y;
  vec2 cell=floor(p);
  vec3 col=on?vec3(.05,.05,.054):vec3(.045,.042,.03);
  col*=.86+.22*h(cell);
  float sh=1.;
  vec4 sc=uShadowM*vec4(vWorld+vec3(0.,.04,0.),1.);
  vec3 sp=sc.xyz*.5+.5;
  if(sp.x>0.&&sp.y>0.&&sp.x<1.&&sp.y<1.&&sp.z<1.){
    float t=1./float(textureSize(uShadowMap,0).x); sh=0.;
    for(int k=0;k<4;k++){ vec2 o=vec2(k&1,k>>1)-.5; sh+=texture(uShadowMap,vec4(sp.xy+o*t*1.2,0.,sp.z-.0003)); }
    sh*=.25;
  }
  float ndl=max(uSunDir.y,0.);
  // Open to the sky the way the mesher counts it for the blocks: this column, and a few round it.
  float sky=1.;
  if(on&&uCoverOn>.5){
    float open=0.;
    vec2 q[7]=vec2[7](vec2(0.),vec2(-4.,0.),vec2(4.,0.),vec2(0.,-4.),vec2(0.,4.),vec2(-2.,-2.),vec2(2.,2.));
    for(int k=0;k<7;k++){
      ivec2 t=ivec2(cell+q[k]);
      bool inPlate=t.x>=0&&t.y>=0&&float(t.x)<uPlate.x&&float(t.y)<uPlate.y;
      float top=inPlate?texelFetch(uCover,t,0).r*255.:0.;
      open+=(top<.5?1.:0.)*(k==0?2.:1.);
    }
    sky=open/8.;
  }
  vec3 c=col*(uSkyCol*.85*mix(.07,1.,sky)+uSunCol*ndl*sh*mix(.25,1.,sky));
  if(on&&uGrid>.5){
    float d=length(vWorld-uCam);
    float minor=line(p,1.,.0)*smoothstep(70.,10.,d)*.5, major=line(p,8.,.3);
    c+=vec3(.06,.064,.07)*max(minor,major)*(.4+.6*sh);
  }
  // The plate's edge, always.
  vec2 e=min(p,uPlate-p);
  if(e.x>-.15&&e.y>-.15&&min(e.x,e.y)<.12) c+=vec3(.2,.16,.08);
  float d=length(vWorld-uCam);
  c=mix(c,uFogCol,1.-exp(-uFogDensity*d));
  outCol=vec4(c,1.);
}`;

// Outlines and the see-through face over whatever the crosshair is on.
const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
uniform mat4 uViewProj;
out vec4 vCol;
void main(){ vCol=aCol; gl_Position=uViewProj*vec4(aPos,1.); }`;
const LINE_FS = `#version 300 es
precision highp float;
in vec4 vCol;
out vec4 outCol;
void main(){ outCol=vCol; }`;

function compile(gl, vs, fs) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  // Every uniform by name (arrays by their bare name), and every sampler, so each can be given a texture unit of its own. The game's
  // shaders read textures this page has no use for (the rain map, blood, city lights); left alone they would all sit on unit 0, and
  // samplers of different kinds on one unit stop the draw.
  const u = {}, samplers = [];
  const SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW,
    gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_3D, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY]);
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    const loc = gl.getUniformLocation(p, info.name);
    u[name] = loc;
    if (SAMPLERS.has(info.type)) samplers.push({ name, type: info.type, loc });
  }
  return { p, u, samplers };
}

// Day and night as the game has them (Renderer.setTimeOfDay), without the weather. t: 0 midnight, .25 sunrise, .5 noon, .75 sunset.
export function skyAt(t) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const a = (t - .25) * Math.PI * 2;
  const elev = Math.sin(a);
  let x = Math.cos(a) * .72, y = elev, z = .42;
  const len = Math.hypot(x, y, z);
  x /= len; y /= len; z /= len;
  const up = elev > -.28;
  let sunDir = up ? [x, Math.max(y, .06), z] : [-x, Math.max(-y, .12), -z * .6];
  const l2 = Math.hypot(...sunDir);
  sunDir = sunDir.map((v) => v / l2);
  const ss = (e0, e1, v) => { const k = clamp((v - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
  const dusk = ss(.58, .06, Math.abs(elev)) * ss(-.4, -.04, elev);
  const night = 1 - ss(-.34, .1, elev);
  const mix3 = (a0, b0, k) => [a0[0] + (b0[0] - a0[0]) * k, a0[1] + (b0[1] - a0[1]) * k, a0[2] + (b0[2] - a0[2]) * k];
  let sunCol = mix3([1.75, 1.66, 1.5], [1.9, .92, .42], dusk); sunCol = mix3(sunCol, [0, 0, 0], night);
  let skyCol = mix3([.68, .71, .74], [.32, .27, .3], dusk); skyCol = mix3(skyCol, [.0014, .0017, .0026], night);
  let hor = mix3([.62, .63, .61], [.72, .42, .28], dusk); hor = mix3(hor, [.0016, .002, .0032], night);
  let gnd = mix3([.32, .3, .27], [.15, .11, .1], dusk); gnd = mix3(gnd, [.0006, .0006, .0009], night);
  return {
    sunDir, sunCol, skyCol, horizon: hor, ground: gnd,
    fog: mix3(hor, skyCol, .35).map((v) => v * .72),
    fogDensity: .0021 + night * .0007,
    night, sunUp: clamp((elev + .04) / .07, 0, 1),
  };
}

export class BuildRenderer {
  constructor(canvas, paint = null) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    this.paint = paint;
    this.pChunk = compile(gl, CHUNK_VS, paint ? paint.shader(CHUNK_FS, OY) : CHUNK_FS);
    this.pGrass = compile(gl, GRASS_VS, GRASS_FS);
    this.pShadow = compile(gl, SHADOW_VS, SHADOW_FS);
    this.pSky = compile(gl, FS_VS, SKY_FS);
    this.pComp = compile(gl, FS_VS, COMPOSITE_FS);
    this.pGround = compile(gl, GROUND_VS, GROUND_FS);
    this.pLine = compile(gl, LINE_VS, LINE_FS);

    this.view = mat4(); this.proj = mat4(); this.viewProj = mat4(); this.invViewProj = mat4();
    this.shadowMat = mat4(); this.shadowFlat = new Float32Array(48);
    this.crackPts = new Float32Array(64).fill(-1);
    this.time = 0;
    this.meshes = new Map();
    this.shadowDirty = true;

    const tex2D = (w, h, ifmt, fmt, type, data, filter = gl.NEAREST) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.texPalette = tex2D(256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, PALETTE);
    this.texBlack = tex2D(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    this.texWhite = tex2D(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.dummies = new Map();

    // Sun shadows: one map over the whole plate, in the first layer of the array the game's shaders read (they pick a cascade by
    // distance, and the ranges are set so the first is always the one).
    this.shadowSize = 2048;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shadowTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    // The other two layers are cleared once and never drawn: nothing should ever read them, but if something does it reads "lit".
    for (let l = 1; l < 3; l++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, l);
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.quadIndex = gl.createBuffer();
    this.quadCap = 0;
    this.ensureQuadIndex(65536);
    this.emptyVao = gl.createVertexArray();
    this.lineVao = gl.createVertexArray();
    this.lineBuf = gl.createBuffer();
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);

    this.width = 0; this.height = 0;
    this.scene = null;
    this.padBuf = new Uint8Array((CS + 2) ** 3);
  }

  // A texture of the right kind for a sampler nothing real is bound to: black, empty, and for a shadow sampler, "lit".
  dummy(type) {
    const gl = this.gl;
    if (this.dummies.has(type)) return this.dummies.get(type);
    let d;
    if (type === gl.SAMPLER_2D_ARRAY_SHADOW) d = { target: gl.TEXTURE_2D_ARRAY, tex: this.shadowTex };
    else if (type === gl.SAMPLER_2D_ARRAY || type === gl.SAMPLER_3D) {
      const target = type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D_ARRAY;
      const t = gl.createTexture();
      gl.bindTexture(target, t);
      gl.texImage3D(target, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      d = { target, tex: t };
    } else if (type === gl.SAMPLER_2D_SHADOW) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, new Uint32Array([0xffffffff]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      d = { target: gl.TEXTURE_2D, tex: t };
    } else if (type === gl.INT_SAMPLER_2D || type === gl.UNSIGNED_INT_SAMPLER_2D) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (type === gl.INT_SAMPLER_2D) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32I, 1, 1, 0, gl.RED_INTEGER, gl.INT, new Int32Array(1));
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, 1, 1, 0, gl.RED_INTEGER, gl.UNSIGNED_INT, new Uint32Array(1));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      d = { target: gl.TEXTURE_2D, tex: t };
    } else d = { target: gl.TEXTURE_2D, tex: this.texBlack };
    this.dummies.set(type, d);
    return d;
  }

  // Gives each sampler in the program its own unit, with the named texture if there is one and a harmless stand-in if not.
  // Where the grass is: the top grass block of each column with open air (or leaves, canvas, glass) over it.
  grassMap(vol) {
    const gl = this.gl;
    if (!this.texGrass) {
      this.texGrass = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texGrass);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.grassRgba = new Uint8Array(GN * GN * 4);
    }
    if (this.grassFor === vol && this.grassV === vol.version) return;
    this.grassFor = vol; this.grassV = vol.version;
    const rgba = this.grassRgba.fill(0);
    let any = false;
    for (let z = 0; z < Math.min(GN, vol.sz); z++) for (let x = 0; x < Math.min(GN, vol.sx); x++) {
      let cover = 0;
      for (let y = vol.sy - 1; y >= 0; y--) {
        const id = vol.data[vol.index(x, y, z)];
        if (!id) continue;
        if (GKIND[id]) { const o = (z * GN + x) * 4; rgba[o] = y + OY; rgba[o + 1] = GKIND[id]; rgba[o + 2] = cover; any = true; break; }
        if (GSEE(id)) { cover = 1; continue; }
        break;
      }
    }
    this.grassAny = any;
    gl.bindTexture(gl.TEXTURE_2D, this.texGrass);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GN, GN, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  }

  // The blades, drawn as the game draws them: three grids, each sparser than the last, handing over with distance.
  drawGrass(vol) {
    const gl = this.gl;
    this.grassMap(vol);
    if (!this.grassAny) return;
    if (!this.grassVao) {
      this.grassVao = gl.createVertexArray();
      gl.bindVertexArray(this.grassVao);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, -.5, 1, .5, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }
    const p = this.pGrass;
    gl.useProgram(p.p);
    this.frameUniforms(p);
    this.bindSamplers(p, { uGrassMap: this.texGrass, uPalette: this.texPalette, uShadow: { target: gl.TEXTURE_2D_ARRAY, tex: this.shadowTex } });
    if (p.u.uGrassMapO) gl.uniform3f(p.u.uGrassMapO, 0, 0, GN);
    if (p.u.uCamForward) gl.uniform3fv(p.u.uCamForward, this.camForward);
    if (p.u.uGrassT) gl.uniform1f(p.u.uGrassT, this.time % 6283.18);
    if (p.u.uSway) gl.uniform1f(p.u.uSway, 1);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.grassVao);
    for (const [a, b, c, d, space, scale] of [[0, 0, 56, 70, .3, 1], [56, 70, 115, 130, .6, 1.2], [115, 130, 190, 210, 1.2, 1.6]]) {
      const side = Math.ceil(d * 2 / space);
      gl.uniform4f(p.u.uBand, a, b, c, d);
      gl.uniform1f(p.u.uScale, scale);
      gl.uniform1i(p.u.uSide, side);
      gl.uniform1f(p.u.uSpace, space);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, side * side);
    }
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  bindSamplers(prog, named) {
    const gl = this.gl;
    prog.samplers.forEach((s, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      const real = named[s.name];
      if (real) gl.bindTexture(real.target || gl.TEXTURE_2D, real.tex || real);
      else { const d = this.dummy(s.type); gl.bindTexture(d.target, d.tex); }
      gl.uniform1i(s.loc, i);
    });
    gl.activeTexture(gl.TEXTURE0);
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

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (w === this.width && h === this.height && this.scene) return;
    this.width = w; this.height = h;
    this.canvas.width = w; this.canvas.height = h;
    if (this.scene) {
      gl.deleteTexture(this.scene.color); gl.deleteRenderbuffer(this.scene.depth); gl.deleteFramebuffer(this.scene.fbo);
    }
    const color = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, color);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.scene = { color, depth, fbo };
  }

  // A new volume: everything meshed for the old one goes.
  setVolume(vol) {
    const gl = this.gl;
    for (const m of this.meshes.values()) { gl.deleteBuffer(m.vbo); gl.deleteVertexArray(m.vao); }
    this.meshes.clear();
    this.vol = vol;
    // The mesher works out each face's sky light from the map's column heights; here those are the volume's own columns, so a room
    // with a roof on it is as dark inside as it would be in the city. Rows are the map's width wide, as the mesher indexes them.
    const rows = vol.cz * CS + 40;
    this.colTop = new Uint16Array(vol.sx * vol.sz);
    this.coverBytes = new Uint8Array(vol.sx * vol.sz);
    if (this.texCover) gl.deleteTexture(this.texCover);
    this.texCover = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texCover);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, vol.sx, vol.sz, 0, gl.RED, gl.UNSIGNED_BYTE, this.coverBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.mapHeight = new Int16Array(rows * WX);
    this.terr = new Int16Array(rows * WX).fill(-STREET_Y);
    this.mesher = makeMesher({ height: this.mapHeight, terr: this.terr, lot: new Uint8Array(1), edge: new Uint8Array(1), ground: null });
    vol.markAll();
    this.shadowDirty = true;
  }

  // Meshes every chunk that has changed. bright: every face lit as if out under the sky (no dark interiors).
  update(bright) {
    const vol = this.vol, gl = this.gl;
    if (!vol || !vol.dirty.size) return 0;
    vol.columnTops(this.colTop);
    for (let i = 0; i < this.colTop.length; i++) this.coverBytes[i] = Math.min(255, this.colTop[i]);
    gl.bindTexture(gl.TEXTURE_2D, this.texCover);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, vol.sx, vol.sz, gl.RED, gl.UNSIGNED_BYTE, this.coverBytes);
    this.bright = bright;
    this.mapHeight.fill(0);
    if (!bright) for (let z = 0; z < vol.sz; z++) for (let x = 0; x < vol.sx; x++) this.mapHeight[z * WX + x] = this.colTop[x + z * vol.sx];
    let n = 0;
    for (const key of vol.dirty) {
      const [cx, cy, cz] = key.split(',').map(Number);
      const data = vol.padded(cx, cy, cz, this.padBuf);
      const { verts, opaqueQuads, glassQuads } = this.mesher(data, cx, cy, cz, 0);
      let m = this.meshes.get(key);
      if (!opaqueQuads && !glassQuads) {
        if (m) { gl.deleteBuffer(m.vbo); gl.deleteVertexArray(m.vao); this.meshes.delete(key); }
        n++;
        continue;
      }
      if (!m) {
        m = { cx, cy, cz, vao: gl.createVertexArray(), vbo: gl.createBuffer() };
        gl.bindVertexArray(m.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_BYTE, 8, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, 8, 4);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIndex);
        gl.bindVertexArray(null);
        this.meshes.set(key, m);
      }
      this.ensureQuadIndex(opaqueQuads + glassQuads);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      m.oq = opaqueQuads; m.gq = glassQuads;
      n++;
    }
    vol.dirty.clear();
    this.shadowDirty = true;
    return n;
  }

  // Everything the game's shaders read once a frame, set as the game would on a still, dry day with no lamps lit.
  frameUniforms(p) {
    const gl = this.gl, u = p.u, s = this.sky;
    const set = (name, fn) => { if (u[name]) fn(u[name]); };
    set('uViewProj', (l) => gl.uniformMatrix4fv(l, false, this.viewProj));
    set('uCam', (l) => gl.uniform3fv(l, this.camPos));
    set('uSunDir', (l) => gl.uniform3fv(l, s.sunDir));
    set('uSunCol', (l) => gl.uniform3fv(l, s.sunCol));
    set('uSkyCol', (l) => gl.uniform3fv(l, s.skyCol));
    set('uHorizon', (l) => gl.uniform3fv(l, s.horizon));
    set('uGroundCol', (l) => gl.uniform3fv(l, s.ground));
    set('uFogCol', (l) => gl.uniform3fv(l, s.fog));
    set('uFogDensity', (l) => gl.uniform1f(l, s.fogDensity));
    set('uTime', (l) => gl.uniform1f(l, this.time));
    set('uRunTime', (l) => gl.uniform1f(l, this.time % 10000));
    set('uCrackPts', (l) => gl.uniform4fv(l, this.crackPts));
    set('uNightGlow', (l) => gl.uniform1f(l, s.night));
    set('uShadowMat', (l) => gl.uniformMatrix4fv(l, false, this.shadowFlat));
    set('uShadowRange', (l) => gl.uniform3f(l, 1e5, 1e5, 1e5));
    set('uShadowOn', (l) => gl.uniform1i(l, s.night > .97 ? 0 : 1));
    set('uSpotPos', (l) => gl.uniform4f(l, this.camPos[0], this.camPos[1], this.camPos[2], this.torch ? 2.4 : 0));
    set('uSpotDir', (l) => gl.uniform3fv(l, this.camForward));
    set('uSway', (l) => gl.uniform1f(l, 1));
    set('uSwayT', (l) => gl.uniform1f(l, (this.time * 1.15) % 6283.18));
    set('uGrassT', (l) => gl.uniform1f(l, this.time % 6283.18));
    set('uGrassWave', (l) => gl.uniform1f(l, 1));
  }

  renderShadows() {
    const gl = this.gl, vol = this.vol, s = this.sky;
    const cx = vol.sx / 2, cy = OY + vol.sy / 2, cz = vol.sz / 2;
    const R = Math.hypot(vol.sx, vol.sy, vol.sz) / 2 + 6;
    const d = s.sunDir;
    const up = Math.abs(d[1]) > .98 ? [0, 0, 1] : [0, 1, 0];
    const view = mat4(), proj = mat4();
    lookAt(view, cx + d[0] * R * 2, cy + d[1] * R * 2, cz + d[2] * R * 2, cx, cy, cz, ...up);
    ortho(proj, -R, R, -R, R, R * .5, R * 3.5);
    multiply(this.shadowMat, proj, view);
    for (let i = 0; i < 3; i++) this.shadowFlat.set(this.shadowMat, i * 16);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    const p = this.pShadow;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uMat, false, this.shadowMat);
    for (const m of this.meshes.values()) {
      if (!m.oq) continue;
      gl.uniform3f(p.u.uOrigin, m.cx * CS, m.cy * CS + OY, m.cz * CS);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.oq * 6, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowDirty = false;
  }

  // cam: { x, y, z, yaw, pitch, fov } in builder coordinates. o: { tod, torch, grid, lines: Float32Array of line vertices,
  // tris: Float32Array of see-through triangles } (each vertex x, y, z in builder coordinates, then r, g, b, a).
  render(dt, cam, o) {
    const gl = this.gl;
    this.time += dt;
    this.resize();
    if (o.tod !== this.todWas) { this.todWas = o.tod; this.sky = skyAt(o.tod); this.shadowDirty = true; }
    this.torch = o.torch;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const fx = sy * cp, fy = sp, fz = -cy * cp;
    this.camForward = [fx, fy, fz];
    this.camPos = [cam.x, cam.y + OY, cam.z];
    lookAt(this.view, cam.x, cam.y + OY, cam.z, cam.x + fx, cam.y + OY + fy, cam.z + fz, 0, 1, 0);
    perspective(this.proj, cam.fov, this.width / this.height, .05, 4000);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
    if (this.shadowDirty) this.renderShadows();

    const vol = this.vol, s = this.sky;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    let p = this.pSky;
    gl.useProgram(p.p);
    this.frameUniforms(p);
    this.bindSamplers(p, {});
    if (p.u.uInvViewProj) gl.uniformMatrix4fv(p.u.uInvViewProj, false, this.invViewProj);
    if (p.u.uNight) gl.uniform1f(p.u.uNight, s.night);
    if (p.u.uSunUp) gl.uniform1f(p.u.uSunUp, s.sunUp);
    if (p.u.uCloud) gl.uniform1f(p.u.uCloud, .35);
    if (p.u.uStars) gl.uniform1f(p.u.uStars, 1);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Ground
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    p = this.pGround;
    gl.useProgram(p.p);
    const E = 600;
    gl.uniformMatrix4fv(p.u.uViewProj, false, this.viewProj);
    gl.uniform4f(p.u.uRect, -E, -E, vol.sx + E, vol.sz + E);
    gl.uniform1f(p.u.uY, OY);
    gl.uniform3fv(p.u.uCam, this.camPos);
    gl.uniform3fv(p.u.uSunDir, s.sunDir);
    gl.uniform3fv(p.u.uSunCol, s.sunCol);
    gl.uniform3fv(p.u.uSkyCol, s.skyCol);
    gl.uniform3fv(p.u.uFogCol, s.fog);
    gl.uniform1f(p.u.uFogDensity, s.fogDensity);
    gl.uniform2f(p.u.uPlate, vol.sx, vol.sz);
    gl.uniform1f(p.u.uGrid, o.grid ? 1 : 0);
    gl.uniformMatrix4fv(p.u.uShadowM, false, this.shadowMat);
    gl.uniform1f(p.u.uCoverOn, this.bright ? 0 : 1);
    this.bindSamplers(p, { uShadowMap: { target: gl.TEXTURE_2D_ARRAY, tex: this.shadowTex }, uCover: this.texCover });
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Blocks, opaque then glass, as the game draws them.
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    p = this.pChunk;
    gl.useProgram(p.p);
    this.frameUniforms(p);
    const tex = { uPalette: this.texPalette, uShadow: { target: gl.TEXTURE_2D_ARRAY, tex: this.shadowTex } };
    if (this.paint) Object.assign(tex, this.paint.textures);
    this.bindSamplers(p, tex);
    gl.uniform1i(p.u.uGlassPass, 0);
    for (const m of this.meshes.values()) {
      if (!m.oq) continue;
      gl.uniform3f(p.u.uOrigin, m.cx * CS, m.cy * CS + OY, m.cz * CS);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.oq * 6, gl.UNSIGNED_INT, 0);
    }
    this.drawGrass(vol);
    p = this.pChunk;
    gl.useProgram(p.p);
    this.frameUniforms(p);
    this.bindSamplers(p, tex);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    const glass = [...this.meshes.values()].filter((m) => m.gq);
    const cpos = this.camPos;
    const dist = (m) => (m.cx * CS + 16 - cpos[0]) ** 2 + (m.cy * CS + 16 + OY - cpos[1]) ** 2 + (m.cz * CS + 16 - cpos[2]) ** 2;
    glass.sort((a, b) => dist(b) - dist(a));
    // Opposite windows can share a mesh. Sorting chunks alone lets the
    // far sash draw through the near one. Only solid painted pixels occlude.
    for (let pass = this.paint ? 2 : 1; pass >= 1; pass--) {
      if (pass === 2) {
        gl.colorMask(false,false,false,false);
        gl.depthMask(true);
      }
      gl.uniform1i(p.u.uGlassPass, pass);
      for (const m of glass) {
        gl.uniform3f(p.u.uOrigin, m.cx * CS, m.cy * CS + OY, m.cz * CS);
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.gq * 6, gl.UNSIGNED_INT, m.oq * 6 * 4);
      }
      if (pass === 2) {
        gl.colorMask(true,true,true,true);
        gl.depthMask(false);
      }
    }

    // Outlines and highlights
    p = this.pLine;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uViewProj, false, this.viewProj);
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    const draw = (arr, mode) => {
      if (!arr || !arr.length) return;
      const v = new Float32Array(arr);
      for (let i = 1; i < v.length; i += 7) v[i] += OY;
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
      gl.drawArrays(mode, 0, v.length / 7);
    };
    draw(o.tris, gl.TRIANGLES);
    draw(o.lines, gl.LINES);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // The game's final grade: exposure, tone curve, colour and vignette. No bloom, light shafts or screen-space shading here.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.DEPTH_TEST);
    p = this.pComp;
    gl.useProgram(p.p);
    this.bindSamplers(p, { uScene: this.scene.color, uAO: this.texWhite });
    const f1 = (n, v) => { if (p.u[n]) gl.uniform1f(p.u[n], v); };
    f1('uExposure', .88); f1('uBloomAmt', 0); f1('uSat', .74); f1('uVibrance', 1); f1('uFade', 1); f1('uGrain', 0);
    f1('uAspect', this.width / this.height); f1('uTime', this.time);
    if (p.u.uSunCol) gl.uniform3fv(p.u.uSunCol, s.sunCol);
    if (p.u.uFlareData) gl.uniform3f(p.u.uFlareData, 0, 0, 0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }
}
