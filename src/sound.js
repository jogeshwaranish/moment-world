// Music and nature sounds, made on the spot by the browser. No recordings.
// Music: a mood picks the scale, the chords and how busy it is; the tune is
// drawn from the chords with a seeded dice roll, so a moment keeps its own song.
import { random } from './shapes.js';

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
const KEYS = { C: 48, 'C#': 49, Db: 49, D: 50, 'D#': 51, Eb: 51, E: 52, F: 53, 'F#': 54, Gb: 54, G: 43, 'G#': 44, Ab: 44, A: 45, 'A#': 46, Bb: 46, B: 47 };
export const MOODS = {
  calm: { scale: 'major', chords: [0, 2, 3, 0, 5, 3, 1, 4], tempo: 66, pick: [0, 2, 3, 4, 1, 3, 4, 2], tune: 0.34, pad: 0.5, lead: 'guitar' },
  tender: { scale: 'major', chords: [0, 4, 5, 3, 0, 4, 3, 3], tempo: 60, pick: [0, -1, 2, 3, 4, -1, 3, 2], tune: 0.45, pad: 0.7, lead: 'piano' },
  joyful: { scale: 'major', chords: [0, 3, 4, 0, 5, 3, 4, 4], tempo: 108, pick: [0, 2, 4, 3, 1, 2, 4, 3], tune: 0.62, pad: 0.35, beat: 1, lead: 'guitar' },
  wistful: { scale: 'minor', chords: [0, 5, 2, 6, 0, 3, 5, 4], tempo: 68, pick: [0, 2, 3, 4, 3, 2, 3, 2], tune: 0.42, pad: 0.65, lead: 'piano' },
  lonely: { scale: 'minor', chords: [0, 0, 5, 5, 3, 3, 0, 4], tempo: 54, pick: [0, -1, -1, 3, -1, 2, -1, -1], tune: 0.3, pad: 0.8, lead: 'piano' },
  awe: { scale: 'lydian', chords: [0, 1, 0, 4, 5, 1, 0, 0], tempo: 58, pick: [0, 2, 4, 3, 4, 2, 4, 3], tune: 0.3, pad: 1, lead: 'bells' },
  tense: { scale: 'minor', chords: [0, 0, 1, 0, 5, 1, 4, 4], tempo: 76, pick: [0, 0, 2, 0, 1, 0, 2, 0], tune: 0.2, pad: 0.9, lead: 'piano' },
  triumphant: { scale: 'major', chords: [0, 3, 5, 4, 0, 3, 4, 0], tempo: 92, pick: [0, 2, 3, 4, 0, 2, 3, 4], tune: 0.6, pad: 1, beat: 1, lead: 'piano' },
};
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function noise(ac, seconds, tilt = 0) {
  const b = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate), d = b.getChannelData(0), rnd = random(99);
  let low = 0;
  for (let i = 0; i < d.length; i++) { const w = rnd() * 2 - 1; low += (w - low) * (tilt ? 0.035 : 1); d[i] = tilt ? low * 5 : w; }
  // Blend the end into the start so the loop has no click.
  const n = Math.min(4000, d.length >> 2);
  for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); }
  return b;
}
const loop = (ac, buffer) => { const s = ac.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopEnd = buffer.duration - 0.09; s.start(); return s; };

