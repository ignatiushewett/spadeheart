// One atlas tile per block face, matching the four-by-four wall grid.
const TILE = 4;
export class FacePaint {
  constructor(volume, height, tilesPerRow=128) {
    this.tilesPerRow=tilesPerRow;
    this.volume = volume;
    this.height = height;
    this.rows = Math.ceil(volume.sx * volume.sz * height * 5 / 2048);
    this.index = new Uint16Array(2048 * this.rows);
    this.atlas = document.createElement('canvas');
    this.atlas.width = this.atlas.height = TILE * tilesPerRow;
    this.ctx = this.atlas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.clear();
  }

  clear() {
    this.index.fill(0);
    this.ctx.clearRect(0, 0, this.atlas.width, this.atlas.height);
    this.next = 1;
  }

  // Start at the lower left as seen facing the surface. Top faces read from the south.
  panel(x, y, z, side, w, h, draw) {
    const ROW=this.tilesPerRow;
    const face = ['S','E','N','W','U'].indexOf(side);
    if (face < 0) throw Error('Unknown face ' + side);
    const sheet = document.createElement('canvas');
    sheet.width = w * TILE; sheet.height = h * TILE;
    draw(sheet.getContext('2d'), sheet.width, sheet.height);
    const { sx, sz } = this.volume;
    for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
      const a = x + [1,0,-1,0,1][face]*i;
      const b = y + (face === 4 ? 0 : j);
      const c = z + [0,-1,0,1,0][face]*i - (face === 4 ? j : 0);
      if (b >= this.height || !this.volume.get(a,b,c)) throw Error('Unbacked paint at '+[a,b,c]);
      const key = a + sx * (face + 5 * (c + sz * b));
      const slot = this.index[key] || this.next++;
      if (slot >= ROW * ROW) throw Error('Full face atlas');
      this.index[key] = slot;
      this.ctx.drawImage(sheet,i*TILE,(h-1-j)*TILE,TILE,TILE,slot%ROW*TILE,Math.floor(slot/ROW)*TILE,TILE,TILE);
    }
  }

  upload(gl) {
    this.textures ??= { uFaceIndex: gl.createTexture(), uFaceTiles: gl.createTexture() };
    const bind = tex => {
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    };
    bind(this.textures.uFaceIndex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R16UI,2048,this.rows,0,gl.RED_INTEGER,gl.UNSIGNED_SHORT,this.index);
    bind(this.textures.uFaceTiles);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.atlas);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,2);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  shader(fs, origin) {
    const ROW=this.tilesPerRow;
    const code = `
#define FACE_PAINT
uniform highp usampler2D uFaceIndex;
uniform sampler2D uFaceTiles;
vec4 facePaint(vec3 vp, vec3 sw, vec3 n){
  // Match the atlas tile to fract(sw). The terrain's biased vp can cross
  // a tile edge one fragment early, leaving dotted seams on fine details.
  ivec3 p=ivec3(floor(sw))-ivec3(0,${origin},0);
  float lod=clamp(log2(max(.001,length(fwidth(sw))*4.)),0.,2.);
  if(p.y<0||p.y>=${this.height}||n.y<-.5) return vec4(0.);
  int f=n.z>.5?0:n.x>.5?1:n.z<-.5?2:n.x<-.5?3:4;
  int key=p.x+${this.volume.sx}*(f+5*(p.z+${this.volume.sz}*p.y));
  int slot=int(texelFetch(uFaceIndex,ivec2(key%2048,key/2048),0).r);
  if(slot==0) return vec4(0.);
  vec3 q=fract(sw);
  vec2 uv=vec2(f==1?1.-q.z:f==2?1.-q.x:f==3?q.z:q.x,f==4?q.z:1.-q.y);
  float pad=exp2(ceil(lod))/8.;
  uv=clamp(uv,vec2(pad),vec2(1.-pad));
  vec4 ink=textureLod(uFaceTiles,(vec2(slot%${ROW},slot/${ROW})+uv)/${ROW}.,lod);
  return vec4(pow(ink.rgb,vec3(2.2)),ink.a);
}
`;
    return fs.replace('void main(){',code+'\nvoid main(){');
  }
}
