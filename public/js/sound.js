let ctx = null;
let muted = false;
try { muted = localStorage.getItem('mudo') === '1'; } catch { /* sem armazenamento */ }

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('mudo', muted ? '1' : '0'); } catch { /* sem armazenamento */ }
  return muted;
}
export function unlock() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}

function note(from, to, dur, { type = 'triangle', at = 0, vol = 0.12 } = {}) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}
const tune = (notes, gap) => notes.forEach((f, i) => note(f, f, gap * 1.6, { at: i * gap }));

let alt = false;
export const sfx = {
  dot: () => { alt = !alt; note(alt ? 300 : 380, alt ? 420 : 280, 0.06, { vol: 0.08 }); },
  jump: () => note(260, 520, 0.11, { vol: 0.06 }),
  hit: () => note(210, 160, 0.05, { type: 'square', vol: 0.035 }),
  shot: () => note(700, 380, 0.05, { vol: 0.03 }),
  jar: () => tune([392, 523, 659], 0.07),
  ant: () => note(240, 1100, 0.22, { type: 'square', vol: 0.06 }),
  bonus: () => tune([659, 784, 1046], 0.07),
  life: () => tune([523, 659, 784, 1046], 0.09),
  die: () => note(520, 70, 0.9, { type: 'sawtooth', vol: 0.08 }),
  clear: () => tune([523, 659, 784, 659, 784, 1046], 0.1),
  win: () => tune([523, 523, 659, 784, 1046, 784, 1046], 0.13),
  over: () => tune([392, 330, 262], 0.18),
};