class Band {
  constructor(ac, out) {
    this.ac = ac;
    this.gain = ac.createGain(); this.gain.gain.value = 2.6; this.gain.connect(out);
    const seconds = 3.4, ir = ac.createBuffer(2, ac.sampleRate * seconds, ac.sampleRate), rnd = random(17);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { const k = i / d.length; low += ((rnd() * 2 - 1) - low) * (0.55 - 0.48 * k); d[i] = low * (1 - k) ** 3.2; } }
    this.hall = ac.createConvolver(); this.hall.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.5; this.hall.connect(wet); wet.connect(this.gain);
    this.dry = ac.createGain(); this.dry.connect(this.gain);
    this.cache = new Map();
  }
  // A plucked string: a burst of noise going round a short loop, losing brightness each lap.
  string(midi) {
    const key = 's' + midi;
    if (!this.cache.has(key)) {
      const sr = this.ac.sampleRate, period = sr / hz(midi) - 0.5, n = Math.floor(period), frac = period - n, b = this.ac.createBuffer(1, Math.floor(sr * 3.4), sr), d = b.getChannelData(0), rnd = random(midi * 7);
      const ring = new Float32Array(n + 1); let low = 0;
      for (let i = 0; i <= n; i++) { low += ((rnd() * 2 - 1) - low) * 0.42; ring[i] = low; }
      const lose = 0.9968 - Math.max(0, midi - 60) * 0.00012; let p = 0, last = 0;
      for (let i = 0; i < d.length; i++) { const a = ring[p], z = ring[(p + 1) % (n + 1)], v = a * (1 - frac) + z * frac; d[i] = v; ring[p] = (v * 0.5 + last * 0.5) * lose; last = v; p = (p + 1) % (n + 1); }
      for (let i = 0; i < 4000; i++) d[d.length - 1 - i] *= i / 4000;
      this.cache.set(key, b);
    }
    return this.cache.get(key);
  }
  // A soft piano: a stack of pure tones, the high ones dying away first.
  keys(midi) {
    const key = 'k' + midi;
    if (!this.cache.has(key)) {
      const sr = this.ac.sampleRate, f = hz(midi), b = this.ac.createBuffer(1, Math.floor(sr * 3.8), sr), d = b.getChannelData(0);
      for (let h = 1; h <= 8; h++) {
        const w = (2 * Math.PI * f * h * Math.sqrt(1 + 0.0004 * h * h)) / sr; if (w > 2.4) break;
        const amp = 0.34 / h ** 1.75, fall = Math.exp(-(0.75 + h * 0.62 + midi * 0.012) / sr), c = 2 * Math.cos(w); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), e = amp;
        for (let i = 0; i < d.length; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; d[i] += y * e; e *= fall; }
      }
      const rise = Math.floor(sr * 0.006); for (let i = 0; i < rise; i++) d[i] *= i / rise;
      for (let i = 0; i < 6000; i++) d[d.length - 1 - i] *= i / 6000;
      this.cache.set(key, b);
    }
    return this.cache.get(key);
  }
  note(kind, midi, at, loud, pan = 0, send = 0.5) {
    const ac = this.ac, g = ac.createGain(), p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.dry);
    const s = ac.createGain(); s.gain.value = send; p.connect(s); s.connect(this.hall);
    if (kind === 'bells') {
      const a = ac.createOscillator(), m = ac.createOscillator(), mg = ac.createGain(); a.frequency.value = hz(midi + 12); m.frequency.value = hz(midi + 12) * 2.76; mg.gain.setValueAtTime(hz(midi + 12) * 0.9, at); mg.gain.exponentialRampToValueAtTime(1, at + 1.3);
      m.connect(mg); mg.connect(a.frequency); a.connect(g); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud * 0.17, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0002, at + 2.8);
      a.start(at); m.start(at); a.stop(at + 2.9); m.stop(at + 2.9);
    } else { const b = ac.createBufferSource(); b.buffer = kind === 'piano' ? this.keys(midi) : this.string(midi); g.gain.value = loud * (kind === 'piano' ? 0.72 : 0.5); b.connect(g); b.start(at); }
  }
  // Slow strings: a few slightly out-of-tune voices behind a soft filter.
  pad(notes, at, long, loud) {
    const ac = this.ac, f = ac.createBiquadFilter(), g = ac.createGain(), send = ac.createGain(); f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.setValueAtTime(420, at); f.frequency.linearRampToValueAtTime(980, at + long * 0.55); f.frequency.linearRampToValueAtTime(480, at + long + 1.4);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + Math.min(1.6, long * 0.5)); g.gain.setValueAtTime(loud, at + long * 0.8); g.gain.linearRampToValueAtTime(0, at + long + 1.4);
    f.connect(g); g.connect(this.dry); send.gain.value = 0.8; g.connect(send); send.connect(this.hall);
    for (const n of notes) for (const off of [-6, 5]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = off; o.connect(f); o.start(at); o.stop(at + long + 1.5); }
  }
  low(midi, at, long, loud) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz(midi); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.05); g.gain.exponentialRampToValueAtTime(0.001, at + long); o.connect(g); g.connect(this.dry); o.start(at); o.stop(at + long + 0.05); }
  brush(at, loud, high) { const ac = this.ac, b = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); b.buffer = this.hiss ??= noise(ac, 0.6); f.type = high ? 'highpass' : 'bandpass'; f.frequency.value = high ? 6500 : 210; f.Q.value = high ? 0.3 : 1.2; g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.0005, at + (high ? 0.09 : 0.2)); b.connect(f); f.connect(g); g.connect(this.dry); b.start(at, 0, 0.3); }

  begin(spec, at) {
    const m = (this.mood = MOODS[spec?.mood] ?? MOODS.calm);
    this.lead = ['guitar', 'piano', 'bells'].includes(spec?.lead) ? spec.lead : m.lead;
    this.root = KEYS[spec?.key] ?? 50; this.scale = SCALES[m.scale];
    this.beat = 60 / Math.min(Math.max(spec?.tempo ?? m.tempo, 40), 140);
    this.rnd = random([...`${spec?.mood}${spec?.key}${spec?.tempo}`].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) | 0);
    // One four-bar tune, used twice and answered once, so there is something to remember.
    const line = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, (_, i) => (this.rnd() < m.tune * (i === 0 ? 1.5 : 1) ? Math.floor(this.rnd() * 5) : -1)));
    const a = line(), b = line(); this.tune = [a, a, b, a].flat();
    this.bar = 0; this.next = at;
  }
  tone(step, octave = 0) { const n = this.scale.length; return this.root + this.scale[((step % n) + n) % n] + 12 * (Math.floor(step / n) + octave); }
  // Write out every bar that starts before the given time.
  writeUntil(time) {
    while (this.next < time) {
      const { mood: m, beat, bar, next: at } = this, c = m.chords[bar % m.chords.length], long = beat * 4, round = Math.floor(bar / 8);
      const rise = Math.min(1, 0.55 + bar * 0.08), human = () => (this.rnd() - 0.5) * 0.016;
      const tones = [c, c + 4, c + 7, c + 9, c + 11];
      this.pad([this.tone(c), this.tone(c + 4), this.tone(c + 9), this.tone(c + 8, 0)], at, long, 0.0125 * m.pad * rise);
      this.low(this.tone(c, -1), at, long * 0.9, 0.11 * rise);
      m.pick.forEach((k, i) => { if (k < 0 || (round === 0 && bar < 2 && i % 2)) return; this.note(this.lead === 'bells' ? 'piano' : this.lead, this.tone(tones[k]), at + i * beat * 0.5 + human(), (i === 0 ? 0.62 : 0.4) * rise * (0.85 + this.rnd() * 0.3), k * 0.13 - 0.25, 0.35); });
      if (bar >= 4) this.tune[bar % 16].forEach((k, i) => { if (k < 0) return; const step = [c + 7, c + 9, c + 11, c + 8, c + 14][k]; this.note(this.lead === 'guitar' && round % 2 ? 'piano' : this.lead === 'piano' && round % 2 ? 'bells' : this.lead, this.tone(step, 1), at + i * beat + human(), 0.46, 0.22, 0.75); });
      if (m.beat && bar >= 4) for (let i = 0; i < 8; i++) { if (i % 4 === 0) this.brush(at + i * beat * 0.5, 0.42); if (i % 2) this.brush(at + i * beat * 0.5, 0.028, true); }
      this.bar++; this.next += long;
    }
  }
}

