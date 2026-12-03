// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: স্টেডিয়ামের শব্দ (ফোনেই তৈরি, কোনো অডিও ফাইল নামাতে হয় না)
//  সব শব্দ একটা "স্টেডিয়াম" বাসে যায়: হালকা প্রতিধ্বনি (রিভার্ব) + কম্প্রেসর, তাই খোলা মাঠের গমগমে ভাব
//  চার = ব্যাটের ঠক + দর্শকের গর্জন + হাততালি + ঢোল
//  ছক্কা = জোরালো ঠক + বিশাল গর্জন + এয়ার হর্ন + ঢোল + হাততালি
//  আউট = স্টাম্প ভাঙা + বেল ছিটকে পড়া + "ওহ" থেকে ফিল্ডিং দলের উল্লাস
//  জয় = আতশবাজি + টানা গর্জন + হর্ন + ঢোলের রোল
//  চালু/বন্ধ ফোনে মনে থাকে (kk_lc_sound)। ব্রাউজারের নিয়মে প্রথমবার কোথাও ছোঁয়ার পরই শব্দ বাজে।
// ═══════════════════════════════════════════════════════════════
let ctx = null, bus = null, nbuf = null;
const R = Math.random;
function impulse(c, dur = 2.2, decay = 3) {
  const n = Math.floor(c.sampleRate * dur), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < c.sampleRate * 0.02 ? 0.3 : 1); }
  return b;
}
const ac = () => {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C();
    // স্টেডিয়াম বাস: শুকনো + প্রতিধ্বনি → কম্প্রেসর → স্পিকার
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    const master = ctx.createGain(); master.gain.value = 0.9;
    comp.connect(master).connect(ctx.destination);
    bus = ctx.createGain();
    const rev = ctx.createConvolver(); rev.buffer = impulse(ctx);
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    bus.connect(comp); bus.connect(rev).connect(wet).connect(comp);
    // একটাই নয়েজ বাফার (৩ সেকেন্ড, স্টেরিও), বারবার তৈরি না করে নানা জায়গা থেকে বাজানো
    const n = ctx.sampleRate * 3; nbuf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = nbuf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = R() * 2 - 1; }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
};
export const soundOn = () => { try { return localStorage.getItem("kk_lc_sound") !== "0"; } catch { return true; } };
export const setSound = (on) => { try { localStorage.setItem("kk_lc_sound", on ? "1" : "0"); } catch { /* ignore */ } if (on) ac(); };
// প্রথম ছোঁয়ায় অডিও চালু (ব্রাউজারের নিয়ম)
if (typeof window !== "undefined") {
  const unlock = () => { ac(); window.removeEventListener("pointerdown", unlock); };
  window.addEventListener("pointerdown", unlock, { once: true });
}

const noise = (c, t, dur) => { const s = c.createBufferSource(); s.buffer = nbuf; s.loop = true; s.start(t, R() * 2.5); s.stop(t + dur + 0.05); return s; };
const pan = (c, v) => { if (!c.createStereoPanner) return c.createGain(); const p = c.createStereoPanner(); p.pan.value = v; return p; };
const env = (g, t, a, peak, hold, rel) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); };

