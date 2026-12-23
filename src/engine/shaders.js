// GLSL sources. LIGHTING is shared by every lit surface so the world, zombies and debris
// all sit in the same atmosphere.
import { M } from '../shared/materials.js';
import { OLIVE } from './foliage.js';
export const MAX_LIGHTS = 16;
export const MAX_SPOTS = 4;

const COMMON = /* glsl */`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArrayShadow;
`;

const FRAME_UNIFORMS = /* glsl */`
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uHorizon;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform vec3 uFogLow;     // and a long way off (Renderer.farHaze): the colour of the sky right along its bottom edge,
uniform vec3 uFogSky;     // and of the sky a little over that
uniform float uFogDensity;
uniform float uTime;
uniform float uWet;
uniform float uRainNow;
uniform float uRunTime;
uniform vec4 uCrackPts[16];   // where glass was last broken: xyz, and a seed for its pattern (w < 0: unused)
uniform vec3 uAir;   // the mist and the rain in the air, to a block: how much it hides, how much of a lamp's own light it stops, and how much of that it throws out round the lamp
// How much air there is between you and a point: thickest along the ground, thinning with height, the same as the mist (VOLUME_FS).
float airDepth(vec3 wp){ return min(length(wp-uCam),260.)*exp(-max((uCam.y+wp.y)*.5-12.,0.)*.034); }
// What shows of a drop, a puff of smoke or a spark through the air in front of it, and only that: what is behind it has no say.
float airClear(vec3 wp){ return exp(-uAir.x*airDepth(wp)); }
// A lamp seen through the air. It is so bright that a mist which hides a wall leaves it a clean white square, so its own light is stopped
// sooner, and what is stopped goes into the glow round it (kept in the alpha, over 1, for the bloom to spread: BRIGHT_FS).
float airLamp(vec3 wp){ return exp(-uAir.y*airDepth(wp)); }
float airGlow(vec3 c, float k){ return 1.+dot(c,vec3(.2126,.7152,.0722))*(1.-k)*uAir.z; }
`;

// A drop of water on a face: a small square lying flat on it, as they are on the street, with a clean edge however close you get.
// f: where in its cell (-.5 to .5 each way), ln: which way the face points (along one of the cell's own sides), r: half its width in the
// cell, px: how much of a cell one pixel covers. Returns how much of this spot it covers.
const DROP = /* glsl */`
float dropSquare(vec3 f,vec3 ln,float r,float px){
  vec3 p=abs(f)*step(abs(ln),vec3(.75));
  float aa=clamp(px*.7,.002,.2);
  return 1.-smoothstep(r-aa,r+aa,max(p.x,max(p.y,p.z)));
}
const vec3 WATER=vec3(.7,.9,1.1);   // what the light is like in one: a little blue, whatever it sits on
float widest(vec3 v){ return max(v.x,max(v.y,v.z)); }
`;

// How much of the rain gets to a spot on the ground: all of it under the open sky, and under cover less and less the further in it is from
// where the rain comes down, over about three blocks. A lamp arm, a sign, an awning, a doorway: it blows in under those, through open
// space only. A wall stops it, so a room behind one stays dry however close to the street it is. By distance and not by the block, so
// there is no line where the wet stops, and it wanders a little, as the edge of a dry patch does. The ground and the grass on it both go
// by this (CHUNK_FS, GRASS_VS): they have to agree. Needs uRainMap and uRainMapO.
const SOAK = /* glsl */`
vec3 rainCol(vec2 c){
  vec2 m=(c+.5-uRainMapO.xy)/uRainMapO.z;
  if(any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return vec3(-1.);
  return textureLod(uRainMap,m,0.).rgb*255.;
}
bool openAt(vec3 t,float y){ return t.x>=0.&&y>=t.x+1.; }
bool passAt(vec3 t,float y){ return t.x>=0.&&(y>=t.x+1.||(y>t.z+1.&&y<t.y+1.)); }
float soak(vec3 p){
  if(uRainMapO.z<=0.) return 0.;
  vec2 c=floor(p.xz),f=p.xz-c;
  if(openAt(rainCol(c),p.y)) return 1.;
  float near=9.;
  for(int k=0;k<8;k++){
    // Straight out from here first, then the corners, which only matter if there is nothing right beside it.
    if(k>3&&near<1.) break;
    vec2 d=k==0?vec2(1,0):k==1?vec2(-1,0):k==2?vec2(0,1):k==3?vec2(0,-1):vec2(k<6?1.:-1.,(k&1)==0?1.:-1.);
    for(int i=1;i<=(k<4?3:2);i++){
      vec2 q=d*float(i);
      // Round a corner, not through it.
      if(k>3&&!passAt(rainCol(c+q-vec2(d.x,0.)),p.y)&&!passAt(rainCol(c+q-vec2(0.,d.y)),p.y)) break;
      vec3 t=rainCol(c+q);
      if(openAt(t,p.y)){ near=min(near,length(max(max(q-f,f-q-1.),0.))); break; }
      if(!passAt(t,p.y)) break;
    }
  }
  if(near>=3.4) return 0.;
  return 1.-smoothstep(0.,3.,near+sin(p.x*1.3+sin(p.z*.9)*1.7)*sin(p.z*1.1+p.x*.4)*.4*min(near,1.));
}`;

const LIGHTING = /* glsl */`
uniform sampler2DArrayShadow uShadow;
uniform mat4 uShadowMat[3];
uniform vec3 uShadowRange;
uniform int uShadowOn;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec4 uSpotPos;
uniform vec3 uSpotDir;
uniform int uSpotN;             // torches other people are carrying
uniform vec4 uSpots[${MAX_SPOTS}];
uniform vec4 uSpotDirs[${MAX_SPOTS}];
uniform vec3 uSpotCols[${MAX_SPOTS}];
uniform vec4 uFlood;            // the statue's floodlights: x, aim height, z, strength
uniform vec4 uFloodLamp[4];     // each lamp: where it is, and how strong
uniform sampler2D uCityLight;   // every lamp and fire in the world, painted into one map
uniform float uCityLightK;
const vec2 WSIZE=vec2(5216.,4096.);

float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
// The lamp map covers the world and nothing past it: read off its edge, the last column would be smeared out for miles, so a
// settlement on the edge (Fort Vigil) painted long strips of lamplight across the country beyond it at night.
vec3 cityTex(vec2 xz){
  vec2 u=xz/WSIZE;
  if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) return vec3(0.);
  return texture(uCityLight,u).rgb;
}
vec3 cityGlow(vec3 wp){
  vec3 L=cityTex(wp.xz);
  if(L.r+L.g<.004) return vec3(0.);
  // Light pools at ground level and is gone a few storeys up. Fires breathe a little.
  float h=clamp(1.-(wp.y-12.)/34.,0.,1.);
  float fl=.92+.08*sin(uTime*7.+wp.x*.3+wp.z*.2)*sin(uTime*11.3+wp.z*.4);
  return L*L*5.5*h*h*fl;
}
vec3 cityLight(vec3 wp){ return cityGlow(wp)*uCityLightK; }

float shadowCascade(int c, vec3 wp, vec3 n){
  float ndl=clamp(dot(n,uSunDir),0.,1.);
  float bias=(c==0?.05:(c==1?.14:.7))*(1.2-ndl);
  vec4 sc=uShadowMat[c]*vec4(wp+n*bias,1.);
  vec3 p=sc.xyz*.5+.5;
  if(p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.) return 1.0;
  float texel=1./float(textureSize(uShadow,0).x);
  float s=0.;
  float zb=p.z-.0002;
  float spread=c==0?1.2:1.0;
  s+=texture(uShadow,vec4(p.xy+vec2(-.7,-.3)*texel*spread,float(c),zb));
  s+=texture(uShadow,vec4(p.xy+vec2(.3,-.7)*texel*spread,float(c),zb));
  s+=texture(uShadow,vec4(p.xy+vec2(.7,.3)*texel*spread,float(c),zb));
  s+=texture(uShadow,vec4(p.xy+vec2(-.3,.7)*texel*spread,float(c),zb));
  return s*.25;
}

float sampleShadow(vec3 wp, vec3 n, float dist){
  if(uShadowOn==0) return 1.0;
  if(dist>uShadowRange.z) return 1.0;
  int c = dist<uShadowRange.x?0:(dist<uShadowRange.y?1:2);
  float k=shadowCascade(c,wp,n);
  // Each cascade hands over to the next across a wide band, not at a line: otherwise the edge of the sharp one is a circle round you that
  // sweeps over every wall you walk towards, as one map's idea of what is lit gives way to the other's.
  float edge=c==0?uShadowRange.x:uShadowRange.y, band=edge*.35;
  if(c<2&&dist>edge-band&&!(c==1&&uShadowRange.y>=uShadowRange.z)) k=mix(k,shadowCascade(c+1,wp,n),smoothstep(edge-band,edge,dist));
  // Fade the last cascade out instead of cutting it.
  float fade=smoothstep(uShadowRange.z*.8,uShadowRange.z,dist);
  return mix(k,1.,fade);
}

// Lit from below, the way a monument is: undersides and faces catch it, tops stay dark, and it thins out as it climbs towards the crown.
vec3 floodLit(vec3 wp, vec3 n){
  if(uFlood.w<=0.) return vec3(0.);
  vec2 q=wp.xz-uFlood.xz;
  if(dot(q,q)>1936.) return vec3(0.);
  vec3 sum=vec3(0.),aim=vec3(uFlood.x,uFlood.y,uFlood.z);
  for(int i=0;i<4;i++){
    vec3 d=wp-uFloodLamp[i].xyz;
    float l=length(d);
    vec3 v=d/max(l,.001);
    float cone=smoothstep(.7,.93,dot(v,normalize(aim-uFloodLamp[i].xyz)));
    sum+=vec3(1.,.95,.86)*uFloodLamp[i].w*cone*max(dot(n,-v)*.86+.14,0.)/(1.+l*l*.00045);
    // And a little pool on the ground round the lamp itself.
    float pool=max(1.-l/8.,0.);
    sum+=vec3(1.,.95,.86)*.16*pool*pool*max(n.y,.2);
  }
  // Up where the floods give out, her own flame takes over: warm on the crown and the raised arm, against the cold of the harbour.
  vec3 toFlame=vec3(uFlood.x+5.,uFlood.y+36.,uFlood.z)-wp;
  float fl=length(toFlame),fa=max(1.-fl/30.,0.);
  sum+=vec3(1.,.56,.2)*.75*fa*fa*max(dot(n,toFlame/max(fl,.001))*.8+.2,0.)*(.9+.1*sin(uTime*7.)*sin(uTime*11.3));
  // A little of it comes back off the stone at her feet, warmer, so the undersides are never quite black.
  sum+=vec3(1.,.9,.74)*.05*smoothstep(44.,10.,length(q))*smoothstep(70.,20.,wp.y);
  return sum*uFlood.w*2.6;
}

// Rain on a window: square drops that come and go, and every so often one lets go and runs down, leaving its track behind it.
float rainOnGlass(vec3 wp, vec3 n, float beadK, float dist){
  if(uWet<.01||abs(n.y)>.5) return 0.;
  vec2 p=vec2(abs(n.x)>.5?wp.z:wp.x,wp.y);
  float u=p.x*7.,cell=floor(u),fx=fract(u)-.5;
  float r1=hash12(vec2(cell,3.1)),r2=hash12(vec2(cell,7.7));
  float on=step(r1,.2+uRainNow*.55);
  float s=fract(p.y*.32+uRunTime*(.16+.28*r2)+r2*5.);
  float wob=sin(p.y*5.+r1*20.)*.07;
  float line=smoothstep(.09,.025,abs(fx+wob));
  float run=on*line*(exp(-s*28.)*1.3+exp(-s*3.2)*.32);
  vec2 q=p*vec2(11.,9.),id=floor(q),f=fract(q)-.5;
  id+=floor(uTime*.12+hash12(id)*9.)*vec2(17.,31.);
  float hb=hash12(id+17.);
  vec2 o=(vec2(hash12(id+3.),hash12(id+9.))-.5)*.5;
  float half_=mix(.1,.14,beadK), aa=clamp(dist*.012,.004,.1);
  float bead=step(hb,(.09*uWet+.07*uRainNow)*mix(1.,1.8,beadK))*(1.-smoothstep(half_-aa,half_+aa,max(abs(f.x-o.x)*.818,abs(f.y-o.y))))*mix(.22+.3*hash12(id+5.),.35+.35*hash12(id+5.),beadK);
  return clamp((run+bead)*min(1.,uRainNow*2.2+uWet*.18),0.,1.);
}

vec3 dynLights(vec3 wp, vec3 n){
  vec3 sum=cityLight(wp)*(.55+.45*max(n.y,0.))+floodLit(wp,n);
  for(int i=0;i<uLightCount;i++){
    vec3 d=uLightPos[i].xyz-wp;
    float r=uLightPos[i].w;
    float l2=dot(d,d);
    if(l2>r*r) continue;
    float l=sqrt(l2);
    float a=1.-l/r; a*=a;
    float nd=max(dot(n,d/l)*.85+.15,0.);
    sum+=uLightCol[i]*a*nd;
  }
  if(uSpotPos.w>0.){
    vec3 d=wp-uSpotPos.xyz;
    float l=length(d);
    vec3 v=d/max(l,.001);
    float c=dot(v,uSpotDir);
    // A bright centre and a wide, weak spill, like a real torch, in place of one flat disc.
    float cone=smoothstep(.82,.93,c)*.2+smoothstep(.925,.992,c)*.95;
    float att=1./(1.+l*l*.02);
    // Wrapped, so the road at your feet catches the light it would lose to the shallow angle.
    float nd=max(dot(n,-v)*.72+.28,0.);
    sum+=vec3(1.,.95,.86)*uSpotPos.w*cone*att*nd*smoothstep(58.,18.,l);
  }
  for(int i=0;i<uSpotN;i++){
    vec3 d=wp-uSpots[i].xyz;
    float l=length(d),range=uSpotDirs[i].w;
    if(l>range+3.) continue;
    vec3 v=d/max(l,.001);
    float c=dot(v,uSpotDirs[i].xyz);
    float cone=uSpots[i].w<0.?smoothstep(.7,.9,c)*.22+smoothstep(.84,.99,c)*.85:smoothstep(.86,.94,c)*.3+smoothstep(.94,.993,c);
    if(cone<=0.) continue;
    // It stops at whatever the beam landed on, instead of lighting up the room behind. A strength given below zero is a lamp
    // that throws a long way (a vehicle's headlamp): it falls off far more slowly than a hand torch.
    float sk=uSpots[i].w;
    // And it does not end at a line out in the open: it thins away into the dark, and is gentler on whatever is right in front of it.
    float lt=sk<0.?smoothstep(100.,12.,l)*(.35+.65*smoothstep(.5,6.,l)):1.;
    sum+=uSpotCols[i]*abs(sk)*lt*cone*max(dot(n,-v)*.72+.28,0.)/(1.+l*l*(sk<0.?.0045:.014))*smoothstep(range+3.,range,l);
  }
  // Right up against a fire or in a strong beam it is eased off, the same as on what you hold: a face there is a lit face, not a white one.
  // Under an ordinary lamp it is as it was.
  return sum/(1.+.16*max(dot(sum,vec3(.2126,.7152,.0722))-1.4,0.));
}

// Wet ground throws back every light in reach, broken up by the rain landing in it. n is already roughened.
vec3 wetGlare(vec3 wp, vec3 n, vec3 v, float glint){
  vec3 sum=vec3(0.);
  for(int i=0;i<uLightCount;i++){
    vec3 d=uLightPos[i].xyz-wp;
    float r=uLightPos[i].w;
    float l=length(d);
    if(l>r) continue;
    vec3 h=normalize(d/l+v);
    sum+=uLightCol[i]*pow(max(dot(n,h),0.),48.)*(1.-l/r)*.9;
  }
  for(int i=0;i<uSpotN;i++){
    vec3 d=uSpots[i].xyz-wp;
    float l=length(d);
    if(l>uSpotDirs[i].w+3.) continue;
    vec3 L=d/max(l,.001);
    float c=-dot(L,uSpotDirs[i].xyz);
    sum+=uSpotCols[i]*abs(uSpots[i].w)*pow(max(dot(n,normalize(L+v)),0.),36.)*smoothstep(.86,.97,c)*.45;
  }
  if(uSpotPos.w>0.){
    vec3 d=wp-uSpotPos.xyz;
    float l=length(d);
    float c=dot(d/max(l,.001),uSpotDir);
    float cone=smoothstep(.84,.97,c)/(1.+l*l*.018)*smoothstep(52.,16.,l);
    // Your own light mostly skids away along the road. What comes back is a sheen, and a scatter of bright glints off the ripples.
    sum+=vec3(1.,.97,.9)*uSpotPos.w*cone*(.11+glint*.5);
  }
  return sum;
}

// Fog lies in the streets and thins with height. This is the exact amount along the whole line of
// sight, not a guess from where the ray ends, so it stays the same whichever way you look.
vec3 applyFog(vec3 col, vec3 wp){
  vec3 v=wp-uCam;
  float d=length(v);
  vec3 dir=v/max(d,.001);
  const float K=.016;
  float x=K*dir.y*d;
  float path=abs(x)<.002?1.-x*.5:(1.-exp(-x))/x;
  float low=exp(-K*max(uCam.y-12.,-4.));
  // High ground stands clear of the haze: the top of a mountain shows from the far side of the state.
  // (Not so clear that the haze stops partway up: it thins on toward the summit.)
  float clearK=mix(1.,.5,smoothstep(50.,260.,wp.y));
  // Close to, the haze is as thick as ever; a long way off it builds more slowly, so far ridges and towers can still be made out.
  float farD=max(d-180.,0.);
  float dE=d-.45*farD*farD/(farD+500.);
  float amt=1.-exp(-uFogDensity*dE*(.24*clearK+.76*low*path));
  float sunAmt=pow(max(dot(dir,uSunDir),0.),6.);
  vec3 fog=uFogCol;
  // Where the sky low down has another colour to it than the haze (a warm sky over a grey haze), the haze takes the sky's the further off it
  // is, so far hills and towers belong to the sky they stand against. Its own lightness it keeps, or a shade under the sky's, so their
  // outline is there to be seen; and where the two agree already it is left as it is.
  float far=smoothstep(110.,760.,d);
  if(far>0.){
    float b=smoothstep(.2,-.01,dir.y);
    vec3 sky=mix(uFogSky,uFogLow,b*b);
    float side=max(dot(normalize(dir.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.);
    sky+=uSunCol*(1.-smoothstep(.08,.5,uSunDir.y))*exp(-max(dir.y,0.)*6.)*.06*side*side*(1.-b*b);
    const vec3 LUM=vec3(.2126,.7152,.0722);
    float own=max(dot(fog,LUM),1e-4),its=max(dot(sky,LUM),1e-4);
    fog=mix(fog,sky*min(own/its,.88),far*smoothstep(.015,.07,length(fog/own-sky/its)));
  }
  fog+=uSunCol*sunAmt*.05;
  // Lamp-light hangs in the air over the camps. From a distance it is the only thing you can see.
  fog+=cityTex(wp.xz)*vec3(.5,.33,.2)*.22*uCityLightK;
  return mix(col,fog,amt);
}

// Under a roof the lamps light the room their own way: warmer, pooled bright under each one and falling away to dark corners, rather
// than the even wash they cast over a street. (dynLights has already added the street's share, so that much is taken back off.)
vec3 indoorLamps(vec3 wp, vec3 n, float sky, float ao){
  float inside=1.-sky, up=.55+.45*max(n.y,0.);
  vec3 g=cityGlow(wp);
  if(inside<=0.||g.r+g.g<=0.) return vec3(0.);
  vec3 pool=g*g/(g+vec3(.16))*1.3*vec3(1.1,.86,.62);
  // Daylight drowns a lamp outdoors. Under a roof it still does its job.
  return inside*up*(pool*(uCityLightK+(1.-uCityLightK)*1.6)-g*uCityLightK)*mix(1.,ao,.5);
}

vec3 shade(vec3 albedo, vec3 wp, vec3 n, float sky, float ao, float dist){
  float ndl=max(dot(n,uSunDir),0.);
  float sh=ndl>0.?sampleShadow(wp,n,dist):0.;
  vec3 amb=mix(uGroundCol,uSkyCol,n.y*.5+.5)*mix(.07,1.,sky);
  // Fill so interiors are dark but still readable: a dim, warm one, the colour of a room that has a lamp in it somewhere.
  amb+=vec3(.009,.007,.005)*(1.-uCityLightK*.9);
  // The fill a little lower and the corners a little deeper than they would be, for a heavier, grimier city.
  vec3 c=albedo*(amb*.9*pow(ao,1.25)+uSunCol*ndl*sh*mix(.25,1.,sky));
  return c+albedo*(dynLights(wp,n)+indoorLamps(wp,n,sky,ao));
}
`;

// --- Voxel chunks -----------------------------------------------------------------
// The look of a block's face as it stands in the world. Shared by the world and by a piece of a block coming down, which starts out
// looking exactly like the block it was, and only then turns to rubble.
// vp: the block. sw: the point on its face, a hair inside it. fw: how big a quarter of a block is on screen there (from fwidth, worked
// out where every pixel round it is working it out too). y: how high the point is.
const BLOCK_LOOK = /* glsl */`
vec3 blockTone(vec3 col,vec3 vp,vec3 sw,vec3 n,float fw,float y,int flags){
  float hv=hash12(vp.xz+vp.y*17.3);
  float hb=hash12(floor(vp.xz/4.)+floor(vp.y/3.)*7.1);
  col*=.86+.2*hv+.08*hb;
  // A finer grid on every face, four squares to a block edge, on the one world grid everywhere so the lines run on unbroken from
  // block to block and wall to floor: each square a shade lighter or darker, and a touch warmer or cooler, than the next. Up close a
  // plain wall reads as worn material. It fades to its average before the squares get small enough on screen to crawl, and is half as
  // strong on leaves, which move.
  vec3 sc=floor(sw*4.+.0005);
  vec3 rn=round(n);
  float g1=hash12(sc.xz*.731+vec2(sc.y*19.17)+rn.xz*3.1+rn.y*5.7);
  float g2=hash12(sc.zx*1.37+vec2(sc.y*7.9+11.3));
  float fk=(1.-smoothstep(.3,.85,fw))*((flags&8)!=0?.5:1.);
  col*=1.+fk*((g1-.5)*.11+vec3(.014,0.,-.014)*(g2-.5)*2.);
  // Pale materials a little duller: sand, concrete and white paint are dusty and stained, not clean white plastic.
  col*=mix(1.,.8,smoothstep(.22,.65,dot(col,vec3(.3,.59,.11))));
  // Leaves a shade darker, so a wood of real trees runs on into the pictures of trees past it without a line where they meet.
  if((flags&8)!=0) col*=.8;
  // Weather: big slow stains, rain streaks down the walls, and grime rising from the street.
  vec2 wc=abs(n.x)>.5?vec2(vp.z,vp.y):(abs(n.z)>.5?vec2(vp.x,vp.y):vp.xz);
  float stain=vnoise(wc/11.)*.6+vnoise(wc/3.7)*.4;
  col*=mix(.66,1.1,stain);
  if(abs(n.y)<.5){
    float streak=vnoise(vec2(wc.x/1.7,wc.y/15.));
    col*=mix(.76,1.04,streak);
    col*=vec3(.94,.96,.9);
  }
  float low=smoothstep(26.,12.,y);
  col*=mix(1.,.84,low);
  col=mix(col,col*vec3(.92,.95,.8),low*.4);
  return col;
}
// Cracked glass: fracture lines running out from where it was hit, straight and kinked, with a broken ring or two round the hole.
// Clear glass between them. Glass broken before the last few hits gets a small star of its own in each pane block.
float glassCracks(vec3 wp,vec3 n,float dist){
  float crk=0.;
  // Drawn on a grid of fourteen to a block, so the cracks are as blocky as everything else.
  vec2 fp=abs(n.x)>.5?wp.zy:abs(n.z)>.5?wp.xy:wp.xz;
  fp=(floor(fp*14.)+.5)/14.;
  vec3 best=vec3(0.); float bd=1e9, seed=0.;
  for(int i=0;i<16;i++){
    vec4 c4=uCrackPts[i];
    if(c4.w<0.) continue;
    if(abs(dot(wp-c4.xyz,n))>1.2) continue;
    float d=distance(wp,c4.xyz);
    if(d<bd){ bd=d; best=c4.xyz; seed=c4.w; }
  }
  vec2 ctr;
  float reach;
  if(bd<4.){ ctr=abs(n.x)>.5?best.zy:abs(n.z)>.5?best.xy:best.xz; reach=3.2; }
  else {
    // Cracked long ago, nobody knows where from: one break to every few blocks of glass, so a pane reads as one cracked window.
    // The normal rounded: interpolated across an angled face it comes out a hair off 1, which sends the hash to another seed pixel by
    // pixel, and two crack patterns fought each other over the pane.
    vec2 cell=floor(fp/3.); seed=hash12(cell+vec2(dot(round(n),vec3(7.,13.,19.))))*50.;
    ctr=cell*3.+.9+1.2*vec2(hash12(cell+3.1),hash12(cell+5.7)); reach=2.3;
  }
  vec2 d=fp-ctr;
  float r=length(d), ang=atan(d.y,d.x);
  // A dozen spokes, each at its own angle in its own sector, kinking a little as they go and stopping at their own length.
  float k=ang/6.2832*12.+seed;
  float si=floor(k), sf=fract(k);
  float kink=(hash12(vec2(si,floor(r*2.6)+seed))-.5)*.16;
  float along=abs(sf-(.2+.6*hash12(vec2(si,seed)))-kink)*(6.2832/12.)*r;
  float len=reach*(.45+.55*hash12(vec2(si,seed+3.)));
  crk=(1.-step(.036,along))*step(.04,r)*(1.-step(len,r));
  // Rings: two or three broken arcs, close in round the hole.
  for(int j=0;j<3;j++){
    float rr=(.22+float(j)*.38+hash12(vec2(seed,float(j)))*.16)*reach/3.2*2.4;
    float rd=abs(r-rr-(hash12(vec2(si,float(j)+seed))-.5)*.05);
    float keep=step(.4,hash12(vec2(si*3.+float(j),seed+1.)));
    crk=max(crk,(1.-step(.036,rd))*keep);
  }
  crk*=smoothstep(.0,.04,1.-r/(reach*1.2));
  // Lines this fine only fizz at a distance. They come in as you get near.
  crk*=bd<4.?smoothstep(90.,30.,dist):smoothstep(45.,14.,dist);
  return crk;
}
`;