export const NATURE = ['wind', 'rain', 'waves', 'fire', 'birds', 'crickets', 'stream', 'city'];
function nature(ac, out, name, loud) {
  const g = ac.createGain(); g.gain.value = 0; g.connect(out);
  const stops = [], filter = (type, f, q = 0.6) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const drift = (param, base, amount, every) => { const o = ac.createOscillator(), k = ac.createGain(); param.value = base; o.frequency.value = 1 / every; k.gain.value = amount; o.connect(k); k.connect(param); o.start(); stops.push(o); };
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  let timer;
  const often = (f, lo, hi) => { let next = ac.currentTime + 0.2; timer = setInterval(() => { while (next < ac.currentTime + 0.6) { f(next); next += lo + Math.random() * (hi - lo); } }, 200); };
  const hiss = (seconds, tilt) => { const s = loop(ac, noise(ac, seconds, tilt)); stops.push(s); return s; };
  if (name === 'wind') { const f = filter('bandpass', 420, 0.55), v = ac.createGain(); drift(f.frequency, 400, 170, 11); drift(v.gain, 0.5, 0.3, 7.3); drift(v.gain, 0.5, 0.14, 3.1); chain(hiss(7, 1), f, v, g); const w = filter('bandpass', 880, 9), wv = ac.createGain(); drift(w.frequency, 860, 160, 8.7); drift(wv.gain, 0.05, 0.05, 13); chain(hiss(5), w, wv, g); }
  else if (name === 'rain') { chain(hiss(5), filter('highpass', 900), filter('lowpass', 6800), (() => { const v = ac.createGain(); drift(v.gain, 0.12, 0.02, 9); return v; })(), g); chain(hiss(4, 1), filter('lowpass', 400), (() => { const v = ac.createGain(); v.gain.value = 0.3; return v; })(), g); }
  else if (name === 'waves') { const f = filter('lowpass', 900), v = ac.createGain(); drift(v.gain, 0.4, 0.3, 9.5); drift(f.frequency, 900, 520, 9.5); chain(hiss(7, 1), f, v, g); const h = ac.createGain(); drift(h.gain, 0.02, 0.02, 9.5); chain(hiss(5), filter('highpass', 2400), h, g); }
  else if (name === 'stream') { const f = filter('bandpass', 1100, 0.5), v = ac.createGain(); drift(f.frequency, 1100, 260, 0.9); drift(v.gain, 0.17, 0.03, 2.3); chain(hiss(6), f, v, g); }
  else if (name === 'city') { const v = ac.createGain(); drift(v.gain, 0.6, 0.2, 17); chain(hiss(7, 1), filter('lowpass', 230), v, g); }
  else if (name === 'fire') { const v = ac.createGain(); drift(v.gain, 0.35, 0.12, 2.7); chain(hiss(5, 1), filter('lowpass', 320), v, g); const pop = noise(ac, 0.2); often((t) => { const s = ac.createBufferSource(), e = ac.createGain(), k = 0.05 + Math.random() ** 3 * 0.5; s.buffer = pop; e.gain.setValueAtTime(k, t); e.gain.exponentialRampToValueAtTime(0.0005, t + 0.012 + Math.random() * 0.05); chain(s, filter('bandpass', 1500 + Math.random() * 3500, 1.2), e, g); s.start(t, Math.random() * 0.1, 0.09); }, 0.03, 0.3); }
  else if (name === 'birds') often((t) => { const n = 2 + Math.floor(Math.random() * 4), f = 2300 + Math.random() * 2200, p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(g); for (let i = 0; i < n; i++) { const o = ac.createOscillator(), e = ac.createGain(), a = t + i * (0.11 + Math.random() * 0.05); o.frequency.setValueAtTime(f * (1 + Math.random() * 0.12), a); o.frequency.exponentialRampToValueAtTime(f * (0.78 + Math.random() * 0.5), a + 0.08); e.gain.setValueAtTime(0, a); e.gain.linearRampToValueAtTime(0.05, a + 0.015); e.gain.exponentialRampToValueAtTime(0.0004, a + 0.1); o.connect(e); e.connect(p); o.start(a); o.stop(a + 0.12); } }, 1, 4.5);
  else if (name === 'crickets') for (const [f, r, every] of [[4350, 27, 1.15], [4820, 31, 1.52]]) { const o = ac.createOscillator(), a = ac.createGain(), v = ac.createGain(); o.frequency.value = f; drift(a.gain, 0.5, 0.5, 1 / r); drift(v.gain, 0.008, 0.012, every); o.start(); stops.push(o); chain(o, a, v, g); }
  g.gain.setTargetAtTime(loud, ac.currentTime, 0.9);
  return { name, set: (v) => g.gain.setTargetAtTime(v, ac.currentTime, 0.4), stop() { clearInterval(timer); g.gain.setTargetAtTime(0, ac.currentTime, 0.35); setTimeout(() => { for (const s of stops) s.stop(); g.disconnect(); }, 2200); } };
}

