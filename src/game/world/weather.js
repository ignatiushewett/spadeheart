// Weather: long spells of dry, drizzle and downpour, sliding into one another. Aimed at roughly
// 60% dry, 25% light rain and 15% pouring across a long session. Wind and gusts rise with the rain.
// Inside a downpour the thunder comes and goes. Mostly there is the odd bolt a long way off; then for a minute or so the storm is right
// overhead, the flashes a few seconds apart and the thunder close behind them, and then it moves on.
const rand = Math.random;
const OVERHEAD = [45, 95], LULL = [60, 150];      // how long each lasts, in seconds
const between = ([a, b]) => a + rand() * (b - a);

export const SPELLS = {
  dry: { share: .57, min: 340, max: 740, target: 0 },
  light: { share: .2, min: 220, max: 540, target: .3 },
  pour: { share: .23, min: 200, max: 460, target: .92 },
};

export class Weather {
  constructor() {
    this.spell = 'dry';
    this.timer = 90 + rand() * 300;
    this.rain = 0;
    this.wet = 0;
    this.time = rand() * 1000;
    this.windA = rand() * 6.283;
    this.windX = 0;
    this.windZ = 0;
    this.gust = 0;
    this.lightning = 0;
    this.boltT = 30;
    this.onThunder = null;
    this.calmStorm();
  }

  // No storm about. The first one is not long coming once it is really pouring.
  calmStorm() {
    this.overhead = false;
    this.stormT = 12 + rand() * 35;      // until it is overhead, or until it has moved on
    this.stormLen = 1;
    this.storm = 0;                      // how hard it is at it just now, 0 to 1
    this.strokes = [];                   // the rest of the flash there is now: when, and how bright
  }

  nextSpell() {
    let r = rand();
    for (const k of Object.keys(SPELLS)) {
      r -= SPELLS[k].share;
      if (r <= 0) return k;
    }
    return 'dry';
  }

  // The director's hand on the sky: this spell, for this long, starting now. It still takes a minute to roll in.
  cue(spell, seconds) {
    this.spell = spell;
    this.timer = seconds;
  }

  // Whatever the sky happens to be doing when you look at it, already under way.
  randomise() {
    this.spell = this.nextSpell();
    const s = SPELLS[this.spell];
    this.timer = s.min + rand() * (s.max - s.min);
    this.rain = s.target * (.7 + rand() * .25);
    this.wet = this.rain > .06 ? .35 + rand() * .55 : rand() < .3 ? rand() * .4 : 0;
    this.windA = rand() * 6.283;
    this.boltT = 12 + rand() * 40;
    this.calmStorm();
  }

  // Coming down in sheets, and has been for an hour: how a character's own story starts.
  downpour() {
    this.spell = 'pour';
    this.timer = 260 + rand() * 160;
    this.rain = .86 + rand() * .08;
    this.wet = .85;
    this.windA = rand() * 6.283;
    this.boltT = 14 + rand() * 12;
    this.calmStorm();
  }

  // A fresh start: the first thing you see of the city is a dry morning.
  clearSky() {
    this.spell = 'dry';
    this.timer = 90 + rand() * 300;
    this.rain = 0;
    this.wet = 0;
    this.lightning = 0;
    this.calmStorm();
  }

  update(dt) {
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.spell = this.nextSpell();
      const s = SPELLS[this.spell];
      this.timer = s.min + rand() * (s.max - s.min);
    }
    const t = this.time;
    // Bands of heavier and lighter rain move through inside a spell, so it never just sits at one level.
    const breath = .78 + .16 * Math.sin(t * .021) + .1 * Math.sin(t * .067 + 1.3) + .05 * Math.sin(t * .19);
    const want = SPELLS[this.spell].target * breath;
    this.rain += (want - this.rain) * Math.min(1, dt / (want > this.rain ? 55 : 80));
    if (this.rain < .004 && want === 0) this.rain = 0;
    this.wet += (this.rain > .06 ? (dt / 70) * Math.min(1, this.rain * 3) : -dt / 340);
    this.wet = Math.max(0, Math.min(1, this.wet));
    this.windA += (Math.sin(t * .013) * .05 + (rand() - .5) * .02) * dt;
    this.gust = .55 + .45 * Math.sin(t * .31) * Math.sin(t * .087 + 2);
    // Rain always comes with some wind behind it.
    const blow = (.12 + Math.min(1, this.rain * 6) * .3 + this.rain * .85) * (.7 + this.gust * .6) * (1 + this.storm * .3);
    this.windX = Math.cos(this.windA) * blow;
    this.windZ = Math.sin(this.windA) * blow;
    this.thunderstorm(dt);
  }

  thunderstorm(dt) {
    this.lightning = Math.max(0, this.lightning - dt * 5.5);
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const s = this.strokes[i];
      if ((s.t -= dt) <= 0) { this.lightning = Math.max(this.lightning, s.k); this.strokes.splice(i, 1); }
    }
    // Once it is overhead a lighter band of rain does not send it away.
    const heavy = this.rain > (this.overhead ? .45 : .62);
    if (heavy) {
      if ((this.stormT -= dt) <= 0) {
        this.overhead = !this.overhead;
        this.stormT = this.stormLen = between(this.overhead ? OVERHEAD : LULL);
        if (this.overhead) this.boltT = Math.min(this.boltT, 1 + rand() * 3);
      }
    } else if (this.overhead) { this.overhead = false; this.stormT = this.stormLen = between(LULL); }
    // It builds, is at its worst in the middle, and goes off again.
    const want = this.overhead ? .25 + .75 * Math.sin(Math.PI * Math.min(1, Math.max(0, this.stormT / this.stormLen))) : 0;
    this.storm += (want - this.storm) * Math.min(1, dt / 5);
    if (!heavy || (this.boltT -= dt) > 0) return;
    const k = this.storm;
    this.boltT = this.overhead ? Math.max(2.6, (10 - 6 * k) * (.5 + rand())) : 25 + rand() * 65;
    // Some of it never leaves the cloud: a dull flicker, and nothing to hear.
    if (this.overhead && rand() < .25) { this.flash(.28 + rand() * .2); return; }
    this.flash(.6 + rand() * .4);
    if (this.onThunder) this.onThunder(this.overhead ? .25 + (1 - k) * 1.6 + rand() * 1.5 : 1 + rand() * 3.2);
  }

  // A bolt is seldom one clean flash: it often comes again, dimmer, a moment later.
  flash(k) {
    this.lightning = Math.max(this.lightning, k);
    if (rand() < .65) this.strokes.push({ t: .11 + rand() * .12, k: k * (.45 + rand() * .3) });
  }

  // The sky you left is the sky you come back to, puddles and all.
  toSave() {
    return { spell: this.spell, timer: this.timer, rain: this.rain, wet: this.wet, time: this.time, windA: this.windA, boltT: this.boltT,
      overhead: this.overhead, stormT: this.stormT, stormLen: this.stormLen, storm: this.storm };
  }

  fromSave(d) {
    if (!d || !SPELLS[d.spell]) return;
    Object.assign(this, d);
  }

  // Share of time spent at each level over a long run: dry, light, pouring.
  static sample(seconds) {
    const w = new Weather();
    w.onThunder = null;
    const n = [0, 0, 0];
    for (let i = 0; i < seconds; i++) {
      w.update(1);
      if (w.rain < .08) n[0]++;
      else if (w.rain < .5) n[1]++;
      else n[2]++;
    }
    return n.map((v) => v / seconds);
  }
}
