// ═══════════════════════════════════════════════════════════════
//  ম্যাচের গভীর হিসাব: জয়ের সম্ভাবনা, সম্ভাব্য স্কোর, ধাপ ধরে তুলনা,
//  মোড় ঘোরানো মুহূর্ত, ইমপ্যাক্ট পয়েন্ট (সীমিত ওভারের ম্যাচ, বল ধরে হিসাব থাকলে)
// ═══════════════════════════════════════════════════════════════
import { dlRes, ppOvers, BOWLER_W } from "./cricket.js";

// ── জয়ের সম্ভাবনা (রান তাড়া করা দলের) ──
// বাকি ওভার আর হাতে থাকা উইকেট মিলিয়ে দলের "সম্পদ" (DLS-এর মতো), প্রথম ইনিংসের রান দিয়ে মাপা:
// এই সম্পদে গড়ে আর কত রান আসার কথা, দরকারি রানের সঙ্গে তুলনা করে স্বাভাবিক বণ্টনে সম্ভাবনা।
const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
const wScale = (w, maxW) => (maxW >= 10 ? w : Math.round((w * 10) / Math.max(1, maxW)));

export function chaseProb({ need, legal, wkts, maxOv, maxW, bpo, first }) {
  if (need <= 0) return 1;
  const ballsLeft = maxOv * bpo - legal;
  if (ballsLeft <= 0 || wkts >= maxW) return 0;
  const full = dlRes(maxOv, 0) || 1;
  const res = dlRes(ballsLeft / bpo, wScale(wkts, maxW));
  // প্রথম ইনিংসের রানই এই মাঠ-এই দিনের "পার"; খুব কম রানের ম্যাচে নিচের সীমা
  const par = Math.max(first, maxOv * 4);
  const exp = (par * res) / full;
  const sd = Math.max(4, 2.2 * Math.sqrt(Math.max(exp, 1)) + 0.04 * exp);
  const p = phi((exp - need + 0.5) / sd);
  return Math.min(0.995, Math.max(0.005, p));
}

// বল ধরে রান তাড়ার প্রতিটা বৈধ বলের পর সম্ভাবনা: [{legal, p, w (উইকেট পড়ল কি), r}]
export function winSeries(m, st, balls) {
  const S = st.S;
  if (st.test || st.card || !st.inns[1] || !(st.inns[0]?.maxOv > 0)) return null;
  const evs = (balls || []).map((e) => (e && e.data ? { ...e.data, seq: e.seq } : e)).filter(Boolean).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const k0 = evs.findIndex((e) => (e.i || 1) === 2);
  if (k0 < 0) return null;
  const inn1 = st.inns[0], inn2 = st.inns[1];
  const target = inn2.target || inn1.runs + 1;
  const base = { maxOv: inn2.maxOv || inn1.maxOv, maxW: inn2.maxW || st.maxW, bpo: S.bpo, first: target - 1 };
  const out = [{ legal: 0, p: chaseProb({ ...base, need: target, legal: 0, wkts: 0 }), w: false, r: 0, over: 0 }];
  // ইনিংস ২-এর রান, বল আর উইকেট বল ধরে (সুপার ওভার বাদ)
  // আগের ইনিংসের ফিল্ডিং-পেনাল্টি এই ইনিংসের শুরুতেই যোগ হয়
  const ownPen = evs.filter((e) => (e.i || 1) === 2 && e.t === "pen" && e.to !== "field").reduce((a, e) => a + (e.r || 0), 0);
  let runs = Math.max(0, (inn2.extras?.pen || 0) - ownPen), legal = 0, wkts = 0;
  for (let k = k0; k < evs.length; k++) {
    const e = evs[k];
    if ((e.i || 1) !== 2) { if ((e.i || 1) > 2) break; continue; }
    if (e.t === "pen") { runs += e.r || 0; continue; }
    if (e.t !== "b") continue;
    const bat = e.r || 0, xr = e.xr || 0;
    let tot = bat, isLegal = true;
    if (e.x === "wd") { tot = (S.wd ?? 1) + xr; isLegal = false; }
    else if (e.x === "nb") { tot = (S.nb ?? 1) + bat + xr; isLegal = false; }
    else if (e.x === "b" || e.x === "lb") tot = xr;
    runs += tot;
    if (isLegal) legal++;
    const fell = !!(e.w && e.w.k);
    if (fell) wkts++;
    const p = chaseProb({ ...base, need: target - runs, legal, wkts });
    out.push({ legal, p, w: fell, r: tot, over: Math.floor((legal - 1) / S.bpo) });
    if (runs >= target || wkts >= base.maxW || legal >= base.maxOv * S.bpo) break;
  }
  return { pts: out, target, maxBalls: base.maxOv * S.bpo, bpo: S.bpo };
}