// ব্যাটে বল: কাঠের তীক্ষ্ণ "ঠাস"
function crack(c, t, vol = 0.6, pitch = 1) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = "triangle"; o.frequency.setValueAtTime(1100 * pitch, t); o.frequency.exponentialRampToValueAtTime(300 * pitch, t + 0.07);
  env(g, t, 0.002, vol, 0, 0.11); o.connect(g).connect(bus); o.start(t); o.stop(t + 0.15);
  const n = noise(c, t, 0.06), f = c.createBiquadFilter(), ng = c.createGain();
  f.type = "bandpass"; f.frequency.value = 3000 * pitch; f.Q.value = 1.4;
  env(ng, t, 0.001, vol * 0.9, 0, 0.045); n.connect(f).connect(ng).connect(bus);
}
// দর্শকের গর্জন: নয়েজ (ভিড়ের হইচই) + অনেকগুলো "আআআ" কণ্ঠ (ফরম্যান্ট ফিল্টারে), স্টেরিওতে ছড়ানো
function roar(c, t, dur = 2, vol = 0.35, bright = 1) {
  for (const p of [-0.7, 0, 0.7]) {
    const n = noise(c, t, dur), f = c.createBiquadFilter(), g = c.createGain(), pp = pan(c, p);
    f.type = "bandpass"; f.frequency.setValueAtTime(600 * bright, t); f.frequency.linearRampToValueAtTime(1100 * bright, t + dur * 0.3); f.Q.value = 0.8;
    env(g, t, dur * 0.18, vol * 0.5, dur * 0.35, dur * 0.47); n.connect(f).connect(g).connect(pp).connect(bus);
  }
  const vg = c.createGain(); env(vg, t, dur * 0.22, vol * 0.11, dur * 0.3, dur * 0.48);
  const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = f2.type = "bandpass"; f1.frequency.value = 720 * bright; f2.frequency.value = 1180 * bright; f1.Q.value = f2.Q.value = 3;
  vg.connect(f1).connect(bus); vg.connect(f2).connect(bus);
  for (let i = 0; i < 12; i++) {
    const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), pp = pan(c, R() * 1.6 - 0.8);
    o.type = "sawtooth"; const base = 150 + R() * 230; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * (1.12 + R() * 0.1), t + dur * 0.35); o.frequency.linearRampToValueAtTime(base * 0.92, t + dur);
    lfo.frequency.value = 4 + R() * 3; lg.gain.value = base * 0.02; lfo.connect(lg).connect(o.frequency);
    o.connect(pp).connect(vg); o.start(t + R() * 0.12); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
}
// হাততালি: স্টেরিওতে ছড়ানো অনেক ছোট তালি
function applause(c, t, dur = 2, rate = 22, vol = 0.22) {
  const n = Math.min(110, Math.floor(dur * rate));
  for (let i = 0; i < n; i++) {
    const tt = t + R() * dur * (0.4 + 0.6 * (i / n)), s = noise(c, tt, 0.03), f = c.createBiquadFilter(), g = c.createGain(), pp = pan(c, R() * 2 - 1);
    f.type = "bandpass"; f.frequency.value = 900 + R() * 1800; f.Q.value = 1.8;
    const fade = 1 - Math.max(0, (tt - t) / dur - 0.6) * 2;
    env(g, tt, 0.001, vol * (0.5 + R() * 0.5) * Math.max(0.15, fade), 0, 0.028); s.connect(f).connect(g).connect(pp).connect(bus);
  }
}
// ঢোল: নিচু "ধুম" আর চড়া "টাক"
function dhol(c, t, hits) {
  for (const [d, kind, v = 1] of hits) {
    const tt = t + d;
    if (kind === "d") {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(120, tt); o.frequency.exponentialRampToValueAtTime(52, tt + 0.28);
      env(g, tt, 0.004, 0.7 * v, 0.02, 0.32); o.connect(g).connect(bus); o.start(tt); o.stop(tt + 0.4);
    }
    const n = noise(c, tt, 0.08), f = c.createBiquadFilter(), g2 = c.createGain();
    f.type = kind === "d" ? "lowpass" : "bandpass"; f.frequency.value = kind === "d" ? 700 : 2600; f.Q.value = 1.5;
    env(g2, tt, 0.002, (kind === "d" ? 0.25 : 0.4) * v, 0, kind === "d" ? 0.09 : 0.06); n.connect(f).connect(g2).connect(bus);
  }
}
// এয়ার হর্ন
function horn(c, t, dur = 0.9, f0 = 233, vol = 0.16) {
  const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
  env(g, t, 0.04, vol, dur - 0.15, 0.2); g.connect(lp).connect(bus);
  for (const dt of [-6, 0, 7]) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f0; o.detune.value = dt;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 6; lg.gain.value = 3; lfo.connect(lg).connect(o.frequency);
    o.connect(g); o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
}
// স্টাম্প ভাঙা + বেল ছিটকে পড়া
function stumps(c, t) {
  [0, 0.04, 0.09].forEach((d, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = "square"; o.frequency.setValueAtTime(420 - i * 70, t + d); o.frequency.exponentialRampToValueAtTime(110, t + d + 0.09);
    env(g, t + d, 0.002, 0.22, 0, 0.1); o.connect(g).connect(bus); o.start(t + d); o.stop(t + d + 0.13);
  });
  [0.22, 0.34, 0.41].forEach((d) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = "triangle"; o.frequency.value = 1800 + R() * 900; env(g, t + d, 0.001, 0.08, 0, 0.06); o.connect(g).connect(bus); o.start(t + d); o.stop(t + d + 0.08);
  });
}
// "ওহ": দর্শকের হতাশ গোঙানি
function ooh(c, t, vol = 0.12) {
  const g = c.createGain(), f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 520; f.Q.value = 2;
  env(g, t, 0.15, vol, 0.25, 0.6); g.connect(f).connect(bus);
  for (let i = 0; i < 8; i++) { const o = c.createOscillator(); o.type = "sawtooth"; const b = 170 + R() * 120; o.frequency.setValueAtTime(b, t); o.frequency.linearRampToValueAtTime(b * 0.72, t + 1); o.connect(g); o.start(t + R() * 0.08); o.stop(t + 1.05); }
}
// আতশবাজি
function pop(c, t) {
  const n = noise(c, t, 0.4), f = c.createBiquadFilter(), g = c.createGain(), pp = pan(c, R() * 1.4 - 0.7);
  f.type = "lowpass"; f.frequency.setValueAtTime(4000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.35);
  env(g, t, 0.003, 0.35, 0, 0.35); n.connect(f).connect(g).connect(pp).connect(bus);
  for (let i = 0; i < 7; i++) { const tt = t + 0.12 + R() * 0.5, s = noise(c, tt, 0.02), hg = c.createGain(), hf = c.createBiquadFilter(); hf.type = "highpass"; hf.frequency.value = 3000; env(hg, tt, 0.001, 0.08, 0, 0.015); s.connect(hf).connect(hg).connect(pp).connect(bus); }
}