export class Sound {
  constructor() { this.volume = { music: 0.8, nature: 0.7 }; this.on = true; this.playing = []; }
  // Browsers only allow sound after the person has clicked something.
  wake() {
    if (!this.ac) {
      const ac = (this.ac = new AudioContext()), squash = ac.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 3;
      this.master = ac.createGain(); this.master.gain.value = this.on ? 1 : 0; this.master.connect(squash); squash.connect(ac.destination);
      for (const k of ['music', 'nature', 'voice']) { this[k] = ac.createGain(); this[k].gain.value = this.volume[k] ?? 1; this[k].connect(this.master); }
    }
    return this.ac.resume();
  }
  play(spec, sounds = []) {
    if (!this.ac) return;
    this.setMusic(spec); this.setNature(sounds);
  }
  setMusic(spec) {
    if (!this.ac) return;
    clearInterval(this.timer);
    if (this.band) { const old = this.band; old.gain.gain.setTargetAtTime(0, this.ac.currentTime, 0.5); setTimeout(() => old.gain.disconnect(), 3500); this.band = null; }
    if (!spec || spec.mood === 'none') return;
    const band = (this.band = new Band(this.ac, this.music));
    band.begin(spec, this.ac.currentTime + 0.25);
    const write = () => band.writeUntil(this.ac.currentTime + 1.6);
    write(); this.timer = setInterval(write, 300);
  }
  setNature(sounds) {
    if (!this.ac) return;
    const want = new Map(sounds.map((s) => [s.name, s.loud ?? 0.5]));
    this.playing = this.playing.filter((p) => { if (want.has(p.name)) { p.set(want.get(p.name)); want.delete(p.name); return true; } p.stop(); return false; });
    for (const [name, loud] of want) if (NATURE.includes(name)) this.playing.push(nature(this.ac, this.nature, name, loud));
  }
  setVolume(k, v) { this.volume[k] = v; this[k]?.gain.setTargetAtTime(v, this.ac.currentTime, 0.1); }
  setOn(on) { this.on = on; this.master?.gain.setTargetAtTime(on ? 1 : 0, this.ac.currentTime, 0.12); }
  // The user's own voice, with the music stepping back while they speak.
  async speak(url, onEnd) {
    this.hush();
    const data = await (await fetch(url)).arrayBuffer(), buffer = await this.ac.decodeAudioData(data), s = (this.talking = this.ac.createBufferSource());
    s.buffer = buffer; s.connect(this.voice); s.start(this.ac.currentTime + 1.2);
    this.music.gain.setTargetAtTime(this.volume.music * 0.38, this.ac.currentTime + 0.6, 0.5); this.nature.gain.setTargetAtTime(this.volume.nature * 0.45, this.ac.currentTime + 0.6, 0.5);
    s.onended = () => { if (this.talking === s) { this.hush(); onEnd?.(); } };
    return buffer.duration + 1.2;
  }
  hush() {
    if (this.talking) { const s = this.talking; this.talking = null; try { s.stop(); } catch { /* not started yet */ } }
    if (this.ac) for (const k of ['music', 'nature']) this[k].gain.setTargetAtTime(this.volume[k], this.ac.currentTime, 0.8);
  }
}

// Renders music to samples without playing it, for checking levels.
export async function renderMusic(spec, seconds = 45) {
  const ac = new OfflineAudioContext(2, 44100 * seconds, 44100), g = ac.createGain(); g.gain.value = 0.8; g.connect(ac.destination);
  const band = new Band(ac, g); band.begin(spec, 0.1); band.writeUntil(seconds);
  const b = await ac.startRendering();
  return [b.getChannelData(0), b.getChannelData(1)];
}
