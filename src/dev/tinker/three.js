// Tinker plug-in: a three.js scene. The renderer, the camera, the fog, and every light and material in it, found by walking the scene.
//
//   t.use(three({ scene, renderer, camera }));
import { nice } from './tinker.js';

const TONE = { None: 0, Linear: 1, Reinhard: 2, Cineon: 3, ACES: 4, AgX: 6, Neutral: 7 };
// The bookkeeping of a material, left out; and what is most often wanted of one, first.
const DULL = /^(id|is[A-Z].*|version|precision|stencil.*|blend.*|depth.*|combine|side|needsUpdate|uuid|type|name|glsl.*|.*Shader|vertexColors|alphaHash|alphaToCoverage|clip.*|polygonOffset.*|colorWrite|dithering|premultipliedAlpha|forceSinglePass|normalMapType|wireframeLinewidth|.*map)$/i;
const FIRST = ['color', 'roughness', 'metalness', 'emissive', 'emissiveIntensity', 'opacity', 'transparent'];

export function three({ scene, renderer, camera, at = 'Scene' }) {
  let t;
  function find() {
    for (const p of [...t.groups.keys()]) if (p.startsWith(`${at}/`)) t.remove(p);
    if (renderer) t.add(`${at}/Renderer`, renderer, { toneMapping: { options: TONE }, toneMappingExposure: { label: 'Exposure', range: [0, 4] } });
    if (camera) t.add(`${at}/Camera`, camera, { ...(camera.isPerspectiveCamera && { fov: [10, 140] }), near: true, far: true, position: 'vector' }, { on: () => camera.updateProjectionMatrix() });
    if (scene.fog) t.add(`${at}/Fog`, () => scene.fog, scene.fog.isFogExp2 ? { color: 'color', density: [0, .2] } : { color: 'color', near: true, far: true });
    if (scene.background?.isColor) t.add(at, scene, { background: 'color' });
    const seen = new Set(), names = new Map();
    const call = (o, kind) => { const n = o.name || nice(o.type.replace(kind, '')), k = (names.get(kind + n) || 0) + 1; names.set(kind + n, k); return k > 1 ? `${n} ${k}` : n; };
    scene.traverse((o) => {
      if (o.isLight) t.add(`${at}/Lights/${call(o, 'Light')}`, o, { visible: 'check', color: 'color', intensity: [0, Math.max(5, o.intensity * 3)], ...(o.groundColor && { groundColor: 'color' }), ...(o.distance !== undefined && { distance: true, decay: [0, 4] }), ...(o.angle !== undefined && { angle: [0, 1.57], penumbra: [0, 1] }), position: 'vector' });
      for (const m of o.material ? [o.material].flat() : []) {
        if (seen.has(m)) continue;
        seen.add(m);
        const path = `${at}/Materials/${call(m, 'Material')}`, keys = [...new Set([...FIRST, ...Object.keys(m)])].filter((k) => !DULL.test(k) && (typeof m[k] === 'number' || typeof m[k] === 'boolean' || m[k]?.isColor));
        t.add(path, m, Object.fromEntries(keys.map((k) => [k, undefined])), { on: (v) => { if (typeof v === 'boolean') m.needsUpdate = true; } });
        if (m.uniforms) t.add(path, m, Object.fromEntries(Object.keys(m.uniforms).filter((k) => { const v = m.uniforms[k].value; return typeof v === 'number' || v?.isColor || v?.isVector2 || v?.isVector3; }).map((k) => [`uniforms.${k}.value`, { label: nice(k.replace(/^u(?=[A-Z])/, '')) }])));
      }
    });
  }
  return { name: 'three', install(tinker) { t = tinker; t.add(at, null, { find: { kind: 'button', label: 'Refresh', set: find } }); find(); } };
}