export const CHUNK_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in uvec4 aPos;
layout(location=1) in uvec4 aInfo;
uniform vec3 uOrigin;
uniform sampler2D uPalette;
uniform float uSway;
uniform vec3 uFlagPoles[24];   // each settlement flag's pole (x, z), for waving the flag out from it
uniform int uFlagN;
uniform float uSwayT;   // the sway's own clock, which runs faster the harder the weather
uniform float uGrassT;
uniform float uGrassWave;   // 1 with grass moving in the wind (a setting), 0 for it standing still
// Blocks on the move (a gate's door, a stall's shutter): each a box, three to a mover, (x0, y0, z0, material), (x1, y1, z1, rise)
// and (shade, -, -, -). What is in the box, of that material, is drawn rise blocks up, and shaded as if it were shade blocks down:
// where it was built, so it keeps its own look the whole way and once it comes to rest at the other end.
uniform vec4 uMovers[48];
uniform int uMoverN;
out vec3 vRest;   // where this point was built, before the wind or a slide moved it
out float vMoveUnder;   // 1 on the underside of a sliding block
out vec3 vWorld;
out vec3 vNormal;
out float vAO;
out float vSky;
flat out int vId;
out float vTreeDetail;
flat out int vDry;   // looks out into a pane of glass: the rain never gets to it
const vec3 NORMALS[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){
  vec3 p=vec3(aPos.xyz)+uOrigin;
  vRest=p;
  vMoveUnder=0.;
  // Leaves and standing crops move in the air: each corner on its own slow loop, worked out from where it is, so faces that share a
  // corner move together and nothing opens up between them. Harder in a wind.
  int flags=int(texelFetch(uPalette,ivec2(int(aInfo.x),0),0).a*255.+.5);
  if((flags&8)!=0&&uSway>0.&&(aInfo.w&2u)==0u){
    float t=uSwayT,k=uSway;
    p.x+=(sin(t*.85+p.x*.31+p.y*.19+p.z*.13)*.65+sin(t*1.45+p.z*.53)*.35)*.2*k;
    p.z+=(cos(t*.7+p.z*.29+p.y*.23+p.x*.11)*.65+sin(t*1.6+p.x*.47)*.35)*.2*k;
    p.y+=sin(t*1.05+p.x*.4+p.z*.4)*.05*k;
  }
  // Canvas, awnings and flags: a quicker, smaller ripple running through the cloth, every corner on the same pattern so it stays in
  // one piece. Only what is drawn moves; it is as solid as ever to walk into.
  // Broad waves, so the corners of any one face move almost together and the face stays flat; half as much a block from where it is
  // fixed, so it bends there gently instead of folding.
  // (Not a flag: it has its own wave below, from the pole out. This ripple is eased per face next to where cloth is fixed, so on a
  // flag it pulled the column by the pole and the next one apart along the edge they share.)
  if((flags&32)!=0&&(flags&64)==0&&uSway>0.&&(aInfo.w&2u)==0u){
    float t=uSwayT,k=min(uSway,1.6)*((aInfo.w&4u)!=0u?.45:1.);
    float r=sin(t*2.1+p.x*.33+p.y*.22+p.z*.29)*.6+sin(t*3.1+p.z*.41-p.x*.19)*.4;
    p.x+=r*.05*k; p.z+=cos(t*1.9+p.z*.31+p.y*.24)*.05*k; p.y+=r*.022*k;
  }
  // A flag: still at the pole, and a wave running out along it to the free end, which flaps hardest, dips a little, and is pulled in
  // a little as it swings. Each flag runs out along x from its pole, so how far along it a corner is says how much it moves.
  if((flags&64)!=0&&uSway>0.){
    float d=-1.;
    for(int i=0;i<24;i++){ if(i>=uFlagN) break; vec3 q=uFlagPoles[i]; if(abs(p.z-q.y-.5)<1.6&&p.x>q.x+.5&&p.x<q.x+11.5) d=p.x-q.x-1.; }
    if(d>=0.){
      float t=uSwayT,k=min(uSway,1.8),a=pow(clamp(d/9.,0.,1.),1.15);
      float w=sin(t*4.4-d*.78+p.y*.1)*.72+sin(t*7.1-d*1.4+p.y*.2)*.28;
      p.z+=w*a*.78*k; p.y-=a*a*.22; p.x-=a*abs(w)*.22*k;
    }
  }
  // Grass in the wind: the top edge of each grass block lifted up to a fifth of a block and let down again, in long waves running
  // across the ground on the diagonal. Only what is drawn moves; nothing anyone stands on or bumps into does.
  if((aInfo.w&1u)!=0u){
    float ph=uGrassT*.9-(p.x+p.z)*.075;
    // Never right down: always a little proud of the path or kerb beside it. Still, unless the wind setting is on.
    p.y+=.05+mix(.09,(.5+.5*sin(ph))*.17,uGrassWave);
  }
  bool moved=false;
  float rise=0.;
  for(int i=0;i<16;i++){
    if(i>=uMoverN) break;
    vec4 a=uMovers[i*3], b=uMovers[i*3+1];
    if(int(aInfo.x)==int(a.w+.5)&&all(greaterThanEqual(p,a.xyz-.01))&&all(lessThanEqual(p,b.xyz+.01))){
      // A hair in from the faces either side, so where it slides behind the wall round it the two never fight over the same place.
      if(abs(b.w)>.001) p.xz+=clamp((a.xz+b.xz)*.5-p.xz,-.03,.03);
      p.y+=b.w;
      rise=b.w;
      vRest=p-vec3(0.,uMovers[i*3+2].x,0.);
      moved=true;
      break;
    }
  }
  vWorld=p;
  vNormal=NORMALS[aPos.w];
  vAO=float(aInfo.y);
  vSky=float(aInfo.z)/255.;
  // A sliding door or shutter: its corner shading and sky were baked where it was built, against the ground and the gatehouse, not
  // where it is now. Its sides are lit as open. Its underside keeps what it had: lit as open it glowed, brighter than any underside round it.
  // Sliding: its sides lit as open at the corners (they were built against the frame). Its underside keeps what the mesher gave it,
  // which is already the light where it comes to rest.
  vMoveUnder=0.;
  if(moved&&abs(rise)>.001&&vNormal.y>-.5) vAO=3.;
  vId=int(aInfo.x);
  vTreeDetail=float(aInfo.w>>4u);
  vDry=int(aInfo.w&8u);
  gl_Position=uViewProj*vec4(p,1.);
}`;

export const CHUNK_FS = COMMON + FRAME_UNIFORMS + LIGHTING + BLOCK_LOOK + OLIVE + /* glsl */`
in float vTreeDetail;
in vec3 vRest;
in vec3 vWorld;
in vec3 vNormal;
in float vAO;
in float vMoveUnder;
in float vSky;
flat in int vId;
flat in int vDry;
uniform sampler2D uPalette;
uniform int uGlassPass;
uniform float uNightGlow;
uniform sampler2D uRainMap;
uniform vec3 uRainMapO;
uniform sampler2D uBlood;
uniform vec3 uBloodO;
layout(location=0) out vec4 outCol;
const float AO_CURVE[4]=float[4](.42,.62,.82,1.);
// The sky light of a sliding block's underside where it is now, worked out the way the mesher works it out for every face when it is
// built (how many of the columns round the cell under it are open to the sky at that height), from the rain map's column heights.
// Built lying on the street, its own says it is shut in under the ground, and it glowed with every lamp's indoor light.
float moverSky(vec3 wp){
  if(uRainMapO.z<=0.) return .5;
  float wy=wp.y-1.;
  vec2 c=floor(wp.xz)+.5;
  float open=0.;
  for(int i=0;i<7;i++){
    vec2 o=i==0?vec2(0.):i==1?vec2(-4.,0.):i==2?vec2(4.,0.):i==3?vec2(0.,-4.):i==4?vec2(0.,4.):i==5?vec2(-2.,-2.):vec2(2.,2.);
    vec2 rm=(c+o-uRainMapO.xy)/uRainMapO.z;
    float top=textureLod(uRainMap,rm,0.).r*255.+1.;
    if(wy>=top) open+=i==0?2.:1.;
  }
  return open/8.;
}
// Is the air on this side of the face out under the sky? The rain map knows, near the camera. Further off, the face's own sky light will do.
float underSky(vec3 p,float fallback){
  if(uRainMapO.z<=0.) return fallback;
  vec2 m=(p.xz-uRainMapO.xy)/uRainMapO.z;
  if(any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return fallback;
  return p.y>=textureLod(uRainMap,m,0.).r*255.+1.?1.:0.;
}
// The outside of a pane: the side that is out in the weather. Walk straight out from each side and see which reaches open sky first.
// A cornice, a fire escape or an awning over the pavement is a step or two from the street; a room is the whole depth of the building.
float skyDist(vec3 p,vec3 dir){
  for(int i=0;i<8;i++){
    vec3 q=p+dir*(float(i)+.5);
    vec2 m=(q.xz-uRainMapO.xy)/uRainMapO.z;
    if(any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return -1.;
    if(q.y>=textureLod(uRainMap,m,0.).r*255.+1.) return float(i);
  }
  return 8.;
}
float paneOutside(vec3 face,vec3 n,float fallback){
  if(uRainMapO.z<=0.) return fallback;
  float df=skyDist(face,n),db=skyDist(face-n,-n);
  if(df<0.||db<0.) return fallback;
  if(df>=8.&&db>=8.) return fallback;
  return df<db?1.:0.;
}
// A wall is out in the weather if the street is right in front of it. A ledge or a cornice overhead does not keep it dry: the rain still
// blows in under a step or two of cover. A room is deeper than that, and a wall in one reaches the sky sooner through its back.
float wallOutside(vec3 face,vec3 n,float fallback){
  if(uRainMapO.z<=0.) return fallback;
  float df=skyDist(face,n);
  if(df<0.) return fallback;
  if(df>2.) return 0.;
  float db=skyDist(face-n,-n);
  if(db<0.) return fallback;
  return df<db?1.:0.;
}
#ifdef ROOM_LIGHT
// How much lamplight there is in the air of the rooms of the settlement you are by, block by block (roomlight.js).
uniform highp sampler3D uRooms;
uniform vec4 uRoomO;   // its corner, and whether there is one (2: one with amber lamps)
uniform vec3 uRoomS;
vec2 roomsAt(vec3 p){   // all of it, and what is from a lamp upstairs
  vec3 q=(p-uRoomO.xyz)/uRoomS;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return vec2(0.);
  return textureLod(uRooms,q,0.).rg;
}
float roomAt(vec3 p){ return roomsAt(p).r; }
// What that puts on a face upstairs, where the flat map of the lamps cannot: the room behind a window, and the sill and the wall round
// it. Brighter where the face looks to the lamp. Only as much as it is short of, so a room you are standing in is as it was.
vec3 roomLight(vec3 wp,vec3 n,float sky,float ao){
  if(uRoomO.w<=0.||wp.y<15.5) return vec3(0.);
  float a=roomsAt(wp+n*.5).g*smoothstep(15.5,18.,wp.y);
  if(a<.004) return vec3(0.);
  float k=a*clamp(.8+(roomsAt(wp+n*1.5).g-a)*2.4,.5,1.2)*mix(1.,ao,.6);
  return max((uRoomO.w>1.5?vec3(4.4,2.45,.95):vec3(4.4,3.05,1.6))*k-dynLights(wp,n)-cityGlow(wp)*(1.-sky),0.);
}
#endif
${SOAK}
void main(){
  float skyE=vSky;
  vec4 pal=texelFetch(uPalette,ivec2(vId,0),0);
  int flags=int(pal.a*255.+.5);
  vec3 col=pow(pal.rgb,vec3(2.2));
  vec3 n=vNormal;
  float dist=length(vWorld-uCam);
  // Per-voxel tone variation, the fine grid, the weather on it (blockTone). From where the block was built: a door or shutter sliding,
  // or leaves, canvas and flags in the wind, keep their own shade and squares, not those of each place they pass.
  vec3 vp=floor(vRest-n*.5+.001);
  vec3 sw=vRest-n*.02;
  // Quarter-block clusters run through adjacent faces and stay put as
  // branches sway. Fade their fine detail before it starts to shimmer.
  float blockFootprint=length(fwidth(sw))*4.;
  if(vId==${M.TRUNK}||(vId==${M.LOG}&&vTreeDetail>0.)){
    col=treeWood(col,sw,n,vId==${M.TRUNK}?2:int(vTreeDetail+.5),1.-smoothstep(.25,.95,blockFootprint));
  }else if(vTreeDetail>0.){
    vec3 q=floor(sw*4.)*.25;
    float branch=vnoise(q.xz*.46+q.y*vec2(.23,.34));
    col=olive(vTreeDetail,n.y,branch);
    float fine=1.-smoothstep(.25,.95,blockFootprint);
    if(fine>0.){
      vec2 uv=abs(n.y)>.5?q.xz:abs(n.x)>.5?q.zy:q.xy;
      vec2 px=uv*4.;
      float clusterTone=hash12(floor((px+floor(px.yx/3.))/vec2(3.,2.))+floor(q.y)*.37);
      float fleck=hash12(px+floor(q.x+q.z)*.53);
      float tuft=clusterTone*.68+fleck*.32;
      float rim=step(.71,tuft)-step(tuft,.26);
      col*=1.+fine*(rim*.14+(tuft-.5)*.26);
    }
  }
#ifdef FACE_PAINT
  vec4 ink=facePaint(vp,sw,n);
  // The walkthrough writes depth for opaque window frames before blending glass.
  if(uGlassPass==2){
    if(!gl_FrontFacing||ink.a<.99) discard;
    outCol=vec4(0.);
    return;
  }
  if((flags&2)==0) col=mix(col,ink.rgb,ink.a);
#endif
  col=blockTone(col,vp,sw,n,blockFootprint,vRest.y,flags);
  vec2 wc=abs(n.x)>.5?vec2(vp.z,vp.y):(abs(n.z)>.5?vec2(vp.x,vp.y):vp.xz);
  if((flags&1)!=0&&(vId==${M.LAMP}||vId==${M.LAMP_AMBER})){
    bool amber=vId==${M.LAMP_AMBER};
    // A lamp: a diffuser lit from inside, white-hot at the middle of each face and warming to amber at its edge, in a thin dark frame.
    // No grime on it and no weather: it reads as the light, not as a yellow block.
    vec3 e=pow(pal.rgb,vec3(2.2));
    vec3 f3=fract(vWorld+.0001);
    vec2 fu=abs(n.x)>.5?f3.zy:abs(n.z)>.5?f3.xy:f3.xz;
    float r=max(abs(fu.x-.5),abs(fu.y-.5))*2.;
    float core=1.-smoothstep(.05,.9,r);
    vec3 lc=mix(e*vec3(1.,.62,.3),amber?vec3(1.,.77,.48):vec3(1.,.84,.6),core)*(1.+core*(amber?1.2:1.4));
    lc*=mix(1.,.3,smoothstep(.84,.95,r));
    // Its frame and its hot middle run together as the air between you thickens, and it sinks into it.
    float through=airLamp(vWorld);
    lc=mix(e*vec3(.86,.62,.34),lc,smoothstep(0.,.55,through))*(amber?1.5+uNightGlow*2.4:1.6+uNightGlow*3.4);
    outCol=vec4(applyFog(lc*through,vWorld),airGlow(lc,through));
    return;
  }
  if((flags&1)!=0){
    col*=1.5+uNightGlow*3.;
    float through=airLamp(vWorld);
    outCol=vec4(applyFog(col*through,vWorld),airGlow(col,through));
    return;
  }
  float aoi=clamp(vAO,0.,3.);
  float ao=mix(AO_CURVE[int(floor(aoi))],AO_CURVE[min(3,int(floor(aoi))+1)],fract(aoi));
  if((flags&2)!=0){
    // From indoors you see the outside face of the pane from behind, through the glass. Only the water on it is drawn from this side, and only if that face is the one out in the weather.
    if(!gl_FrontFacing){
      float wb=uGlassPass==1?rainOnGlass(vWorld,n,1.,dist)*smoothstep(80.,20.,dist)*paneOutside(vWorld,n,smoothstep(.25,.55,vSky)):0.;
      if(wb<.01) discard;
      vec3 dc=(uHorizon*.55+uSkyCol*.45)*(1.-.75*clamp(uNightGlow,0.,1.))+cityLight(vWorld)*.7+vec3(.012);
      outCol=vec4(applyFog(dc,vWorld),wb*.58);
      return;
    }
    // Cracked glass (glassCracks).
    float crk=(flags&16)!=0?glassCracks(vWorld,n,dist):0.;
    // Glass: fresnel sky reflection plus a hot sun glint.
    vec3 v=normalize(uCam-vWorld);
    float f=pow(1.-max(dot(n,v),0.),3.);
    vec3 r=reflect(-v,n);
    vec3 skyR=mix(uHorizon,uSkyCol*1.1,clamp(r.y*1.4+.15,0.,1.));
    float sun=pow(max(dot(r,uSunDir),0.),220.);
    float lit=sampleShadow(vWorld,n,dist);
    // There is nothing to reflect at night but a very dark sky, and glass has no colour of its own in the dark. It used to glow blue.
    float dark=clamp(uNightGlow,0.,1.);
    skyR=mix(skyR,vec3(dot(skyR,vec3(.3,.5,.2))),dark*.8)*mix(1.,.3,dark);
    vec3 c=mix(col*.42*mix(1.,.05,dark),skyR,.28+.72*f)+uSunCol*sun*7.*lit;
    c=shade(col*.2,vWorld,n,vSky,ao,dist)+c*(.25+.75*vSky);
    // Water on the pane catches whatever light there is, and you see it from either side of the glass.
    float wet=rainOnGlass(vWorld,n,1.,dist)*smoothstep(80.,20.,dist)*paneOutside(vWorld,n,smoothstep(.25,.55,vSky));
    c=mix(c,c*.7+skyR*.75+cityLight(vWorld)*.7+uSunCol*.06*lit+vec3(.012),wet*.58);
    // After dark a pane still shows: a dull sheen of the night, and whatever lamp is near it caught in the glass.
    float near=smoothstep(45.,14.,dist);
    c+=(vec3(.012,.014,.018)+dynLights(vWorld,n)*.16)*dark*(.5+.5*f)*near;
    // Close to, cracked glass is clearer and bluer than a whole pane. Further off it is just more of the building's glass, so a broken
    // window across the street does not stand out from every whole one round it.
    float ck=(flags&16)!=0?smoothstep(70.,25.,dist):0.;
    if((flags&16)!=0){
      // Only the cracks show it: they catch the light in a cold blue. The glass between them is the same glass it always was.
      vec3 edge=(mix(uHorizon,uSkyCol,.5)*.9*(1.-.8*dark)+cityLight(vWorld)*.5+dynLights(vWorld,n)*.15+uSunCol*.1*lit+vec3(.012))*vec3(.55,.8,1.25);
      c=mix(c,edge*1.4,crk*.6*mix(.25,1.,ck));
    }
    float farG=smoothstep(70.,190.,dist);
    if(farG>0.){
      vec3 deep=vec3(.018,.026,.042)*(.35+.65*(1.-dark))+cityLight(vWorld)*.15;
      c=mix(c,deep+skyR*.1*(.3+.7*f),farG*.82);
    }
    float alpha=uGlassPass==1?clamp(mix(.38,.5,near)+f*mix(.5,.45,near)+wet*.22+crk*.2*ck,0.,1.):1.;
#ifdef ROOM_LIGHT
    // A lit room behind it, seen from the dark: the pane all but disappears, and what dust there is on it takes the light. Further off
    // the room is too small to make out, and it is the glass that glows.
    if(uRoomO.w>0.){
      float room=sqrt(max(max(roomAt(vWorld-n*1.5),roomAt(vWorld-n*2.5))-roomAt(vWorld+n*.5),0.))*mix(.15,1.,dark);
      c+=(uRoomO.w>1.5?vec3(1.,.52,.17):vec3(1.,.62,.27))*room*(uGlassPass==1?mix(2.,.85,near):1.15)*airLamp(vWorld);
      if(uGlassPass==1) alpha*=1.-.4*room*near;
    }
#endif
#ifdef FACE_PAINT
    if(ink.a>0.){
      // Carry the same rivulets and impact cracks across painted window details.
      vec3 frame=shade(ink.rgb,vWorld,n,skyE,ao,dist);
      frame=mix(frame,frame*.72+skyR*.48+cityLight(vWorld)*.38+vec3(.012),wet*.6);
      frame=mix(frame,c,crk*ck);
      c=mix(c,frame,ink.a);
      alpha=mix(alpha,1.,ink.a);
    }
#endif
    outCol=vec4(applyFog(c,vWorld),alpha);
    return;
  }
  // Rain: walls darken where it runs, and the ground goes dark and glossy, puddled in its low spots.
  float wetUp=0.,wetSide=0.;
  float outside=0.;
  if(uWet>.003&&skyE>.04&&vDry==0){
    float fb=smoothstep(.25,.5,skyE);
    outside=underSky(vWorld+n*.5,fb);
    if(outside<.5&&abs(n.y)<.5) outside=wallOutside(vWorld,n,fb);
    else if(outside<.5&&n.y>.5) outside=soak(vWorld+n*.5);
  }
  if(outside>0.){
    if(n.y>.5){
      // Tops of things: the street, roofs, tarps, crates. Dark and glossy, pooling in the low spots.
      float pud=smoothstep(.36,.62,vnoise(vp.xz/6.)*.65+vnoise(vp.xz/1.9)*.35);
      wetUp=uWet*mix(.6,1.,pud)*outside;
      col*=mix(1.,.58,wetUp);
    } else if(abs(n.y)<.5){
      // Walls and the sides of things: soaked dark, darker still in the runs where water comes down them.
      float runs=vnoise(vec2(wc.x*1.6,wc.y*.11))*.7+vnoise(vec2(wc.x*4.3,wc.y*.3))*.3;
      wetSide=uWet*outside*(.65+.35*smoothstep(.35,.7,runs));
      col*=mix(1.,.62,wetSide);
    }
  }
  // Blood on the ground: pink spots where one went down, a dark red mess where a crowd did. In blotches, not squares, and running a
  // little way up the foot of a wall beside it.
  float bloodGloss=0.,bloodK=0.;
  vec3 bloodSpec=vec3(0.);
  if(uBloodO.z>0.&&dist<140.&&n.y>-.5){
    vec3 bp=vWorld-n*.02;
    if(n.y<.5) bp+=n*.5;
    vec2 m=floor(bp.xz)-uBloodO.xy;
    if(all(greaterThanEqual(m,vec2(1.)))&&all(lessThan(m,vec2(uBloodO.z-1.)))){
      vec2 bt=texelFetch(uBlood,ivec2(m),0).rg;
      float surf=bt.g*255.;
      // Blended between neighbouring blocks on the same surface, so a stain runs on across the joins instead of stopping at them.
      vec2 fp=bp.xz-uBloodO.xy-.5; ivec2 i0=ivec2(floor(fp)); vec2 fr=fract(fp);
      float acc=0.;
      for(int k=0;k<4;k++){
        ivec2 o=ivec2(k&1,k>>1);
        vec2 t=texelFetch(uBlood,i0+o,0).rg;
        float w=(o.x==1?fr.x:1.-fr.x)*(o.y==1?fr.y:1.-fr.y);
        acc+=w*(abs(t.g*255.-surf)<.5?t.r:bt.r);
      }
      float amt=acc*1.6;
      float h=vWorld.y-surf;
      float on=n.y>.5?step(abs(h),.05):(1.-smoothstep(0.,.9,h))*step(-.05,h)*.7;
      if(amt>.003&&on>0.){
        float blot=vnoise(vWorld.xz*2.3+vWorld.y*.7)*.6+vnoise(vWorld.xz*6.1)*.4;
        // Soft at the edge: a little is a thin, wide-edged smear you can see the ground through; a lot is a solid, sharp-edged pool.
        float heavy=smoothstep(.05,.9,amt), wid=mix(.85,.3,heavy), lo=1.-min(1.,amt*1.7);
        float cover=smoothstep(lo,lo+wid,blot+.2)*on*smoothstep(0.,.35,amt);
        // Deep red going on black, never pink: what is under it is darkened and stained, and a crowd's worth is nearly black.
        vec3 fresh=vec3(.30,.012,.008), old=vec3(.075,.002,.002);
        vec3 tint=mix(fresh,old,smoothstep(.25,1.2,amt));
        vec3 stained=min(col,tint*(.55+.9*dot(col,vec3(.3,.5,.2))))*mix(vec3(1.),vec3(1.,.55,.5),heavy);
        col=mix(col,mix(stained,tint,.45+.4*heavy),cover*mix(.35,1.,heavy));
        // Wet: a sharp, bright sheen on it that grows with how much is there.
        bloodGloss=cover*mix(.35,.9,smoothstep(.1,1.,amt))*(n.y>.5?1.:.45);
        bloodK=cover*mix(.55,1.,heavy);
      }
    }
  }
  vec3 c=shade(col,vWorld,n,skyE,ao,dist);
#ifdef ROOM_LIGHT
  c+=col*roomLight(vWorld,n,skyE,ao);
#endif
  if(bloodGloss>0.){
    vec3 v=normalize(uCam-vWorld);
    float f=pow(1.-max(v.y,0.),3.);
    vec3 r=reflect(-v,n);
    // Mostly a mirror with a dark red body under it: sky in the reflection only at a glancing angle, and a tight hot highlight.
    float sd=max(dot(r,uSunDir),0.);
    c*=1.-.25*bloodGloss;
    c+=mix(uHorizon,uSkyCol,clamp(r.y,0.,1.))*(.04+.96*f)*.38*vec3(.85,.5,.48)*bloodGloss;
    c+=cityLight(vWorld)*(.06+f)*bloodGloss*.45*vec3(1.,.6,.55);
    // The highlight itself is the one thing allowed to be white; it goes on after the colour is kept red, below.
    bloodSpec=uSunCol*(pow(sd,160.)*1.4+pow(sd,28.)*.12)*bloodGloss;
  }
  if(wetSide>0.){
    // A wet wall has a sheen at a glancing look, and while it is coming down, water running in threads down the face of it.
    vec3 v=normalize(uCam-vWorld);
    float f=pow(1.-max(dot(n,v),0.),4.);
    vec3 env=mix(uHorizon,uSkyCol,.5)*.6+cityLight(vWorld)*.5;
    c+=env*f*wetSide*.4;
    float run=rainOnGlass(vWorld,n,.45,dist)*uRainNow*smoothstep(70.,15.,dist);
    c+=(env+vec3(.012))*run*wetSide*.42;
  }
  if(wetUp>0.){
    vec3 v=normalize(uCam-vWorld);
    float f=pow(1.-max(v.y,0.),3.);
    vec3 r=reflect(-v,n);
    // Dirty water on dirty ground: it gives back a dull, darkened sky, not a mirror of a white one.
    c+=(mix(uHorizon,uSkyCol,clamp(r.y,0.,1.))*vec3(.82,.84,.86)*(.08+.92*f)*.46)*wetUp;
    c+=cityLight(vWorld)*(.15+f)*wetUp*.62;
    // Rain landing in it: the surface is never quite flat, and never the same way twice.
    vec2 wob=vec2(vnoise(vWorld.xz*2.3+uTime*1.7),vnoise(vWorld.zx*2.9-uTime*1.9))-.5;
    vec3 rn=normalize(n+vec3(wob.x,0.,wob.y)*(.05+uRainNow*.17));
    // The sun in it: a broken streak towards a low sun, where it reaches the ground, and nothing at all looking down. (It was a mirror's
    // round spot at any angle, in shadow and under cloud too, which at midday was a white disc on the ground at your feet.)
    float glade=pow(max(dot(rn,normalize(v+uSunDir)),0.),90.)*f*f;
    if(glade>.004) c+=uSunCol*glade*.6*sampleShadow(vWorld,n,dist)*wetUp;
    // Raindrops landing in it: each one flashes and fades, rather than blinking on and off. Few in a drizzle, more in a downpour.
    float dens=mix(.004,.017,smoothstep(.2,.85,uRainNow));
    vec2 cell=floor(vWorld.xz*14.);
    float rate=3.+hash12(cell)*3.,ph=uTime*rate+hash12(cell.yx)*9.;
    float fade=1.-fract(ph);
    float hit=step(1.-dens,hash12(cell+floor(ph)))*fade*fade*smoothstep(.03,.2,uRainNow);
    c+=wetGlare(vWorld,rn,v,hit*.5)*wetUp*(.5+.5*f);
    // The same drops show everywhere, not only in a torch beam: each one catches the sky and whatever lamps are near.
    c+=(uSkyCol*.9+uHorizon*.35+cityLight(vWorld)*.75+vec3(.02,.022,.026))*hit*wetUp*.28;
    // And now and then the ripple a drop sends out: a faint square ring of the same little pixels, a row or three out from where it
    // landed, gone almost as soon as it is there. Only some drops, only close by, and only in proper rain. Felt more than seen.
    if(dist<26.&&uRainNow>.15){
      vec2 pc=floor(vWorld.xz*14.), zone=floor(pc/7.);
      float dens2=mix(.04,.16,smoothstep(.35,.95,uRainNow)), ring=0.;
      for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
        vec2 z=zone+vec2(float(i),float(j));
        float ph2=uTime*(1.6+hash12(z*1.7)*.9)+hash12(z.yx+3.1)*7.;
        float k=floor(ph2), a=fract(ph2);
        if(hash12(z+k*1.31)>dens2) continue;
        vec2 c0=z*7.+floor(vec2(hash12(z+k*.37),hash12(z.yx+k*.71))*7.);
        vec2 d=abs(pc-c0);
        float cheb=max(d.x,d.y), r=floor(a*3.)+1.;
        float row=abs(cheb-r)<.5?1.:abs(cheb-(r-1.))<.5&&r>1.?.3:0.;
        ring+=row*pow(1.-a,3.);
      }
      ring=min(ring,1.)*smoothstep(26.,8.,dist)*smoothstep(.15,.5,uRainNow);
      c+=wetGlare(vWorld,rn,v,ring*.06)*wetUp*(.5+.5*f);
      c+=(uSkyCol*.9+uHorizon*.35+cityLight(vWorld)*.75)*ring*wetUp*.045;
    }
  }
  if(bloodK>0.){
    // However it is lit, by lamps, torches or the sky in a wet street, blood stays a deep red: light makes it brighter, never pink.
    float rr=c.r;
    vec3 red=vec3(rr,min(c.g,rr*.2),min(c.b,rr*.17))*min(1.,.5/max(rr,.001));
    c=mix(c,red,bloodK)+bloodSpec;
  }
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

export const SHADOW_VS = COMMON + /* glsl */`
layout(location=0) in uvec4 aPos;
uniform mat4 uMat;
uniform vec3 uOrigin;
void main(){ gl_Position=uMat*vec4(vec3(aPos.xyz)+uOrigin,1.); }`;

export const SHADOW_FS = COMMON + `void main(){}`;

// Only used during the gap between removing a block and uploading the replacement mesh.
export const EDIT_SHADOW_VS = COMMON + /* glsl */`
layout(location=0) in uvec4 aPos;
uniform mat4 uMat;
uniform vec3 uOrigin;
out vec3 vCell;
void main(){
  vec3 p=vec3(aPos.xyz);
  vCell=p;
  vCell[int(aPos.w)/2]+=(aPos.w&1u)==0u?-.01:.01;
  gl_Position=uMat*vec4(p+uOrigin,1.);
}`;
export const EDIT_SHADOW_FS = COMMON + /* glsl */`
in vec3 vCell;
uniform sampler2D uCells;
void main(){
  ivec3 cell=clamp(ivec3(floor(vCell)),ivec3(0),ivec3(31));
  if(texelFetch(uCells,ivec2(cell.x,cell.y+32*cell.z),0).r==0.) discard;
}`;

export const FAR_SHADOW_VS = COMMON + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uMat;
out vec2 vXZ;
void main(){
  vXZ=aPos.xz-aNormal.xz*.01;
  gl_Position=uMat*vec4(aPos,1.);
}`;
export const FAR_SHADOW_FS = COMMON + /* glsl */`
in vec2 vXZ;
uniform sampler2D uLoadMask;
uniform vec2 uWorldSize;
void main(){
  vec2 uv=vXZ/uWorldSize;
  if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))&&textureLod(uLoadMask,uv,0.).r>.5) discard;
}`;

// --- Far city -----------------------------------------------------------------------
export const FAR_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec4 aGlass;   // glass colour (0-255) and window spacing
layout(location=4) in vec4 aTrim;    // trim colour (0-255), window width + 16 x cast
layout(location=5) in float aBits;   // where the windows start: along (0-7), up (0-5), house, blank silo
out vec3 vWorld;
out vec3 vNormal;
out vec4 vColor;
flat out vec4 vGlass;
flat out vec4 vTrim;
flat out float vBits;
void main(){
  vWorld=aPos; vNormal=aNormal; vColor=aColor;
  vGlass=vec4(aGlass.rgb/255.,aGlass.a); vTrim=vec4(aTrim.rgb/255.,aTrim.a); vBits=aBits;
  gl_Position=uViewProj*vec4(aPos,1.);
}`;

