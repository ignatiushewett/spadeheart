import { lookOf } from './people.js';

// Front of the 6 x 7 voxel head. Match the packed appearance in the actor shader.
const skinTones = ['e4bea0','dab08e','cea07c','c4966e','b88a64','aa7c58','9a6c4c','8a6042','785238','684630','583c2a','483224','be986c','d6a688','a07654','704e36'];
const hairTones = ['1a1614','322218','543822','68321e','7a603c','967a50','767470','a09e98'];
export function portrait(n, actors) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = 6; canvas.height = 7;
  const l = n.self ? 0 : n.look ?? lookOf(n), hs = l >> 2 & 7, beard = l >> 5 & 3;
  const data = actors?.variantData, slot = (i, fallback) => {
    const off = ((n.variant ?? 192) * 16 + i) * 4;
    return data?.[off+3] ? 'rgb(' + data.slice(off,off+3).join(',') + ')' : fallback;
  };
  const skin = !l || l & (1<<21) ? slot(0,'#bd9a84') : '#' + skinTones[l>>7 & 15];
  const hair = l ? '#' + hairTones[l>>11 & 7] : slot(5,'#322218');
  ctx.fillStyle = skin; ctx.fillRect(0,0,6,7);
  for (let y=0; y<7; y++) for (let x=0; x<6; x++) {
    const edge = x===0 || x===5, mid = x===2 || x===3;
    const cut = hs!==2 && ((y<2 && !(hs===5 && y===1 && !edge)) || (edge && y<(hs===3?5:hs===4?4:l&2?3:0)));
    const jaw = y===6 || (y===5 && !mid) || (y===4 && mid);
    ctx.globalAlpha = 1;
    if (y===3 && (x===1 || x===4)) ctx.fillStyle = slot(8,'#211e1c');
    else if (y===3 && l&16384) ctx.fillStyle = l&131072 ? '#5c3d26' : '#57544f';
    else if (y===5 && mid) ctx.fillStyle = slot(9,'#803e36');
    else if (cut || (jaw && beard)) {
      ctx.fillStyle = hair;
      ctx.globalAlpha = cut ? (hs===1?.78:1) : beard===1?.3:1;
    } else continue;
    ctx.fillRect(x,y,1,1);
  }
  return canvas;
}

export const pitch = 76;
export function drawGrid(box, entries, selected, pan, actors, pick, audio) {
  const world = document.createElement('div');
  world.className = 'links-world';
  const move = () => {
    world.style.transform = 'translate('+pan.x+'px,'+pan.y+'px)';
    box.style.backgroundPosition = 'calc(50% + '+pan.x+'px) calc(50% + '+pan.y+'px)';
  };
  move();
  // Empty heads are tiled in CSS. Reuse one hover frame across the whole grid.
  const cellAt = ev => {
    const origin = world.getBoundingClientRect();
    return { unknown:true, x:Math.round((ev.clientX-origin.left)/pitch), y:Math.round((ev.clientY-origin.top)/pitch) };
  };
  const preview = document.createElement('div');
  preview.className = 'link-face preview unknown';
  preview.hidden = true;
  world.append(preview);
  if (selected?.unknown) {
    const marker = document.createElement('div');
    marker.className = 'link-face picked unknown';
    marker.style.left = selected.x * pitch + 'px';
    marker.style.top = selected.y * pitch + 'px';
    world.append(marker);
  }
  for (const e of entries) {
    const x = e.x*pitch, y = e.y*pitch, active = e.key===selected;
    // Opaque colours keep shared edges from brightening where two borders overlap.
    const color = e.self ? '#f04739' : e.quest ? '#caa84f'
      : e.crew ? `color-mix(in srgb, #f04739, #e6e3d9 ${6 + 14 * e.strength}%)`
      : `color-mix(in srgb, #252523, #e6e3d9 ${100 * e.strength}%)`;
    const b = document.createElement('button');
    b.className = 'link-face'+(e.self?' me':'')+(e.crew?' crew':'')+(active?' picked':'')+(e.quest?' quest':'');
    b.style.cssText = 'left:'+x+'px;top:'+y+'px;--rim:'+color;
    if (!e.self && !e.crew && !e.quest) {
      b.style.setProperty('--weight', e.strength < .3 ? '1px' : e.strength < .75 ? '2px' : '3px');
    }
    const face = portrait(e.person,actors);
    // Selection restores the same full-colour portrait shown in Info.
    if (!active && !e.self && !e.crew && !e.quest && e.strength < 1) {
      const ctx = face.getContext('2d');
      ctx.globalAlpha = .90 * (1 - e.strength);
      ctx.fillStyle = '#161614';
      ctx.fillRect(0, 0, face.width, face.height);
    }
    b.append(face);
    b.title = e.name;
    b.setAttribute('aria-label',e.name);
    b.setAttribute('aria-pressed',String(active));
    b.style.zIndex = e.quest ? 106 : e.self ? 105 : e.crew ? 104 : Math.round(100*e.strength);
    b.onclick = () => { if (!drag?.moved) pick(e.key); };
    world.append(b);
  }
  box.replaceChildren(world);
  let drag;
  box.onpointerdown = ev => {
    if (ev.button!==0) return;
    preview.hidden = true;
    drag = {x:ev.clientX-pan.x,y:ev.clientY-pan.y, moved:false};
  };
  box.onpointermove = ev => {
    if (!ev.buttons) {
      preview.hidden = !!ev.target.closest('button');
      if (preview.hidden) pan.hovered = null;
      else {
        const cell = cellAt(ev);
        // These tiled cells don't trigger the menu's button sounds. Keep the
        // hovered cell across redraws so selecting it doesn't replay the hover.
        if (pan.hovered?.x !== cell.x || pan.hovered?.y !== cell.y) {
          pan.hovered = cell;
          audio?.simple('uiOver');
        }
        preview.hidden = selected?.unknown && selected.x === cell.x && selected.y === cell.y;
        preview.style.left = cell.x * pitch + 'px';
        preview.style.top = cell.y * pitch + 'px';
      }
      return;
    }
    if (!drag || !(ev.buttons&1)) return;
    const x = ev.clientX-drag.x, y = ev.clientY-drag.y;
    if (!drag.moved && Math.hypot(x-pan.x,y-pan.y)<4) return;
    if (!drag.moved) box.setPointerCapture(ev.pointerId);
    drag.moved=true;
    pan.x=x; pan.y=y; move();
  };
  box.onpointerup = () => { if (drag?.moved) setTimeout(() => { drag=null; },0); };
  box.onpointerleave = () => { preview.hidden = true; pan.hovered = null; };
  box.onpointercancel = () => { drag=null; preview.hidden = true; pan.hovered = null; };
  box.onclick = ev => {
    if (!drag?.moved && !ev.target.closest('button')) {
      const cell = cellAt(ev);
      pan.hovered = cell;
      audio?.init();
      audio?.simple('ui');
      pick(cell);
    }
    drag=null;
  };
}
