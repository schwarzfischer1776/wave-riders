// All audio is synthesized locally. The water and wind have separate dynamics
// so that leaving the face of a wave is audible even without a jump cue.
const sat = n => Math.min(1, Math.max(0, n || 0));
const sweep = (param, value, now, lag = .07) => param.setTargetAtTime(value, now, lag);

function level(ctx, out, value = 0) {
  const n = ctx.createGain();
  n.gain.value = value;
  n.connect(out);
  return n;
}

function filter(ctx, out, type, hz, q) {
  const n = ctx.createBiquadFilter();
  n.type = type;
  n.frequency.value = hz;
  n.Q.value = q;
  n.connect(out);
  return n;
}

function pan(ctx, out, value = 0) {
  if (!ctx.createStereoPanner) return out;
  const n = ctx.createStereoPanner();
  n.pan.value = value;
  n.connect(out);
  return n;
}

// Different rates and start offsets decorrelate the six running noise bands.
function wash(ctx, out, buffer, type, hz, q, rate, stereo) {
  const side = pan(ctx, out, stereo);
  const gain = level(ctx, side);
  const filt = filter(ctx, gain, type, hz, q);
  const n = ctx.createBufferSource();
  n.buffer = buffer;
  n.loop = true;
  n.playbackRate.value = rate;
  n.connect(filt);
  n.start(0, Math.random() * buffer.duration);
  return { gain: gain.gain, freq: filt.frequency, side: side.pan };
}

export class SurfSound {
  constructor() {
    this.on = true;
    this.active = false;
    this.next = 0;
  }

