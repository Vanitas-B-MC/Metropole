'use strict';
/* Petits sons synthétisés (Web Audio), aucun fichier nécessaire */

const Audio2 = (() => {
  let ac = null, master = null, noiseBuf = null;
  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.22;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; }
  }
  const on = () => ac && (!G.city || G.city.options.sound !== false);
  function tone(f, t0, dur, type = 'square', vol = 0.25, f2) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(t0, dur, vol = 0.3, freq = 1200) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }
  function play(n) {
    if (!on()) return;
    const t = ac.currentTime;
    switch (n) {
      case 'click': tone(900, t, 0.05, 'triangle', 0.15); break;
      case 'road': tone(320, t, 0.06, 'square', 0.12); tone(480, t + 0.05, 0.06, 'square', 0.1); break;
      case 'zone': tone(520, t, 0.08, 'triangle', 0.18); tone(780, t + 0.06, 0.1, 'triangle', 0.14); break;
      case 'build': tone(392, t, 0.09, 'triangle', 0.22); tone(523, t + 0.08, 0.09, 'triangle', 0.2); tone(659, t + 0.16, 0.16, 'triangle', 0.2); break;
      case 'bulldoze': noise(t, 0.35, 0.35, 700); tone(90, t, 0.3, 'sawtooth', 0.12, 50); break;
      case 'error': tone(160, t, 0.18, 'square', 0.16, 120); break;
      case 'alarm': for (let k = 0; k < 3; k++) { tone(880, t + k * 0.3, 0.14, 'square', 0.1); tone(660, t + k * 0.3 + 0.15, 0.14, 'square', 0.1); } break;
      case 'fanfare': [523, 659, 784, 1047].forEach((f, k) => tone(f, t + k * 0.11, 0.25, 'triangle', 0.2)); break;
      case 'boom': noise(t, 1.4, 0.6, 400); tone(70, t, 1.0, 'sine', 0.5, 30); break;
      case 'whoosh': noise(t, 1.2, 0.2, 2500); break;
      case 'notify': tone(740, t, 0.08, 'sine', 0.15); tone(988, t + 0.08, 0.12, 'sine', 0.12); break;
    }
  }
  return { unlock, play };
})();