export const FAR_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
in vec3 vNormal;
in vec4 vColor;
flat in vec4 vGlass;
flat in vec4 vTrim;
flat in float vBits;
uniform sampler2D uLoadMask;
uniform vec2 uWorldSize;
uniform float uNightGlow;
layout(location=0) out vec4 outCol;
// How much of a pixel's width, centred on x, falls inside a stripe w wide that starts at a and repeats every p. Worked out exactly (the
// difference of the running total of stripe), so a pattern too fine for the pixel comes out as its average, and never crawls.
float stripeSum(float x,float p,float a,float w){ float u=x-a; return floor(u/p)*w+clamp(mod(u,p),0.,w); }
float stripe(float x,float fw,float p,float a,float w){ fw=max(fw,1e-3); return (stripeSum(x+fw*.5,p,a,w)-stripeSum(x-fw*.5,p,a,w))/fw; }
// Wet with the rain, out where nothing is built: darker for being soaked, and on anything facing up a gloss that holds the sky,
// stronger the flatter you look across it, puddled in patches. Walls just soak dark. (The built blocks do this their own way: CHUNK_FS.)
float farWet(){ return clamp(max(uRainNow*1.3,uWet),0.,1.); }
vec3 wetTop(vec3 c,vec3 wp,vec3 n,float wet,float dist,float gloss){
  // The surface is flat for the reflection even where the stand-in tilts: a step's top, or the street, faces straight up.
  vec3 up=vec3(0.,1.,0.), V=normalize(uCam-wp), Rf=reflect(-V,up);
  float fr=pow(1.-max(V.y,0.),3.), dk=clamp(uNightGlow,0.,1.);
  float pud=smoothstep(.35,.65,vnoise(wp.xz/7.)*.65+vnoise(wp.xz/2.3)*.35);
  vec3 env=mix(uHorizon,uSkyCol*1.1,clamp(Rf.y*1.4+.15,0.,1.))*(1.-.8*dk)+cityLight(wp)*.8;
  // The built ground in the rain goes a little darker and greyer with a sheen of the sky on its tops, but no brighter overall: the same
  // here, a measured blend toward the sky's colour rather than its light added on.
  return mix(c*mix(1.,.8,wet),env*.3,wet*gloss*(.16+.24*fr)*mix(.6,1.,pud));
}
void main(){
  // Voxel chunks replace the proxy column by column as they finish meshing.
  float m=texture(uLoadMask,vWorld.xz/uWorldSize).r;
  bool inWorld=vWorld.x>=0.&&vWorld.z>=0.&&vWorld.x<uWorldSize.x&&vWorld.z<uWorldSize.y;
  if(m>.5&&inWorld) discard;
  bool ground=abs(vColor.a-.3)<.1;
  // Where the built blocks take over part of a building or a hillside, the stand-in is cut open along the join. What shows through
  // the cut is the inside of it: drawn as more of the same wall, or the earth under the ground, never as a hole to nothing.
  bool inside=!gl_FrontFacing;
  vec3 n=inside?-vNormal:vNormal;
  vec3 col=vColor.rgb;
  if(inside) col=ground?vec3(.035,.026,.018):col*.6;
  // Pale materials a little duller, as they are on the built blocks (see CHUNK_FS), so nothing changes brightness where those take over.
  col*=mix(1.,.8,smoothstep(.22,.65,dot(col,vec3(.3,.59,.11))));
  float dist=length(vWorld-uCam);
  // How big a block is on screen: the fine detail below fades to its average as blocks get smaller than a pixel, so nothing crawls.
  float px=length(fwidth(vWorld));
  float fine=smoothstep(.45,1.4,px);
  float win=0.,trim=0.,lit=0.;
  vec3 glassC=vGlass.rgb, trimC=vTrim.rgb;
  // A building's walls, drawn the way its real facade is laid out (see building() in gen.js): a trim line at every floor, every six
  // blocks up from the ground it stands on; a row of windows from a block over the sill to a block under the ceiling (the whole storey on
  // a glass tower, the middle of it on a house); and a window wherever the style's spacing and width put one along the wall, starting
  // where that building starts them. A blank silo is all wall, with a band every eight.
  if(!inside&&abs(n.y)<.5&&vColor.a>.9&&vGlass.a>0.){
    float bits=vBits;
    float p=mod(vGlass.a,16.), phase=mod(bits,8.)+floor(vGlass.a/16.)*8., lift=mod(floor(bits/8.),8.);
    bool house=mod(floor(bits/64.),2.)>.5, blank=bits>=128.;
    float w=mod(vTrim.a,16.), kindW=floor(vTrim.a/16.);
    float t=abs(n.x)>.5?vWorld.z:vWorld.x;
    float rel=vWorld.y-11.-lift;
    // A little wider than a pixel, so the edges stay soft as well as the fine patterns even.
    float ft=fwidth(t)*1.25, fy=fwidth(vWorld.y)*1.25;
    if(blank) trim=stripe(rel,fy,8.,7.,1.);
    else {
      trim=stripe(rel,fy,6.,0.,1.);
      float lo=kindW>1.5?1.:2., hi=kindW>1.5?6.:house?4.:5.;
      win=stripe(t+phase,ft,p,0.,w)*stripe(rel,fy,6.,lo,hi-lo);
      if(kindW>.5&&kindW<1.5) trim=max(trim,stripe(t+phase,ft,p,p-1.,1.)*(1.-win));
      // Now and then a lit one at night, while they are big enough to make out.
      vec2 cell=vec2(floor((t+phase)/p),floor(rel/6.));
      float cf=max(ft/p,fy/6.);
      lit=step(.9985,hash12(cell+floor(vWorld.xz/64.)))*(1.-smoothstep(.3,1.,cf));
    }
  }
  // The same weathering the built blocks have (see CHUNK_FS), so the two meet without a seam: each block a shade of its own, big slow
  // stains, rain runs down the walls, and grime rising from the street. The per-block shade and the runs fade out with distance.
  vec3 vp=floor(vWorld-n*.5+.001);
  float hv=mix(hash12(vp.xz+vp.y*17.3),.5,fine);
  float hb=mix(hash12(floor(vp.xz/4.)+floor(vp.y/3.)*7.1),.5,smoothstep(1.8,5.,px));
  float tone=.86+.2*hv+.08*hb;
  vec2 wc=abs(n.x)>.5?vec2(vWorld.z,vWorld.y):(abs(n.z)>.5?vec2(vWorld.x,vWorld.y):vWorld.xz);
  float stain=vnoise(wc/11.)*.6+vnoise(wc/3.7)*.4;
  stain=mix(stain,.5,smoothstep(2.,6.,px));
  tone*=mix(.66,1.1,stain);
  if(abs(n.y)<.5&&!ground){
    float streak=mix(vnoise(vec2(wc.x/1.7,wc.y/15.)),.5,smoothstep(.6,1.6,px));
    tone*=mix(.76,1.04,streak);
  }
  col*=tone;
  if(abs(n.y)<.5&&!ground) col*=vec3(.94,.96,.9);
  float low=smoothstep(26.,12.,vWorld.y);
  col*=mix(1.,.84,low);
  col=mix(col,col*vec3(.92,.95,.8),low*.4);
  // Glass, dark with the rooms behind it, catching a little of the sky; at night it goes darker.
  vec3 glass=mix(mix(glassC*.6,vec3(.02,.03,.05),.55),uHorizon*.55,.08);
  float dark=clamp(uNightGlow,0.,1.);
  glass=mix(glass,vec3(dot(glass,vec3(.3,.5,.2))),dark*.8)*mix(1.,.4,dark);
  vec3 alb=mix(mix(col,trimC*tone,trim),glass,win);
  float windows=win;
  // Lit as the built blocks are lit (shade() with open sky): ambient from above and below, and the sun where it reaches.
  float sh=sampleShadow(vWorld,n,dist);
  vec3 light;
  float stepSide=0.;   // how much of this is the sides of steps (they do not hold a puddle)
  if(ground&&!inside&&n.y<.995){
    // Ground on a slope is built in steps, a block at a time: flat tops lit from above and the risers between them facing down the hill.
    // As stripes while the steps are big enough to see, then their average.
    float slope=sqrt(max(0.,1.-n.y*n.y))/max(n.y,.05);
    vec3 down=normalize(vec3(n.x,0.,n.z)+1e-5);
    // The edge of each step shows as a thin line, a little more of it the steeper the ground: earth and stone under the grass.
    float riser=clamp(.03+slope*.3,.0,.32)*smoothstep(.03,.25,slope);
    float r=stripe(vWorld.y,fwidth(vWorld.y)*1.25,1.,0.,riser);
    // Each step sits in the corner of the one above it, so the steeper ground is a little darker all over (the built ones' AO).
    float occ=mix(1.,.8,smoothstep(.15,1.2,slope));
    vec3 lt=(uSkyCol+uSunCol*max(uSunDir.y,0.)*sh)*occ;
    vec3 ls=(mix(uGroundCol,uSkyCol,.5)+uSunCol*max(dot(down,uSunDir),0.)*sh)*.85*occ;
    vec3 side=mix(alb,vec3(.05,.047,.042)*tone,.5);
    // On steep ground most of what you see is the sides of the steps: blended in smoothly by how steep it is, so a cliff reads as one,
    // with the thin line at each step's edge on top.
    float face=clamp(slope/(1.+slope),0.,.85);
    alb=mix(mix(alb,side,face*.7),side*.62,r);
    stepSide=max(r,face*.6);
    light=mix(mix(lt,ls,face),ls,r);
  } else {
    float ndl=max(dot(n,uSunDir),0.);
    light=mix(uGroundCol,uSkyCol,n.y*.5+.5)*(inside?.45:1.)+uSunCol*ndl*sh*(inside?0.:1.);
  }
  vec3 c=alb*light+alb*(cityLight(vWorld)+floodLit(vWorld,n));
  float wet=inside?0.:farWet();
  if(wet>.01){
    if(n.y>.5) c=wetTop(c,vWorld,n,wet,dist,1.-stepSide*.9);
    else c*=mix(1.,.66,wet);
  }
  if(windows>0.)c+=vec3(1.,.72,.36)*lit*windows*uNightGlow*.5*airLamp(vWorld);
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

// --- Ground proxy for unloaded city ---------------------------------------------------
// --- Far trees: a picture of each tree, turned to face you, standing where the real one stands ------------------------------
export const TREE_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec2 aCorner;   // across (-.5 to .5) and up (0 to 1)
layout(location=1) in vec4 iPos;      // foot of the tree, and which picture
layout(location=2) in vec4 iDim;      // width, height, which leaf colour, a little of its own shade
uniform sampler2D uLoadMask;
uniform vec2 uWorldSize;
uniform float uCols;
out vec3 vWorld;
out vec2 vUV;
flat out float vLeaf;
flat out float vShade;
void main(){
  // Turned about its trunk to face you, upright whatever angle you look from.
  vec3 to=uCam-iPos.xyz; to.y=0.;
  float d=length(to)+1e-4;
  vec3 right=vec3(to.z,0.,-to.x)/d;
  vec3 wp=iPos.xyz+right*aCorner.x*iDim.x+vec3(0.,aCorner.y*iDim.y,0.);
  vWorld=wp;
  vUV=vec2((aCorner.x+.5+iPos.w)/uCols,1.-aCorner.y);
  vLeaf=iDim.z; vShade=iDim.w;
  gl_Position=uViewProj*vec4(wp,1.);
  // The real tree is built here now: this one stands aside.
  vec2 mu=iPos.xz/uWorldSize;
  if(all(greaterThanEqual(mu,vec2(0.)))&&all(lessThan(mu,vec2(1.)))&&textureLod(uLoadMask,mu,0.).r>.5) gl_Position=vec4(2.,2.,2.,1.);
}`;

export const TREE_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
in vec2 vUV;
flat in float vLeaf;
flat in float vShade;
uniform sampler2D uTreeTex;
uniform vec3 uLeaf[3];
uniform vec3 uBark;
uniform float uCols;
uniform float uNightGlow;
layout(location=0) out vec4 outCol;
void main(){
  vec4 t=texture(uTreeTex,vUV);
  if(t.a<.5) discard;
  vec3 leaf=vLeaf<.5?uLeaf[0]:vLeaf<1.5?uLeaf[1]:uLeaf[2];
  vec3 albedo=(t.g>.5?uBark:leaf*(.88+vShade*.24))*(.22+t.r*.82);
  float dist=length(vWorld-uCam);
  // Lit the way a real crown of leaves is, whatever the hour: its top, open to the sky and the sun overhead, and the side of it turned to
  // you, mixed by how much of each you see (more of the top the more you look down on it). Lit as one flat side only, a stand of them
  // came out lighter or darker than the real trees next to it depending on where the sun was.
  vec3 to=uCam-vWorld;
  float up=clamp(.42+to.y/max(length(to),1.)*1.4,.35,.85);
  vec3 side=normalize(vec3(to.x,0.,to.z)+vec3(1e-4,0.,0.));
  // Its top is not all in the sun, either: a real crown is half in its own shade, so at midday, with the sun straight down on it, only
  // part of that reaches what you see of it. (The side turned to you takes the sun as it comes.)
  float sh=sampleShadow(vWorld,vec3(0.,1.,0.),dist);
  vec3 top=(uSkyCol*.74+uSunCol*max(uSunDir.y,0.)*sh*.42)*albedo+albedo*dynLights(vWorld,vec3(0.,1.,0.));
  vec3 c=mix(shade(albedo,vWorld,side,1.,.74,dist),top,up);
  // In the rain the leaves go dark with it and shine: the sky caught in them, brightest at a glancing angle, and a glint of the sun
  // through a break in it. Drying off again as the ground does.
  // Mostly how hard it is raining now: leaves shed the water and dry long before the ground does, so once it clears they lose the shine
  // within a minute or so, not over the half hour the streets take.
  float wet=clamp(uRainNow*1.4+uWet*.15,0.,1.);
  if(wet>.01){
    vec3 n=normalize(side*.55+vec3(0.,.85,0.)), V=normalize(to);
    vec3 Rf=reflect(-V,n);
    float fr=pow(1.-max(dot(n,V),0.),4.), dk=clamp(uNightGlow,0.,1.);
    // Not one flat shine, and not specks either: some leaves catch more of it than others, softly, in blocks the size of the picture's.
    float leafy=.55+.45*hash12(floor(vUV*vec2(uCols*9.,13.))+floor(vWorld.xz*.37));
    vec3 env=mix(uHorizon,uSkyCol*1.1,clamp(Rf.y*1.5+.2,0.,1.))*(1.-.8*dk)+cityLight(vWorld)*.6;
    // A soft sheen of the grey sky over the crowns, a little stronger at a glancing angle, and only a faint glint of the sun.
    c=c*mix(1.,.86,wet)+env*wet*(.05+.12*fr)*leafy*mix(.6,1.,up)+uSunCol*pow(max(dot(Rf,uSunDir),0.),24.)*wet*.08*leafy*sh;
  }
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

// --- The far horde: a picture of each of the dead out past the real ones, turned to face you ---------------------------------------
export const HORDE_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec2 aCorner;   // across (-.5 to .5) and up (0 to 1)
layout(location=1) in vec4 iPos;      // feet, and which picture (0 reaching, 2 slumped)
layout(location=2) in vec4 iDim;      // shirt, trousers, phase, a shade of its own
uniform float uCols;
uniform float uNearR;
out vec3 vWorld;
out vec2 vUV;
flat out vec3 vShirt;
flat out vec3 vPants;
flat out float vShade;
flat out float vFade;
const vec3 SHIRTS[8]=vec3[8](vec3(.05,.045,.04),vec3(.07,.03,.025),vec3(.03,.04,.06),vec3(.045,.055,.035),vec3(.11,.1,.085),vec3(.035,.035,.04),vec3(.08,.06,.035),vec3(.05,.035,.05));
const vec3 PANTS[8]=vec3[8](vec3(.025,.03,.045),vec3(.02,.02,.022),vec3(.05,.045,.035),vec3(.035,.03,.025),vec3(.03,.035,.03),vec3(.06,.05,.04),vec3(.025,.025,.03),vec3(.04,.04,.045));
void main(){
  float ph=iDim.z;
  // Shuffling to and fro on their own patch of street, a couple of blocks each way, never anywhere much.
  vec2 dir=vec2(cos(ph),sin(ph));
  float t=uTime*.07+ph*2.;
  float walk=(abs(fract(t)-.5)*4.-1.)*1.6;
  vec3 feet=iPos.xyz+vec3(dir.x,0.,dir.y)*walk;
  vec3 to=uCam-feet; to.y=0.;
  float d=length(to)+1e-4;
  vec3 right=vec3(to.z,0.,-to.x)/d;
  float sway=sin(uTime*1.3+ph*5.)*.06;
  vec3 wp=feet+right*(aCorner.x*1.4+sway*aCorner.y)+vec3(0.,aCorner.y*3.1,0.);
  vWorld=wp;
  // Which foot is forward, swapping as they go.
  float step=mod(floor(uTime*1.4+ph*3.),2.);
  vUV=vec2((aCorner.x+.5+iPos.w+step)/uCols,1.-aCorner.y);
  vShirt=SHIRTS[int(iDim.x)]; vPants=PANTS[int(iDim.y)]; vShade=iDim.w;
  // Inside the real horde's reach they are real: these give way, fading in just past it.
  vFade=smoothstep(uNearR,uNearR+25.,d);
  gl_Position=vFade<=0.?vec4(2.,2.,2.,1.):uViewProj*vec4(wp,1.);
}`;

export const HORDE_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
in vec2 vUV;
flat in vec3 vShirt;
flat in vec3 vPants;
flat in float vShade;
flat in float vFade;
uniform sampler2D uHordeTex;
layout(location=0) out vec4 outCol;
void main(){
  vec4 t=texture(uHordeTex,vUV);
  if(t.a<.5) discard;
  // Faded in a speck at a time, so there is no line where they start.
  if(hash12(floor(gl_FragCoord.xy))>vFade) discard;
  vec3 skin=vec3(.13,.15,.1)*(.85+vShade*.3), hair=vec3(.025,.02,.018);
  vec3 alb=t.g<.17?skin:t.g<.5?vShirt:t.g<.83?vPants:hair;
  alb*=(.25+t.r*.9)*(.85+vShade*.3);
  float dist=length(vWorld-uCam);
  vec3 to=uCam-vWorld;
  vec3 side=normalize(vec3(to.x,0.,to.z)+vec3(1e-4,0.,0.));
  vec3 c=mix(shade(alb,vWorld,side,1.,.8,dist),shade(alb,vWorld,vec3(0.,1.,0.),1.,.8,dist),.35);
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

// Strands of grass on the grass near you: a little tapering blade, a few to every block, each leaning its own way and stirring in the
// wind, darker at the root than the tip. Where they go is worked out here from a fixed grid on the ground, so they stay put as you walk;
// the rain map says how high the ground is in each column and whether its top is grass at all. They thin out and shrink away with
// distance, so there is no edge to them.
export const GRASS_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec2 aCorner;   // across (-.5 to .5) and up (0 to 1)
uniform sampler2D uGrassMap;
uniform vec3 uGrassMapO;
uniform sampler2D uPalette;
uniform float uGrassT;
uniform float uSway;
uniform int uSide;
uniform float uSpace;
uniform vec4 uBand;      // where this set of blades comes in (x to y) and goes out again (z to w), by distance from you
uniform float uScale;    // each set its own size of blade, the same whatever the distance
uniform vec2 uAhead;     // how many spots over from round you the grid is, and
uniform float uReach;    // how many times further off than usual it is all kept up, for a camera with a long lens on it (0 is 1)
uniform vec3 uCamForward;
uniform sampler2D uRainMap;
uniform vec3 uRainMapO;
out vec3 vWorld;
out float vUp;
flat out vec3 vCol;
flat out float vCover;
flat out float vFade;
${SOAK}
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
void main(){
  int id=gl_InstanceID;
  vec2 cell=floor(uCam.xz/uSpace)-float(uSide/2)+uAhead+vec2(float(id%uSide),float(id/uSide));
  vec2 h=hash22(cell), h2=hash22(cell+17.3);
  vec2 p=(cell+h)*uSpace;
  float dist=length(p-uCam.xz);
  // Behind you, or out past the band: nothing to work out.
  gl_Position=vec4(2.,2.,2.,1.);
  vec3 fwd=uCamForward;
  if(dist>uBand.w||(dist>3.&&length(fwd.xz)>.3&&dot((p-uCam.xz)/dist,normalize(fwd.xz))<-.35)) return;
  // Clumps: some patches thick and long, some short and sparse.
  float clump=hash22(floor(p/3.)+5.1).x;
  // How many blades there should be here: all of them out to forty blocks, then fewer and fewer. Each grid carries its share of that
  // over its own stretch, handing over to the next across a wide band. A blade is in if its own number is under its grid's share; one
  // right at the edge of that dissolves in and out, rather than growing or shrinking, so no blade ever changes size as you walk.
  vec2 h3=hash22(cell+41.7);
  float full=40.*max(uReach,1.);
  float want=pow(full/max(dist,full),2.2)*11.1*uSpace*uSpace;
  float wt=(uBand.y<=0.?1.:smoothstep(uBand.x,uBand.y,dist))*(1.-smoothstep(uBand.z,uBand.w,dist));
  float share=min(1.,want)*wt;
  float grow=step(h2.y,.55+clump*.45)*step(h3.x,share);
  vFade=clamp((share-h3.x)/.18,0.,1.);
  float scale=uScale;
  vec2 m=(floor(p)+.5-uGrassMapO.xy)/uGrassMapO.z;
  gl_Position=vec4(2.,2.,2.,1.);
  vWorld=vec3(0.); vUp=0.; vCol=vec3(0.); vCover=0.;
  if(uGrassMapO.z<=0.||grow<=.01||any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return;
  vec4 t=textureLod(uGrassMap,m,0.);
  int kind=int(t.g*255.+.5);
  if(kind==0) return;
  int top=kind==1?${M.GRASS}:kind==2?${M.GRASS2}:kind==3?${M.GRASS_DRY}:kind==4?${M.REED}:${M.WHEAT};
  float ground=t.r*255.+1.06;
  float tall=(.18+.3*h2.x+.16*clump)*grow*scale;
  float a=h.x*6.2832, w=(.11+.06*h.y)*scale;
  vec3 across=vec3(cos(a),0.,sin(a));
  // The wind leans them all the one way, in waves, and each has its own lean as well.
  float wind=((sin(uGrassT*2.7-(p.x+p.y)*.31+h.y*1.6)*.5+.5)*.16+sin(uGrassT*7.3+h.x*6.3)*.025)*uSway*(1.-t.b*.6);
  vec2 lean=vec2(cos(a*1.7),sin(a*1.7))*.07+normalize(vec2(1.,.4))*wind;
  float up=aCorner.y;
  // A flat strap, a touch narrower at the top than the root: not a spike.
  vec3 wp=vec3(p.x,ground,p.y)+across*aCorner.x*w*(1.-up*.3)+vec3(lean.x*up*up,up*tall,lean.y*up*up);
  vWorld=wp; vUp=up; vCover=t.b;
  // How far under cover it is, as the rain finds it (soak): in from the edge of an awning they go from wet to dry over a few blocks, and
  // no two side by side quite alike. Further off than the rain map goes, only whether there is anything over it.
  if(uRainMapO.z>0.&&dist<40.){
    float open=soak(vec3(p.x,ground+.45,p.y));
    open=clamp(open+(h3.y-.5)*1.6*open*(1.-open),0.,1.);
    vCover=mix(1.-open,t.b,smoothstep(28.,39.,dist));
  }
  vCol=pow(texelFetch(uPalette,ivec2(top,0),0).rgb,vec3(2.2))*(.85+.3*h2.x);
  gl_Position=uViewProj*vec4(wp,1.);
}`;

export const GRASS_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
in float vUp;
flat in vec3 vCol;
flat in float vCover;
flat in float vFade;
layout(location=0) out vec4 outCol;
void main(){
  // A blade on its way in or out is there only in part: a fine scatter of its pixels, more of them the further in it is.
  if(vFade<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>vFade) discard;
  float dist=length(vWorld-uCam);
  // Dark down among the stems, catching the light at the tip; dimmer under cover, where the sky only gets in from the sides.
  vec3 albedo=vCol*mix(.55,.96,vUp)*vec3(.97,1.,.9);   // tips dry and dusty, never bright white-green
  // Wet the way the grass under it is: darker, and with a sheen off it at a glancing look. Less so under a tree or an awning.
  float wet=uWet*(1.-vCover*.75);
  albedo*=mix(1.,.66,wet);
  vec3 nn=normalize(vec3(0.,1.,0.)+normalize(uCam-vWorld)*.35);
  vec3 c=shade(albedo,vWorld,nn,mix(1.,.45,vCover),mix(.65,1.,vUp),dist);
  if(wet>0.){
    // The block's own sheen (CHUNK_FS, wetUp), so a wet field is one colour, blades and ground: a little less of it at the root, a little
    // more at the tip.
    vec3 v=normalize(uCam-vWorld);
    float f=pow(1.-max(v.y,0.),3.);
    c+=(mix(uHorizon,uSkyCol,max(v.y,0.))*vec3(.82,.84,.86)*(.08+.92*f)*.46+cityLight(vWorld)*(.15+f)*.62)*wet*mix(.5,1.,vUp);
  }
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

// Grass in the distance (FarGrass): tufts of three spikes, turned to face you, laid out on a grid round you from where the strands
// thin out to where the haze takes them. They come in and go out a few pixels at a time, never all at once, and none of them is
// thinner than a pixel or two.
export const FAR_GRASS_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
uniform sampler2D uFarGrassH;     // the ground's height, built (r, g) and as the far scenery has it (b, a)
uniform sampler2D uFarGrassKind;  // which grass: 1 and 2 green, 3 dry (4 reeds and 5 wheat, in the prologue)
uniform sampler2D uLoadMask;
uniform sampler2D uPalette;
uniform vec2 uWorldO;             // where the map of it starts, and how big it is
uniform vec2 uWorldSize;
uniform vec3 uCamForward;
uniform float uGrassT;
uniform float uSway;
uniform float uStreetY;
uniform int uSide;
uniform float uSpace;
uniform vec2 uAhead;
uniform vec4 uBand;
out vec3 vWorld;
out float vUp;
flat out vec3 vCol;
flat out float vFade;
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
void main(){
  int id=gl_InstanceID;
  gl_Position=vec4(2.,2.,2.,1.);
  vWorld=vec3(0.); vUp=0.; vCol=vec3(0.); vFade=0.;
  vec2 cell=floor(uCam.xz/uSpace)-float(uSide/2)+uAhead+vec2(float(id%uSide),float(id/uSide));
  vec2 h=hash22(cell+3.7), h2=hash22(cell+29.1), h3=hash22(cell+57.3);
  vec2 p=(cell+h)*uSpace;
  vec2 d=p-uCam.xz;
  float dist=length(d);
  if(dist<uBand.x||dist>uBand.w) return;
  // Out of sight to the side or behind: nothing to work out.
  vec2 fwd=uCamForward.xz;
  if(length(fwd)>.3&&dot(d/dist,normalize(fwd))<.35) return;
  vec2 uv=(p-uWorldO)/uWorldSize;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.)))) return;
  int kind=int(textureLod(uFarGrassKind,uv,0.).r*255.+.5);
  if(kind==0) return;
  // In patches: thick in some places, bare in others.
  float clump=hash22(floor(p/9.)+1.3).x;
  if(h2.x>.3+clump*.65) return;
  // How many are in at this distance: a tuft comes in when the share reaches its own number, a few pixels of it at a time.
  float share=smoothstep(uBand.x,uBand.y,dist)*(1.-smoothstep(uBand.z,uBand.w,dist));
  if(h3.x>=share) return;
  vFade=clamp((share-h3.x)/.2,0.,1.);
  vec4 t=textureLod(uFarGrassH,uv,0.);
  bool built=textureLod(uLoadMask,uv,0.).r>.5;
  vec2 e=built?t.rg:t.ba;
  float ground=uStreetY+e.x*255.+e.y-16.+(built?.02:-.06);
  // Three spikes, the middle one the tallest, overlapping at the root; bigger further off, where one stands for a few.
  int s=gl_VertexID/3, c=gl_VertexID%3;
  float grow=mix(1.,2.2,smoothstep(uBand.x,uBand.w,dist));
  float W=(1.5+.9*h.y)*grow, H=(.75+.6*h2.y)*(.75+.5*clump)*grow;
  float x0=-.5+float(s)*.3333-.07, x1=x0+.4666;
  float tip=s==1?1.:.62+.3*hash22(cell+float(s)*9.1).x;
  vec2 q=c==0?vec2(x0,0.):c==1?vec2(x1,0.):vec2((x0+x1)*.5+(float(s)-1.)*.12,tip);
  vec3 right=vec3(-d.y,0.,d.x)/dist;
  // The wind, as the strands near you have it.
  float wind=((sin(uGrassT*2.7-(p.x+p.y)*.31+h.y*1.6)*.5+.5)*.16)*uSway;
  vec2 lean=normalize(vec2(1.,.4))*wind*H;
  vec3 wp=vec3(p.x,ground,p.y)+right*q.x*W+vec3(lean.x*q.y,q.y*H,lean.y*q.y);
  vWorld=wp; vUp=q.y;
  int top=kind==1?${M.GRASS}:kind==2?${M.GRASS2}:kind==3?${M.GRASS_DRY}:kind==4?${M.REED}:${M.WHEAT};
  vCol=pow(texelFetch(uPalette,ivec2(top,0),0).rgb,vec3(2.2))*(.8+.3*h3.y);
  gl_Position=uViewProj*vec4(wp,1.);
}`;

export const FAR_GRASS_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
in float vUp;
flat in vec3 vCol;
flat in float vFade;
layout(location=0) out vec4 outCol;
void main(){
  if(vFade<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>vFade) discard;
  float dist=length(vWorld-uCam);
  // Dark down at the roots, catching the light at the tips: a tuft reads against the ground by that, not by its outline.
  vec3 albedo=vCol*mix(.38,1.2,vUp*vUp);
  float wet=uWet;
  albedo*=mix(1.,.8,wet);
  vec3 nn=normalize(vec3(0.,1.,0.)+normalize(uCam-vWorld)*.35);
  vec3 c=shade(albedo,vWorld,nn,1.,mix(.65,1.,vUp),dist);
  if(wet>0.) c+=(mix(uHorizon,uSkyCol,.5)*.8)*.6*wet*.5*mix(.65,1.,vUp);
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

export const GROUND_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec2 aPos;
uniform float uY;
out vec3 vWorld;
void main(){ vWorld=vec3(aPos.x,uY,aPos.y); gl_Position=uViewProj*vec4(vWorld,1.); }`;

export const GROUND_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec3 vWorld;
uniform sampler2D uCityMap;
uniform sampler2D uLoadMask;
uniform vec2 uWorldSize;
layout(location=0) out vec4 outCol;
// Land within eight blocks of the sea: the far scenery draws it in steps at its own height, so the flat ground plane leaves it alone,
// and so does the water's cut-out, which would otherwise leave holes beside it.
bool coastal(sampler2D cm,vec2 p,vec2 ws){
  for(int k=0;k<8;k++){
    vec2 o=k<4?vec2(k==0?8.:k==1?-8.:0.,k==2?8.:k==3?-8.:0.):vec2(k==4||k==6?6.:-6.,k<6?6.:-6.);
    vec2 q=(p+o)/ws;
    if(any(lessThan(q,vec2(0.)))||any(greaterThanEqual(q,vec2(1.)))) return true;
    if(textureLod(cm,q,0.).a<.5) return true;
  }
  return false;
}
uniform float uNightGlow;
// Wet with the rain, out where nothing is built: darker for being soaked, and on anything facing up a gloss that holds the sky,
// stronger the flatter you look across it, puddled in patches. Walls just soak dark. (The built blocks do this their own way: CHUNK_FS.)
float farWet(){ return clamp(max(uRainNow*1.3,uWet),0.,1.); }
vec3 wetTop(vec3 c,vec3 wp,vec3 n,float wet,float dist,float gloss){
  // The surface is flat for the reflection even where the stand-in tilts: a step's top, or the street, faces straight up.
  vec3 up=vec3(0.,1.,0.), V=normalize(uCam-wp), Rf=reflect(-V,up);
  float fr=pow(1.-max(V.y,0.),3.), dk=clamp(uNightGlow,0.,1.);
  float pud=smoothstep(.35,.65,vnoise(wp.xz/7.)*.65+vnoise(wp.xz/2.3)*.35);
  vec3 env=mix(uHorizon,uSkyCol*1.1,clamp(Rf.y*1.4+.15,0.,1.))*(1.-.8*dk)+cityLight(wp)*.8;
  // The built ground in the rain goes a little darker and greyer with a sheen of the sky on its tops, but no brighter overall: the same
  // here, a measured blend toward the sky's colour rather than its light added on.
  return mix(c*mix(1.,.8,wet),env*.3,wet*gloss*(.16+.24*fr)*mix(.6,1.,pud));
}
void main(){
  vec2 uv=vWorld.xz/uWorldSize;
  if(texture(uLoadMask,uv).r>.5) discard;
  vec4 m=texture(uCityMap,uv);
  if(m.a<.5) discard;
  if(coastal(uCityMap,vWorld.xz,uWorldSize)) discard;
  float dist=length(vWorld-uCam);
  vec3 n=vec3(0.,1.,0.);
  float sh=sampleShadow(vWorld,n,dist);
  vec3 c=pow(m.rgb,vec3(2.2))*.7*(uSkyCol*.8+uSunCol*max(uSunDir.y,0.)*sh+cityLight(vWorld));
  float wet=farWet();
  if(wet>.01) c=wetTop(c,vWorld,n,wet,dist,1.);
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

// What the sky looks like, as against the light it gives (uSkyCol, uHorizon), which is far brighter than you would want to look at.
const SKY_LOOK = /* glsl */`
uniform sampler2D uDomeA;
uniform sampler2D uDomeB;
uniform float uDomeMix;
uniform vec4 uHeaven;    // how light it is, how much of the heat haze is in it, how much shape the clouds have, and whether there is a picture of them to look up
uniform float uMoon;     // 1 when what is up there is the moon and not the sun
uniform float uRainSky;  // how hard it is raining: the light comes through the cloud from all over, rather than from the sun
uniform vec4 uDawn;      // first light along the bottom of the sky, over where the sun will be (Renderer.dawn): its colour, and how low it keeps. The prologue's; none of it otherwise
uniform vec3 uMurk;      // thick air (Renderer.murk): how much of the sky's own heat it leaves, how deep it lies across the sky, and how high up it reaches
// The moon takes the sun's place once the sun gives no light (Renderer.setTimeOfDay), and comes out by degrees as it climbs clear of the haze.
// Pale, and enough to pick out the edge of a cloud: it lights nothing down here, as the nights are truly dark.
float moonUp(){ return uMoon*smoothstep(.15,.34,uSunDir.y)*(1.-uRainSky); }
// With the sun low the sky keeps its light after the ground has lost it, so the evening goes down by degrees.
float lowSun(){ return 1.-smoothstep(.08,.62,uSunDir.y); }
vec3 skyOpen(vec3 d){
  vec4 H=uHeaven.w>.5?uHeaven:vec4(1.,1.,1.,0.);
  float up=clamp(d.y,0.,1.);
  // Hot, dusty air: amber and thick along the bottom, thinning to a dull olive overhead with only a breath of blue left in it.
  float warm=H.y*(1.-.45*lowSun())*(1.-.2*uRainSky)*(H.w>.5?uMurk.x:1.);
  vec3 high=uSkyCol*mix(vec3(.24,.29,.34),vec3(.385,.325,.245),warm)*(1.+1.3*lowSun());
  vec3 mid=uHorizon*mix(vec3(.46,.49,.51),vec3(.68,.52,.31),warm);
  vec3 c=mix(mid,high,smoothstep(0.,.95,1.-exp(-up*2.3)));
  float sd=max(dot(d,uSunDir),0.);
  c+=uSunCol*(pow(sd,5.)*.03+pow(sd,40.)*.07);
  // A low sun reddens the whole of that side of the sky, along the bottom.
  float side=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.);
  c+=uSunCol*(1.-smoothstep(.08,.5,uSunDir.y))*exp(-up*6.)*(.02+.09*side*side);
  return c*H.x;
}
// The clouds over it. hid: how much they hide of what is beyond the sky (the sun itself, the stars).
vec3 skyClouds(vec3 d,vec3 back,out float hid){
  vec2 q=vec2(atan(d.x,-d.z)/6.2831853+.5,pow(asin(clamp(d.y,0.,1.))/1.5707963,.7));
  vec4 m=mix(textureLod(uDomeA,q,0.),textureLod(uDomeB,q,0.),uDomeMix);
  hid=m.b;
  float sd=max(dot(d,uSunDir),0.);
  float moon=moonUp()*(.6+3.*pow(sd,18.));
  // Thin edges near the sun light up.
  float warm=uHeaven.y*(1.-.45*lowSun())*(1.-.2*uRainSky)*uMurk.x;
  vec3 sunC=uSunCol*mix(vec3(.93,1.,1.08),vec3(1.24,.96,.62),warm)*(.1+.05*pow(sd,4.)+.17*pow(sd,22.));
  vec3 skyC=uSkyCol*mix(vec3(1.),vec3(1.2,.92,.68),warm)*(.27+.17*uRainSky);
  float dusk=1.+1.1*lowSun(); sunC*=dusk; skyC*=dusk;
  vec3 c=mix(m.a*(sunC*.42+skyC*.55),m.r*sunC+m.g*skyC,uHeaven.z);
  return back*(1.-m.a)+max(c,vec3(0.))*uHeaven.x+m.r*vec3(.6,.72,1.)*.02*moon;
}
// Red at the edges and higher up, going to gold at the heart of it, and the clouds in front of it dark.
vec3 firstLight(vec3 d,float hid){
  if(uDawn.w<=0.) return vec3(0.);
  float side=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.),up=max(d.y,0.);
  float k=exp(-up*uDawn.w)*(.1+.9*pow(side,9.)),core=exp(-up*uDawn.w*2.6)*pow(side,30.);
  return uDawn.rgb*(k*mix(vec3(1.,.5,.36),vec3(1.,.72,.42),core)+core*.7*vec3(1.,.8,.5))*(1.-.65*hid)*smoothstep(-.035,-.012,d.y);
}
// Thick air lies over the sky as it does over the city: all but a wall along the bottom, thinner the higher you look, and the same colour as
// what the far buildings go into (applyFog), so they fade into the sky behind them and the clouds soften away overhead. Nothing on a dry day.
vec3 skyMurk(vec3 d,vec3 col){
  if(uHeaven.w<.5||uMurk.y<=0.) return col;
  return mix(uFogCol+uSunCol*pow(max(dot(d,uSunDir),0.),6.)*.05,col,exp(-uMurk.y/(max(d.y,0.)+uMurk.z)));
}
`;

// --- Water ---------------------------------------------------------------------------
export const WATER_VS = GROUND_VS;
export const WATER_FS = COMMON + FRAME_UNIFORMS + LIGHTING + SKY_LOOK + /* glsl */`
in vec3 vWorld;
uniform sampler2D uCityMap;
uniform sampler2D uLoadMask;
// Land within eight blocks of the sea: the far scenery draws it in steps at its own height, so the flat ground plane leaves it alone,
// and so does the water's cut-out, which would otherwise leave holes beside it.
bool coastal(sampler2D cm,vec2 p,vec2 ws){
  for(int k=0;k<8;k++){
    vec2 o=k<4?vec2(k==0?8.:k==1?-8.:0.,k==2?8.:k==3?-8.:0.):vec2(k==4||k==6?6.:-6.,k<6?6.:-6.);
    vec2 q=(p+o)/ws;
    if(any(lessThan(q,vec2(0.)))||any(greaterThanEqual(q,vec2(1.)))) return true;
    if(textureLod(cm,q,0.).a<.5) return true;
  }
  return false;
}
uniform vec2 uWorldSize;
layout(location=0) out vec4 outCol;
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float nearWater=1.;
// Torch beams, as the water sees them: each pixel follows its own reflection up and finds how close it passes to each beam.
// The ripples in that reflection do the rest, breaking the beam up and dragging it out towards you.
uniform int uWaterBeamN;
uniform vec4 uWaterBeamA[18];  // origin, width at the far end
uniform vec4 uWaterBeamB[18];  // direction, length
uniform vec3 uWaterBeamC[18];
vec3 beamsOnWater(vec3 o,vec3 r,float h){
  vec3 sum=vec3(0.);
  for(int i=0;i<uWaterBeamN;i++){
    vec3 A=uWaterBeamA[i].xyz,d=uWaterBeamB[i].xyz;
    float L=uWaterBeamB[i].w,W=uWaterBeamA[i].w;
    vec3 w0=o-A;
    float b=dot(r,d),dr=dot(r,w0),e=dot(d,w0);
    float t=clamp((e-b*dr)/max(1.-b*b,.001),0.,L);
    vec3 p=A+d*t;
    float s=max(dot(p-o,r),0.);
    vec3 off=p-(o+r*s);
    off.y*=.4;
    float T=clamp(t/L,0.,1.),core=.14+W*T,rad=core+s*.035;
    float k=exp(-dot(off,off)/(rad*rad))*pow(1.-T,1.5)*min(1.,core/rad*1.6);
    // The lens: a hard little point the ripples smear into a streak.
    vec3 toLens=normalize(A-o);
    float lens=pow(max(dot(r,toLens),0.),1400.)*2.2;
    // And where the beam comes down on the water, a patch of it lit from above.
    float pool=0.;
    if(d.y<-.02){
      float th=(o.y-A.y)/d.y;
      if(th>0.&&th<L){
        vec2 q=(o-(A+d*th)).xz,f=normalize(d.xz+vec2(.00001));
        float along=dot(q,f),across=dot(q,vec2(-f.y,f.x)),R=.25+W*th/L;
        pool=exp(-(across*across)/(R*R)-(along*along)/(R*R*min(9.,1./(d.y*d.y))))*pow(max(1.-th/L,0.),1.2)*(.3+.7*smoothstep(.25,.85,h))*.55;
      }
    }
    sum+=uWaterBeamC[i]*(k+lens+pool);
  }
  // One bad pixel here goes through bloom and takes half the screen with it. Whatever happens above, it stops here.
  if(any(isnan(sum))||any(isinf(sum))) return vec3(0.);
  return min(sum,vec3(3.));
}
// The sea's surface: layers of noise, broad to fine, each turned its own way and drifting two ways at once so the water keeps changing
// shape instead of sliding past, with the old long swell under it. Nothing in it repeats, so there are no stripes. A layer is drawn only
// while its ripples are wider than a few pixels on screen: past that they would break up into a shimmer, so far off only the broad ones are
// left, and the water lies calm under the horizon.
const float SEA_F[4]=float[4](.09,.21,.45,.95);
const float SEA_A[4]=float[4](.5,.27,.15,.08);
float seaH(vec2 p,float fw){
  float t=uTime,h=0.;
  for(int i=0;i<4;i++){
    float aa=1.-smoothstep(.12,.4,fw*SEA_F[i]);
    if(aa<=0.)break;
    float an=float(i)*1.31+.4,cs=cos(an),sn=sin(an);
    vec2 q=vec2(cs*p.x-sn*p.y,sn*p.x+cs*p.y)*SEA_F[i];
    float sp=.22+float(i)*.16;
    float a=vn(q+vec2(t*sp,t*sp*.45))*.5+vn(q*1.07+vec2(-t*sp*.6,t*sp*.8)+17.3)*.5;
    h+=SEA_A[i]*aa*a;
  }
  float swell=sin(dot(p,vec2(.17,.11))+t*.45+vn(p*.03)*3.)*.5+sin(dot(p,vec2(-.09,.23))+t*.34+vn(p*.02+7.)*4.)*.32;
  return h+swell*.1*(1.-smoothstep(.15,.5,fw*.03));
}
void main(){
  vec3 v=uCam-vWorld;
  float dist=length(v); v/=dist;
  // Depth precision is coarse far out: never let water fight the distant shoreline.
  // Only where the far scenery stands in for the land, though: where the real blocks are built, their own shore keeps the water out, and
  // the map's coarser coastline would cut holes in the sea beside it down to the bed.
  if(dist>300.&&all(greaterThan(vWorld.xz,vec2(0.)))&&all(lessThan(vWorld.xz,uWorldSize))&&texture(uCityMap,vWorld.xz/uWorldSize).a>.5&&textureLod(uLoadMask,vWorld.xz/uWorldSize,0.).r<.5&&!coastal(uCityMap,vWorld.xz,uWorldSize)) discard;
  vec2 p=vWorld.xz;
  nearWater=1.-smoothstep(120.,420.,dist);
  // How much water one pixel covers here, for keeping every wave wider than the pixels it is drawn in.
  float fw=max(max(fwidth(p.x),fwidth(p.y)),.001);
  // The slope, measured across a step no smaller than a pixel or so: far off that smooths it the way the eye would.
  float e=max(.3,fw*1.2);
  float h0=seaH(p,fw);
  vec2 g=vec2(seaH(p+vec2(e,0.),fw)-h0,seaH(p+vec2(0.,e),fw)-h0)/e;
  float h=clamp(h0*1.05,0.,1.);
  // Far out, what is left lies flatter, so the water settles into a calm band under the horizon rather than a busy one.
  float farK=smoothstep(90.,600.,dist);
  g*=mix(.95,.34,farK);
  vec3 n=normalize(vec3(-g.x,1.,-g.y));
  float f=.03+.97*pow(1.-max(dot(n,v),0.),5.);
  vec3 r=reflect(-v,n);
  // Never reflecting the ground: a wave tilted far enough to look under the horizon shows the horizon instead.
  r.y=max(r.y,.002);
  // The sky as it is, clouds and all, a little brighter than it looks: water holds on to the light.
  float hid;
  vec3 skyR=skyOpen(r);
  if(uHeaven.w>.5) skyR=skyClouds(r,skyR,hid);
  skyR=skyMurk(r,skyR)*1.15+firstLight(r,hid);
  // Far out the sea is still the sea: never all mirror at that low angle, and what it mirrors a shade duller than the sky itself,
  // so it reads as a darker, bluer band under the horizon rather than more sky.
  float far2=smoothstep(250.,1400.,dist);
  f=min(f,mix(1.,.62,far2));
  skyR*=mix(1.,.72,far2);
  // The sun's glitter: a tight point close in, spread into a softer path far off where the waves are too small to carry it.
  float sp=mix(320.,70.,farK);
  float sun=pow(max(dot(r,uSunDir),0.),sp)*mix(18.,5.,farK)+pow(max(dot(r,uSunDir),0.),40.)*.25;
  float sh=sampleShadow(vWorld,vec3(0.,1.,0.),dist);
  vec3 deep=vec3(.012,.035,.045)*(uSkyCol*2.+uSunCol*max(uSunDir.y,0.)*.6);
  vec3 c=mix(deep,skyR,f)+uSunCol*sun*sh;
  // The texture of it, drifting: paler water on the backs of the swells, and streaks the wind has laid across them.
  float drift=vn(p*.05+uTime*vec2(.05,.022))*vn(p*.17-uTime*vec2(.03,.075));
  c+=(uSkyCol*.34+uHorizon*.1)*smoothstep(.2,.62,drift)*(.25+.75*smoothstep(.1,1.,h))*.11*nearWater;
  if(uWaterBeamN>0)c+=beamsOnWater(vWorld,r,h)*(.35+f*.65);
  // And the haze over open water is a little thinner than over land, so the line where it meets the sky can be made out.
  vec3 fc=applyFog(c,vWorld);
  outCol=vec4(mix(fc,c,.5*far2),.93);
}`;

// --- Sky -----------------------------------------------------------------------------
export const FS_VS = COMMON + /* glsl */`
out vec2 vUV;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  vUV=p;
  gl_Position=vec4(p*2.-1.,1.,1.);
}`;

// The clouds have thickness. They are marched through once in a while into a picture of the whole dome of the sky (CLOUDS_FS, a strip at a
// time: Renderer.drawClouds), which keeps how much of the sun and of the sky each bit catches rather than a colour, so the hour and the
// weather can go on changing over it. Then the sky, and the water that mirrors it, only have to look them up.
// The noise they are cut from: a block of it that joins up with itself every way. r: billows, g: finer ones, b and a: slow swells.
export const CLOUD_NOISE_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform float uZ;
layout(location=0) out vec4 outCol;
vec3 rnd(ivec3 q){
  uvec3 v=uvec3(q)*1664525u+1013904223u;
  v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
  return vec3(v>>8u)/16777216.;
}
float cells(vec3 p,int n,int seed){
  p*=float(n); ivec3 c=ivec3(floor(p)); vec3 f=fract(p); float m=1.;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    ivec3 o=ivec3(x,y,z); vec3 r=vec3(o)+rnd((c+o+n)%n+seed)-f; m=min(m,dot(r,r));
  }
  return 1.-sqrt(m);
}
float swell(vec3 p,int n,int seed){
  p*=float(n); ivec3 c=ivec3(floor(p)); vec3 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); float s=0.;
  for(int z=0;z<=1;z++) for(int y=0;y<=1;y++) for(int x=0;x<=1;x++){
    ivec3 o=ivec3(x,y,z); vec3 g=rnd((c+o)%n+seed)*2.-1., w=mix(1.-u,u,vec3(o));
    s+=dot(g,f-vec3(o))*w.x*w.y*w.z;
  }
  return s;
}
float swells(vec3 p,int n,int seed){ return clamp(.5+.85*(swell(p,n,seed)+.5*swell(p,n*2,seed+31)+.25*swell(p,n*4,seed+67)),0.,1.); }
void main(){
  vec3 p=vec3(vUV,uZ);
  float round_=cells(p,4,3)*.62+cells(p,8,19)*.26+cells(p,16,41)*.12;
  outCol=vec4(clamp(mix(swells(p,4,7),round_,.6),0.,1.),cells(p,8,53)*.6+cells(p,16,71)*.28+cells(p,28,97)*.12,swells(p,2,113),swells(p,3,151));
}`;

export const CLOUDS_FS = COMMON + /* glsl */`
precision highp sampler3D;
in vec2 vUV;
uniform sampler3D uNoise;
uniform vec3 uSun;
uniform vec4 uDrift;     // how far the wind has carried them (xz), how much they have turned over, and how much of the sky they cover
uniform float uHeavy;    // 0 fair, 1 a downpour: lower, thicker and joined up
layout(location=0) out vec4 outCol;
const float EARTH=60000.;
float LOW, HIGH;
float reach(float dy,float h){ float b=EARTH*dy; return sqrt(b*b+2.*EARTH*h+h*h)-b; }
// How thick the cloud is here. p.y is the height over the ground.
float thick(vec3 p,bool fine){
  float h=(p.y-LOW)/(HIGH-LOW);
  if(h<=0.||h>=1.) return 0.;
  vec2 g=p.xz+uDrift.xy;
  // Where in the country there is cloud at all, in big slow patches with clear lanes between them, and how tall it stands there.
  float where_=textureLod(uNoise,vec3(g/6800.,.37),0.).b*.62+textureLod(uNoise,vec3(g.yx/3100.+.4,.71),0.).a*.38;
  float cover=clamp((where_-.5)*mix(1.7,1.1,uHeavy)+uDrift.w,0.,1.);
  float top=mix(.3,.9,smoothstep(.2,.85,cover));
  // Flat underneath on a fair day; in the rain it hangs down in lumps and rags.
  float hang=uHeavy*.34*textureLod(uNoise,vec3(g/1500.,.13),0.).r;
  float shape=smoothstep(hang,hang+.14,h)*smoothstep(top,top*.35,h);
  vec3 q=vec3(g.x,p.y+uDrift.z,g.y);
  float d=textureLod(uNoise,q/vec3(1450.,560.,1450.),0.).r*shape;
  d=clamp((d-(1.-cover)*.78)/(.12+.5*cover),0.,1.);
  if(!fine||d<=0.) return d;
  // The edges broken up, more so high up where they billow and less along the flat underside.
  float e=textureLod(uNoise,q/390.,0.).g*.66+textureLod(uNoise,q.zxy/140.,0.).g*.34;
  return clamp((d-(1.-e)*mix(.34,.72,smoothstep(0.,.5,h))*(1.-d*.75))*1.7,0.,1.);
}
void main(){
  float el=pow(vUV.y,1./.7)*1.5707963, az=(vUV.x-.5)*6.2831853;
  vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
  LOW=mix(900.,620.,uHeavy); HIGH=mix(1340.,1500.,uHeavy);
  float t0=reach(d.y,LOW), t1=reach(d.y,HIGH);
  const int N=56;
  float ds=(t1-t0)/float(N), T=1.;
  vec4 sum=vec4(0.);
  // A low sun lights them from underneath.
  vec3 sun=normalize(vec3(uSun.x,uSun.y-.2*(1.-smoothstep(.06,.32,uSun.y)),uSun.z));
  for(int i=0;i<N;i++){
    float t=t0+(float(i)+.5)*ds;
    float flat_=length(d.xz)*t;
    vec3 p=vec3(d.x*t,d.y*t+flat_*flat_/(2.*EARTH),d.z*t);
    float c=thick(p,true);
    if(c<=.002) continue;
    // What of the sun gets here through the rest of the cloud, and what of the open sky from above.
    float s=0.,w=20.; vec3 q=p;
    for(int k=0;k<5;k++){ q+=sun*w; s+=thick(q,k<2)*w; w*=1.75; }
    float direct=.72*exp(-s*.0125)+.28*exp(-s*.0028);
    float over=thick(p+vec3(0.,60.,0.),false)*150.+thick(p+vec3(0.,180.,0.),false)*260.;
    float open=mix(mix(.2,.3,uHeavy),1.,exp(-over*mix(.0052,.0026,uHeavy)));
    float a=1.-exp(-c*ds*.034);
    float clear_=.93*exp(-max(t-1000.,0.)/3900.);   // the far ones go into the haze
    sum+=T*a*vec4(direct*clear_,open*clear_,1.,clear_);
    T*=1.-a;
    if(T<.015) break;
  }
  outCol=sum;
}`;

export const SKY_FS = COMMON + FRAME_UNIFORMS + SKY_LOOK + /* glsl */`
in vec2 vUV;
uniform mat4 uInvViewProj;
uniform float uNight;
uniform float uSunUp;   // 0 while the sun is under the horizon: its glow shows, its disc does not
uniform float uCloud;
uniform float uStars;
layout(location=0) out vec4 outCol;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=vn(p)*a; p=p*2.03+vec2(11.1,7.3); a*=.5; } return s; }
// One layer of the night sky: a few points, each somewhere of its own in its cell, each its own brightness, breathing a little.
float stars(vec2 s,float scale,float density,float size){
  vec2 g=s*scale,id=floor(g),f=fract(g)-.5;
  float h=h21(id);
  if(h<1.-density) return 0.;
  vec2 o=(vec2(h21(id+3.1),h21(id+7.7))-.5)*.6;
  float b=.25+.75*h21(id+11.3);
  float tw=.86+.14*sin(uTime*(.9+h21(id+5.)*2.6)+h*40.);
  return smoothstep(size,size*.2,length(f-o))*b*b*tw;
}
void main(){
  vec4 c=uInvViewProj*vec4(vUV*2.-1.,1.,1.);
  vec3 d=normalize(c.xyz/c.w-uCam);
  vec3 col=skyOpen(d);
  // What is beyond it. The sun's disc is bright enough to drive bloom and flares.
  float sd=max(dot(d,uSunDir),0.);
  vec3 past=uSunCol*smoothstep(.9994,.9998,sd)*7.*uSunUp;
  float over=0.;
  float moon=moonUp();
  if(moon>0.){
    vec3 e=normalize(cross(uSunDir,vec3(0.,1.,0.))),f=cross(e,uSunDir);
    vec2 q=vec2(dot(d,e),dot(d,f))/.026;   // where on its face, -1 to 1
    float seas=smoothstep(.35,.7,vn(q*1.7+5.))*.4+smoothstep(.5,.8,vn(q*4.+9.))*.18;
    past+=vec3(.34,.37,.42)*moon*smoothstep(1.02,.94,length(q))*step(0.,dot(d,uSunDir))*(1.-seas);
    past+=vec3(.6,.72,1.)*moon*(pow(sd,900.)*.014+pow(sd,60.)*.0026);
  }
  if(d.y>0.&&uNight>0.){
    // Mostly a dim dust of them, a few that stand out, and the faint smear of the galaxy behind. It all goes in the camps' glare, and low down in the haze.
    vec2 s=d.xz/(d.y+.35);
    float band=exp(-pow(dot(d,normalize(vec3(.42,.5,.76)))*4.2,2.));
    float glow=band*(.35+.65*smoothstep(.34,.74,fbm(s*2.4+3.7)));
    float faint=stars(s,190.,.13+band*.14,.13),bright=stars(s+7.3,62.,.05,.11);
    vec3 tint=mix(vec3(.72,.8,1.),vec3(1.,.88,.74),h21(floor((s+7.3)*62.)+2.2));
    past+=(vec3(.72,.78,.95)*faint*.11+tint*bright*.3+vec3(.5,.54,.68)*glow*.018)*uNight*smoothstep(.01,.3,d.y)*uStars;
  }
  if(d.y>0.){
    float hid;
    if(uHeaven.w>.5) col=skyClouds(d,col,hid);
    else {
      // With no picture of the clouds to go by (the builder), a plain layer of them.
      vec2 p=d.xz/(d.y+.14)*1.6;
      hid=smoothstep(.62-uCloud*.28,.92-uCloud*.1,fbm(p+uTime*.008))*smoothstep(0.,.2,d.y)*.9;
      col=mix(col,mix(uSunCol*.1+uSkyCol*.3,uSkyCol*.16,smoothstep(.3,.72,fbm(p*1.6+uSunDir.xz*.7+uTime*.01))),hid);
    }
    past*=(1.-hid)*(1.-hid);
    over=hid;
  }
  col=skyMurk(d,col+past);
  // Haze near the horizon and below it.
  float below=smoothstep(.2,-.01,d.y);
  // (The haze has the same heat in it as the sky over it.)
  col=mix(col,uFogCol*mix(vec3(1.),vec3(1.16,1.,.76),uHeaven.w>.5?uHeaven.y*(1.-.4*uRainSky)*(1.-uNight)*uMurk.x:0.),below*below);
  if(uDawn.w>0.&&d.y<0.) col*=.55;
  col+=firstLight(d,over);
  // Under the horizon there is nothing to see but the ground, so steeply down the sky goes to a dark grassy green: if a hole ever opens
  // in the world underfoot, it reads as shadowed ground, not a window onto bright sky. Darker still at night. Just under the horizon,
  // though, anything showing through is a long way off, across the haze, the bay or the far country, so there it stays the haze.
  col=mix(col,vec3(.075,.1,.048)*(1.-uNight*.85),1.-smoothstep(-.42,-.2,d.y));
  outCol=vec4(col,1.);
}`;

// --- Zombies, NPCs, corpses (instanced) -----------------------------------------------
export const ACTOR_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aBone; // x = bone id, y = material slot
layout(location=3) in vec4 iPos;  // xyz, yaw
layout(location=4) in vec4 iAnim; // phase, state, variant, extra
layout(location=5) in float iLook; // who they are, apart from their clothes (engine/actors.js personLook)
uniform sampler2D uVariants;
uniform mat4 uShadowOverride;
uniform int uDepthOnly;
flat out int vLook;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vLocalN;   // which way the face points on the body at rest, for the rain drops sat on it
flat out int vVariant;
flat out int vSlot;
out float vDead;
flat out int vFaction;
flat out int vTorch;
flat out float vWet;
out vec3 vAhead;
const vec3 PIVOTS[7]=vec3[7](vec3(0,1.35,0),vec3(0,2.1,0),vec3(-.54,2.02,0),vec3(.54,2.02,0),vec3(-.22,1.15,0),vec3(.22,1.15,0),vec3(0,2.1,0));
mat3 rotX(float a){ float c=cos(a),s=sin(a); return mat3(1,0,0, 0,c,s, 0,-s,c); }
mat3 rotY(float a){ float c=cos(a),s=sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); }
mat3 rotZ(float a){ float c=cos(a),s=sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }
// Asleep: curled on one side with a hand by the face, half over onto the front with a knee drawn up, or on the back with a hand on the
// belly; any of them on either side. How far over they are rolled, then for the limb on top and the one underneath: an arm's raise, its
// lean toward the side they lie on and its elbow; a leg's hip, its lean and its knee.
const float SL_ROLL[3]=float[3](1.2,1.75,.12);
const vec3 SL_ARM[6]=vec3[6](vec3(-.82,.76,.27),vec3(-1.33,0.,1.75), vec3(-1.35,.97,.71),vec3(-2.6,-.1,.35), vec3(-.12,.57,.6),vec3(-.04,.2,.22));
const vec3 SL_LEG[6]=vec3[6](vec3(-.95,.12,1.4),vec3(-.6,0.,1.05), vec3(-1.15,.34,1.5),vec3(-.06,0.,.18), vec3(-.45,-.4,1.),vec3(-.03,.09,.1));
// The one they are in (key: which turn of the night it is): which pose, and which side (1 or -1).
ivec2 sleepKind(float key){ float h=fract(sin(key*12.9898)*43758.5453); return ivec2(h<.5?0:h<.75?1:2,fract(h*17.)<.5?-1:1); }
vec3 sleepLimb(int limb,ivec2 k){ bool under=(limb==3||limb==5)==(k.y>0); int i=k.x*2+(under?1:0); vec3 a=limb<4?SL_ARM[i]:SL_LEG[i]; a.y*=float(k.y); return a; }
void main(){
  int raw=int(aBone.x+.5);
  int bone=raw%10;
  int wpn=raw/10;
  vSlot=int(aBone.y+.5);
  float phase=iAnim.x, state=iAnim.y;
  int variant=int(iAnim.z+.5);
  vVariant=variant&511;
  int flags=int(texelFetch(uVariants,ivec2(10,variant&511),0).a*255.+.5);
  // Armour: the whole torso is the vest (a carrier, not a shirt with panels down the sides).
  if((flags&8)!=0&&vSlot==1&&bone==0) vSlot=7;
  int extra=int(iAnim.w+.5);
  int weapon=(extra>>1)&15;
  bool child=(extra&32)!=0;
  bool dog=((extra>>22)&1)==1;
  vFaction=(extra>>6)&15;
  // Carrying a lit torch: 0 none, 1 clean white, 2 an old yellow one, 3 a newer, cooler one. It lights them from in front.
  vTorch=(extra>>10)&3;
  vWet=float((extra>>12)&7)/7.;
  vAhead=vec3(sin(iPos.w),0.,cos(iPos.w));
  bool human=vVariant>=192;
  bool hide=false;
  // The helmet (bone 7) and the cap (bone 6) are both the hat: one or the other, by the flag. Posed the same way from here on.
  // 15 on the forearm's bone is instead a long sleeve, for rows with flag 2.
  if(wpn==15){ if(bone==9?(flags&2)==0:(flags&32)==0) hide=true; }
  else if(bone==6&&(flags&32)!=0) hide=true;
  if(vSlot==6&&(flags&1)==0) hide=true;            // hat
  if(vSlot==14&&(flags&4)==0) hide=true;           // backpack
  if(state==7.&&human&&!dog&&(vSlot==6||vSlot==14)) hide=true;   // neither worn to bed
  if((extra&1)==1&&(bone==1||bone==6)) hide=true;  // head destroyed
  if(wpn>0&&wpn<15&&wpn!=weapon) hide=true;
  if(vSlot==15&&vFaction==0) hide=true;            // armband: camp members only
  if(wpn==11&&vSlot==10) vSlot=16;                 // the axe's red head
  // Keep the full mesh in the shadow pass. The viewmodel supplies arms and held items.
  bool firstBody=iLook<0.&&uDepthOnly==0;
  float drop=firstBody?-1.-iLook:0.;
  float crouchK=state==5.?0.:clamp(drop/.92,0.,1.);
  if(firstBody&&(wpn!=0||vSlot==14||(bone!=0&&bone!=4&&bone!=5&&bone!=7&&bone!=8))) hide=true;
  int look=int(max(iLook,0.)+.5);
  vLook=firstBody?-1:look;
  // Something carried in both arms (bits 22-23): shown, and the arms round it, while they stand or walk.
  int carry=human&&state<2.?(look>>22)&3:0;
  // Sat playing a guitar: 5.25, the guitar (18) shown only then.
  bool strum=human&&abs(state-5.25)<.01;
  if(wpn==18){ if(!strum) hide=true; }
  else if(wpn>=16&&!((wpn==16&&(carry==1||carry==2))||(wpn==17&&carry==3))) hide=true;
  vec3 p=aPos, n=aNormal;
  if(firstBody&&(bone==7||bone==8)&&p.y<.201&&p.z>0.) p.z+=.16;
  // Heavy armour fills the chest out: wider, and deeper front to back.
  if((flags&16)!=0&&bone==0&&wpn==0&&vSlot!=14&&p.y>1.2&&p.y<2.12){ p.x*=1.09; p.z*=1.22; }
  // The guitar into the lap: the neck tilted up, and turned a little forward so the left hand can reach round it.
  if(wpn==18){ mat3 G=rotY(-.2)*rotZ(.28); vec3 o=vec3(-.3,1.54,.3); p=G*(p-o)+o; n=G*n; }
  // Right-handed: posed as a mirror image and mirrored back at the end, so the arm that carries is the right one (see below).
  bool rightHand=human&&!dog;
  if(rightHand){ p.x=(wpn>0&&wpn<15)?1.1-p.x:-p.x; n.x=-n.x; }
  // Mirrored, each arm and leg is now on the other side, so it takes the other side's bone and turns about that shoulder or hip.
  // (What is carried stays on the carrying arm.)
  if(rightHand&&(wpn==0||wpn==15)){ if(bone==2) bone=3; else if(bone==3) bone=2; else if(bone==4) bone=5; else if(bone==5) bone=4; else if(bone==7) bone=8; else if(bone==8) bone=7; }
  if(!dog){
  float seed=float(vVariant)*.37;
  // Their own clock for the little things (breathing, looking round, shifting about), so people dressed alike do not move as one.
  float pseed=seed+float(look&4095)*.0173;
  // Stood still with a weapon: every so often brought up a little and looked over, then let down again.
  float chk=human&&weapon>0&&state<.5?smoothstep(.76,.94,sin(uTime*.17+pseed*3.1)):0.;
  // Negative stride phases on stationary civilians come from civilianPhase.
  int gesture=human&&phase<=-1.?int(-phase):0;
  float beat=gesture>0?fract(-phase):0.;
  float blend=smoothstep(0.,.22,beat)*(1.-smoothstep(.72,1.,beat));
  if(gesture>0) phase=0.;
  float swing=sin(phase);
  // States: 0 idle, .7 walk, 1 chase, 2 attack, 3 aim, 4 talk, 5 sit, 5.5 riding a motorbike, 6 work, 6.5 work kneeling, 7 asleep,
  // 8 falling, 10+ dead.
  float dead=state>=10.?min((state-10.)*1.9,1.):0.;
  vDead=dead;
  // On a motorbike: sat astride it, leaning forward over the tank with both hands out on the grips.
  bool riding=abs(state-5.5)<.01;
  bool sitting=state==5.||riding||strum;
  // Playing: their own tempo, a strum on every eighth (down on the beat, up on the and), and a rest between songs.
  float eighth=uTime*(84.+30.*fract(pseed*.731))/30.+pseed*5.;
  float cw=cos(3.14159*eighth), play=strum?smoothstep(-.75,-.5,sin(uTime*.14+pseed*2.)):0.;
  float sm=mix(.35,.5+.5*sign(cw)*pow(abs(cw),.55),play);
  // Sat about: now and then leaning forward with the elbows on the knees, now and then sat back on their hands, each in their own time.
  float sitS=sin(uTime*.11+pseed*2.7)+.4*sin(uTime*.29+pseed*1.3);
  float sitF=human&&state==5.&&!firstBody?smoothstep(.35,.8,sitS):0., sitB=human&&state==5.&&!firstBody?smoothstep(.6,1.05,-sitS):0.;
  bool kneel=human&&abs(state-6.5)<.01;
  bool asleep=state==7.;
  // They lie one way for a few minutes, then turn over, and take a couple of seconds about it.
  float slT=uTime/170.+fract(pseed*3.77)*9., slK=floor(slT)+floor(pseed*61.), slB=asleep?smoothstep(0.,.016,fract(slT)):1.;
  ivec2 slA=sleepKind(slK-1.), slN=sleepKind(slK);
  float slRoll=mix(SL_ROLL[slA.x]*float(slA.y),SL_ROLL[slN.x]*float(slN.y),slB), slBreath=sin(uTime*1.05+pseed*3.);
  // Drill: 7.5 press-ups, 7.6 jumping jacks, all of a rank in time together (no seed in it).
  bool press=human&&abs(state-7.5)<.01, jacks=human&&abs(state-7.6)<.01;
  float rep=.5+.5*sin(uTime*3.4), jk=.5+.5*sin(uTime*4.6);
  bool falling=state==8.&&!human;
  bool walking=abs(state-.7)<.01;
  // A swing with something in the hand: 9 to 10 is how far through it they are.
  bool chop=human&&state>=9.&&state<10.;
  float cf=chop?state-9.:0.;
  float wind=chop?smoothstep(0.,.3,cf)*(1.-smoothstep(.3,.5,cf)):0.;
  float hit=chop?smoothstep(.28,.5,cf)*(1.-smoothstep(.62,1.,cf)):0.;
  // Shin and forearm parts are their own bones, but they follow the leg or arm they hang from.
  float sideX=p.x<0.?-1.:1.;
  int limb=bone==7?4:(bone==8?5:(bone==9?(sideX<0.?2:3):bone));
  bool upper=limb==2||limb==3;
  bool twoHand=weapon>=2&&weapon<=7;
  // Swung in both hands: a bat, an axe, a sledgehammer.
  bool twoMelee=human&&(weapon==8||weapon==11||weapon==14);
  // Long guns held properly in both hands: across the chest with the muzzle up and left while carried, brought in to the middle of
  // the body and level when aimed, the left hand on the gun both times. Worked out against these arms and these guns.
  // With a lit torch on the gun they carry it up and ready, so the light comes from where they are looking, not from out in front of a lowered gun.
  // Up and ready: a lit torch on the gun, or a gun fired in the last few seconds (bit 21). Walking or standing, the gun stays on aim.
  bool ready=((extra>>21)&1)==1;
  bool aiming=state==3.||((vTorch>0||ready)&&state<2.5&&!sitting&&!asleep&&!falling);
  bool held=human&&twoHand&&!sitting&&!asleep&&!press&&!jacks&&state!=4.&&state!=6.&&state<9.;
  // Stood about: once in a while a long look back over one shoulder, the body turning a little with it.
  float over=human&&state<.5&&!aiming&&!sitting&&!asleep&&!firstBody?smoothstep(.93,.99,sin(uTime*.083+pseed*7.))*(fract(pseed*13.1)<.5?-1.:1.):0.;
  vec3 lh=weapon==3?vec3(-.06,.38,.96):(weapon==4?vec3(-.08,.42,.87):(weapon==6?vec3(-.12,.46,.75):vec3(-.32,.52,.3)));
  if(aiming) lh=vec3(-.95,.56,.28);
  mat3 B=mat3(1.);
  float joint=0.,fz=0.;
  if(state<10.){
    if(limb>=4&&limb<=5){
      float s=limb==4?swing:-swing;
      // A child on a grown-up's seat: thighs along it, shins sticking out over the front edge rather than down through it.
      if(press){ joint=0.; }
      else if(jacks){ B=rotZ((limb==4?1.:-1.)*.32*jk); joint=.05; }
      else if(riding){ B=rotX(-.45)*rotZ(limb==4?.2:-.2); joint=.7; }
      else if(sitting){ B=rotX(-1.32)*rotZ((limb==4?.1:-.1)*(firstBody?-1.35:1.)); joint=child?.3:1.15; if(strum&&limb==5) joint-=.1*play*pow(.5+.5*cw,4.); }
      // Legs trailing and kicking at nothing, each at its own speed.
      else if(falling){ B=rotX(.3+sin(uTime*(limb==4?6.3:7.9)+seed)*.42)*rotZ(limb==4?.2:-.2); joint=.5+sin(uTime*6.+seed+float(limb))*.28; }
      else if(asleep){ vec3 a=mix(sleepLimb(limb,slA),sleepLimb(limb,slN),slB); B=rotX(a.x)*rotZ(a.y); joint=a.z; }
      // Down on one knee: the other foot planted in front, its thigh out level, the kneeling shin flat along the ground behind.
      else if(kneel){ if(limb==4){ B=rotX(-1.45); joint=1.5; } else { B=rotX(.12); joint=1.6; } }
      else if(chop&&!walking){ float st2=twoMelee?1.:.6; if(limb==4){ B=rotX((-.34*hit+.08*wind)*st2)*rotZ(.07); joint=(.3*hit+.04)*st2; } else { B=rotX((.24*hit-.04*wind)*st2)*rotZ(-.07); joint=(.1+.1*hit)*st2; } }
      else {
        float amp=human?(walking?.62:0.):(state>=.5?.78:.42);
        B=rotX(s*amp);
        // A knee bends while the leg swings through, and is straight when it takes the weight.
        float lift=max(0.,-cos(phase+(limb==4?0.:3.1416)));
        joint=human?(walking?lift*.8+.04:.03):(state>=.5?lift*.7+.08:lift*.22+.06);
      }
      if(firstBody&&!sitting){
        // Shorten the stride under the camera and fold the knees as the eye drops.
        float bend=acos(1.-.44*crouchK);
        B=rotX(-bend+(walking?s*(.43-.23*crouchK):0.))*rotZ((limb==4?-1.:1.)*(.045+.15*crouchK));
        joint=2.*bend+(walking?max(0.,-cos(phase+(limb==4?0.:3.1416)))*.42:0.);
      }
    } else if(upper){
      float sway=human?(walking?(limb==2?-swing:swing)*(weapon>0?.16:.42):sin(uTime*1.1+pseed+float(limb))*.05+sin(uTime*.37+pseed*2.)*.04):(limb==2?-swing:swing)*.22;
      if(held) sway*=.15;
      if(press||jacks) sway=0.;
      // A pistol up on aim is held out in both hands, steady: walking or not, neither arm swings with the stride.
      bool aimArms=human&&(state==3.||(aiming&&weapon>0&&weapon<8));
      // A pistol is aimed one-handed: the gun arm up and steady, the free arm down by the side, swinging only a little as they walk.
      bool freeArm=aimArms&&weapon==1&&limb==2;
      if(aimArms) sway=freeArm?(walking?-swing*.07:sin(uTime*1.1+seed)*.018):sin(uTime*1.3+seed)*.012;
      float raise;
      if(human){
        if(press) raise=-mix(1.12,1.32,rep);
        else if(jacks) raise=0.;
        else if(riding) raise=-1.48+sin(uTime*2.1+seed+float(limb))*.02;
        else if(sitting) raise=-.55-.5*sitF+.62*sitB;
        else if((state==3.||(aiming&&weapon>0&&weapon<8))&&!freeArm) raise=-1.5;
        else if(state==4.&&limb==2) raise=-.7+sin(uTime*2.6+seed)*.36;
        else if((state==6.||kneel)&&limb==3) raise=(kneel?-.75:-1.05)+sin(uTime*6.+seed)*.5;
        else if(limb==3) raise=weapon>0?(twoHand?-.62:-.3):-.1;
        else raise=twoHand?-.48:-.1;
      } else {
        raise=state>=2.?-1.6-sin(uTime*11.+seed)*.55:(state>=1.?-1.38:-.15+sin(seed)*.2);
      }
      // Arms thrown up and out, clawing at the air.
      if(falling) raise=-2.35+sin(uTime*8.3+seed+float(limb)*1.7)*.3;
      float inward=riding?(limb==2?-.34:.34):falling?(limb==2?.42:-.42):(human&&limb==2&&!freeArm&&(state==3.||(aiming&&weapon>0&&weapon<8)||(twoHand&&state!=4.)))?.42:(limb==2?.08:-.08);
      if(press) inward=limb==2?.14:-.14;
      if(jacks) inward=(limb==2?-1.:1.)*(.1+2.6*jk);
      if(held){
        if(limb==3){ raise=aiming?.3:0.; inward=aiming?-1.3:-.08; }
        else { raise=lh.x; inward=lh.y; }
      }
      // The swing: up and back over the shoulder, then down hard and across, and back to guard. The other arm comes up to fend.
      if(chop){
        float r3=-.35-2.3*wind+1.55*hit*(1.-wind)-.4*hit;
        if(limb==3){ raise=r3; inward=-.08-(twoMelee?.5:.35)*hit-(twoMelee?.25:0.)*wind; }
        else if(twoMelee){ raise=r3+.12; inward=.5+.2*hit+.1*wind; }
        else { raise=-.75-.3*hit; inward=.3+.15*hit; }
      }
      // Elbows: hands come up to whatever they are doing. The gun hand stays locked to the gun.
      if(human){
        if(press) joint=.85*rep;
        else if(jacks) joint=.1;
        else if(held) joint=limb==3?(aiming?1.1:.4):lh.z;
        else if(chop) joint=limb==3?.9*wind+.15:(twoMelee?.9*wind+.3:1.1);
        else if(limb==3&&weapon>0) joint=0.;
        else if(aimArms&&!freeArm) joint=.12;
        else if(riding) joint=.9;
        else if(sitting) joint=mix(.75,1.5,sitF)*(1.-.85*sitB);
        else if(state==4.) joint=limb==2?.95+sin(uTime*3.3+seed)*.3:.22;
        else if(state==6.||kneel) joint=limb==3?.7+sin(uTime*6.+seed)*.55:.5+sin(uTime*2.+seed)*.2;
        else if(walking) joint=.34;
        else if(twoHand&&limb==2) joint=.32;
        else joint=.16+sin(uTime*.7+seed)*.03;
      } else joint=falling?.34:(state>=2.?.5+sin(uTime*12.+seed)*.4:.18);
      // Shoulder pitch, spread and elbow bend, eased back into the underlying pose.
      // Never quite still: a gun's grip shifted now and then, the gun or the hands brought up a moment and let down; empty hands
      // go to the face, a pocket, the back of the neck, once in a while.
      if(human&&state<.5&&!sitting&&!asleep&&!press&&!jacks&&!chop&&!aiming){
        float fid=sin(uTime*.8+pseed)*.035+sin(uTime*1.9+pseed*1.7)*.015;
        if(held) raise+=fid-.3*chk;
        else if(weapon>0&&limb==3) { raise+=fid-.35*chk; joint+=.3*chk; }
        else if(weapon==0&&gesture==0){
          float adj=smoothstep(.87,.975,sin(uTime*.21+pseed*2.3+(limb==2?0.:2.6)));
          raise-=.85*adj; joint+=1.3*adj; inward+=(limb==2?.25:-.25)*adj;
        }
      }
      if(gesture>0){
        vec3 base=vec3(raise,inward,joint), pose=base;
        float side=limb==2?1.:-1.;
        if(gesture==2&&limb==2) pose=vec3(-.48+.18*sin(beat*15.),.32,1.18);
        if(gesture==3&&limb==3) pose=vec3(-1.18,-.13,.28+.16*sin(beat*9.));
        if(gesture==4) pose=vec3(-.89+.08*sin(beat*12.+side),side*.16,.55);
        if(gesture==6&&limb==2) pose=vec3(-1.37,.45,1.26);
        if(gesture==7) pose=vec3(-.29,-side*.32,.98);
        // A stretch: both arms up over the head, and held there a moment.
        if(gesture==8) pose=vec3(-2.75+.12*sin(beat*7.),-side*.26,.3);
        pose=mix(base,pose,blend);
        raise=pose.x; inward=pose.y; joint=pose.z;
      }
      // Carrying: both arms out in front, round the block or hugging the sack, steady as they walk.
      if(carry>0){ raise=carry==3?-.9:-1.; inward=carry==3?(limb==2?.2:-.2):(limb==2?-.02:.02); joint=carry==3?.6:.42; sway=0.; }
      // The guitar: the left hand round the neck, moving between two places along it as the chords change; the right forearm over the
      // body, the hand going up and down across the strings. (Worked out against the guitar's place in the lap.)
      if(strum){
        sway=0.;
        if(limb==2){ float ch=smoothstep(.25,.75,.5+.5*sin(uTime*1.3+pseed*3.)*sign(sin(uTime*.4+pseed))); raise=mix(-.229,-.253,ch); inward=mix(-.11,-.118,ch); joint=1.753; fz=mix(.394,.076,ch); }
        else { raise=-.2+.03*sm; inward=-.25; joint=mix(.85,1.47,sm); fz=mix(-.06,-.05,sm); }
      }
      if(asleep){ vec3 a=mix(sleepLimb(limb,slA),sleepLimb(limb,slN),slB); raise=a.x; inward=a.y; joint=a.z; sway=0.; }
      B=rotX(raise+sway)*rotZ(inward);
    } else if(limb==1||limb==6){
      // People look around them. The infected just loll.
      float tilt=human?sin(uTime*.4+pseed)*.075:sin(seed*3.1)*.3+sin(uTime*.9+seed)*.08;
      float look=(human&&state!=3.&&!asleep)?sin(uTime*.31+pseed*2.)*.5*smoothstep(-.3,.6,sin(uTime*.13+pseed))+sin(uTime*.07+pseed*5.)*.3+over*1.1:0.;
      float dip=gesture==1?.22*sin(beat*10.):gesture==5?.38:gesture==6?.23:gesture==3?.14:gesture==8?-.3:0.;
      float nod=human&&state<.5&&!asleep?.18*chk+.06*smoothstep(.9,1.,sin(uTime*.29+pseed*4.)):0.;
      if(gesture==7) tilt+=.16*blend;
      // Leant forward on the knees, the head comes up to look ahead rather than at the ground.
      if(sitting&&!strum) nod-=.24*sitF;
      // Playing: mostly looking down at the neck, now and then up; the head going with the beat.
      if(strum){ float down=play*smoothstep(-.3,.3,sin(uTime*.23+pseed*4.)); look=mix(look*.6,-.36,down); nod+=.16*down+.05*play*pow(.5+.5*cw,2.); }
      // Sunk into the pillow on the side they lie on, the chin tucked in; on the back, turned a little away.
      if(asleep){ float s=sin(slRoll); look=(1.-abs(s))*.5*float(slN.y); tilt=-.13*s; nod=.14*abs(s); }
      B=rotY(look*(1.-blend))*rotZ(tilt)*rotX(human?(sitting?.12:0.)+dip*blend+nod:.18+sin(seed*5.)*.15);
    }
  } else {
    // Limp limbs once down.
    // Arms down by the sides, a little way out and each a little different: never folded in across the chest, never spread wide,
    // never held up off the ground. A body on its back lets them fall back a touch; face down, forward a touch. Elbows only slack.
    if(upper){
      float back=mod(seed,2.)>1.?1.:-1.;
      float h1=fract(sin(seed*12.9898+float(limb)*78.233)*43758.5453), h2=fract(sin(seed*4.1414+float(limb)*19.19)*24634.6345);
      float spread=.04+h1*.2;
      B=rotX(back*(.04+h2*.12))*rotZ(limb==2?-spread:spread);
      joint=.03+h2*.12;
    }
    if(limb==4||limb==5){ B=rotZ(limb==4?.22:-.22); joint=.1+abs(sin(seed*5.+float(limb)))*.5; }
  }
  if(bone==7||bone==8){ vec3 k=vec3(bone==7?-.2:.2,.6,0.); p=rotX(joint)*(p-k)+k; n=rotX(joint)*n; }
  else if(bone==9){ vec3 k=vec3(sideX*.55,1.6,.05); mat3 E=rotX(-joint)*rotZ(fz); p=E*(p-k)+k; n=E*n; }
  // A long gun in both hands turns at the grip to lie the way the hands hold it, and goes with the bend of the arm holding it.
  if(wpn>0&&wpn<15&&held){
    mat3 C=aiming?rotX(1.1)*rotZ(1.3)*rotX(-1.8):rotX(-1.7)*rotZ(-1.2);
    vec3 grip=vec3(.55,1.1,.05);
    p=C*(p-grip)+grip; n=C*n;
    vec3 k=vec3(.55,1.6,.05);
    mat3 J=rotX(-(aiming?1.1:.4));
    p=J*(p-k)+k; n=J*n;
  } else if(wpn>0&&wpn<15&&chop){
    // Mid-swing the blade or bat runs on out along the arm, and follows the bend of the elbow.
    mat3 C=rotX(-.35+.3*hit);
    vec3 grip=vec3(.55,1.1,.05);
    p=C*(p-grip)+grip; n=C*n;
    vec3 k=vec3(.55,1.6,.05);
    mat3 J=rotX(-(.9*wind+.15));
    p=J*(p-k)+k; n=J*n;
  } else if(wpn>0&&wpn<15&&state<10.&&state!=3.&&!(aiming&&weapon>0&&weapon<8)){
    float carry=weapon==1?-.4:(weapon<=7?-.86:(weapon==12?-1.:-1.1));
    float across=weapon<=7?-.26:-.1;
    mat3 C=rotX(carry)*rotZ(across);
    vec3 grip=vec3(.55,1.1,.05);
    p=C*(p-grip)+grip;
    n=C*n;
  }
  vec3 piv=PIVOTS[min(limb,6)];
  p=B*(p-piv)+piv;
  n=B*n;
  // The arm underneath is out in front of the chest, not trapped below it.
  if(asleep&&upper) p.x-=.3*max(0.,(limb==3?1.:-1.)*sin(slRoll))*(limb==3?1.:-1.);
  // A torch on the gun: both arms and the gun tip up or down together about the shoulders, the same angle as the beam (game/npcs.js
  // heldPoint works the torch out with this same arithmetic).
  if(upper&&aiming&&weapon>0&&weapon<8&&state<10.){
    float tp=-(float((extra>>15)&63)/63.*1.2-.8);
    mat3 T=rotX(tp); vec3 sh=vec3(0.,2.02,0.);
    p=T*(p-sh)+sh; n=T*n;
  }
  // Standing people breathe, and shift their weight from time to time.
  if(human&&state<10.&&!asleep&&!press){
    p.y+=sin(uTime*1.5+pseed)*.013*clamp(p.y-.9,0.,2.);
    // Sat: leaning forward or back with the arms (above), and rocking a little from side to side.
    if(sitting&&!riding&&!strum&&limb!=4&&limb!=5){ mat3 W=rotX(.3*sitF-.12*sitB)*rotZ(sin(uTime*.23+pseed*1.7)*.025); vec3 h=vec3(0,1.2,0); p=W*(p-h)+h; n=W*n; }
    if(strum&&limb!=4&&limb!=5){ mat3 W=rotZ(sin(3.14159*eighth*.25)*.03*play)*rotX(.07); vec3 h=vec3(0,1.2,0); p=W*(p-h)+h; n=W*n; }
    // Weight from one foot to the other, more of it when they are only stood about, and the turn of a look over the shoulder.
    if(!sitting&&!walking&&limb!=4&&limb!=5){ float at=state<.5&&!aiming&&!firstBody?1.:0.; mat3 W=rotY(over*.3)*rotZ((sin(uTime*.27+pseed*1.3)*.022+sin(uTime*.11+pseed*3.)*.012)*(1.+.85*at))*rotX(at*sin(uTime*.19+pseed*2.2)*.018); p=W*(p-vec3(0,1.2,0))+vec3(0,1.2,0); n=W*n; }
    // Riding: the whole upper body over the tank, the arms going with it out to the bars.
    if(riding&&limb!=4&&limb!=5){
      if(limb==1||limb==6){ mat3 Hd=rotX(-.62); vec3 nk=vec3(0,2.08,.05); p=Hd*(p-nk)+nk; n=Hd*n; }
      mat3 W=rotX(.8); vec3 h=vec3(0,1.2,0); p=W*(p-h)+h; n=W*n;
    }
    // Upper body only: tilting the legs as well would lift a foot off the ground.
    if(walking&&limb!=4&&limb!=5){ mat3 W=rotZ(sin(phase)*.02)*rotX(.04); vec3 h=vec3(0,1.2,0); p=W*(p-h)+h; n=W*n; }
    // Into the swing with the whole body: turned away and leaning back on the wind-up, then over and round on the blow.
    if(chop&&!firstBody&&limb!=4&&limb!=5){ float k2=twoMelee?1.2:1.; mat3 W=rotY((-.45*wind+.55*hit)*k2)*rotX((-.14*wind+.36*hit)*k2); vec3 h=vec3(0,1.2,0); p=W*(p-h)+h; n=W*n; }
  }
  // Forward lean and shamble bob for the infected; survivors stand up straight.
  // Coming down, a body pitches forward or back a little, whichever way it left the ledge.
  float lean=falling?(mod(seed,2.)>1.?.42:-.3):(state<10.&&!human)?(.1+sin(seed*2.3)*.09)+(state>=1.?.1:0.):0.;
  mat3 L=rotX(lean)*rotZ((state<10.&&!human)?sin(phase*.5+seed)*.05:0.);
  p=L*p; n=L*n;
  p.y+=state<10.&&!riding?abs(sin(phase))*.05:0.;
  // A seated hip rests on top of a one-voxel bench.
  if(sitting) p.y-=.08;
  if(firstBody){
    // Set the chest behind the eye line, keeping camera and collision positions unchanged.
    float chest=clamp((p.y-1.2)/.9,0.,1.);
    p.z-=.06+.26*smoothstep(.1,1.2,aPos.y)+.21*chest;
    if(bone==0) n=normalize(vec3(n.x,n.y+n.z*.24,n.z));
    if(!sitting) p.y+=drop-.528*crouchK-.42*chest*crouchK;
  }
  // Kneeling, the hips come down by the length of a shin.
  if(kneel) p.y-=.52;
  // Face down from the toes, the whole body pumping between straight arms and chest to the floor; a little hop on the jacks.
  if(press){ mat3 F=rotX(mix(1.12,1.32,rep)); p=F*p; n=F*n; p.y+=.14; }
  if(jacks) p.y+=.2*jk*jk;
  if(asleep){
    if(limb==0) p.z*=1.+.045*slBreath;
    mat3 F=rotX(-1.53)*rotY(slRoll);
    p=F*p; n=F*n;
    // Down onto the mattress, whichever way up they are.
    p.y+=-.04+.4*abs(sin(slRoll))+.25*abs(cos(slRoll))+.006*slBreath;
  }
  if(child){
    p*=.66;
    // Up on the seat where a grown-up's hips would be, sat in the middle of it, so a table in front is not in the way.
    if(sitting) p.y+=.36;
  }
  if(dead>0.){
    // Topple around the ankles and settle on the ground.
    mat3 F=rotX(-dead*1.5*(mod(seed,2.)>1.?1.:-1.));
    p=F*p; n=F*n;
    p.y+=(child?.15:.22)*dead;
    p.y-=max(state-122.,0.)*.08;
  }
  } else {
    // A dog (bit 22): body, head, four legs and a tail, each on its own hinge. 0 standing about, .7 trotting along, 1 running,
    // 5 sat on its haunches, 7 lying down. The legs go in diagonal pairs, the tail never quite stops.
    vDead=0.;
    float sw=sin(phase), dseed=float(variant)*.37;
    bool moving=state>.5&&state<2.;
    float amp=state>=1.?.8:moving?.55:0.;
    vec3 piv=vec3(0.); mat3 B=mat3(1.);
    if(bone>=2&&bone<=5){
      bool front=bone<=3, left=bone==2||bone==4;
      piv=vec3(left?-.1:.1,.4,front?.3:-.3);
      float a=((bone==2||bone==5)?sw:-sw)*amp;
      if(state==5.&&!front) a=-1.35;
      if(state==7.) a=front?-1.4:1.3;
      B=rotX(a);
    } else if(bone==1){
      piv=vec3(0.,.72,.45);
      float still=(state<.5||state==5.)?1.:.3;
      B=rotY(sin(uTime*.45+dseed)*.3*still)*rotX((moving?sin(phase*2.)*.07:0.)+(state==7.?.2:0.));
    } else if(bone==6){
      piv=vec3(0.,.78,-.5);
      float wag=sin(uTime*(state>=1.?15.:state==5.?12.:8.)+dseed)*(state==7.?.2:.6);
      B=rotY(wag)*rotX(state==7.?-.5:0.);
    }
    p=B*(p-piv)+piv; n=B*n;
    if(state==5.){ mat3 T=rotX(-.5); vec3 h=vec3(0.,.4,-.3); p=T*(p-h)+h; n=T*n; p.y-=.1; }
    if(state==7.) p.y-=.3;
    if(moving) p.y+=abs(sw)*.035;
  }
  if(rightHand){ p.x=-p.x; n.x=-n.x; }
  if(human&&!dog&&abs(state-5.5)<.01){ mat3 Lr=rotZ(phase); vec3 gr=vec3(0.,-.85,0.); p=Lr*(p-gr)+gr; n=Lr*n; }
  float cy=cos(iPos.w), sy=sin(iPos.w);
  vec3 wp=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy)+iPos.xyz;
  vNormal=vec3(n.x*cy+n.z*sy,n.y,-n.x*sy+n.z*cy);
  vWorld=wp;
  // A touch inside the surface: right on it, floor() lands either side of a whole cell at random, and the pattern shimmers.
  vLocal=aPos-aNormal*.05; vLocalN=aNormal;
  // Into the shadow map, posed exactly as drawn: walking, crouched, aiming, whatever they are doing, so the shadow does it too.
  gl_Position=(uDepthOnly==1?uShadowOverride:uViewProj)*vec4(wp,1.);
  if(hide) gl_Position=vec4(2.,2.,2.,1.);
}`;

export const ACTOR_FS = COMMON + FRAME_UNIFORMS + LIGHTING + DROP + /* glsl */`
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalN;
flat in int vVariant;
flat in int vSlot;
in float vDead;
flat in int vFaction;
flat in int vTorch;
flat in float vWet;
in vec3 vAhead;
flat in int vLook;
uniform sampler2D uVariants;
uniform float uNightGlow;
uniform vec3 uFactions[10];
uniform sampler2D uRainMap;
uniform vec3 uRainMapO;
layout(location=0) out vec4 outCol;
// Out under the sky, or under a roof? The rain map knows, near the camera; further off, out in it.
float underSky(vec3 p,float fallback){
  if(uRainMapO.z<=0.) return fallback;
  vec2 m=(p.xz-uRainMapO.xy)/uRainMapO.z;
  if(any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return fallback;
  return p.y>=textureLod(uRainMap,m,0.).r*255.+1.?1.:0.;
}
// Sixteen skins, eight heads of hair, and what people knot at the collar (engine/actors.js personLook), all within the range of the
// original rows.
const vec3 SKINS[16]=vec3[16](vec3(.894,.745,.627),vec3(.855,.69,.557),vec3(.808,.627,.486),vec3(.769,.588,.431),vec3(.722,.541,.392),
  vec3(.667,.486,.345),vec3(.604,.424,.298),vec3(.541,.376,.259),vec3(.471,.322,.22),vec3(.408,.275,.188),vec3(.345,.235,.165),
  vec3(.282,.196,.141),vec3(.745,.596,.424),vec3(.839,.651,.533),vec3(.627,.463,.329),vec3(.439,.306,.212));
const vec3 HAIRS[8]=vec3[8](vec3(.102,.086,.078),vec3(.196,.133,.094),vec3(.329,.22,.133),vec3(.408,.196,.118),vec3(.478,.376,.235),
  vec3(.588,.478,.314),vec3(.463,.455,.439),vec3(.627,.62,.596));
const vec3 NECKS[8]=vec3[8](vec3(.47,.157,.133),vec3(.173,.204,.29),vec3(.275,.29,.196),vec3(.392,.322,.227),vec3(.141,.133,.141),
  vec3(.518,.431,.251),vec3(.345,.204,.282),vec3(.573,.557,.518));
void main(){
  float dropPx=widest(fwidth(vLocal))*24.;   // how much of a drop's cell one pixel covers
  int lk=max(vLook,0);
  vec3 col=vSlot==15?pow(uFactions[clamp(vFaction,0,9)],vec3(2.2)):vSlot==16?pow(vec3(.56,.13,.1),vec3(2.2)):vSlot==19?vec3(0.):vSlot==20?pow(vec3(.71,.52,.3),vec3(2.2)):vSlot==21?pow(vec3(.3,.17,.09),vec3(2.2)):vSlot==22?pow(vec3(.07,.055,.045),vec3(2.2)):pow(texelFetch(uVariants,ivec2(vSlot,vVariant),0).rgb,vec3(2.2));
  // What they are carrying: a crate of timber in boards, a block of masonry, or a sandbag, on the same fine grid as the world's blocks.
  if(vSlot==19){
    int cy=(lk>>22)&3;
    // Plain, as the world's blocks are, with the same four-to-a-side grid of slightly lighter and darker squares on it, counted from its
    // own corner (actors.js, carried) so they are whole squares. vLocal is already a little inside the face, well clear of their edges.
    vec3 q=floor((vLocal-(cy==3?vec3(-.34,1.45,.34):vec3(-.5,1.06,.25)))*4.);
    float g1=hash12(q.xz*.731+vec2(q.y*19.17)), g2=hash12(q.zx*1.37+vec2(q.y*7.9+11.3));
    vec3 base=cy==1?vec3(.44,.31,.19):cy==2?vec3(.5,.49,.46):vec3(.55,.47,.33);
    col=pow(base,vec3(2.2))*(1.+(g1-.5)*.11+vec3(.014,0.,-.014)*(g2-.5)*2.);
  }
  // Their own skin and hair over the row's, on the same blocks: hair painted further down the sides of the head, or less of it; a
  // beard, a moustache or stubble on the jaw; a woman's mouth a little rosier; a scarf or a bandana in the collar. On the infected, the
  // same people, turned. A hood up (the hair the colour of the shirt) stays a hood.
  if((lk&1)!=0){
    vec3 cl=floor(vLocal*10.);
    int mx=int(cl.x),my=int(cl.y),mz=int(cl.z);
    vec3 N=vLocalN;
    bool front=N.z>.5, back=N.z<-.5, side=abs(N.x)>.5, under=N.y<-.5;
    // Skin everywhere it shows: hands and arms, and bare arms and legs (rows that dress those in the skin colour).
    vec3 rowSkin=texelFetch(uVariants,ivec2(0,vVariant),0).rgb;
    bool bare=vSlot==0||((vSlot==1||vSlot==2||vSlot==3)&&distance(texelFetch(uVariants,ivec2(vSlot,vVariant),0).rgb,rowSkin)<.02);
    if(bare&&((lk>>21)&1)==0&&!(vLocal.y>2.1&&abs(vLocal.x)<.32)){
      vec3 sk=SKINS[(lk>>7)&15];
      if(vVariant<192){ float pale=.6+.25*fract(float(lk)*.000137); sk=sk*vec3(pale,pale+.06,pale-.04)+vec3(.1,.13,.09); }
      col=pow(sk,vec3(2.2));
    }
    if(vLocal.y>2.1&&abs(vLocal.x)<.32&&(vSlot==0||vSlot==5||vSlot==9)){
      bool zombie=vVariant<192;
      vec3 rowHair=texelFetch(uVariants,ivec2(5,vVariant),0).rgb;
      bool hood=distance(rowHair,texelFetch(uVariants,ivec2(1,vVariant),0).rgb)<.03;
      vec3 skin=((lk>>21)&1)==1?texelFetch(uVariants,ivec2(0,vVariant),0).rgb:SKINS[(lk>>7)&15];
      if(zombie){ float pale=.6+.25*fract(float(lk)*.000137); skin=skin*vec3(pale,pale+.06,pale-.04)+vec3(.1,.13,.09); }
      int hs=(lk>>2)&7, fh=(lk>>5)&3;
      vec3 hair=HAIRS[(lk>>11)&7]*(zombie?.85:1.);
      bool isHair=vSlot==5;
      if(!hood&&vSlot!=9){
        // Where the hair comes down to, the same all the way round: the back meets the sides behind the ears.
        bool edge=front&&(mx==-3||mx==2), fem=(lk&2)!=0, behind=side&&mz<=-1;
        if(hs==3) isHair=my>=26||back||(side&&(my>=22||behind))||(edge&&my>=23);                     // long: down the sides, beside the face
        else if(hs==4) isHair=my>=26||(back&&my>=22)||(side&&(my>=23||(behind&&my>=22)))||(edge&&my>=24);   // to the jaw
        else if(hs==2) isHair=(back&&my>=23&&my<=24)||(behind&&my==24);                              // bald: a fringe round the back
        else {
          isHair=(my>=26&&!front)||(front&&my>=26)||(back&&my>=23)||(side&&(my>=24||(behind&&my>=23)));
          if(fem&&edge&&my>=25) isHair=true;                                                         // short, still a woman's cut
          if(hs==5&&front&&my==26&&mx>=-2&&mx<=1) isHair=false;                                      // receding
        }
      }
      if(vSlot==9){ if((lk&2)!=0&&!zombie) col=mix(col,pow(vec3(.56,.3,.3),vec3(2.2)),.35); }
      else if(hood&&vSlot==5){}
      else {
        // The hair as it shows on the head (cropped, it is the skin showing through), and the same colour on the face: a beard round the
        // jaw and up the sides with the mouth clear, a moustache over the mouth, or that same colour faded into the skin, shaved.
        vec3 shown=hs==1?mix(skin*.9,hair,.78):hair;
        vec3 c=isHair?shown:skin;
        bool jaw=(front&&(my==21||(my==22&&(mx<-1||mx>0))))||(side&&my<=23&&mz>=-1)||(under&&mz>=-1);
        bool lip=front&&my==23&&mx>=-1&&mx<=0;
        if(!isHair&&fh==2&&(jaw||lip)) c=hair;
        else if(!isHair&&fh==1&&(jaw||lip)) c=mix(skin,hair,.3);
        col=pow(c,vec3(2.2));
      }
    }
    // Glasses, on the face's own grid: the frame in the cells either side of each eye and across the bridge, steel or tortoiseshell.
    if(((lk>>14)&1)==1&&(vSlot==0||vSlot==5)&&vLocal.y>2.1&&abs(vLocal.x)<.32&&my==24&&((front&&(mx==-3||mx==-1||mx==0||mx==2))||(side&&mz>=0)))
      col=pow(((lk>>17)&1)==1?vec3(.36,.24,.15):vec3(.34,.33,.31),vec3(2.2));
    // The collar: a scarf round it and its end hanging down the front, or a bandana knotted at the throat.
    int nk=(lk>>15)&3;
    if(nk>0&&(vSlot==1||vSlot==2||vSlot==7)&&abs(vLocal.x)<.4&&vLocal.y>1.2&&vLocal.y<2.12){
      vec3 nc=pow(NECKS[(lk>>17)&7],vec3(2.2));
      if(nk==1&&(my==20||(front&&mx==1&&my>=17))) col=nc;
      if(nk==2&&((my==20&&!back)||(front&&my==19&&mx>=-1&&mx<=0))) col=nc;
    }
  }
  // Chunky voxel grime and blood splatter, different per body.
  // Raiders show their faces, but they have the look of people who live out there: goggles shoved up on the forehead, a stripe of
  // red across the eyes, a red rag knotted at the throat, or nothing at all, on scavenged leather and road-dirty colours.
  if(vVariant>=232&&vVariant<240&&vLocal.y>1.98&&(vSlot==0||vSlot==5||vSlot==6||vSlot==8||vSlot==9)){
    int mx=int(floor(vLocal.x*10.)),my=int(floor(vLocal.y*10.)),style=vVariant%4;
    bool front=vLocal.z>.24;
    if(style==0&&my==26){                  // Goggles up on the forehead, on a strap round the head.
      col=vec3(.03,.028,.025);
      if(front&&(mx==-3||mx==-2||mx==0||mx==1)) col=vec3(.5,.36,.1);
    } else if(style==1&&front&&my==24&&mx>=-4&&mx<=2&&!(mx==-2||mx==-3||mx==1||mx==0)) col=vec3(.42,.03,.02);   // war paint
    else if(style==1&&front&&my==23&&mx>=-4&&mx<=2) col=mix(col,vec3(.42,.03,.02),.85);
    else if(style==2&&my==20) col=vec3(.46,.06,.04);   // a red rag at the throat
  }
  // A mechanic: oil smeared across a cheek and the forehead, black hands, and grease worked into the coveralls.
  if(vVariant>=304&&vVariant<312){
    vec3 oc=floor(vLocal*10.);
    float o=hash12(oc.xy*1.7+oc.z*3.1+float(vVariant)*5.3);
    bool face=vSlot==0&&vLocal.y>1.98&&vLocal.z>.2;
    int mx=int(oc.x),my=int(oc.y);
    if(face&&((my==22&&(mx==1||mx==2))||(my==24&&mx>=-3&&mx<=-1)||(my==25&&mx==-2)||(my==21&&mx==-3)))col=mix(col,vec3(.05,.04,.035),.75);
    else if(vSlot==0&&vLocal.y<1.45)col=mix(col,vec3(.06,.05,.045),.7);
    else if((vSlot==1||vSlot==2||vSlot==3||vSlot==7)&&o>.72)col=mix(col,vec3(.06,.055,.05),.65);
  }
  // (A hair over, so a face that lies right on the edge of a cell is all in one, not speckled between the two.)
  vec3 q=floor(vLocal*10.+.01);
  float h=hash12(q.xy+q.z*11.3+float(vVariant)*3.1);
  // (Not on what they carry: that is a block, with its own squares.)
  if(vSlot!=19) col*=.86+.24*h;
  if(vVariant<192){
    vec3 c=floor(vLocal*3.3)+float(vVariant)*.73;
    float blood=hash12(c.xy+c.z*5.7);
    if(blood>.74&&h>.28&&vSlot!=8&&vSlot!=6) col=mix(col,vec3(.14,.005,.005),.88);
    if(vLocal.y>2.05&&vLocal.y<2.4&&vLocal.z>.2&&h>.5&&vSlot==0) col=vec3(.1,.005,.005);
  }
  vec3 n=normalize(vNormal);
  float dist=length(vWorld-uCam);
  float ao=mix(.55,1.,clamp(vWorld.y-floor(vWorld.y)+vLocal.y*.45,0.,1.));
  // Soaked: cloth and skin go dark with water, with dark runs down the front where it is still coming off them.
  float wetK=vWet;
  if(wetK>0.){
    float run=step(.55,hash12(vec2(q.x+q.z*7.,float(vVariant))))*smoothstep(.4,1.4,vLocal.y)*.12;
    col*=1.-wetK*(.3+run);
  }
  vec3 c=shade(col,vWorld,n,1.,ao,dist);
  // Soft sky fill on clothing directly under the camera, in the player's own shadow.
  if(vLook<0) c+=col*(uSkyCol+uGroundCol)*(.65+.45*max(n.y,0.));
  if(wetK>0.){
    // And a sheen on it, the wetter they are and the harder it is coming down: whatever the sky and the lamps give, caught at the edges,
    // and a hard glint of the sun off the wet.
    vec3 v=normalize(uCam-vWorld);
    float rim=pow(1.-max(dot(n,v),0.),3.);
    vec3 env=uSkyCol*.55+uHorizon*.25+cityLight(vWorld)*.5+dynLights(vWorld,n)*.15;
    float shine=wetK*(.65+.35*uRainNow);
    c+=env*(.04+rim*.75)*shine;
    c+=uSunCol*pow(max(dot(reflect(-v,n),uSunDir),0.),40.)*sampleShadow(vWorld,n,dist)*shine*.35;
    // Drops sat on them while the rain is landing, the same as on a gun or a bike: each spot gets one now and then, holds it and loses it on
    // its own clock, and some run down before they go. They stay put on the body as it moves.
    // Only where the rain is landing on them: under a roof they stay wet a while, but nothing new arrives.
    if(uRainNow>.01&&underSky(vWorld+vec3(0.,.5,0.),1.)>.5){
      vec3 ln=normalize(vLocalN), bp=(vLocal-ln*.0137)*24., cell=floor(bp);   // (a little in from the face, which can lie right between two cells)
      // Down some columns of a side they all run, together, so that each stays whole as it goes.
      bool runs=abs(ln.y)<.5&&hash12(cell.zx+float(vVariant)+3.)<.3*uRainNow;
      float seed=hash12(cell.xz*1.7+(runs?0.:cell.y*3.1)+float(vVariant)*.37), ph=uTime*(.45+seed*.9)*.8+seed*9.;
      float life=fract(ph), gen=floor(ph);
      vec3 q=bp;
      if(runs) q.y+=life*life*2.;   // sampled higher as it goes: the drop itself slides down
      vec3 rc=floor(q), f=fract(q)-.5;
      // More of them the harder it rains, from the first drops on, and more again once they are soaked through.
      float on=step(1.-.08*uRainNow*(.45+.55*wetK),hash12(rc.xy+rc.z*7.1+gen*1.13+float(vVariant)))*smoothstep(0.,.12,life)*smoothstep(1.,.6,life);
      float bead=on*dropSquare(f,ln,.36,dropPx);
      vec3 L=shade(vec3(1.),vWorld,n,1.,ao,dist);
      c+=(L*.75+env*.25+vec3(.01))*mix(vec3(1.),.35+col*2.2,.45)*WATER*bead*(.5+.5*wetK)*mix(.13,.33,hash12(rc.zy*1.9+rc.x+gen));
    }
  }
  // What a torch throws back off the ground and off whatever it lands on: just enough to make out who is holding it.
  if(vTorch>0){
    float wrap=dot(n,vAhead)*.5+.5;
    vec3 bounce=vTorch==2?vec3(1.,.74,.48):vTorch==3?vec3(.84,.92,1.):vec3(.95,.95,.9);
    c+=col*bounce*(.035+.18*wrap*wrap)*uNightGlow;
  }
  outCol=vec4(applyFog(c,vWorld),1.);
}`;

export const ACTOR_SHADOW_VS = COMMON + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=2) in vec2 aBone;
layout(location=3) in vec4 iPos;
layout(location=4) in vec4 iAnim;
uniform mat4 uMat;
void main(){
  float cy=cos(iPos.w), sy=sin(iPos.w);
  int wpn=int(aBone.x+.5)/10;
  vec3 a=aPos;
  if(wpn>0&&wpn<15&&int(iAnim.z+.5)%512>=192) a.x-=1.1;   // in the right hand
  vec3 wp=vec3(a.x*cy+a.z*sy,a.y,-a.x*sy+a.z*cy)+iPos.xyz;
  gl_Position=uMat*vec4(wp,1.);
  // Optional gear never casts, and only the carried weapon does.
  int slot=int(aBone.y+.5);
  if((wpn>0&&wpn!=((int(iAnim.w+.5)>>1)&15))||slot==6||slot==14||slot==15) gl_Position=vec4(2.,2.,2.,1.);
}`;

// --- Debris cubes ------------------------------------------------------------------------
export const CUBE_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 iPos;  // xyz, size
layout(location=3) in vec4 iCol;  // rgb, spin angle
layout(location=4) in float iGlow;
// A piece of something that stood, coming down (zero for anything else): the block it was, and how far it has gone to rubble; then how
// open to the sky each of its faces was, the shading at the corners of each face (two halves), and what kind of block it was.
layout(location=5) in vec4 iHome;
layout(location=6) in vec4 iLook;
flat out vec4 vHome;
flat out vec4 vLook;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vCol;
out float vGlow;
out float vMetal;
out vec3 vLoc;          // where on its own little cube this is, for the drops of rain sat on it
out vec3 vLocN;
flat out float vBuilt;  // part of something built (a bike): it gets wet
flat out float vSeed;
flat out float vSpeed;
flat out float vCar;    // the car: its cubes are twice the size of a bike's, and have no tag on them
out vec3 vCarAt;        // where on it this is, as square to it as it is itself, for the rain on it to be all one from cube to cube
flat out vec3 vMPos;
flat out float vBlock;  // a piece of a block: weathered the way the blocks are
uniform mat4 uShadowOverride;
uniform int uDepthOnly;  // into the shadow map: a bike casts its shadow; the arms and legs you see from your own eyes do not
void main(){
  float a=iCol.a, c=cos(a), s=sin(a);
  vBlock=iGlow<-.1&&iGlow>-.5?(iGlow<-.32?2.:1.):0.;
  // A bike's voxel carries where on the bike it is in the last places of its size: a seed that goes where the bike goes.
  // The tag in the last places of a bike voxel's size: whether it is the bike being ridden, and where on the bike this voxel is.
  vCar=iGlow<-.5&&iGlow>-999.&&iPos.w>.2?1.:0.;
  float tg=vCar>.5?0.:max(0.,iPos.w-.125125), rd=tg>4.9e-4?1.:0., id=floor((tg-rd*5e-4)/3e-8+.5);
  vMPos=vec3(mod(id,16.)-8.,mod(floor(id/16.),20.),floor(id/320.)-20.);
  vLoc=aPos; vLocN=aNormal; vSpeed=rd; vSeed=fract(id*.618)*91.;
  vHome=iHome; vLook=iLook;
  // A glow below zero marks a part of something built (a vehicle): turned about the vertical, and leaned over sideways, not tumbling.
  // Its glow is -1 - that, with how metal it is (0 to 3) in fours on top, and its lean in sixteens on top of that (24 is upright,
  // each step a fortieth of a radian).
  bool built=iGlow<-.5;
  float bg=-1.-iGlow, bri=floor((bg+.01)/16.);
  bg-=bri*16.;
  float bm=floor((bg+.01)/4.), lean=built?(bri-24.)/16.:0., cl=cos(lean), sl=sin(lean);   // sixteenths of a radian: far enough to lie on its side
  mat3 R=built?mat3(c,0,-s, 0,1,0, s,0,c)*mat3(cl,-sl,0, sl,cl,0, 0,0,1):mat3(c,0,-s, 0,1,0, s,0,c)*mat3(1,0,0, 0,c,s, 0,-s,c);
  vec3 sc=vec3(iPos.w);
  // Below -1000, a length of limb: its own length and its tilt packed into the rest, turned to its heading by the angle, iPos.w thick.
  if(iGlow<-999.){
    float q=-1000.-iGlow, lc=floor(q/10.), pt=(q-lc*10.)/3.-1.6, cp=cos(pt), sp=sin(pt);
    R=mat3(c,0,-s, 0,1,0, s,0,c)*mat3(1,0,0, 0,cp,-sp, 0,sp,cp);
    sc.z=lc/100.;
    bg=0.; bm=0.;
  }
  vec3 p=R*(aPos*sc)+iPos.xyz;
  vCarAt=transpose(R)*p;
  vWorld=p; vNormal=R*aNormal; vCol=iCol.rgb; vGlow=built?bg-bm*4.:vBlock>.5?0.:iGlow; vMetal=built?bm:0.; vBuilt=built&&iGlow>-999.?1.:0.;
  gl_Position=(uDepthOnly==1?uShadowOverride:uViewProj)*vec4(p,1.);
  if(uDepthOnly==1&&iGlow<-999.) gl_Position=vec4(2.,2.,2.,1.);
}`;

export const CUBE_FS = COMMON + FRAME_UNIFORMS + LIGHTING + DROP + BLOCK_LOOK + /* glsl */`
flat in vec4 vHome;
flat in vec4 vLook;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vCol;
in float vGlow;
in float vMetal;
in vec3 vLoc;
in vec3 vLocN;
flat in float vBuilt;
flat in float vSeed;
flat in float vSpeed;
flat in float vCar;
in vec3 vCarAt;
flat in vec3 vMPos;
flat in float vBlock;
uniform float uRideSpeed;
uniform float uNightGlow;
uniform sampler2D uRainMap;
uniform vec3 uRainMapO;
layout(location=0) out vec4 outCol;
// Out under the sky, or under a roof? The rain map knows, near the camera; further off, out in it.
float underSky(vec3 p,float fallback){
  if(uRainMapO.z<=0.) return fallback;
  vec2 m=(p.xz-uRainMapO.xy)/uRainMapO.z;
  if(any(lessThan(m,vec2(0.)))||any(greaterThanEqual(m,vec2(1.)))) return fallback;
  return p.y>=textureLod(uRainMap,m,0.).r*255.+1.?1.:0.;
}
const float AO_CURVE[4]=float[4](.42,.62,.82,1.);
uniform int uGlassPass;   // 1 drawing the panes of glass coming down, over everything else and blended with it
float gA=1.;              // and how much of what is behind a pane it hides, as the window did
// A piece of a building as it looked standing, before it starts to break up: the block's own face where it was (the tone, the grid, the
// weather on it), lit with the sky that face had and shaded into its corners the way the mesher shades them, and glowing if it was a lit
// window or a lamp. Its own face, in its own frame: as it turns over, the face turns with it.
// Which face of its cube this is, by its own normal: +x -x +y -y +z -z.
int faceOf(vec3 n){ return n.x>.5?0:n.x<-.5?1:n.y>.5?2:n.y<-.5?3:n.z>.5?4:5; }
vec3 standing(vec3 N,float dist,float fw,vec3 sw){
  int kind=int(vLook.w+.5)-2, flags=kind&255;
  vec3 n=round(vLocN);
  int f=faceOf(n);
  vec3 col=blockTone(pow(vCol,vec3(2.2)),vHome.xyz,sw,n,fw,vHome.y+.5+vLoc.y,flags);
  if((flags&1)!=0) return col*(1.5+uNightGlow*3.)*airLamp(vWorld);
  // How open to the sky the face was: eighths, nine to a face, packed in base nine. Unpacked in whole numbers: a pack of them is close
  // to as big as a float holds exactly, and a half added for rounding tipped the biggest over into the next power of two.
  int p9=f==0?1:f==1?9:f==2?81:f==3?729:f==4?6561:59049;
  float sky=float((int(vLook.x)/p9)%9)/8.;
  // Its corners, two bits each, a byte to a face: across the face as the mesher has it (u along z for a face looking along x, along x
  // otherwise; v along y, or along z for a top or a bottom).
  int pk=f<3?int(vLook.y):int(vLook.z), sh=(f-(f<3?0:3))*8;
  float a0=float((pk>>sh)&3), a1=float((pk>>(sh+2))&3), a2=float((pk>>(sh+4))&3), a3=float((pk>>(sh+6))&3);
  vec2 uv=f<2?vLoc.zy:f<4?vLoc.xz:vLoc.xy;
  uv=clamp(uv+.5,0.,1.);
  float aoi=clamp(mix(mix(a0,a1,uv.x),mix(a3,a2,uv.x),uv.y),0.,3.);
  float ao=mix(AO_CURVE[int(floor(aoi))],AO_CURVE[min(3,int(floor(aoi))+1)],fract(aoi));
  if((flags&2)!=0){
    // A pane: the sky in it and the dark of the room behind, the way the window was drawn, with the room's share of it put in as dark,
    // and the cracks it had if it had any.
    vec3 wp=vHome.xyz+.5+vLoc;
    vec3 v=normalize(uCam-vWorld);
    float fr=pow(1.-max(dot(N,v),0.),3.);
    vec3 r=reflect(-v,N);
    vec3 skyR=mix(uHorizon,uSkyCol*1.1,clamp(r.y*1.4+.15,0.,1.));
    float lit=sampleShadow(vWorld,N,dist), dark=clamp(uNightGlow,0.,1.);
    skyR=mix(skyR,vec3(dot(skyR,vec3(.3,.5,.2))),dark*.8)*mix(1.,.3,dark);
    vec3 c=mix(col*.42*mix(1.,.05,dark),skyR,.28+.72*fr)+uSunCol*pow(max(dot(r,uSunDir),0.),220.)*7.*lit;
    c=shade(col*.2,vWorld,N,sky,ao,dist)+c*(.25+.75*sky);
    float near=smoothstep(45.,14.,dist), crk=(flags&16)!=0?glassCracks(wp,n,dist):0., ck=smoothstep(70.,25.,dist);
    if((flags&16)!=0){
      vec3 edge=(mix(uHorizon,uSkyCol,.5)*.9*(1.-.8*dark)+uSunCol*.1*lit+vec3(.012))*vec3(.55,.8,1.25);
      c=mix(c,edge*1.4,crk*.6*mix(.25,1.,ck));
    }
    float alpha=clamp(mix(.38,.5,near)+fr*mix(.5,.45,near)+crk*.2*ck,0.,1.);
    if(uGlassPass==1){ gA=alpha; return c; }
    return c*alpha+vec3(.004,.0035,.003)*(1.-alpha);
  }
  return shade(col,vWorld,N,sky,ao,dist);
}
// Rain on the car, laid over the whole of it and not cube by cube. On what faces up it lands, a flash of one small square and now and then the ring
// it sends out, as it does in the street; and a scatter of small squares sits there, no two the same size or quite where you would expect. Down the
// sides and the glass it runs. p: where on the car, n: which way that side of it faces.
float rainOnCar(vec3 p, vec3 n, float dist){
  float hard=smoothstep(.03,.2,uRainNow), near=smoothstep(40.,14.,dist);
  if(n.y<-.5) return 0.;
  if(n.y<.5) return rainOnGlass(p,n,0.,dist)*.5*near;
  vec2 g=p.xz*13., cell=floor(g), id=floor(p.xz*16.);
  // Drops sat on it: some spots have one, for a while.
  float born=uTime*(.1+.12*hash12(cell+5.))+hash12(cell.yx)*9., life=fract(born);
  vec2 h=cell+floor(born)*vec2(3.7,1.9), o=(vec2(hash12(h+3.),hash12(h.yx+9.))-.5)*.4;
  float r=mix(.12,.24,hash12(h+1.)), aa=clamp(dist*.014,.004,.1);
  vec2 e=abs(fract(g)-.5-o);
  float has=step(hash12(h+17.),.1+.12*uRainNow)*smoothstep(0.,.04,life)*smoothstep(1.,.8,life);
  float bead=has*(1.-smoothstep(r-aa,r+aa,max(e.x,e.y)))*mix(.06,.13,hash12(h+23.))*near;
  // Landing.
  float ph=uTime*(3.+hash12(id)*3.)+hash12(id.yx)*9., f=1.-fract(ph);
  float hit=step(1.-mix(.006,.022,smoothstep(.2,.85,uRainNow)),hash12(id+floor(ph)))*f*f*hard*.45;
  float ring=0.;
  if(dist<20.&&uRainNow>.15){
    vec2 z=floor(id/7.);
    float ph2=uTime*(1.6+hash12(z*1.7)*.9)+hash12(z.yx+3.1)*7., k=floor(ph2), a=fract(ph2);
    if(hash12(z+k*1.31)<.3*uRainNow){
      vec2 d=abs(id-(z*7.+3.)); float cheb=max(d.x,d.y), q=floor(a*3.)+1.;
      ring=(abs(cheb-q)<.5?1.:0.)*pow(1.-a,3.)*.11*smoothstep(20.,8.,dist);
    }
  }
  return bead+hit+ring;
}
void main(){
  float dropPx=widest(fwidth(vLoc))*4.;   // how much of a drop's cell one pixel covers
  vec3 col=pow(vCol,vec3(2.2));
  float dist=length(vWorld-uCam);
  vec3 N=normalize(vNormal);
  float ao=.9, sky=1.;
  // Where on the block's face this is, back where it stood; and how big a quarter of a block is on screen here, worked out out here
  // where every pixel is working it out.
  vec3 swH=vHome.xyz+.5+vLoc-round(vLocN)*.02;
  float fwH=length(fwidth(swH))*4.;
  float mo=vHome.w;
  bool home=vLook.w>1.5;
  // A pane still whole: the faces between its blocks were never drawn in the window, and are not drawn now.
  if(home&&mo<.001&&vBlock>1.5&&(((int(vLook.w+.5)-2)>>(8+faceOf(round(vLocN))))&1)!=0) discard;
  vec3 orig=home&&mo<.999?standing(N,dist,fwH,swH):vec3(0.);
  if(vBlock>.5&&!(home&&mo<.001)){
    // A piece of a wall or a floor, coming down: shaded as it was where it stood (see CHUNK_FS), with the weather it had on it, the
    // stains and the grime, at about the same depth on average; and a faint mottle of it on each face, fixed to the piece so it turns
    // over with it rather than crawling across it.
    vec2 fc=abs(vLocN.x)>.5?vLoc.zy:abs(vLocN.z)>.5?vLoc.xy:vLoc.xz;
    float st=vnoise(fc*2.3+vLocN.xz*7.+vec2(3.1,1.7));
    col*=.84*mix(.9,1.06,st);
    col*=vec3(.97,.98,.95);
    ao=.82;
    // And lit by as much sky as it can see, the way a block is: under a roof or deep in an alley the open sky is a small part of what
    // is round it, so it is as dim there as the walls it came from. Worked out from the rain map: is it under cover, and how much of the
    // ground round it is open to the sky rather than built over.
    float o=0.;
    for(int k=0;k<8;k++){ float an=float(k)*.785; vec3 d=vec3(cos(an),0.,sin(an)); o+=underSky(vWorld+d*2.5,1.)+underSky(vWorld+d*6.,1.); }
    o/=16.;
    sky=underSky(vWorld+vec3(0.,.6,0.),1.)*mix(.12,1.,smoothstep(.15,.85,o));
  }
  // An intact slab already took its lighting and shadow samples in standing().
  bool intact=home&&mo==0.;
  float through=airLamp(vWorld);
  vec3 c=intact?orig:shade(col,vWorld,N,sky,ao,dist)+col*vGlow*through;
  if(vBlock>1.5&&!intact){
    // A pane coming down: the sky in it as it turns, the way the glass in the wall shows it, not the dark of the glass itself.
    vec3 V=normalize(uCam-vWorld), Rf=reflect(-V,N);
    float fr=pow(1.-max(dot(N,V),0.),3.), dk=clamp(uNightGlow,0.,1.);
    vec3 skyR=mix(uHorizon,uSkyCol*1.1,clamp(Rf.y*1.4+.15,0.,1.))*(1.-.75*dk);
    c=mix(c*.6,skyR*mix(.4,1.,sky),.3+.6*fr)+uSunCol*pow(max(dot(Rf,uSunDir),0.),120.)*3.*sampleShadow(vWorld,N,dist);
  }
  // A piece of a building: as it stood until it comes loose, then going over to the rubble it will be by the time it lands.
  if(home) c=mix(orig,c,mo);
  // Metal: less of its own colour, more of the sky and the ground caught in it, tinted by it, and a hard glint of the sun.
  if(vMetal>.5){
    float k=vMetal/3.;
    vec3 V=normalize(uCam-vWorld), Rf=reflect(-V,N);
    vec3 env=Rf.y>0.?mix(uHorizon,uSkyCol,clamp(Rf.y*1.6,0.,1.)):uGroundCol*.5;
    float fres=pow(1.-max(dot(N,V),0.),3.);
    float sh=sampleShadow(vWorld,N,dist);
    float sp=pow(max(dot(Rf,uSunDir),0.),24.+40.*k)*sh;
    vec3 tint=mix(vec3(1.),col*1.6,.55);
    c=c*(1.-.45*k)+env*tint*(.25+.55*k)*(.6+.4*fres)+uSunCol*tint*sp*(.5+1.6*k);
  }
  // A piece of a wall or a pane coming down in the rain is as wet as the wall was: soaked darker, with a sheen of the sky on it at a
  // glancing angle and a glint of the sun. Only out under the sky: anything falling under a roof is as dry as the room it was in.
  if(vBlock>.5&&(uWet>.01||uRainNow>.01)){
    float w=clamp(max(uWet,uRainNow*1.2),0.,1.)*underSky(vWorld+vec3(0.,.6,0.),1.);
    if(w>.01){
      vec3 V=normalize(uCam-vWorld), Rf=reflect(-V,N);
      vec3 env=Rf.y>0.?mix(uHorizon,uSkyCol,clamp(Rf.y*1.6,0.,1.)):uGroundCol*.5;
      float fres=pow(1.-max(dot(N,V),0.),3.);
      c*=mix(1.,.62,w);
      c+=env*(.03+.4*fres)*w*.5*(1.-.75*clamp(uNightGlow,0.,1.));
      c+=uSunCol*pow(max(dot(Rf,uSunDir),0.),90.)*sampleShadow(vWorld,N,dist)*w*.5;
    }
  }
  // Out in the rain, a bike gets wet the way a gun or a coat does: everything darker, a hard wet shine that gives back whatever light
  // there is (the sky by day, the lamps and the headlamp by night), and drops of water on it, each with its own life: landing, sitting a
  // while catching the light, and some of them running down before they go. Under cover it stays dry.
  if(vBuilt>.5&&(uWet>.01||uRainNow>.01)){
    float w=clamp(max(uWet*1.4,uRainNow*1.2),0.,1.)*underSky(vWorld+vec3(0.,.6,0.),1.);
    if(w>.01){
      vec3 V=normalize(uCam-vWorld), Rf=reflect(-V,N);
      // All the light falling here, whatever it comes from: the sky and sun, and at night the lamps round about.
      vec3 L=shade(vec3(1.),vWorld,N,1.,.9,dist);
      vec3 env=Rf.y>0.?mix(uHorizon,uSkyCol,clamp(Rf.y*1.6,0.,1.)):uGroundCol*.5;
      float fres=pow(1.-max(dot(N,V),0.),3.);
      float sh=sampleShadow(vWorld,N,dist);
      c*=mix(1.,.55,w);
      // The shine is in the reflection, strongest at a glancing angle: looked straight down on, wet paint is just darker.
      c+=(env*(.03+.5*fres)+L*.35*fres)*w*.6;
      c+=uSunCol*pow(max(dot(Rf,uSunDir),0.),90.)*sh*w*.9;
      // On the bike you are riding, with it moving: one sheet of drops laid over the whole bike, in its own terms, streaming steadily back
      // over it towards you, across one part and on to the next. Standing still (or anyone else's): each spot gets a drop now and then,
      // holds it and loses it, on the bike's own voxel so they go where it goes.
      bool flow=vSpeed>.5&&uRideSpeed>.5;
      if(vCar>.5){
        if(uRainNow>.01) c+=(L*.75+env*.25+vec3(.01))*mix(vec3(1.),.35+col*2.2,.35)*WATER*rainOnCar(vCarAt,normalize(vLocN),dist)*w;
      } else if(uRainNow>.01){
        vec3 ln=normalize(vLocN), f, cell;
        float on;
        if(flow){
          // Where on the bike, in voxels (a voxel's own +z is the bike's back). The drops run back along lanes, each lane at its own
          // pace (the air does not push them all alike), a good deal slower than the bike is going; and each drop has a life of its own
          // as it goes, landing, riding back a way and going, so the sheet never looks like a belt of dots.
          vec3 P=vMPos+vec3(vLoc.x,vLoc.y,-vLoc.z)+.5-vec3(ln.xy,0.)*.02;
          vec3 S=P*4.;
          vec2 lane=floor(S.xy);
          float lr=hash12(lane*1.37+.21), v=min(uRideSpeed,20.);
          S.z+=(uTime*v*(.22+.3*lr)+lr*37.)*4.;
          cell=floor(S); f=fract(S)-.5; f.z=-f.z;
          float sd=hash12(cell.xy*1.7+cell.z*3.1+.5), ph=uTime*(.35+sd*.5)+sd*9.;
          float life=fract(ph), gen=floor(ph);
          on=step(1.-.065*w*uRainNow*1.5,hash12(cell.xy+cell.z*7.1+gen*1.13))*smoothstep(0.,.15,life)*smoothstep(1.,.65,life)*(1.-step(.5,abs(ln.z)));
        } else {
          vec3 wp=vLoc*4.+.5;
          cell=floor(wp)+vec3(vSeed*.7,vSeed*1.3,vSeed*2.1);
          float seed=hash12(cell.xy*1.7+cell.z*3.1), ph=uTime*(.45+seed*.9)*.8+seed*9.;
          float life=fract(ph), gen=floor(ph);
          f=fract(wp)-.5;
          on=step(1.-.065*w*uRainNow*1.5,hash12(cell.xy+cell.z*7.1+gen*1.13))*smoothstep(0.,.12,life)*smoothstep(1.,.6,life);
        }
        float bead=on*dropSquare(f,ln,.28,dropPx);
        // A drop takes some of the colour of what it sits on: water on dark paint, not a white fleck.
        c+=(L*.75+env*.25+vec3(.01))*mix(vec3(1.),.35+col*2.2,.45)*WATER*bead*w*mix(.13,.33,hash12(cell.zy*1.9+cell.x));
      }
    }
  }
  // A pane coming down hides as much of what is behind it as the window did, and all of it once it is in pieces.
  c=applyFog(c,vWorld);
  outCol=uGlassPass==1?vec4(mix(uFogCol*.9,c,airClear(vWorld)),mix(gA,.92,mo)):vec4(c,airGlow(col*max(vGlow,0.),through));
}`;

// --- Soft sprites: smoke, fire, muzzle flash, tracers -----------------------------------------
export const SPRITE_VS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPos;  // xyz, size
layout(location=2) in vec4 iCol;  // rgb, alpha
layout(location=3) in vec4 iData; // kind, rotation, stretch dir (xy packed in vel below)
layout(location=4) in vec3 iVel;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vUV;
out vec4 vCol;
flat out float vKind;
out vec3 vWorld;
out float vViewZ;
out vec3 vLit;
out float vHeat;
out float vSeed;
out float vSize;
out float vAir;
void main(){
  vec3 wp;
  vAir=airClear(iPos.xyz);
  vHeat=iData.w;
  vSize=iPos.w;
  vSeed=fract(iData.y*.159);
  // Smoke takes the light of what is around it, once for the whole puff: the city's lamps, any fire under it.
  vLit=iData.x<.5?dynLights(iPos.xyz,normalize(uCam-iPos.xyz)*.6+vec3(0.,-.4,0.)):vec3(0.);
  if(iData.x>2.5){
    // Tracer: a quad stretched along its velocity, facing the camera.
    vec3 dir=normalize(iVel+vec3(0.,1e-5,0.));
    vec3 side=normalize(cross(dir,normalize(iPos.xyz-uCam)));
    wp=iPos.xyz+dir*aCorner.y*iData.z+side*aCorner.x*iPos.w;
  } else if(iData.x<.5){
    // Smoke is drawn out along the way it is going, the more the faster it moves: a trail rather than a ball.
    vec2 v=vec2(dot(iVel,uRight),dot(iVel,uUp));
    float sp=length(v);
    vec2 d=sp>.05?v/sp:vec2(0.,1.);
    float e=1.+min(1.1,sp*.45);
    vec2 q=(d*aCorner.y*e+vec2(d.y,-d.x)*aCorner.x/sqrt(e))*iPos.w;
    wp=iPos.xyz+uRight*q.x+uUp*q.y;
  } else {
    float c=cos(iData.y), s=sin(iData.y);
    vec2 q=vec2(aCorner.x*c-aCorner.y*s,aCorner.x*s+aCorner.y*c)*iPos.w;
    wp=iPos.xyz+uRight*q.x+uUp*q.y;
  }
  vUV=aCorner*.5+.5;
  vCol=iCol;
  vKind=iData.x;
  vWorld=wp;
  gl_Position=uViewProj*vec4(wp,1.);
  vViewZ=gl_Position.w;
}`;

export const SPRITE_FS = COMMON + FRAME_UNIFORMS + /* glsl */`
in vec2 vUV;
in vec4 vCol;
flat in float vKind;
in vec3 vWorld;
in float vViewZ;
in vec3 vLit;
in float vHeat;
in float vSeed;
in float vSize;
in float vAir;   // how much of it shows through the mist in front of it
uniform vec3 uRight;
uniform vec3 uUp;
uniform sampler2D uDepth;
uniform vec2 uResolution;
uniform vec2 uNearFar;
layout(location=0) out vec4 outCol;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float linearize(float d){ float z=d*2.-1.; return 2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x)); }
void main(){
  float sceneZ=linearize(texture(uDepth,gl_FragCoord.xy/uResolution).r);
  // Smoke fades out over a depth as deep as the puff is wide where it meets the ground or a wall, so a big cloud of dust settles into
  // the street instead of being sliced off along it.
  float soft=vKind<.5?smoothstep(0.,1.,clamp((sceneZ-vViewZ)/max(2.2,vSize*.9),0.,1.)):clamp((sceneZ-vViewZ)*1.6,0.,1.);
  if(soft<=0.) discard;
  vec2 p=vUV*2.-1.;
  float r=length(p);
  if(vKind<.5){
    // Smoke: a lumpy ball of it, lit like one. Three layers of noise break the edge up and hollow the inside, the side towards
    // the sun is lit and the far side and the folds are in shade, and where it has just come off a fire it glows from inside.
    vec2 q=vUV*2.6+vSeed*31.;
    // Warped by its own noise, so the edge tears into wisps instead of staying round.
    q+=(vn(q*1.3+uTime*.15)-.5)*1.1;
    float n=vn(q)*.62+vn(q*2.6+4.1)*.38;
    float dens=smoothstep(1.,.12,r*mix(.8,1.25,n)+(n-.5)*1.25);
    float a=dens*vCol.a*soft*clamp((vViewZ-1.5)/12.,0.,1.);
    if(a<.003) discard;
    float nz=sqrt(max(0.,1.-r*r));
    vec3 toCam=normalize(uCam-vWorld);
    vec3 N=normalize(uRight*p.x+uUp*p.y+toCam*nz*.9);
    float sun=max(dot(N,uSunDir),0.), fold=mix(.55,1.05,n);
    vec3 light=uSkyCol*(.55+.35*max(N.y,0.))*fold+uSunCol*(.05+.32*sun)*fold+vLit*.55;
    vec3 c=vCol.rgb*light;
    // Fire under it: orange from inside, brightest at the heart of the puff.
    c+=vec3(1.,.38,.1)*vHeat*dens*(1.-r*.7)*1.6;
    vec3 v=vWorld-uCam; float d=length(v);
    float fog=1.-exp(-d*uFogDensity*.6);
    outCol=vec4(mix(uFogCol*.9+vLit*.1,mix(c,uFogCol,fog),vAir)*a,a);
  } else if(vKind<1.5){
    // Fire and flash: additive.
    float n=vn(vUV*6.+vCol.gb*9.+uTime*2.);
    float a=smoothstep(1.,.05,r+(n-.5)*.5)*vCol.a*soft;
    outCol=vec4(vCol.rgb*a*vAir,0.);
  } else if(vKind<2.5){
    // Spark / glow dot
    float a=smoothstep(1.,0.,r)*vCol.a*soft;
    outCol=vec4(vCol.rgb*a*a*vAir,0.);
  } else {
    float a=smoothstep(1.,.0,abs(p.x))*smoothstep(1.,.5,abs(p.y))*vCol.a;
    // A drip in the dark is a dark drip: it still crosses the light behind it.
    float lum=dot(vCol.rgb,vec3(.3,.5,.2));
    // The same as a rain streak: dark where unlit, mostly light of its own where lit.
    float hide=vKind>3.5?a*mix(.42,.22,smoothstep(.02,.2,lum)):0.;
    outCol=vec4(vCol.rgb*a*vAir+uFogCol*.9*(1.-vAir)*hide,hide);
  }
}`;

// --- View model / solid boxes ----------------------------------------------------------------
export const BOX_VS = COMMON + /* glsl */`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in float aGlow;
layout(location=4) in vec3 aOff;    // from the middle of the box it is on
layout(location=5) in vec3 aHalf;   // and half that box's size (0: nothing to round off)
layout(location=6) in float aAO;    // how open it is there, 1 to 0: less where other parts of it are close by
out float vAO;
uniform mat4 uProj;
uniform mat4 uModelView;
uniform mat3 uNormalMat;
out vec3 vNormal;
out vec3 vOff;
flat out vec3 vHalf;
flat out mat3 vTurn;
out vec3 vCol;
out float vGlow;
out vec3 vView;
out vec3 vModel;
out vec3 vModelN;
void main(){
  vModel=aPos; vModelN=aNormal; vAO=aAO;
  vec4 v=uModelView*vec4(aPos,1.);
  vView=v.xyz;
  vNormal=uNormalMat*aNormal;
  vCol=aColor; vGlow=aGlow;
  vOff=aOff; vHalf=aHalf; vTurn=uNormalMat;
  gl_Position=uProj*v;
}`;

// What you are holding as the light on it sees it: how far off it is, and nothing else.
export const HELD_SHADOW_VS = COMMON + /* glsl */`
layout(location=0) in vec3 aPos;
uniform mat4 uToLight;
uniform mat4 uModelView;
void main(){ gl_Position=uToLight*(uModelView*vec4(aPos,1.)); }`;

// Twice over: BOX_FS by itself for a thing in flight, and HELD_FS for what is in your hands, which is out there in the world with everything
// else: lit where it is by the world's own light (LIGHTING), point by point, so a headlamp or a doorway falls across it as it does
// across the wall beside it, and hidden by whatever is in front of it.
const boxFS = (held) => COMMON + (held ? FRAME_UNIFORMS + LIGHTING : /* glsl */`
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform highp sampler2DArrayShadow uShadow;   // the sun's shadows on the world, the nearest of the three
`) + DROP + (held ? '#define HELD\n' : '') + /* glsl */`
in vec3 vNormal;
in vec3 vCol;
in float vGlow;
in vec3 vView;
#ifdef HELD
uniform float uNight;      // how far your eyes make up for the dark, on what is right in front of them
uniform mat4 uBack;        // from the camera out into the world
uniform sampler2D uDepth;  // how far off the world is
uniform vec2 uNearFar;
// What you hold is drawn at arm's length and is there at half of it: the same picture to your eye, and room for it between you and a wall.
const float NEARER=.5;
#endif
uniform vec3 uSunView;
uniform float uSkyVis;
uniform vec3 uFlash;
uniform vec3 uLocalLight;
uniform float uVM;      // 1 for what you are holding: marks its pixels so the screen effects for the world leave it alone
uniform float uWetVM;   // rain on it
uniform float uRainVM;  // rain landing on it now (0 under cover: no new drops, nothing runs)
uniform float uVMTime;  // a clock for the drops on it
uniform float uDropScale; // drops to the metre on it: fewer and bigger on a tool held out at arm's length, so they still show
uniform float uRunVM;   // 1 on a long wooden handle: water gathers and runs down it
uniform float uAdd;     // the muzzle flash: light only, added on
uniform float uSunVis;  // how much of the sun gets to where you are standing
uniform float uNearEase; // how much a strong lamp is eased off on what you hold: 0 not at all
uniform vec3 uUpV;      // which way is up in the world, as the camera has it: look down, and the tops of things still face the sky
uniform mat4 uToShade;     // from the camera to there
uniform float uShadeOn;    // 1 while the sun throws any
uniform highp sampler2DShadow uOwn;   // what you hold seen from the light, for the shade its own parts throw on each other
uniform mat4 uToOwn;
uniform vec2 uOwnK;        // how much of that there is, from the sun and from the lamps: whichever of them is lighting it
uniform float uCloth;      // 1 on hands and sleeves: no shine of their own
in float vAO;
uniform vec3 uLampDir;  // which way the lamps and fires are, the longer the more they are all to one side
in vec3 vOff;
flat in vec3 vHalf;
flat in mat3 vTurn;
in vec3 vModel;
in vec3 vModelN;
layout(location=0) out vec4 outCol;
float bh(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
const vec2 SPOTS[8]=vec2[8](vec2(-.33,-.75),vec2(.72,-.43),vec2(.86,.36),vec2(.17,.93),vec2(-.6,.68),vec2(-.94,-.12),vec2(.12,-.2),vec2(-.18,.24));
// The world's own shadow where this is, looked for a stride nearer the sun so it is not your own body that shades it.
float worldSun(){
  vec3 p=(uToShade*vec4(vView+uSunView*1.2,1.)).xyz*.5+.5;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.)))) return 1.;
  float t=2.2/float(textureSize(uShadow,0).x), s=0.;
  for(int i=0;i<8;i++) s+=texture(uShadow,vec4(p.xy+SPOTS[i]*t,0.,p.z-.0003));
  return s*.125;
}
float ownShade(vec3 n){
  vec3 p=(uToOwn*vec4(vView+n*.0022,1.)).xyz*.5+.5;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.)))) return 1.;
  float t=2./float(textureSize(uOwn,0).x), s=0.;
  for(int i=0;i<8;i++) s+=texture(uOwn,vec3(p.xy+SPOTS[i]*t,p.z-.0005));
  return s*.125;
}
void main(){
  float dropPx=widest(fwidth(vModel))*uDropScale;   // how much of a drop's cell one pixel covers
#ifdef HELD
  {
    float d=texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r*2.-1.;
    if(-vView.z*NEARER>2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-d*(uNearFar.y-uNearFar.x))) discard;
  }
#endif
  vec3 n=normalize(vNormal);
  vec3 col=pow(vCol,vec3(2.2));
  // Every box has its edges just taken off, as anything made of metal, wood or plastic has: the light turns over them, which is most of
  // what makes a plain shape look solid.
  float edge=0.;
  if(vHalf.x>0.){
    vec3 side=1.-abs(vModelN), wide=min(vec3(.0024),vHalf*.4), in_=vHalf-abs(vOff);
    vec3 e=side*smoothstep(wide,vec3(0.),in_);
    edge=max(e.x,max(e.y,e.z));
    n=normalize(vTurn*normalize(vModelN+e*sign(vOff)*.85));
  }
  if(uAdd>0.){ outCol=vec4(col*vGlow*uAdd,0.); return; }
  // The same fine grid as the world's blocks, on the model's own grid so it stays put as the thing moves: a square a shade lighter
  // or darker, warmer or cooler, than the next. Finer than the world's, to suit things held in the hand.
  {
    vec3 sc=floor((vModel-vModelN*.002)*32.+.0005);
    float g1=bh(sc+.5), g2=bh(sc+7.3);
    // Plainer on what is held, where it would only be fuss: except a block to build with, which is a piece of the world.
    float plain=uVM*step(min(vHalf.x,min(vHalf.y,vHalf.z)),.08);
    col*=1.+(g1-.5)*mix(.13,.08,plain)+vec3(.012,0.,-.012)*(g2-.5)*2.*mix(1.,.4,plain);
    // Or painted on like a block's, four squares across the box whatever its size, each box with squares of its own.
    if(vGlow<-.5){
      float px=min(vHalf.x,min(vHalf.y,vHalf.z))*.5;
      vec3 q=floor((vOff+vHalf-vModelN*.0004)/px+.001)+floor((vModel-vOff)*200.+.5)*7.;
      col*=1.+(bh(q+.5)-.5)*.26+vec3(.03,0.,-.03)*(bh(q+7.3)-.5);
    }
    // Handled: worn a little lighter along the edges.
    col+=edge*(col*.12+.004)*plain;
  }
  // What you hold is lit to be read: the blackest finishes lifted a little, so the parts of a gun stay apart from each other.
  if(uVM>.5) col=col*.95+.01;
  // Wet: the finish goes dark, takes a hard shine, and beads of water sit on it, each catching what light there is.
  // (w is how much water there is to see on it, and can be turned up; soaked is as dark as the wet makes anything.)
  float w=uWetVM, soaked=min(w,1.);
  col*=mix(1.,.72,soaked);
  float ndl=max(dot(n,uSunView),0.), up=dot(n,uUpV), ao=vAO;
  // The light there is where you stand, as the world has it: the sky over it, the ground under it, and the sun where no wall, roof or tree is
  // in its way. And the shade its own parts throw on each other, from the sun or, after dark, from the lamp it is nearest to.
#ifdef HELD
  vec3 wp=(uBack*vec4(vView,1.)).xyz, wn=mat3(uBack)*n;
  vec3 amb=(mix(uGroundCol,uSkyCol,up*.5+.5)*mix(.12,1.,uSkyVis)+vec3(.009,.007,.005)*(1.-uCityLightK*.9))*ao;
  amb=mix(vec3(dot(amb,vec3(.2126,.7152,.0722)))*vec3(1.04,1.,.94),amb,.55);   // and some of it comes by way of the ground and the walls
  // In the dark the world has mist and distance to lift it, and what is in your hands has neither, so it was a black shape against it. That
  // close, you would make it out.
  amb*=1.+uNight*(1.-smoothstep(.05,.45,dot(mix(uGroundCol,uSkyCol,.5),vec3(.2126,.7152,.0722))*mix(.12,1.,uSkyVis)));
#else
  vec3 amb=mix(uGroundCol,uSkyCol,up*.5+.5)*mix(.25,1.,uSkyVis)*ao;
#endif
  float sunV=uSunVis, own=1.;
  if(uVM>.5){
    if(uShadeOn>.5&&dot(uSunCol,vec3(1.))>.001) sunV=worldSun();
    if(uOwnK.x+uOwnK.y>.01) own=ownShade(normalize(vNormal));
  }
  float ownSun=mix(1.,own,uOwnK.x), ownLamp=mix(1.,own,uOwnK.y);
  vec3 vd=normalize(vView);
  vec3 r=reflect(vd,n);
  float spec=pow(max(dot(r,uSunView),0.),mix(32.,90.,soaked));
  float fres=pow(1.-max(dot(-vd,n),0.),3.);
  // The lamps and fires light the side of it that is towards them. On what you hold a strong one is eased off, the stronger the more, as
  // your eye would: beside a fire or in a headlamp dark steel is still dark steel, with a side in shade that can be read.
  float oneSide=clamp(length(uLampDir),0.,1.), lampN=dot(n,uLampDir/max(length(uLampDir),.001));
#ifdef HELD
  // The very light that falls on the world there: every lamp, fire, headlamp and torch, each from where it is. (uLocalLight is only the
  // little your own torch throws back on it.)
  // (By day a room's lamps are only a touch of warmth on it. That pool of light is meant for floors and walls, which have the daylight
  // that gets into the room to set it against; nobody standing in it has any of it on them, and all of it made a gun glow orange.)
  vec3 room=indoorLamps(wp,wn,uSkyVis,ao);
  float roomL=max(dot(room,vec3(.2126,.7152,.0722)),0.);
  room=mix(mix(vec3(1.08,1.,.84)*roomL,room,.3)*.24/(.24+roomL),room,uCityLightK);
  vec3 near=(dynLights(wp,wn)+room)*mix(1.,ownLamp,oneSide*.8)+uLocalLight*(.6+.4*max(up,0.));
  near/=1.+uNearEase*max(dot(near,vec3(.2126,.7152,.0722))-.8,0.);
  float lamp=mix(1.,ao,.7);
#else
  vec3 near=uLocalLight;
  float lamp=mix(.6+.4*max(up,0.),.22+.95*max(lampN*.8+.2,0.)*ownLamp,oneSide)*mix(1.,ao,.7);
#endif
  vec3 light=amb+uSunCol*ndl*sunV*ownSun*mix(.8,.95,uVM)+uFlash*(.4+.6*max(n.z,0.))+near*lamp;
  // The little that comes back off you and the ground at your feet, so the side towards you is never a flat black.
  if(uVM>.5) light+=(amb*.3+vec3(.011,.01,.0085)*ao)*(.4+.6*max(dot(n,normalize(vec3(-.35,.55,.75))),0.));
  // Metal shines and has the sky and the ground in it; wood, cloth and skin have next to none of that. Greys are the metal here, anything
  // with a colour to it is not.
  float hi=max(vCol.r,max(vCol.g,vCol.b)), metal=uVM*(1.-uCloth)*(1.-smoothstep(.12,.34,(hi-min(vCol.r,min(vCol.g,vCol.b)))/max(hi,.01)));
  float lampSpec=oneSide*pow(max(dot(r,uLampDir/max(length(uLampDir),.001)),0.),mix(18.,60.,soaked));
  vec3 c=col*light+uSunCol*spec*(mix(.12,mix(.02,.2,metal),uVM)+.9*w*(1.-.7*uCloth))*sunV*ownSun+near*lampSpec*(.05+mix(.4,.16,uVM)*w)*(1.-.75*edge*uVM)*ownLamp*(1.-.7*uCloth)+col*max(vGlow,0.);
  // Water shines at a glancing angle, but not along every edge at once: that would be an outline.
  float sheen=mix(fres,pow(1.-max(dot(-vd,normalize(vNormal)),0.),3.),uVM);
  vec3 env=mix(uGroundCol,uSkyCol,uVM>.5?smoothstep(-.35,.45,dot(r,uUpV)):clamp(r.y*.5+.5,0.,1.))*mix(mix(.25,.12,uVM),1.,uSkyVis);
  // (Brushed, not a mirror: it takes how bright the sky is more than how blue. A lamp keeps its colour.)
  if(uVM>.5) env=mix(vec3(dot(env,vec3(.2126,.7152,.0722))),env,.45);
  env=(env+near*mix(.5,.3,uVM))*ao;
  c+=env*(sheen*w*.35*(1.-.6*uCloth)+metal*(.025+.18*sheen*(1.-soaked)));
  if(w>.01&&uRainVM>.01){
    // Drops, not a pattern: each spot gets a drop now and then, holds it a moment and loses it, every spot on its own clock.
    // Some of them run: down the gun a little way before they go. The rain keeps them coming.
    vec3 q=(vModel-vModelN*.002)*uDropScale, cell=floor(q);
    // (Down some columns of a side they all run, together, so that each stays whole as it goes.)
    bool runs=abs(vModelN.y)<.5&&bh(vec3(cell.x,5.,cell.z)+3.)<.3*uRainVM;
    float seed=bh(vec3(cell.x,runs?0.:cell.y,cell.z)+17.), rate=.45+seed*.9, ph=uVMTime*rate+seed*9.;
    float life=fract(ph), gen=floor(ph);
    if(runs) q.y+=life*life*2.;
    vec3 rc=floor(q);
    float on=step(1.-.1*w*uRainVM,bh(rc+gen*1.13))*smoothstep(0.,.12,life)*smoothstep(1.,.6,life);
    float bead=on*dropSquare(fract(q)-.5,vModelN,.28,dropPx)*(1.-.55*uCloth);   // cloth drinks most of it
    // A drop takes some of the colour of what it sits on: water on dark metal, not a white fleck.
    c+=(light*.6+uFlash*.3+vec3(.008))*mix(vec3(1.),.35+col*2.2,.45)*WATER*bead*w*mix(.15,.36,bh(rc+gen*2.7+31.));   // as faint as the ones on the street, some more than others
  }
  // Down a long handle the rain gathers into runs: a drop slides down the wood towards your hand, leaving a wet line behind it, and
  // the next one starts at the top. Only on the handle itself (the shaft under the head), and only while rain is landing on it.
  if(uRunVM>.01&&w>.01&&uRainVM>.01&&abs(vModel.x)<.03&&abs(vModel.z)<.03&&vModel.y<.68&&vModel.y>-.02){
    float S=uDropScale*1.6, u=(vModel.x+vModel.z)*S+(abs(n.x)>abs(n.z)?.5:0.);
    float lane=floor(u), sd=bh(vec3(lane,7.,3.)+floor(abs(n.x)*2.)*13.);
    if(sd<.75){
      float speed=.07+sd*.12, span=.72;
      float k=fract(uVMTime*speed/span+sd*9.);
      float y0=.66-k*span*k*(.6+.4*k);
      float dy=vModel.y-y0, across=abs(fract(u)-.5);
      float inLane=smoothstep(.3,.08,across);
      float drop=smoothstep(.0075,.002,abs(dy))*inLane;
      float trail=step(0.,dy)*smoothstep(.16,0.,dy)*smoothstep(.2,.05,across);
      // Clear water: only a little darker where it has run, and the drop itself a faint glint over the wood, not a bright bead.
      c=mix(c,c*.7,trail*w*.4);
      c+=(light*.5+vec3(.006))*trail*w*.1;
      c=mix(c,c*.85+(light*.9+uFlash*.3+vec3(.014))*mix(vec3(1.),.35+col*2.2,.35)*.6,drop*w*uRainVM*.55);
    }
  }
  outCol=vec4(c,1.-uVM);
}`;
export const BOX_FS = boxFS(false);
export const HELD_FS = boxFS(true);

// --- Post processing --------------------------------------------------------------------------
export const SSAO_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform vec2 uTexel;
out vec4 outCol;
vec3 viewPos(vec2 uv){
  float d=texture(uDepth,uv).r;
  vec4 p=uInvProj*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  float d=texture(uDepth,vUV).r;
  if(d>=.9999){ outCol=vec4(1.); return; }
  vec3 P=viewPos(vUV);
  vec3 N=normalize(cross(dFdx(P),dFdy(P)));
  float ang=h21(gl_FragCoord.xy)*6.283;
  float occ=0.;
  float rad=1.6;
  const int K=10;
  for(int i=0;i<K;i++){
    float fi=float(i)+.5;
    float t=fi/float(K);
    float a=ang+fi*2.399;
    float r=sqrt(t);
    // Hemisphere sample in view space.
    vec3 s=vec3(cos(a)*r,sin(a)*r,sqrt(1.-t));
    if(dot(s,N)<0.) s=-s;
    vec3 q=P+s*rad*(.3+.7*t);
    vec4 c=uProj*vec4(q,1.);
    vec2 uv=c.xy/c.w*.5+.5;
    float sz=viewPos(uv).z;
    float range=smoothstep(0.,1.,rad/max(abs(P.z-sz),.001));
    if(sz>q.z+.04) occ+=range;
  }
  float ao=1.-occ/float(K);
  ao=mix(1.,ao,smoothstep(120.,30.,-P.z));
  outCol=vec4(ao,ao,ao,1.);
}`;

export const BLUR_AO_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform sampler2D uDepth;
uniform vec2 uDir;
uniform vec2 uNearFar;
out vec4 outCol;
float lin(float d){ float z=d*2.-1.; return 2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x)); }
void main(){
  float z0=lin(texture(uDepth,vUV).r);
  float sum=0.,w=0.;
  for(int i=-3;i<=3;i++){
    vec2 uv=vUV+uDir*float(i);
    float z=lin(texture(uDepth,uv).r);
    float k=exp(-abs(z-z0)*2.)*(1.-abs(float(i))/4.);
    sum+=texture(uTex,uv).r*k; w+=k;
  }
  float v=sum/max(w,.001);
  outCol=vec4(v,v,v,1.);
}`;

export const MOTION_DOF_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform mat4 uInvViewProj;
uniform mat4 uPrevViewProj;
uniform vec3 uCamPos;
uniform float uMotion;
uniform float uFocus;
uniform float uAperture;
uniform vec2 uTexel;
uniform vec2 uNearFar;
out vec4 outCol;
float lin(float d){ float z=d*2.-1.; return 2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x)); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  float d=texture(uDepth,vUV).r;
  vec4 w=uInvViewProj*vec4(vUV*2.-1.,d*2.-1.,1.);
  w/=w.w;
  vec4 prev=uPrevViewProj*w;
  vec2 pv=prev.xy/prev.w*.5+.5;
  vec2 vel=(vUV-pv)*uMotion;
  float vl=length(vel);
  if(vl>.02) vel*=.02/vl;
  vec3 col=vec3(0.);
  float jitter=h21(gl_FragCoord.xy);
  const int MB=8;
  for(int i=0;i<MB;i++){
    float t=(float(i)+jitter)/float(MB)-.5;
    col+=texture(uScene,vUV+vel*t).rgb;
  }
  col/=float(MB);
  if(uAperture>0.){
    float z=lin(d);
    float coc=clamp(abs(1./max(z,.1)-1./uFocus)*uAperture*6.,0.,1.);
    if(coc>.02){
      vec3 acc=col; float tot=1.;
      float a=jitter*6.283;
      const int DS=14;
      for(int i=0;i<DS;i++){
        float fi=float(i)+.5;
        float r=sqrt(fi/float(DS))*coc*14.;
        float th=a+fi*2.399;
        vec2 uv=vUV+vec2(cos(th),sin(th))*r*uTexel;
        vec3 s=texture(uScene,uv).rgb;
        float l=dot(s,vec3(.3,.6,.1));
        float k=1.+smoothstep(1.,5.,l)*3.; // bokeh favours bright points
        acc+=s*k; tot+=k;
      }
      col=acc/tot;
    }
  }
  outCol=vec4(col,1.);
}`;

// Drifting banks of mist, lit by the sun where it gets through and by every lamp and fire nearby.
// A short march along each ray at half resolution, so light has something to shine through.
export const VOLUME_FS = COMMON + FRAME_UNIFORMS + LIGHTING + /* glsl */`
in vec2 vUV;
uniform sampler2D uDepth;
uniform mat4 uInvViewProj;
uniform float uVolDensity;
uniform vec2 uWind;
uniform float uRainHaze;
uniform sampler2D uRainMap;   // the highest block of every column round the camera: under it is indoors
uniform vec3 uRainMapO;
out vec4 outCol;
void main(){
  float dz=texture(uDepth,vUV).r;
  vec4 w=uInvViewProj*vec4(vUV*2.-1.,dz*2.-1.,1.);
  vec3 wp=w.xyz/w.w;
  vec3 ray=wp-uCam;
  float len=length(ray);
  vec3 dir=ray/max(len,.001);
  float far=min(len,260.);
  // The samples sit at the same distances along every ray, whatever the ray hits, and each pixel starts at a slightly different
  // spot. Spacing them by the depth of the scene drew the outline of everything behind the mist into the mist itself,
  // and regular spacing showed up as shells of light. They are closer together near you, where it matters.
  const int STEPS=12;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 acc=vec3(0.);
  float T=1.;
  for(int i=0;i<STEPS;i++){
    float q0=(float(i)+j)/float(STEPS),q1=(float(i)+1.+j)/float(STEPS);
    float t=260.*q0*sqrt(q0),t1=min(260.*q1*sqrt(q1),far);
    if(t>=far) break;
    float dt=t1-t;
    vec3 p=uCam+dir*(t+dt*.5);
    float above=max(p.y-12.,0.);
    float hgt=exp(-above*.034);
    // On the slopes of Mt. Page the banks climb with the ground, on up toward the summit.
    float onMt=1.-smoothstep(160.,460.,length(p.xz-vec2(1159.,2042.)));
    hgt=max(hgt,onMt*.75*exp(-above*.0075));
    // Banks of mist have a top and a bottom and lean with the wind. They are not columns.
    vec2 drift=p.xz*.012+uWind*uTime*.02+vec2(p.y*.031,-p.y*.023);
    float n=vnoise(drift)*.6+vnoise(drift*2.7+p.y*.02)*.3+vnoise(drift*6.1)*.1;
    // Rain leaves spray hanging everywhere, so a light has something to show up in even outside the mist.
    float dens=uVolDensity*hgt*max(smoothstep(.3,.75,n),uRainHaze);
    // Indoors, under a roof, the air is clear: no bank of mist and no rain spray drifting in through the walls.
    if(uRainMapO.z>0.){
      vec2 rm=(p.xz-uRainMapO.xy)/uRainMapO.z;
      // Eased in over a few blocks under the roof, not cut off at it: a hard cut drew the outline of every building in the mist.
      // Taken over four columns round the point too, so the sides of it are not the straight sides of a building either.
      if(all(greaterThanEqual(rm,vec2(0.)))&&all(lessThan(rm,vec2(1.)))){
        float o=1.6/uRainMapO.z, cov=0.;
        for(int q=0;q<4;q++){ vec2 d=vec2(q==0?o:q==1?-o:0.,q==2?o:q==3?-o:0.); cov+=smoothstep(-1.,4.,textureLod(uRainMap,rm+d,0.).r*255.+1.-p.y); }
        dens*=mix(1.,.15,cov*.25);
      }
    }
    if(dens>.00001){
      vec3 L=uFogCol*.9+cityLight(p)*.14;
      // A fire lights the air around it. It does not light the sky a hundred feet up.
      float lamp=smoothstep(52.,10.,above);
      if(lamp>0.) for(int k=0;k<uLightCount;k++){
        vec3 d=uLightPos[k].xyz-p;
        float l2=dot(d,d),r=uLightPos[k].w;
        if(l2<r*r){ float a=1.-sqrt(l2)/r; L+=uLightCol[k]*a*a*.1*lamp; }
      }
      if(uSpotPos.w>0.){
        vec3 d=p-uSpotPos.xyz;
        float l=length(d);
        L+=vec3(1.,.95,.86)*uSpotPos.w*smoothstep(.925,.99,dot(d/max(l,.001),uSpotDir))/(1.+l*l*.03)*smoothstep(60.,14.,l)*(.22+uRainHaze*.5);
      }
      float a=1.-exp(-dens*dt);
      acc+=T*a*L;
      T*=1.-a;
    }
  }
  outCol=vec4(acc,1.-T);
}`;

export const VOLUME_BLIT_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform sampler2D uDepth;
uniform vec2 uTexel;
uniform vec2 uNearFar;
out vec4 outCol;
float lin(float d){ float z=d*2.-1.; return 2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x)); }
// Half-resolution mist, brought up to full size without smearing it across the edge of anything nearer.
void main(){
  float z0=lin(texture(uDepth,vUV).r);
  float tol=max(z0*.05,.4);
  vec4 sum=vec4(0.);
  float tot=0.;
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){
    vec2 uv=vUV+uTexel*vec2(float(x),float(y))*.8;
    float k=exp(-abs(lin(texture(uDepth,uv).r)-z0)/tol)*exp(-float(x*x+y*y)*.22)+.0005;
    sum+=texture(uTex,uv)*k;
    tot+=k;
  }
  outCol=sum/tot;
}`;