// ── প্রথম ইনিংসের সম্ভাব্য শেষ স্কোর ──
export function projections(inn, S, cur) {
  const maxOv = cur?.maxOv || inn.maxOv || S.overs;
  if (!maxOv || !inn.legal || inn.done) return null;
  const left = Math.max(0, maxOv * S.bpo - inn.legal) / S.bpo;
  if (left <= 0) return null;
  const crr = (inn.runs * S.bpo) / inn.legal;
  const at = (rr) => Math.round(inn.runs + rr * left);
  const base = Math.round(crr);
  const rates = [...new Set([base + 2, base + 4].filter((x) => x > crr + 0.5))].slice(0, 2);
  return { now: at(crr), crr, left, rows: rates.map((r) => ({ rr: r, v: at(r) })) };
}

// উইকেট পতনের "৫.৩" থেকে কোন ওভারে (০ থেকে গোনা)
const fowOver = (f, bpo) => { const [a, b] = String(f.over || "0").split("."); const l = (+a || 0) * bpo + (+b || 0); return Math.max(0, Math.ceil(l / bpo) - 1); };

// ── ধাপ ধরে: পাওয়ারপ্লে, মাঝের ওভার, শেষের ওভার ──
export function phasesOf(st, balls) {
  const S = st.S;
  if (st.test) return null;
  const inns = st.inns.filter((x) => x.i <= 2 && x.maxOv > 0);
  if (!inns.length) return null;
  const maxOv = inns[0].maxOv;
  const pp = Math.min(ppOvers(S) || 0, maxOv);
  const death = maxOv >= 5 ? Math.max(1, Math.round(maxOv * 0.25)) : 0;
  const mid0 = pp, mid1 = maxOv - death;
  const P = [
    pp > 0 && { k: "pp", from: 0, to: pp },
    mid1 > mid0 && { k: "mid", from: mid0, to: mid1 },
    death > 0 && { k: "death", from: mid1, to: maxOv },
  ].filter(Boolean);
  if (P.length < 2) return null;
  const evs = (balls || []).map((e) => (e?.data ? e.data : e)).filter((e) => e?.t === "b");
  const rows = P.map((ph) => {
    const side = {};
    for (const inn of inns) {
      const r = (inn.overTot || []).slice(ph.from, ph.to).reduce((a, b) => a + b, 0);
      const w = (inn.fow || []).filter((f) => { const ov = fowOver(f, S.bpo); return ov >= ph.from && ov < ph.to; }).length;
      const balls0 = Math.max(0, Math.min(inn.legal, ph.to * S.bpo) - ph.from * S.bpo);
      let b4 = 0, b6 = 0, legal = 0;
      for (const e of evs) {
        if ((e.i || 1) !== inn.i) continue;
        const isLegal = e.x !== "wd" && e.x !== "nb";
        const ov = Math.floor(legal / S.bpo);
        if (ov >= ph.from && ov < ph.to && !e.run && e.x !== "wd") { if ((e.r || 0) === 4) b4++; if ((e.r || 0) === 6) b6++; }
        if (isLegal) legal++;
      }
      side[inn.bat] = { r, w, balls: balls0, rr: balls0 ? (r * S.bpo) / balls0 : null, b4, b6 };
    }
    return { ...ph, side };
  });
  return { rows, hasBalls: evs.length > 0 };
}

