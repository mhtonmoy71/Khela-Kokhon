// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: সাউন্ড ইফেক্ট (ফোনেই তৈরি, কোনো অডিও ফাইল নামাতে হয় না)
//  রান = ব্যাটের ঠক, চার = ঠক + দর্শকের উল্লাস, ছক্কা = জোরালো ঠক + বড় উল্লাস, আউট = স্টাম্প ভাঙার শব্দ + "ওহ"
//  চালু/বন্ধ ফোনে মনে থাকে (kk_lc_sound)। ব্রাউজারের নিয়মে প্রথমবার কোথাও ছোঁয়ার পরই শব্দ বাজে।
// ═══════════════════════════════════════════════════════════════
let ctx = null;
const ac = () => {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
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

function noise(c, dur) {
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(); s.buffer = b; return s;
}
// ব্যাটে বল লাগার ঠক
function tock(c, t, vol = 0.6, pitch = 1) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = "triangle"; o.frequency.setValueAtTime(820 * pitch, t); o.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.08);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.14);
  const n = noise(c, 0.05), f = c.createBiquadFilter(), ng = c.createGain();
  f.type = "bandpass"; f.frequency.value = 2400 * pitch; f.Q.value = 1.2;
  ng.gain.setValueAtTime(vol * 0.7, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  n.connect(f).connect(ng).connect(c.destination); n.start(t);
}
// দর্শকের উল্লাস (ফিল্টার করা গুঞ্জন, ধীরে ওঠে-নামে)
function crowd(c, t, dur = 1.6, vol = 0.35, bright = 1) {
  const n = noise(c, dur), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain();
  f.type = "bandpass"; f.frequency.setValueAtTime(700 * bright, t); f.frequency.linearRampToValueAtTime(1300 * bright, t + dur * 0.4); f.Q.value = 0.7;
  f2.type = "highshelf"; f2.frequency.value = 3000; f2.gain.value = -8;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(f2).connect(g).connect(c.destination); n.start(t);
}
// হাততালির ঝাপটা
function claps(c, t, n = 10, vol = 0.25) {
  for (let i = 0; i < n; i++) {
    const tt = t + i * 0.07 + Math.random() * 0.04, s = noise(c, 0.03), f = c.createBiquadFilter(), g = c.createGain();
    f.type = "bandpass"; f.frequency.value = 1500 + Math.random() * 800; f.Q.value = 2;
    g.gain.setValueAtTime(vol * (0.6 + Math.random() * 0.4), tt); g.gain.exponentialRampToValueAtTime(0.001, tt + 0.03);
    s.connect(f).connect(g).connect(c.destination); s.start(tt);
  }
}
// স্টাম্প ভাঙা: কাঠের খটখট
function stumps(c, t) {
  [0, 0.05, 0.11].forEach((d, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = "square"; o.frequency.setValueAtTime(380 - i * 60, t + d); o.frequency.exponentialRampToValueAtTime(120, t + d + 0.09);
    g.gain.setValueAtTime(0.25, t + d); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.1);
    o.connect(g).connect(c.destination); o.start(t + d); o.stop(t + d + 0.12);
  });
}
// "ওহ": নিচু সুরে দর্শকের গোঙানি
function ooh(c, t) {
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = "sawtooth"; o.frequency.setValueAtTime(220, t); o.frequency.linearRampToValueAtTime(150, t + 0.9);
  f.type = "lowpass"; f.frequency.value = 600;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1);
  o.connect(f).connect(g).connect(c.destination); o.start(t); o.stop(t + 1.05);
  crowd(c, t, 1.1, 0.2, 0.7);
}

// kind: "dot" | "run" | "four" | "six" | "out" | "extra" | "undo" | "win"
export function play(kind) {
  if (!soundOn()) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + 0.01;
  try {
    if (kind === "dot") tock(c, t, 0.25, 0.8);
    else if (kind === "run") tock(c, t, 0.45);
    else if (kind === "extra") { tock(c, t, 0.2, 1.3); }
    else if (kind === "four") { tock(c, t, 0.7); crowd(c, t + 0.08, 1.6, 0.32); claps(c, t + 0.25, 12); }
    else if (kind === "six") { tock(c, t, 0.9, 0.9); crowd(c, t + 0.05, 2.4, 0.45, 1.2); claps(c, t + 0.3, 20, 0.3); }
    else if (kind === "out") { stumps(c, t); ooh(c, t + 0.15); }
    else if (kind === "win") { crowd(c, t, 3, 0.45, 1.2); claps(c, t + 0.2, 30, 0.3); }
    else if (kind === "undo") tock(c, t, 0.15, 0.6);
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
