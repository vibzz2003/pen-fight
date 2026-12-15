'use strict';
const SFX = (() => {
  let ac = null, master, noiseBuf, slideG, on = true;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    master = ac.createGain(); master.gain.value = on ? .7 : 0; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = .6;
    slideG = ac.createGain(); slideG.gain.value = 0; src.connect(f); f.connect(slideG); slideG.connect(master); src.start();
  }
  function noise(dur, freq, q, vol, type = 'bandpass', delay = 0) {
    if (!ac) return; const t = ac.currentTime + delay;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * .5, dur + .05);
  }
  function tone(freq, dur, vol, type = 'sine', to = 0, delay = 0) {
    if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
  }
  return {
    init, get on() { return on; }, setOn(v) { on = v; if (master) master.gain.value = v ? .7 : 0; },
    hit(v, metal) {
      const k = Math.min(1, v / 220);
      noise(.05, metal ? 4200 : 2600, 1.2, .5 * k + .05, 'bandpass');
      tone(metal ? 2100 + Math.random() * 500 : 900 + Math.random() * 300, metal ? .14 : .07, .2 * k + .03, metal ? 'triangle' : 'square');
    },
    fall() { noise(.1, 500, .8, .6); tone(160, .25, .4, 'sine', 60, .35); noise(.06, 3000, 1, .25, 'bandpass', .5); noise(.05, 3200, 1, .18, 'bandpass', .58); },
    click() { tone(900, .04, .08, 'triangle'); },
    whoosh(p) { noise(.25, 700 + p * 900, .5, .12 + .15 * p, 'bandpass'); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .35, .18, 'triangle', 0, i * .12)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, .4, .16, 'sawtooth', 0, i * .15)); },
    slide(speed) { if (slideG) slideG.gain.setTargetAtTime(Math.min(.09, speed / 3500), ac.currentTime, .05); },
  };
})();
