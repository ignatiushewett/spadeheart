// The style of picture behind the title screen: what is done to the view after it has been drawn. A look is a filter over the canvas and
// a few plain layers in front of it (index.html, "Title screen looks"), so it costs the game itself nothing, and it is gone the moment a
// game starts. F4 > Main menu > Picture picks one, and its sliders work on top of whichever that is.

// `svg`: the filter, from a picture in shades of grey (`lum`, brightened by the scene's own gain). css: a plain CSS one instead.
// The rest are what the look has unless the sliders add to it: vignette, grain, lines (all 0 to 1).
const edge = '<feConvolveMatrix in="soft" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" divisor="1" preserveAlpha="true" result="edge"/>';
const tables = (kind, r, g, b, from = '') => `<feComponentTransfer ${from}>${['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="${kind}" tableValues="${[r, g, b][i]}"/>`).join('')}</feComponentTransfer>`;
export const MENU_LOOKS = {
  own: { name: 'Scene default' },
  natural: { name: 'Natural' },
  mono: { name: 'Black and white', css: 'grayscale(1) contrast(1.18) brightness(1.08)', vignette: .3, grain: .12 },
  film: { name: 'Old film', css: 'sepia(.55) saturate(.72) contrast(1.12) brightness(1.06)', vignette: .55, grain: .42 },
  camera: { name: 'Security camera', css: 'grayscale(.9) brightness(1.45) contrast(1.12)', vignette: .4, grain: .3, lines: .4, label: true },
  night: { name: 'Night vision', gain: 1.7, vignette: .85, grain: .34, lines: .28, svg: tables('table', '0 .04 .16 .42 .8', '.03 .3 .62 .9 1', '0 .08 .2 .42 .72') },
  thermal: { name: 'Thermal', gain: 1.35, grain: .1, lines: .16, svg: tables('table', '0 .02 .05 .62 .94 1 1', '.01 .07 .27 .14 .42 .82 .98', '.07 .28 .38 .11 .05 .24 .88') },
  poster: { name: 'Poster print', gain: 1.5, grain: .1, svg: '<feGaussianBlur stdDeviation="1.1"/>' + tables('discrete', '.07 .24 .62 .84 .93', '.06 .10 .19 .57 .88', '.055 .085 .15 .33 .78') },
  ink: { name: 'Ink drawing', gain: 1.6, grain: .1, svg: `<feGaussianBlur stdDeviation=".55" result="soft"/>${edge}<feComponentTransfer in="edge" result="line"><feFuncR type="linear" slope="-3.4" intercept="1"/><feFuncG type="linear" slope="-3.4" intercept="1"/><feFuncB type="linear" slope="-3.4" intercept="1"/></feComponentTransfer>${tables('discrete', '.12 .52 .86 1 1', '.12 .52 .86 1 1', '.12 .52 .86 1 1', 'in="soft" result="tone"')}<feBlend in="line" in2="tone" mode="multiply"/>${tables('table', '.09 .9', '.08 .86', '.07 .76')}` },
  blueprint: { name: 'Blueprint', gain: 1.5, grain: .06, grid: true, svg: `<feGaussianBlur stdDeviation=".55" result="soft"/>${edge}<feComponentTransfer in="edge" result="line"><feFuncR type="linear" slope="2.6"/><feFuncG type="linear" slope="2.6"/><feFuncB type="linear" slope="2.6"/></feComponentTransfer><feComponentTransfer in="soft" result="tone"><feFuncR type="linear" slope=".34"/><feFuncG type="linear" slope=".34"/><feFuncB type="linear" slope=".34"/></feComponentTransfer><feBlend in="line" in2="tone" mode="screen"/>${tables('table', '.05 .86', '.13 .92', '.24 .95')}` },
};
const num = (v, or) => (Number.isFinite(+v) ? +v : or);

// What it all comes to, for a look, the sliders and how much a scene wants brightening: the filter, and how strong each layer is.
export function menuPicture(key, s, gain = 1) {
  const L = MENU_LOOKS[key] || MENU_LOOKS.natural, f = [];
  if (L.svg) f.push('url(#menu-look-filter)'); else if (L.css) f.push(L.css);
  const bright = num(s.menuBright, 1), contrast = num(s.menuContrast, 1), colour = num(s.menuColour, 1), blur = num(s.menuBlur, 0);
  if (bright !== 1) f.push(`brightness(${bright})`);
  if (contrast !== 1) f.push(`contrast(${contrast})`);
  if (colour !== 1) f.push(`saturate(${colour})`);
  if (blur > 0) f.push(`blur(${blur}px)`);
  const both = (k, v) => Math.min(1, (L[k] || 0) + num(v, 0));
  return {
    filter: f.join(' ') || 'none', svg: L.svg ? { gain: (L.gain || 1) * gain, body: L.svg } : null, label: !!L.label, grid: !!L.grid,
    vignette: both('vignette', s.menuVignette), grain: both('grain', s.menuGrain), lines: both('lines', s.menuLines), bars: num(s.menuBars, 0), warm: num(s.menuWarmth, 0),
  };
}

let grain = null;
function grainTile() {
  if (grain) return grain;
  const c = document.createElement('canvas'); c.width = c.height = 192;
  const x = c.getContext('2d'), d = x.createImageData(192, 192);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return (grain = `url(${c.toDataURL()})`);
}

// Puts it on the page. With no key, takes it all off again.
export function paintMenuLook(key, s, gain) {
  const box = document.getElementById('menu-look'), views = [document.getElementById('gl'), document.getElementById('menu-flat')];
  if (!key) { box.className = ''; for (const v of views) v.style.filter = v.style.transform = ''; return; }
  const p = menuPicture(key, s, gain);
  if (p.svg) {
    const k = p.svg.gain, row = `${.3 * k} ${.59 * k} ${.11 * k} 0 0`;
    // Lifted in the darks more than the lights, so a night still has something in it to draw.
    document.getElementById('menu-look-filter').innerHTML = `<feColorMatrix type="matrix" values="${row} ${row} ${row} 0 0 0 1 0"/><feComponentTransfer><feFuncR type="gamma" exponent=".72"/><feFuncG type="gamma" exponent=".72"/><feFuncB type="gamma" exponent=".72"/></feComponentTransfer>${p.svg.body}`;
  }
  // Blurred, a picture goes see-through at its edges; a little larger than the window, they are out of sight.
  const grow = num(s.menuBlur, 0) > 0 ? `scale(${1 + s.menuBlur * .004})` : '';
  for (const v of views) { v.style.filter = p.filter; v.style.transform = grow; }
  box.className = `on${p.label ? ' label' : ''}${p.grid ? ' grid' : ''}`;
  const set = (k, v) => box.style.setProperty(k, v);
  set('--look-vignette', p.vignette); set('--look-grain', p.grain); set('--look-lines', p.lines); set('--look-bars', p.bars);
  set('--look-tint', p.warm >= 0 ? '#ff9a3c' : '#3c78c8'); set('--look-warm', Math.abs(p.warm) * .6);
  if (p.grain) box.querySelector('.grain').style.backgroundImage = grainTile();
}
export function menuLookLabel(name, clock, cut) {
  const box = document.getElementById('menu-look');
  if (!box.classList.contains('label')) return;
  const a = box.querySelector('.cam'), b = box.querySelector('.clock');
  if (a.textContent !== name) a.textContent = name;
  if (b.textContent !== clock) b.textContent = clock;
  box.classList.toggle('cut', cut);
}