// Rain: thousands of long thin quads in a box that travels with the camera, slanted by the wind.
export const RAIN_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
uniform vec3 uWindRain;
uniform vec2 uRainDrift;
uniform float uRainFar;      // 1 for the far layer: a wider box, picked up where the near one leaves off
uniform float uRainFloorV;   // the same as the fragment shader's uRainFloor: how far into the night it is
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec4 uSpotPos;
uniform vec3 uSpotDir;
uniform int uSpotN;
uniform vec4 uSpots[${MAX_SPOTS}];
uniform vec4 uSpotDirs[${MAX_SPOTS}];
uniform vec3 uSpotCols[${MAX_SPOTS}];
uniform sampler2D uCityLight;
uniform float uCityLightK;
uniform sampler2D uRainMap;  // the highest block in each column round the camera
uniform vec3 uRainMapO;      // its corner, and its size
out vec2 vP;
out float vA;
out vec3 vLit;
out float vAir;
float h(float n){ return fract(sin(n)*43758.5453); }
// How much light this drop is falling through right now.
vec3 lightAtDrop(vec3 p){
  vec2 cu=p.xz/vec2(5216.,4096.);
  vec3 L=any(lessThan(cu,vec2(0.)))||any(greaterThan(cu,vec2(1.)))?vec3(0.):textureLod(uCityLight,cu,0.).rgb;
  L=L*L*5.5*uCityLightK*clamp(1.-(p.y-12.)/34.,0.,1.);
  for(int i=0;i<uLightCount;i++){
    vec3 d=uLightPos[i].xyz-p;
    float l=length(d),r=uLightPos[i].w;
    if(l<r){ float a=1.-l/r; L+=uLightCol[i]*a*a*1.4; }
  }
  if(uSpotPos.w>0.){
    vec3 d=p-uSpotPos.xyz;
    float l=length(d);
    L+=vec3(1.,.95,.86)*uSpotPos.w*smoothstep(.86,.975,dot(d/max(l,.001),uSpotDir))/(1.+l*l*.014)*smoothstep(32.,6.,l)*.26;
  }
  for(int i=0;i<uSpotN;i++){
    vec3 d=p-uSpots[i].xyz;
    float l=length(d);
    if(l>uSpotDirs[i].w) continue;
    float sk=uSpots[i].w;
    L+=uSpotCols[i]*abs(sk)*smoothstep(.9,.985,dot(d/max(l,.001),uSpotDirs[i].xyz))/(1.+l*l*(sk<0.?.0016:.012))*1.2;
  }
  return L;
}
void main(){
  // The near box is the rain round you. The far one carries it on across the street and down the block, where a downpour is a grey
  // curtain of long streaks rather than drops you could pick out.
  bool far=uRainFar>.5;
  vec3 BOX=far?vec3(240.,96.,240.):vec3(84.,56.,84.);
  float id=float(gl_InstanceID)+(far?20011.:0.);
  vec3 seed=vec3(h(id*1.37),h(id*2.11+3.),h(id*3.73+7.))*BOX;
  float speed=mix(46.,62.,h(id*5.1));
  vec3 vel=vec3(uWindRain.x*27.,-speed,uWindRain.y*27.);
  // Drift is the wind added up over time: multiplying today's wind by the clock would throw the rain sideways at every gust.
  vec3 q=seed+vec3(uRainDrift.x,-speed*uTime,uRainDrift.y);
  vec3 o=uCam-BOX*.5;
  vec3 base=o+mod(q-o,BOX);
  vec3 toCam=base-uCam;
  float dist=length(toCam);
  vec3 dirV=normalize(vel);
  vec3 side=normalize(cross(dirV,toCam/max(dist,.01)));
  int v=gl_VertexID;
  float cx=(v==0||v==1||v==3)?-1.:1.;
  float cy=(v==0||v==2||v==5)?0.:1.;
  float width=.005+dist*.0011;
  float streak=(.7+h(id*7.7)*.9)*(.5+uWindRain.z*.6)*(far?1.7:1.);
  vec3 wp=base+dirV*cy*streak+side*cx*width;
  vP=vec2(cx,cy);
  // By day the far drops carry a little further and read a little stronger, so a downpour across the street looks like one.
  float day=1.-clamp(uRainFloorV/.09,0.,1.);
  vA=far?smoothstep(36.,50.,dist)*smoothstep(118.,78.,dist)*mix(.75,1.,day)
         :smoothstep(mix(42.,50.,day),8.,dist)*mix(.18,1.,smoothstep(1.,10.,dist))*(1.+day*.35*smoothstep(14.,34.,dist));
  vAir=airClear(base);
  if(vA<.003){ gl_Position=vec4(2.,2.,2.,1.); vP=vec2(0.); vLit=vec3(0.); return; }
  // Under a roof there is no rain. Out past the window there is. Both ends of the streak are tested, the tail as well as the drop, so a
  // drop just above a roof never trails down through the ceiling into the room under it, or slants over into the next column's.
  if(uRainMapO.z>0.){
    vec3 tail=base+dirV*streak;
    for(int k=0;k<2;k++){
      vec3 pt=k==0?base:tail;
      vec2 m=(pt.xz-uRainMapO.xy)/uRainMapO.z;
      if(all(greaterThanEqual(m,vec2(0.)))&&all(lessThan(m,vec2(1.)))){
        float top=textureLod(uRainMap,m,0.).r*255.;
        if(top>0.&&pt.y<top+1.){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; vP=vec2(0.); vLit=vec3(0.); return; }
      }
    }
  }
  vLit=lightAtDrop(base);
  vLit=vLit/(1.+dot(vLit,vec3(.3,.5,.2))*1.6);
  gl_Position=uViewProj*vec4(wp,1.);
}`;

export const RAIN_FS = COMMON + FRAME_UNIFORMS + /* glsl */`
in vec2 vP;
in float vA;
in vec3 vLit;
in float vAir;
uniform float uRainAlpha;
uniform float uRainFloor;
layout(location=0) out vec4 outCol;
void main(){
  float a=smoothstep(1.,.1,abs(vP.x))*sin(vP.y*3.14159)*vA*uRainAlpha*.45;
  if(a<.002) discard;
  float litK=clamp(dot(vLit,vec3(.3,.5,.2))*3.,0.,1.);
  float dark=1.-litK;
  vec3 c=(uFogCol*1.5+uSkyCol*.25+uSunCol*.05+vec3(.006,.007,.009))*(1.-.3*litK)+vLit*.62+vec3(.74,.82,1.)*uRainFloor*mix(.45,1.,litK);
  // At night, where nothing lights it, a streak is a good deal darker: barely there in the pitch black. Anything a lamp or a torch
  // reaches, and all of the day, is left as it was.
  c*=1.-.45*clamp(uRainFloor/.09,0.,1.)*dark*dark;
  // Lit, a streak is mostly light of its own. Unlit, it is a dark thread across whatever is behind it, there but quiet.
  float lum=dot(c,vec3(.3,.5,.2));
  float day=1.-clamp(uRainFloor/.09,0.,1.);
  // The rain goes on over the mist, each drop dimmed by the air in front of it alone, so it is the same drop over a wall as over the sky.
  float hide=a*mix(.42,mix(.18,.26,day),smoothstep(.02,.2,lum));
  outCol=vec4(c*a*vAir+uFogCol*.9*(1.-vAir)*hide,hide);
}`;

// A torch beam seen from outside: an open cone that is brightest along its axis and fades away to nothing at its rim.
export const BEAM_VS = COMMON + FRAME_UNIFORMS + /* glsl */`
uniform vec3 uBeamPos;
uniform vec4 uBeamDir;  // xyz, length
uniform float uBeamWide;
out float vT;
out vec3 vN;
out vec3 vWorld;
out float vViewZ;
void main(){
  const int SIDES=18;
  int seg=gl_VertexID/6,c=gl_VertexID%6;
  float a=(float(seg)+((c==1||c==2||c==4)?1.:0.))/float(SIDES)*6.28318;
  float t=(c==2||c==4||c==5)?1.:0.;
  vec3 d=uBeamDir.xyz;
  vec3 u=normalize(abs(d.y)>.95?cross(d,vec3(1,0,0)):cross(d,vec3(0,1,0))),w=cross(d,u);
  vec3 rim=u*cos(a)+w*sin(a);
  vec3 wp=uBeamPos+d*uBeamDir.w*t+rim*mix(.07,uBeamWide,t);
  vT=t; vN=rim; vWorld=wp;
  gl_Position=uViewProj*vec4(wp,1.);
  vViewZ=gl_Position.w;
}`;

export const BEAM_FS = COMMON + FRAME_UNIFORMS + /* glsl */`
in float vT;
in vec3 vN;
in vec3 vWorld;
in float vViewZ;
uniform vec3 uBeamCol;
uniform sampler2D uDepth;
uniform vec2 uResolution;
uniform vec2 uNearFar;
layout(location=0) out vec4 outCol;
float linearize(float d){ float z=d*2.-1.; return 2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x)); }
void main(){
  float sceneZ=linearize(texture(uDepth,gl_FragCoord.xy/uResolution).r);
  float soft=clamp((sceneZ-vViewZ)*.7,0.,1.);
  if(soft<=0.) discard;
  vec3 v=normalize(uCam-vWorld);
  float edge=abs(dot(normalize(vN),v));
  float k=pow(edge,2.2)*pow(max(1.-vT,0.),1.7)*soft*clamp((vViewZ-1.)/5.,0.,1.);
  outCol=vec4(uBeamCol*k*airClear(vWorld),0.);
}`;

// The title screen's drift: each frame laid over the ones before it, so the edges of things far off stop crawling as the camera moves
// across them by less than a pixel a frame. What came before is held to the range of the pixels round this one now, so anything that
// has moved on (a lamp going out) leaves no ghost behind. Only the solid scene goes through it: the rain is drawn over it afterwards.
export const HISTORY_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform sampler2D uHist;
uniform vec2 uTexel;
uniform float uK;
out vec4 outCol;
void main(){
  vec4 c4=texture(uTex,vUV);
  vec3 c=c4.rgb, lo=c, hi=c;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    if(x==0&&y==0) continue;
    vec3 n=texture(uTex,vUV+uTexel*vec2(x,y)).rgb;
    lo=min(lo,n); hi=max(hi,n);
  }
  vec3 h=clamp(texture(uHist,vUV).rgb,lo,hi);
  vec3 o=mix(h,c,uK);
  if(any(isnan(o))||any(isinf(o))) o=c;
  outCol=vec4(o,c4.a);
}`;