// ── মোড় ঘোরানো মুহূর্ত ──
export function turningPoints(st, balls, win) {
  const S = st.S;
  const out = [];
  const inns = st.inns.filter((x) => x.i <= 2);
  // সবচেয়ে বড় ওভার (বোলারসহ)
  const evs = (balls || []).map((e) => (e?.data ? e.data : e)).filter((e) => e?.t === "b");
  let big = null;
  for (const inn of inns) (inn.overTot || []).forEach((r, k) => { if (!big || r > big.r) big = { r, k, inn }; });
  if (big && big.r >= 12) {
    let legal = 0, bowl = null;
    for (const e of evs) { if ((e.i || 1) !== big.inn.i) continue; if (Math.floor(legal / S.bpo) === big.k) bowl = e.bowl || bowl; if (e.x !== "wd" && e.x !== "nb") legal++; }
    out.push({ kind: "over", side: big.inn.bat, r: big.r, over: big.k + 1, bowl, i: big.inn.i });
  }
  // উইকেটের ধস: ২০ রানের মধ্যে ৩ বা তার বেশি উইকেট
  for (const inn of inns) {
    const f = inn.fow || [];
    let best = null;
    for (let a = 0; a < f.length; a++) for (let b = a + 2; b < f.length; b++) {
      const before = a ? f[a - 1].r : 0;
      const runs = f[b].r - before;
      if (runs <= 20 && (!best || b - a + 1 > best.n || (b - a + 1 === best.n && runs < best.runs))) best = { n: b - a + 1, runs, from: before, to: f[b].r, w0: f[a].w, w1: f[b].w };
    }
    if (best) out.push({ kind: "collapse", side: inn.bat, i: inn.i, ...best });
  }
  // সবচেয়ে বড় জুটি
  let bp = null;
  for (const inn of inns) for (const p of inn.parts || []) if (!bp || p.runs > bp.p.runs) bp = { p, inn };
  if (bp && bp.p.runs >= 30) out.push({ kind: "part", side: bp.inn.bat, i: bp.inn.i, runs: bp.p.runs, balls: bp.p.balls, a: bp.p.a, b: bp.p.b, wkt: bp.p.wkt });
  // জয়ের সম্ভাবনায় সবচেয়ে বড় দোল (এক ওভারে)
  if (win?.pts?.length > 2) {
    const byOv = new Map();
    for (let k = 1; k < win.pts.length; k++) { const x = win.pts[k]; const o = Math.max(0, x.over); const v = byOv.get(o) || { start: win.pts[k - 1].p, end: x.p }; v.end = x.p; byOv.set(o, v); }
    let sw = null;
    for (const [o, v] of byOv) { const d = v.end - v.start; if (!sw || Math.abs(d) > Math.abs(sw.d)) sw = { o, d, from: v.start, to: v.end }; }
    if (sw && Math.abs(sw.d) >= 0.15) out.push({ kind: "swing", over: sw.o + 1, d: sw.d, from: sw.from, to: sw.to, side: st.inns[1].bat });
  }
  return out;
}

// ── ইমপ্যাক্ট পয়েন্ট (এক ম্যাচে) ──
// ব্যাটিং: রান + বাউন্ডারির বোনাস + ম্যাচের গড় গতির চেয়ে দ্রুত/ধীর খেলার হিসাব
// বোলিং: উইকেট ২০ (টপ অর্ডারে বেশি), মেডেন ৮, ডট ১ + ম্যাচের গড় ইকোনমির চেয়ে কম রান দেওয়ার হিসাব
// ফিল্ডিং: ক্যাচ/স্টাম্পিং ৮, রান আউট ৬
export function impactOf(st) {
  const S = st.S;
  const inns = st.test ? st.inns : st.inns.filter((x) => x.i <= 2);
  let R = 0, B = 0;
  for (const inn of inns) { R += inn.runs; B += inn.legal; }
  const mrr = B ? (R * S.bpo) / B : 0;              // ম্যাচের গড় রান রেট (প্রতি ওভার)
  const P = new Map();
  const g = (id, side) => { if (!P.has(id)) P.set(id, { id, side, bat: 0, bowl: 0, field: 0, r: 0, b: 0, w: 0, rc: 0, legal: 0 }); return P.get(id); };
  for (const inn of inns) {
    const fside = inn.bat === "a" ? "b" : "a";
    for (const b of inn.batters) {
      if (!(b.b > 0 || b.r > 0 || b.out)) continue;
      const x = g(b.id, inn.bat);
      const pace = b.b ? b.r - (b.b * mrr) / S.bpo : 0;   // গড় গতির চেয়ে কত রান বেশি
      x.bat += b.r + b.f4 + b.f6 * 2 + 0.5 * pace;
      x.r += b.r; x.b += b.b;
    }
    for (const w of inn.bowlers) {
      if (!(w.legal || w.wd || w.nb)) continue;
      const x = g(w.id, fside);
      const saved = (w.legal * mrr) / S.bpo - w.r;           // গড়ের চেয়ে কত রান কম দিয়েছেন
      x.bowl += w.md * 8 + (w.dots || 0) + 0.75 * saved;
      x.w += w.w; x.rc += w.r; x.legal += w.legal;
    }
    for (const b of inn.batters) {
      if (!b.out) continue;
      if (b.out.bowl && BOWLER_W.has(b.out.k)) g(b.out.bowl, fside).bowl += b.order <= 4 ? 24 : b.order <= 7 ? 20 : 16;
      if (b.out.f) { const x = g(b.out.f, fside); x.field += b.out.k === "runout" ? 6 : ["caught", "stumped"].includes(b.out.k) ? 8 : 0; }
    }
  }
  const list = [...P.values()].map((x) => ({ ...x, pts: Math.round(x.bat + x.bowl + x.field) })).filter((x) => x.pts !== 0).sort((a, b) => b.pts - a.pts);
  return list;
}
