// Web Audio: tonal layers, coloured noise, stereo placement and a short room response.
export class AudioScene {
  constructor() {
    this.vol = 0.55;
    this.timers = {};
  }
  start() {
    if (this.c) {
      this.c.resume();
      return;
    }
    const c = (this.c = new AudioContext()),
      bus = (this.bus = c.createGain()),
      wet = c.createGain(),
      imp = c.createConvolver(),
      lim = c.createDynamicsCompressor();
    this.setVolume(this.vol);
    bus.connect(lim);
    lim.connect(c.destination);
    wet.gain.value = 0.24;
    imp.connect(wet);
    wet.connect(bus);
    this.reverb = imp;
    function buffer(seconds, decay) {
      let b = c.createBuffer(2, Math.floor(c.sampleRate * seconds), c.sampleRate);
      for (let k = 0; k < 2; k++) {
        let p = b.getChannelData(k);
        for (let i = 0; i < p.length; i++) p[i] = (Math.random() * 2 - 1) * (1 - i / p.length) ** decay;
      }
      return b;
    }
    imp.buffer = buffer(1.92, 4);
    this.noise = buffer(3, 0);
    for (let freq of [36.8, 55, 55.39, 110.1]) {
      let src = c.createOscillator(),
        amp = c.createGain();
      amp.gain.value = freq < 58 ? 0.034 : 0.008;
      src.frequency.value = freq;
      src.connect(amp).connect(bus);
      src.start();
    }
    let wind = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain();
    wind.buffer = this.noise;
    wind.loop = true;
    b.type = 'lowpass';
    b.frequency.value = 310;
    a.gain.value = 0.074;
    wind.connect(b).connect(a).connect(bus);
    wind.start();
  }
  setVolume(v) {
    this.vol = v;
    if (this.bus) this.bus.gain.setTargetAtTime(v, this.c.currentTime, 0.035);
  }
  play(kind, vol = 1, pan = 0) {
    if (!this.c || vol < 0.006) return;
    const c = this.c,
      t = c.currentTime;
    const note = (freq, end, dur, amp, delay = 0, type = 'sine', rise = 0.009) => {
      let q = t + delay,
        n = type === 'noise',
        s = n ? c.createBufferSource() : c.createOscillator(),
        v = c.createGain(),
        p = c.createStereoPanner(),
        b = c.createBiquadFilter();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      if (n) {
        s.buffer = this.noise;
        b.type = 'bandpass';
        b.Q.value = 1.38;
        s.connect(b).connect(v);
      } else {
        s.type = type;
        s.connect(v);
      }
      let f = (n ? b : s).frequency;
      f.setValueAtTime(freq, q);
      f.exponentialRampToValueAtTime(end, q + dur);
      v.gain.setValueAtTime(0.00001, q);
      v.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * amp), q + rise);
      v.gain.exponentialRampToValueAtTime(0.00001, q + dur + rise);
      v.connect(p);
      p.connect(this.bus);
      p.connect(this.reverb);
      s.start(q);
      s.stop(q + dur + rise + 0.02);
    };
    let r = 0.91 + Math.random() * 0.21;
    switch (kind) {
      case 'step':
      case 'land':
      case 'stalk': {
        let a = kind === 'step' ? 0.53 : 1;
        note(107 * r, 38, 0.235, a * 0.33);
        note(290 * r, 104, 0.246, a * 0.46, 0.007, 'noise');
        note(1260 * r, 640, 0.139, a * 0.18, 0.061, 'noise');
        if (kind === 'stalk') note(158, 54, 0.8, 0.058, 0.1, 'triangle');
        break;
      }
      case 'hurt':
        note(192, 42, 0.34, 0.52);
        note(1620, 170, 0.45, 0.52, 0, 'noise');
        note(528, 176, 0.56, 0.16, 0.09, 'noise', 0.14);
        break;
      case 'drag':
        note(230, 38, 0.8, 0.65);
        note(1490, 86, 0.92, 0.63, 0.01, 'noise');
        note(304, 67, 0.93, 0.17, 0.03, 'triangle');
        break;
      case 'switch':
        note(3030, 770, 0.044, 0.19, 0, 'noise');
        note(750, 132, 0.075, 0.139, 0.037, 'triangle');
        break;
      case 'drawer':
        note(880, 179, 0.48, 0.17, 0.016, 'noise', 0.075);
        note(392, 205, 0.4, 0.047, 0.04, 'triangle', 0.069);
        note(144, 85, 0.14, 0.23, 0.36);
        note(366, 178, 0.34, 0.081, 0.72, 'noise');
        note(174, 73, 0.14, 0.16, 1.04);
        break;
      case 'medicine':
        note(1710, 1020, 0.13, 0.15, 0, 'noise');
        note(890, 228, 0.16, 0.095, 0.17, 'noise');
        note(410, 520, 0.39, 0.065, 0.26);
        break;
      case 'stun':
        note(160, 34, 0.64, 0.56);
        note(2420, 192, 0.73, 0.41, 0, 'noise');
        note(1850, 1390, 1.82, 0.043, 0.16);
        break;
      case 'wardrobe':
        note(440, 184, 0.34, 0.08, 0, 'triangle', 0.06);
        note(790, 92, 0.39, 0.24, 0.02, 'noise');
        note(136, 52, 0.26, 0.26, 0.39);
        break;
      case 'door':
      case 'climb':
        note(166, 55, 0.4, 0.15);
        note(530, 179, 0.85, 0.066, 0.037, 'triangle', 0.14);
        note(911, 384, 0.78, 0.08, 0.045, 'noise');
        note(79, 43, 0.38, 0.22, 0.5);
        break;
      case 'pick':
      case 'unlock':
      case 'rune':
        note(790, 744, 0.54, 0.074);
        note(1128, 1126, 1.15, 0.045, 0.086);
        note(2350, 600, 0.21, 0.24, 0, 'noise');
        break;
      case 'ring':
      case 'wrong':
        for (let i = 0; i < 3; i++) {
          note(891, 890, 0.52, 0.111, 0.14 * i);
          note(1661, 1650, 0.72, 0.05, 0.14 * i);
        }
        break;
      case 'breaker':
      case 'fall':
      case 'death':
      case 'wake':
      case 'spotted':
        note(87, 27, 2, 0.49);
        note(kind === 'death' ? 2000 : 560, 89, 1.6, 0.52, 0, 'noise');
        note(195, 56, 1.4, 0.138, 0.02, 'triangle');
        for (let i = 0; i < 6; i++) note(43 + Math.random() * 190, 32, 0.51, 0.19, 0.108 * i, 'noise');
        break;
      case 'won':
        for (let i = 0; i < 4; i++)
          note([220, 277, 330, 494][i], 221 + i * 56, 3, 0.093, i * 0.24, 'sine', 0.32);
        break;
      case 'breath':
        note(885, 303, 1.42, 0.075, 0, 'noise', 0.44);
        note(304, 801, 1.06, 0.06, 1.04, 'noise', 0.36);
        break;
      case 'beat':
        note(83, 42, 0.288, 0.29);
        note(77, 43, 0.227, 0.225, 0.18);
        break;
      case 'knock':
        for (let i = 0; i < 3; i++) {
          note(119, 66, 0.33, 0.225, i * 0.38);
          note(371, 101, 0.34, 0.28, i * 0.38, 'noise');
        }
        break;
      case 'chime':
        for (let f of [219, 337, 449, 667]) note(f * r, f * r, 3, 0.04, 0.01, 'sine', 0.073);
        break;
      case 'tick':
        note(1790, 476, 0.086, 0.135, 0, 'noise');
        note(615, 520, 0.135, 0.042);
        break;
      case 'click':
      case 'note':
        note(2290, 641, 0.075, 0.17, 0, 'noise');
        note(309, 106, 0.083, 0.065);
        break;
    }
  }
  update(t, p, proximity, pan, area, menu) {
    if (!this.c) return;
    const every = (k, seconds, gain, side) => {
      if ((this.timers[k] || 0) < t) {
        this.timers[k] = t + seconds;
        this.play(k, gain, side);
      }
    };
    every('tick', 1, area === '长廊' || area === '钟房' || menu ? 0.69 : 0.14, -0.31);
    every('chime', 18 + Math.random() * 12, area === '画室' ? 0.95 : 0.25, 0.6);
    if (menu) return;
    if (['旧卧室', '餐厅', '收藏室', '书房'].includes(area))
      every('knock', 11 + Math.random() * 15, 0.76, p.x < 0 ? 0.87 : -0.87);
    if (p.san <= 20 && proximity <= 0.05) every('beat', 0.9 + p.san * 0.02, 0.52 - p.san * 0.013);
    if (proximity > 0.05) {
      every('beat', 1.16 - proximity * 0.66, proximity);
      every('stalk', 0.79 - proximity * 0.35, proximity * 0.91, pan);
    }
    every(
      'breath',
      p.speed > 3 ? 2.3 : 5.2,
      0.33 + proximity * 0.95 + (p.speed > 3 ? 0.48 : 0),
      pan * 0.2,
    );
  }
}