const DHOL4 = [[0, "d"], [0.18, "t"], [0.3, "t"], [0.45, "d"], [0.63, "t"], [0.75, "d", 1.2]];
const DHOL6 = [[0, "d", 1.2], [0.14, "t"], [0.22, "t"], [0.36, "d"], [0.5, "t"], [0.58, "t"], [0.72, "d"], [0.86, "t"], [0.94, "t"], [1.08, "d", 1.3]];
const ROLL = Array.from({ length: 16 }, (_, i) => [i * 0.07, i % 4 ? "t" : "d", 0.6 + i / 25]).concat([[1.2, "d", 1.4]]);

// kind: "dot" | "run" | "four" | "six" | "out" | "extra" | "undo" | "win" | "milestone"
export function play(kind) {
  if (!soundOn()) return;
  const c = ac(); if (!c || !bus) return;
  const t = c.currentTime + 0.01;
  try {
    if (kind === "dot") crack(c, t, 0.25, 0.8);
    else if (kind === "run") { crack(c, t, 0.45); roar(c, t + 0.1, 0.9, 0.06, 0.8); }
    else if (kind === "extra") { crack(c, t, 0.2, 1.3); ooh(c, t + 0.05, 0.05); }
    else if (kind === "four") { crack(c, t, 0.75); roar(c, t + 0.06, 2.2, 0.4); applause(c, t + 0.25, 2, 24); dhol(c, t + 0.3, DHOL4); }
    else if (kind === "six") { crack(c, t, 0.95, 0.85); roar(c, t + 0.04, 3, 0.55, 1.2); horn(c, t + 0.35, 1.1); applause(c, t + 0.3, 2.6, 30); dhol(c, t + 0.4, DHOL6); }
    else if (kind === "out") { stumps(c, t); ooh(c, t + 0.1, 0.1); roar(c, t + 0.45, 2, 0.4, 0.95); applause(c, t + 0.6, 1.6, 20); dhol(c, t + 0.7, DHOL4); }
    else if (kind === "win") { roar(c, t, 4, 0.55, 1.15); applause(c, t + 0.1, 4, 28, 0.26); horn(c, t + 0.3, 0.9); horn(c, t + 1.4, 1.2, 262); dhol(c, t + 0.2, ROLL); [0.5, 0.9, 1.3, 1.9, 2.4].forEach((d) => pop(c, t + d)); }
    else if (kind === "milestone") { roar(c, t, 3, 0.45, 1.1); applause(c, t + 0.1, 3.2, 30, 0.24); horn(c, t + 0.4, 1); dhol(c, t + 0.2, DHOL6); }
    else if (kind === "undo") crack(c, t, 0.15, 0.6);
  } catch { /* শব্দ না বাজলেও স্কোর চলবে */ }
}

// বল থেকে কোন শব্দ/অ্যানিমেশন
export function fxOf(d) {
  if (!d || d.t !== "b") return null;
  if (d.w?.k) return "out";
  if (!d.run && d.r === 6 && d.x !== "wd") return "six";
  if (!d.run && d.r === 4 && d.x !== "wd") return "four";
  if (d.x === "wd" || d.x === "nb") return "extra";
  return (d.r || 0) + (d.xr || 0) ? "run" : "dot";
}