export const BRIGHT_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform float uThreshold;
uniform sampler2D uGlowing;   // the scene as it was drawn: over 1 in its alpha is lamp-light thrown out by the mist (airGlow)
out vec4 outCol;
void main(){
  vec4 t=texture(uTex,vUV), g=texture(uGlowing,vUV);
  vec3 c=min(t.rgb,vec3(40.));
  float l=dot(c,vec3(.2126,.7152,.0722));
  float k=smoothstep(uThreshold,uThreshold*2.2,l);
  // In the lamp's own colour, and not through whatever you are holding in front of it.
  outCol=vec4(c*k+g.rgb/max(max(g.r,max(g.g,g.b)),.0001)*clamp(g.a-1.,0.,60.)*clamp(t.a,0.,1.),1.);
}`;

export const DOWN_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 outCol;
void main(){
  vec3 c=texture(uTex,vUV).rgb*4.;
  c+=texture(uTex,vUV+uTexel*vec2(-1,-1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(1,-1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(-1,1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(1,1)).rgb;
  outCol=vec4(c/8.,1.);
}`;

export const UP_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uWeight;
out vec4 outCol;
void main(){
  vec3 c=texture(uTex,vUV+uTexel*vec2(-1,0)).rgb*2.;
  c+=texture(uTex,vUV+uTexel*vec2(1,0)).rgb*2.;
  c+=texture(uTex,vUV+uTexel*vec2(0,-1)).rgb*2.;
  c+=texture(uTex,vUV+uTexel*vec2(0,1)).rgb*2.;
  c+=texture(uTex,vUV+uTexel*vec2(-1,-1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(1,-1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(-1,1)).rgb;
  c+=texture(uTex,vUV+uTexel*vec2(1,1)).rgb;
  outCol=vec4(c/12.*uWeight,1.);
}`;

export const RAYS_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uDepth;
uniform sampler2D uScene;
uniform vec2 uSunUV;
uniform float uStrength;
out vec4 outCol;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  if(uStrength<=0.){ outCol=vec4(0.); return; }
  vec2 d=(uSunUV-vUV)/28.*.9;
  vec2 uv=vUV+d*h21(gl_FragCoord.xy);
  float s=0., w=1.;
  for(int i=0;i<28;i++){
    if(texture(uDepth,uv).r>=.9999){
      float l=min(dot(texture(uScene,uv).rgb,vec3(.33)),4.);
      s+=smoothstep(.6,2.5,l)*w;
    }
    w*=.965;
    uv+=d;
  }
  outCol=vec4(vec3(s/28.)*uStrength,1.);
}`;

export const COMPOSITE_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uAO;
uniform sampler2D uRays;
uniform float uExposure;
uniform float uBloomAmt;
uniform vec3 uSunCol;
uniform vec3 uFlareData; // sun uv.xy, visibility
uniform float uAspect;
uniform float uHurt;
uniform float uSat;
uniform int uGradeMode;     // the player's colour grade: 0 the game's own, then the others (see the settings)
uniform float uGradeAmt;    // how much of it
uniform float uVibrance;
uniform float uTime;
uniform float uFlash;
uniform float uGlare;   // staring into the sun
uniform float uFade;
uniform float uInfected;
uniform float uRainTint;   // a rainy day: the whole picture goes a little cold and blue
uniform float uGrain;
out vec4 outCol;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float flareDisc(vec2 p, vec2 c, float r, float soft){ return smoothstep(r,r*soft,length(p-c)); }
// Whether the sun's disc can be made out where it should be in the picture: not behind a cloud, or what you are holding, or out of view.
float sunSeen(){
  vec2 s=uFlareData.xy,e=min(s,1.-s);
  float l=0.;
  for(int i=0;i<4;i++) l+=dot(textureLod(uScene,s+(vec2(i&1,i>>1)-.5)*vec2(.006/uAspect,.006)*2.,0.).rgb,vec3(.2126,.7152,.0722))*.25;
  return smoothstep(.7,5.,l)*smoothstep(0.,.08,min(e.x,e.y));
}
vec3 flare(vec2 uv,float seen){
  float vis=uFlareData.z*seen;
  if(vis<=.001) return vec3(0.);
  vec2 s=(uFlareData.xy-.5)*vec2(uAspect,1.);
  vec2 p=(uv-.5)*vec2(uAspect,1.);
  vec3 c=vec3(0.);
  c+=vec3(1.,.6,.3)*flareDisc(p,s*.45,.05,.7)*.022;
  c+=vec3(.4,.7,1.)*flareDisc(p,s*-.3,.09,.85)*.014;
  c+=vec3(.6,1.,.6)*flareDisc(p,s*-.62,.035,.6)*.024;
  c+=vec3(1.,.5,.8)*flareDisc(p,s*-1.1,.13,.9)*.012;
  // Anamorphic streak through the sun.
  float streak=exp(-abs(p.y-s.y)*60.)*exp(-abs(p.x-s.x)*3.2);
  c+=vec3(.55,.68,1.)*streak*.2;
  float halo=exp(-pow(length(p-s)-.38,2.)*220.);
  c+=vec3(1.,.8,.6)*halo*.02;
  return c*vis*uSunCol*.45;   // all of it kept faint: something you notice, not something in the way
}
void main(){
  vec2 uv=vUV;
  vec2 c=uv-.5;
  float r2=dot(c,c);
  // Colour fringing only when you are badly hurt: at any other time it just doubles every hard edge.
  float ca=uHurt*.006*r2*2.;
  vec3 col;
  col.r=texture(uScene,uv+c*ca).r;
  col.g=texture(uScene,uv).g;
  col.b=texture(uScene,uv-c*ca).b;
  float vm=1.-clamp(texture(uScene,uv).a,0.,1.);
  float ao=mix(texture(uAO,uv).r,1.,vm);
  col*=mix(.72,1.,ao);
  vec3 bloom=texture(uBloom,uv).rgb;
  col+=bloom*uBloomAmt;
  col+=texture(uRays,uv).rgb*uSunCol*.5*(1.-vm);
  float seen=uFlareData.z>.001||uGlare>.001?sunSeen():0.;
  col+=flare(uv,seen);
  if(uGlare>.001){
    // A burn round the disc that swallows the edges of whatever is near it, a wide bright halo, and a milky veil over the rest.
    vec2 sp=(uFlareData.xy-.5)*vec2(uAspect,1.), pp=(uv-.5)*vec2(uAspect,1.);
    float d=length(pp-sp);
    col+=uSunCol*uGlare*seen*(exp(-d*d*55.)*.7+exp(-d*5.)*.14+.022);
  }
  col+=vec3(1.,.82,.6)*uFlash;
  col*=uExposure;
  col=aces(col);
  col=pow(col,vec3(1./2.2));
  vec3 raw=col;   // before any grading, for the looks that start from the plain picture
  // Grade: drained and filmic. Teal in the shadows, a sick warm cast up top, deep blacks kept deep.
  float l=dot(col,vec3(.299,.587,.114));
  vec3 grade=mix(vec3(.86,.97,1.03),vec3(1.05,1.,.9),smoothstep(.06,.7,l));
  col*=grade;
  col=mix(vec3(l),col,uSat);
  // Rain by day: cooler, a touch bluer, the warm colours washed back.
  col=mix(col,mix(vec3(l),col,.8)*vec3(.74,.89,1.18)+vec3(0.,.012,.04)*(l+.04),uRainTint);
  // The look of the shows this city was made to feel like: shot on film, hot and tired. Part bleach bypass (contrast up, colour
  // down), greens pushed to olive and dry yellow, blue skies and steel turned to a dull slate, green-grey in the shadows and a
  // sallow, dusty warmth in the light. Skin and blood keep their colour.
  {
    float L=dot(col,vec3(.299,.587,.114));
    vec3 ov=mix(2.*col*L,1.-2.*(1.-col)*(1.-L),step(.5,L));
    col=mix(col,clamp(ov,0.,1.),.24);
    float green=clamp((col.g-max(col.r,col.b))*5.,0.,1.)*(1.-smoothstep(.6,.88,L));
    col.r+=green*(col.g-col.r)*.45;
    col.b-=green*col.b*.12;
    float blue=clamp((col.b-max(col.r,col.g))*4.,0.,1.);
    L=dot(col,vec3(.299,.587,.114));
    col=mix(col,vec3(L)*vec3(.9,1.,1.05),blue*.42);
    // The warmth sits in the midtones and the lit faces of things; a white sky stays a hazy white, not yellow.
    vec3 warm=mix(vec3(1.035,1.015,.915),vec3(.99,1.,.99),smoothstep(.72,.95,L));
    col*=mix(vec3(.92,1.025,.975),warm,smoothstep(.1,.7,L));
    col=mix(vec3(L),col,.84);
    col=col*.962+vec3(.011,.017,.012);
  }
  // Soft toe and shoulder.
  col=mix(col,col*col*(3.-2.*col),.42);
  // Darker and dirtier, gently: the shadows sink a little further and the lower midtones lose a breath of light, while the highlights
  // stay where they were; and the colour drains out of the dark end first, the way old stock goes.
  {
    float L2=dot(col,vec3(.299,.587,.114));
    col*=mix(.82,1.,smoothstep(.04,.6,L2));
    col=mix(vec3(L2),col,mix(.8,1.,smoothstep(.08,.45,L2)));
    col+=vec3(.006,.004,0.)*(1.-L2);   // the blacks lifted a hair warm and muddy, never a clean digital black
    // Daylight kept off white: the brightest things in the picture (an overcast sky, pale paving, bleached grass) are held down toward a
    // dusty, dirty grey rather than glowing like paper. The lamps and the sun's glare are bright enough to stay over it.
    float L3=dot(col,vec3(.299,.587,.114)), hi=smoothstep(.42,.92,L3);
    col=mix(col,col*vec3(.8,.79,.76)+vec3(.015,.013,.008),hi*.8);
  }
  col*=vec3(.965,.995,1.005);   // a shade on the cool side overall
  // The player's choice of look, over the game's own (0 is the game's own, left as it is). Each is laid over by the strength setting.
  if(uGradeMode>0){
    float gl=dot(col,vec3(.299,.587,.114)), rl=dot(raw,vec3(.299,.587,.114));
    vec3 g=col;
    if(uGradeMode==1){
      // Natural: the plain picture with a gentle curve, colours as they are.
      g=mix(raw,raw*raw*(3.-2.*raw),.3);
    } else if(uGradeMode==2){
      // Bleach: hard contrast, colour almost gone, silvery highlights.
      vec3 b=mix(vec3(gl),col,.38);
      g=clamp((b-.5)*1.32+.5,0.,1.)*vec3(.97,1.,1.02);
    } else if(uGradeMode==3){
      // Golden: late, low sun. Warm and amber through the mids, the shadows a deep brown.
      g=col*mix(vec3(.88,.8,.7),vec3(1.12,1.02,.8),smoothstep(.05,.75,gl));
      g=mix(vec3(dot(g,vec3(.299,.587,.114))),g,1.1);
    } else if(uGradeMode==4){
      // Winter: cold and blue-grey, colour washed out, a hard steel cast.
      g=mix(vec3(gl),col,.55)*vec3(.86,.97,1.12)+vec3(0.,.008,.02);
    } else if(uGradeMode==5){
      // Noir: black and white, deep blacks and bright whites.
      float n=clamp((gl-.5)*1.45+.5,0.,1.);
      g=vec3(n*n*(3.-2.*n));
    } else if(uGradeMode==6){
      // Vivid: the colours turned up and a little more contrast.
      g=mix(vec3(rl),raw,1.35);
      g=clamp(mix(g,g*g*(3.-2.*g),.35),0.,1.);
    } else if(uGradeMode==7){
      // Sepia: an old photograph, faded at the ends.
      g=vec3(gl)*vec3(1.08,.93,.7)*.94+vec3(.05,.04,.03);
    } else if(uGradeMode==8){
      // Toxic: a sickly green haze over everything, yellow in the lights.
      g=mix(vec3(gl),col,.6)*mix(vec3(.82,1.04,.78),vec3(1.06,1.08,.72),smoothstep(.2,.85,gl));
    } else if(uGradeMode==9){
      // Night shift: crushed and cold, a dark blue-green like sodium lamps gone out.
      g=pow(col,vec3(1.22))*vec3(.82,.95,1.04);
    }
    col=clamp(mix(col,g,uGradeAmt),0.,1.);
  }
  // Vibrance, the player's setting. At 1 the picture is exactly as graded. Above it the duller colours are lifted the most (grey
  // streets and skin more than what is already strong); below it, colour drains out evenly.
  if(uVibrance!=1.){
    float vL=dot(col,vec3(.299,.587,.114)), vS=max(col.r,max(col.g,col.b))-min(col.r,min(col.g,col.b));
    float vk=uVibrance>1.?1.+(uVibrance-1.)*(1.-clamp(vS*1.6,0.,1.)):uVibrance;
    col=clamp(mix(vec3(vL),col,vk),0.,1.);
  }
  // Vignette, hurt pulse, infection tint.
  float vig=smoothstep(.95,.15,r2*1.7);
  col*=mix(.42,1.,vig);
  float hurtPulse=uHurt*(.75+.25*sin(uTime*5.));
  col=mix(col,col*vec3(1.1,.2,.2),hurtPulse*smoothstep(.1,.55,r2*2.4));
  col=mix(col,col*vec3(.75,1.05,.6),uInfected*.5*smoothstep(.05,.5,r2*2.4));
  col+=(h21(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.018*(.4+l);
  if(uGrain>0.){
    vec2 gp=floor(gl_FragCoord.xy/1.35);
    float gr=(h21(gp+floor(fract(uTime*24.)*97.)*vec2(13.1,7.7))+h21(gp*1.7+floor(fract(uTime*24.)*61.)*vec2(5.3,11.9))-1.);
    col+=gr*uGrain*.11*(1.-.65*smoothstep(.15,.85,l));
  }
  col*=uFade;
  outCol=vec4(col,dot(col,vec3(.299,.587,.114)));
}`;

export const FXAA_FS = COMMON + /* glsl */`
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uSmooth;
out vec4 outCol;
void main(){
  vec4 cc=texture(uTex,vUV);
  if(uSmooth<.5){ outCol=vec4(cc.rgb,1.); return; }
  float lM=cc.a;
  float lNW=textureOffset(uTex,vUV,ivec2(-1,-1)).a;
  float lNE=textureOffset(uTex,vUV,ivec2(1,-1)).a;
  float lSW=textureOffset(uTex,vUV,ivec2(-1,1)).a;
  float lSE=textureOffset(uTex,vUV,ivec2(1,1)).a;
  float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE)));
  float lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
  if(lMax-lMin<max(.04,lMax*.1)){ outCol=vec4(cc.rgb,1.); return; }
  vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),((lNW+lSW)-(lNE+lSE)));
  float red=max((lNW+lNE+lSW+lSE)*.03125,.0078);
  float rc=1./(min(abs(dir.x),abs(dir.y))+red);
  dir=clamp(dir*rc,vec2(-8.),vec2(8.))*uTexel;
  vec3 a=.5*(texture(uTex,vUV+dir*(1./3.-.5)).rgb+texture(uTex,vUV+dir*(2./3.-.5)).rgb);
  vec3 b=a*.5+.25*(texture(uTex,vUV-dir*.5).rgb+texture(uTex,vUV+dir*.5).rgb);
  float lB=dot(b,vec3(.299,.587,.114));
  outCol=vec4((lB<lMin||lB>lMax)?a:b,1.);
}`;
