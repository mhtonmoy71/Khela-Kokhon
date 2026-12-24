// নিলামের শব্দ: ব্রাউজারেই তৈরি (কোনো অডিও ফাইল নয়)
// • পটভূমির সুর: নরম প্যাড আর ধীর আর্পেজিও, উত্তেজনা বাড়লে (টাইমার কম, গোয়িং টোয়াইস) গতি বাড়ে
// • ছোট শব্দ: নতুন খেলোয়াড়, ডাক, গোয়িং ওয়ান্স/টোয়াইস, বিক্রি (হাতুড়ি + উল্লাস), অবিক্রীত
const KEY = "kk_auc_sound";
export const soundPref = () => localStorage.getItem(KEY) !== "0";
export const setSoundPref = (on) => localStorage.setItem(KEY, on ? "1" : "0");

let ctx = null, master = null, bed = null, bedTimer = null, tension = 0;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
  }
  return ctx;
}
export const audioReady = () => !!ctx && ctx.state === "running";
export async function unlock() { const c = ac(); if (c && c.state !== "running") { try { await c.resume(); } catch { /* ব্যবহারকারীর চাপ লাগবে */ } } return audioReady(); }

function tone(f, t, d, { type = "sine", g = 0.2, a = 0.01, to = null, dest = master } = {}) {
  const o = ctx.createOscillator(), v = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(v); v.connect(dest); o.start(t); o.stop(t + d + 0.05);
}
function noise(t, d, { g = 0.2, f = 1200, q = 0.8, type = "bandpass" } = {}) {
  const n = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * d), ctx.sampleRate), x = n.getChannelData(0);
  for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = n;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const v = ctx.createGain(); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(fl); fl.connect(v); v.connect(master); s.start(t); s.stop(t + d);
}

// ── পটভূমির সুর ──
const CHORDS = [[220, 277.18, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [196, 246.94, 311.13]]; // A, G, F, G(aug) ধাঁচ
export function startBed() {
  if (!ac() || bed) return;
  bed = ctx.createGain(); bed.gain.value = 0.0001; bed.connect(master);
  bed.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 2.5);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; lp.connect(bed);
  let step = 0, bar = 0, next = ctx.currentTime + 0.1;
  const tick = () => {
    if (!bed) return;
    const beat = 60 / (84 + tension * 36) / 2;              // আট ভাগের এক নোট
    while (next < ctx.currentTime + 0.4) {
      const ch = CHORDS[bar % CHORDS.length];
      if (step % 16 === 0) for (const f of ch) { tone(f / 2, next, beat * 16, { type: "triangle", g: 0.05, a: 0.6, dest: lp }); tone(f, next, beat * 16, { type: "sine", g: 0.035, a: 0.8, dest: lp }); }
      const arp = [0, 1, 2, 1, 2, 0, 2, 1][step % 8];
      tone(ch[arp] * 2, next, beat * 1.6, { type: "sine", g: 0.045 + tension * 0.02, a: 0.01, dest: lp });
      if (step % 4 === 0) tone(55 * (ch[0] / 110), next, beat * 1.2, { type: "sine", g: 0.12, a: 0.005, to: 40, dest: lp });           // হালকা ঢোল
      if (tension > 0.5 && step % 2 === 1) noise(next, 0.05, { g: 0.04, f: 7000, type: "highpass" });                                      // উত্তেজনায় হাই-হ্যাট
      next += beat; step++; if (step % 16 === 0) bar++;
    }
  };
  tick(); bedTimer = setInterval(tick, 120);
}
export function stopBed() {
  if (!bed) return;
  const g = bed; bed = null; clearInterval(bedTimer);
  try { g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8); setTimeout(() => g.disconnect(), 1000); } catch { /* ছাড়া */ }
}
export const setTension = (x) => { tension = Math.max(0, Math.min(1, x)); };

// ── ছোট শব্দ ──
export function sfx(kind) {
  if (!audioReady()) return;
  const t = ctx.currentTime + 0.02;
  if (kind === "player") {                     // নতুন খেলোয়াড়: সুইশ + উজ্জ্বল কর্ড
    noise(t, 0.6, { g: 0.12, f: 800, q: 0.5 });
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + 0.25 + i * 0.07, 0.9, { type: "triangle", g: 0.1 }));
  } else if (kind === "bid") {                 // ডাক: দুটো ঝকঝকে টুং
    tone(1318.5, t, 0.25, { type: "sine", g: 0.22 }); tone(1975.5, t + 0.07, 0.35, { type: "sine", g: 0.16 });
  } else if (kind === "once" || kind === "twice") {   // গোয়িং: ঘণ্টা
    const f = kind === "once" ? 880 : 988;
    for (const [m, g] of [[1, 0.25], [2.76, 0.08], [5.4, 0.04]]) tone(f * m, t, 1.6, { type: "sine", g, a: 0.002 });
    if (kind === "twice") for (const [m, g] of [[1, 0.22], [2.76, 0.07]]) tone(f * m, t + 0.35, 1.4, { type: "sine", g, a: 0.002 });
  } else if (kind === "sold") {                // বিক্রি: হাতুড়ির দুই ঘা + উজ্জ্বল ফ্যানফেয়ার + উল্লাস
    for (const k of [0, 0.22]) { tone(160, t + k, 0.18, { type: "square", g: 0.25, to: 60 }); noise(t + k, 0.12, { g: 0.4, f: 2500, q: 1.2 }); }
    [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(f, t + 0.55 + i * 0.09, 1.4 - i * 0.1, { type: "sawtooth", g: 0.06 }));
    tone(1046.5, t + 0.95, 1.6, { type: "triangle", g: 0.12 });
    noise(t + 0.5, 2.2, { g: 0.09, f: 1800, q: 0.3 });               // জনতার উল্লাসের মতো
  } else if (kind === "unsold") {              // অবিক্রীত: নিচু দুই নোট
    tone(311.13, t, 0.5, { type: "triangle", g: 0.14 }); tone(233.08, t + 0.35, 0.9, { type: "triangle", g: 0.14 });
  } else if (kind === "tick") {
    tone(2200, t, 0.06, { type: "square", g: 0.05 });
  }
}
