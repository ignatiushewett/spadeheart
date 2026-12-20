// Linear RGB for the Olive treatment on voxel trees.
export const OLIVE_SHADE = [.052, .080, .035];
export const OLIVE_TIPS = [.206, .241, .084];

export const OLIVE = /* glsl */`
vec3 olive(float height,float upward,float branch){
  float light=clamp((height-5.)*.078+.3*upward+.12,0.,1.);
  float tone=clamp(.62*light+.60*branch-.12,0.,1.);
  return mix(vec3(${OLIVE_SHADE}),vec3(${OLIVE_TIPS}),tone);
}

// Rotate into trunk space, then use the same quarter-block grid as the
// foliage. Stagger the breaks in the bark along the whole length.
vec3 treeWood(vec3 col,vec3 sw,vec3 n,int axis,float fine){
  vec3 p=axis==1?sw.yxz:axis==3?sw.xzy:sw;
  vec3 normal=abs(axis==1?n.yxz:axis==3?n.xzy:n);
  if(normal.y>.5){
    vec2 cell=floor(fract(p.xz)*4.);
    vec2 r=abs(cell-1.5);
    float core=1.-step(1.,max(r.x,r.y));
    return col*mix(vec3(1.),vec3(1.12,1.09,1.05),core*fine);
  }
  float strip=floor((normal.x>.5?p.z:p.x)*4.);
  float offset=hash12(vec2(strip,floor(p.x+p.z)));
  float grain=hash12(vec2(strip,floor((p.y+offset*2.)*.62)));
  return col*(1.+fine*(grain-.5)*.21);
}
`;