  // Call synchronously from a key or pointer gesture, including unmute.
  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.build();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      this.failed = true;
      this.ctx?.close?.().catch(() => {});
      this.ctx = null;
    }
  }

  build() {
    const c = this.ctx;
    const root = this.master = level(c, c.destination, this.on ? .82 : 0);
    const bus = this.loop = level(c, filter(c, root, 'highpass', 38, 0));
    const count = Math.floor(c.sampleRate * 4.77);
    const white = this.white = c.createBuffer(1, count, c.sampleRate);
    const surf = this.surf = c.createBuffer(1, count, c.sampleRate);
    const w = white.getChannelData(0), b = surf.getChannelData(0);
    let low = 0, fizz = 0;
    for (let i = 0; i < count; i++) {
      const v = Math.random() * 2 - 1;
      low = .981 * low + .17 * v;
      // Microbursts of spray, with denser groups of droplets.
      fizz = Math.random() < .0016 ? Math.random() : fizz * .996;
      w[i] = v * (.5 + .68 * fizz);
      b[i] = low * .56 + v * .26;
    }
    this.left = wash(c, bus, surf, 'lowpass', 580, .5, .82, -.69);
    this.right = wash(c, bus, surf, 'lowpass', 640, .5, .94, .69);
    this.wind = wash(c, bus, surf, 'bandpass', 450, .69, 1.16, 0);
    this.spray = wash(c, bus, white, 'bandpass', 2700, .66, 1.02, 0);
    this.froth = wash(c, bus, white, 'bandpass', 980, .49, .73, -.18);
    this.roll = wash(c, bus, surf, 'bandpass', 158, 1.55, .66, .52);

    // Two slightly detuned banks give the engine a beating exhaust note.
    const motor = level(c, bus);
    this.engine = motor.gain;
    this.exhaust = filter(c, motor, 'lowpass', 530, 1);
    const harmonics = new Float32Array([0, .42, .96, .29, .66, .15, .41, .18, .24, .12, .17, .08, .11]);
    const wave = c.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
    this.rpm = [-.25, .25].map(x => {
      const n = c.createOscillator();
      n.setPeriodicWave(wave);
      n.frequency.value = 58;
      n.connect(pan(c, this.exhaust, x));
      n.start();
      return n.frequency;
    });
  }

  enabled(value) {
    this.on = !!value;
    if (this.ctx) sweep(this.master.gain, this.on ? .82 : 0, this.ctx.currentTime, .015);
  }

  update({ speed, steer, air, foam, tube, offshore, playing, time }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (!!playing !== this.active) {
      this.active = !!playing;
      sweep(this.loop.gain, this.active ? 1 : 0, now, this.active ? .06 : .014);
      this.next = 0;
    }
    if (!this.active || !this.on || now < this.next) return;
    this.next = now + .024;
    const t = Number.isFinite(time) ? time : now;
    const v = sat(speed / 53), bank = sat(Math.abs(steer));
    const wet = 1 - sat(air / .65), foamAmt = sat(foam), cave = sat(tube);
    const turn = bank * Math.sign(steer || 0);
    const swell = .5 + .35 * Math.sin(t * 1.57) + .15 * Math.sin(t * 3.78 + 2.7);
    const chop = .83 + .1 * Math.sin(t * 19.3) + .07 * Math.cos(t * 11.6);
    const sea = (.064 + .071 * v + .048 * foamAmt + .05 * cave) * (.65 + .35 * wet);
    sweep(this.left.gain, sea * (.63 + .55 * swell), now);
    sweep(this.right.gain, sea * (.83 + .23 * Math.cos(t * 2.12)), now);
    sweep(this.left.freq, 270 + 610 * swell + 340 * v, now);
    sweep(this.right.freq, 360 + 260 * Math.cos(t * 1.79) + 360 * v, now);
    sweep(this.wind.freq, 190 + 530 * v + 80 * swell, now);
    sweep(this.wind.gain, (.024 + .15 * v * v + .064 * (1 - wet)) * chop, now);
    sweep(this.spray.gain, wet * (.033 + .088 * v + (offshore ? .135 : .205) * bank) * chop, now, .036);
    sweep(this.spray.freq, 1500 + v * 1900 + bank * 1280, now);
    if (this.spray.side) sweep(this.spray.side, -.74 * turn, now, .05);
    if (this.wind.side) sweep(this.wind.side, turn * .35, now);
    sweep(this.froth.gain, wet * (.046 + .21 * foamAmt + .086 * cave) * (.74 + .26 * swell), now);
    sweep(this.roll.freq, 145 + 80 * swell + 145 * cave, now);
    sweep(this.roll.gain, (.033 + .22 * cave + .08 * foamAmt) * (.74 + .26 * wet), now);
    sweep(this.engine, offshore ? .076 + .075 * v : 0, now, .045);
    if (offshore) {
      const revs = (33 + 77 * v) * (1 + .14 * (1 - wet)) + 1.2 * Math.sin(t * 4.2);
      sweep(this.rpm[0], revs, now, .12);
      sweep(this.rpm[1], revs * 1.016, now, .12);
      sweep(this.exhaust.frequency, 270 + 460 * v + 180 * (1 - wet), now);
    }
  }

  hit(kind) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const pulse = (from, to, dur, vol, delay = 0, noise = false, side = 0) => {
      const at = t + delay;
      const env = level(c, pan(c, this.master, side));
      const g = env.gain;
      g.setValueAtTime(.0001, at);
      g.linearRampToValueAtTime(vol, at + Math.min(.012, dur * .1));
      g.exponentialRampToValueAtTime(.0001, at + dur);
      const src = noise ? c.createBufferSource() : c.createOscillator();
      let pitch;
      if (noise) {
        const f = filter(c, env, 'bandpass', from, .68);
        pitch = f.frequency;
        src.buffer = from < 600 ? this.surf : this.white;
        src.connect(f);
      } else {
        pitch = src.frequency;
        src.connect(env);
      }
      pitch.setValueAtTime(from, at);
      pitch.exponentialRampToValueAtTime(to, at + dur * .85);
      src.start(at);
      src.stop(at + dur + .01);
    };
    const chime = (notes, step, vol) => notes.forEach((f, i) => {
      pulse(f, f * 1.002, .33, vol, i * step);
      pulse(f * 2.004, f * 2, .14, vol * .22, i * step);
    });
    switch (kind) {
      case 'click': pulse(640, 450, .075, .085); break;
      case 'start': chime([392, 587.33, 783.99], .065, .095); break;
      case 'pass': chime([783.99, 1174.66], .05, .079); break;
      case 'perfect': chime([659.25, 987.77, 1318.51], .059, .1); break;
      case 'barrel':
        pulse(260, 850, .78, .34, 0, true, .6);
        chime([493.88, 587.33, 987.77], .068, .101);
        break;
      case 'jump': pulse(920, 4200, .36, .29, 0, true); break;
      case 'land':
        pulse(380, 94, .44, .42, 0, true);
        pulse(3550, 620, .65, .34, .018, true, -.4);
        pulse(2700, 380, .73, .32, .04, true, .4);
        break;
      case 'swallowed':
        pulse(1200, 98, 1.15, .55, 0, true, -.4);
        pulse(4800, 470, .68, .47, .04, true, .4);
        pulse(180, 51, .92, .35, .12, true);
        break;
      case 'tumble':
        pulse(310, 97, .24, .24, 0, true);
        pulse(3100, 620, .52, .31, .035, true);
        break;
      case 'graze':
        pulse(310, 154, .065, .10);
        pulse(1100, 400, .09, .09, 0, true);
        break;
      case 'strike':
        pulse(173, 64, .16, .21);
        pulse(1850, 260, .32, .32, 0, true);
        break;
      case 'impact':
        pulse(144, 43, .29, .26);
        pulse(500, 120, .82, .48, 0, true);
        pulse(4800, 320, .9, .46, .04, true);
        break;
      case 'over': chime([392, 329.63, 246.94, 196], .13, .12); break;
    }
  }
}
