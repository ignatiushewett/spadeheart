// Individual recordings contain several separate calls. Cut at the quiet gaps
// so that a single infected doesn't always perform the same sequence.
const CALLS = {
  breath: [[.04, 2.25], [2.72, 4.1], [4.14, 5.51]],
  lunge: [[.04, 1.96], [1.98, 2.89], [2.9, 3.7], [3.7, 4.89]],
};
const SOLO_RANGE = 96, CROWD_RANGE = 220;

// Preserve the close mix, then let calls carry further. Fade out over the
// last stretch so crossing the search boundary doesn't cut off a voice.
function distanceGain(d, crowd) {
  const limit = crowd ? CROWD_RANGE : SOLO_RANGE;
  const near = crowd ? 30 : 8;
  const distance = d - Math.max(0, d - near) * (crowd ? .55 : .72);
  const fade = Math.max(0, Math.min(1, (limit - d) / (limit * .15)));
  return fade / (1 + (distance / (crowd ? 78 : 13)) ** 2);
}

export class InfectedAudio {
  constructor(ctx, master) {
    this.ctx = ctx;
    this.master = master;
    this.clips = new Map();
    this.last = {};
    this.groups = new Map();
    this.reset();
  }

  add(name, recording) {
    // Remove the preview's fixed left/right placement. The HRTF supplies both
    // ears at playback time, including elevation and front/back differences.
    const mono = this.ctx.createBuffer(1, recording.length, recording.sampleRate);
    const out = mono.getChannelData(0);
    for (let i = 0; i < recording.numberOfChannels; i++) {
      const channel = recording.getChannelData(i);
      for (let j = 0; j < out.length; j++) out[j] += channel[j] / recording.numberOfChannels;
    }
    this.clips.set(name, mono);
  }

  reset() {
    this.fade(this.solo);
    this.fade(this.crowd);
    this.crowd = this.solo = null;
    this.scanIn = this.callAt = this.switchAt = 0;
  }

  fade(v) {
    if (!v) return;
    const t = this.ctx.currentTime;
    v.gain.gain.setTargetAtTime(0, t, .06);
    v.source.stop(t + .3);
  }

  start(name, point) {
    const ctx = this.ctx, buffer = this.clips.get(name);
    if (!buffer) return null;
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    const gain = ctx.createGain(), pan = ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.rolloffFactor = 0; // Distance is handled together with obstruction below.
    gain.gain.value = 0;
    filter.type = 'lowpass';
    source.buffer = buffer;
    const rate = source.playbackRate.value = .94 + Math.random() * .12;
    source.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(this.master);
    let from = 0, to = buffer.duration;
    const cuts = CALLS[name];
    if (cuts) {
      const last = this.last[name];
      let i = Math.floor(Math.random() * (cuts.length - (last === undefined ? 0 : 1)));
      if (last !== undefined && i >= last) i++;
      this.last[name] = i;
      [from, to] = cuts[i];
    }
    const v = { source, filter, gain, pan, name, ...point, end: ctx.currentTime + (to - from) / rate };
    source.onended = () => {
      source.disconnect(); filter.disconnect(); gain.disconnect(); pan.disconnect();
      if (this.solo === v) this.solo = null;
      if (this.crowd === v) this.crowd = null;
    };
    source.start(ctx.currentTime, from, to - from);
    return v;
  }

  // Group nearby bodies in world space. A distant siege on the other side of
  // the map and zombies around another player contribute no local sound.
  scan(cam, world, population) {
    const now = this.ctx.currentTime, groups = this.groups;
    groups.clear();
    let choice = null, best = Infinity, following = false;
    population.forInfected(cam.x, cam.z, CROWD_RANGE, (id, x, y, z, active) => {
      const d2 = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2;
      if (d2 > CROWD_RANGE * CROWD_RANGE) return;
      const voice = this.solo;
      if (voice && id === voice.id && (x - voice.x) ** 2 + (y - voice.y) ** 2 + (z - voice.z) ** 2 < 36) {
        voice.x = x; voice.y = y; voice.z = z;
        following = true;
      }
      if (!voice && now >= this.callAt && d2 < SOLO_RANGE * SOLO_RANGE) {
        const cost = (d2 + 12) * (.6 + Math.random()) * (active ? .6 : 1);
        if (cost < best) { best = cost; choice = { id, x, y, z, active }; }
      }
      const key = Math.floor(x / 32) + 512 * Math.floor(z / 32) + 262144 * Math.floor(y / 24);
      let group = groups.get(key);
      if (!group) groups.set(key, group = { x: 0, y: 0, z: 0, n: 0, active: 0 });
      group.x += x; group.y += y; group.z += z; group.n++;
      if (active) group.active++;
    });
    if (this.solo && !following) { this.fade(this.solo); this.solo = null; }
    if (choice) {
      this.solo = this.start(choice.active ? 'lunge' : 'breath', choice);
      if (this.solo) this.callAt = this.solo.end + (choice.active ? .25 : 1.1) * (1 + Math.random());
    }
    let cluster = null, strength = 0;
    for (const g of groups.values()) {
      if (g.n < 6) continue;
      g.x /= g.n; g.y /= g.n; g.z /= g.n;
      g.dist = Math.hypot(g.x - cam.x, g.y - cam.y, g.z - cam.z);
      // Prefer the current group when two crowds have similar strength.
      const old = this.crowd;
      const tracking = old && Math.hypot(old.x - g.x, old.y - g.y, old.z - g.z) < 15;
      const score = Math.sqrt(Math.min(100, g.n + g.active)) * (tracking ? 1.3 : 1) / (20 + g.dist);
      if (score > strength) { strength = score; cluster = g; }
    }
    if (!cluster) {
      this.fade(this.crowd); this.crowd = null;
    } else {
      const g = cluster, old = this.crowd;
      const name = g.dist < 22 ? 'breach' : g.dist < 65 && g.active ? 'approach' : 'overpass';
      const moved = old && Math.hypot(old.x - g.x, old.y - g.y, old.z - g.z) > 25;
      if (!old || moved || now >= old.end - .35 || (old.name !== name && now >= this.switchAt)) {
        this.fade(old);
        this.crowd = this.start(name, g);
        this.switchAt = now + 1.5;
      } else Object.assign(old, g);
    }
    for (const v of [this.solo, this.crowd]) {
      if (!v) continue;
      const dx = v.x - cam.x, dy = v.y - cam.y, dz = v.z - cam.z, d = Math.hypot(dx, dy, dz);
      const blocked = d > 1 && world.raycast(cam.x, cam.y, cam.z, dx / d, dy / d, dz / d, d - .5, true);
      const crowd = v === this.crowd;
      const level = crowd ? .82 * (1 + Math.min(1, v.n / 45)) : 1.6;
      const volume = level * (blocked ? .48 : 1) * distanceGain(d, crowd);
      v.gain.gain.setTargetAtTime(volume, now, crowd ? .16 : .035);
      v.filter.frequency.setTargetAtTime(blocked ? 840 : 16000 / (1 + d * .045), now, .04);
    }
  }

  update(dt, cam, world, population) {
    if (!this.clips.size) return;
    if ((this.scanIn -= dt) <= 0) {
      this.scanIn = .14;
      this.scan(cam, world, population);
    }
    if (!this.solo && !this.crowd) return;
    // Project onto camera right, up and back. Web Audio faces -Z by default.
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const t = this.ctx.currentTime;
    for (const v of [this.solo, this.crowd]) {
      if (!v) continue;
      const x = v.x - cam.x, y = v.y - cam.y, z = v.z - cam.z, back = z * c - x * s;
      v.pan.positionX.setTargetAtTime(x * c + z * s, t, .025);
      v.pan.positionY.setTargetAtTime(y * cp + back * sp, t, .025);
      v.pan.positionZ.setTargetAtTime(back * cp - y * sp, t, .025);
    }
  }
}
