// ═════════ স্বয়ংক্রিয় ম্যাচসেরা: ইএসপিএনক্রিকইনফোর "স্মার্ট স্ট্যাটস"-এর ধাঁচে ═════════
// প্রতিটা বল আলাদা করে মাপা হয়, শুধু মোট রান বা উইকেট নয়:
//  • স্মার্ট রান: রান × ম্যাচের চাপ × বোলারের মান, সঙ্গে ম্যাচের গড় গতির চেয়ে দ্রুত/ধীর খেলার হিসাব।
//    রান তাড়ায় চাপ মাপা হয় দরকারি রান রেট আর হাতে থাকা উইকেট দিয়ে; প্রথম ইনিংসে উইকেট পড়ার অবস্থা দিয়ে।
//  • স্মার্ট উইকেট: কাকে আউট করলেন (ব্যাটিং অর্ডার আর তখন তাঁর রান) আর কখন (চাপ), রানের মাপে রূপান্তর
//    (এই ম্যাচে প্রতি উইকেটে গড়ে কত রান হয়েছে, সেই হারে)।
//  • বোলিংয়ে ম্যাচের গড়ের চেয়ে কম রান দেওয়াও রান বাঁচানো হিসেবে যোগ হয়।
//  • ফিল্ডিং: ক্যাচ/স্টাম্পিং অল্প পয়েন্ট, রান আউটে উইকেটের অর্ধেক মান।
//  • ম্যাচসেরা সাধারণত জয়ী দল থেকে; হেরে যাওয়া দলের কেউ জয়ীদের সেরার চেয়ে অনেক বেশি (৫০%+) এগিয়ে থাকলে তিনিই।
import { BOWLER_W } from "./cricket.js";
import { impactOf } from "./cricketInsights.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ORDER_W = (o) => (o <= 3 ? 1.25 : o <= 5 ? 1.1 : o <= 7 ? 0.9 : 0.65);

export function smartImpact(m, events, st) {
  if (!st || !st.inns?.length) return null;
  const evs = (events || []).map((e) => (e && e.data ? { ...e.data, seq: e.seq } : e)).filter((e) => e && e.t === "b").sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  if (!evs.length) {
    // শুধু স্কোরকার্ড আছে: পুরোনো ইমপ্যাক্ট হিসাবেই
    try { return { list: impactOf(st).map((x) => ({ ...x, ct: 0 })), card: true }; } catch { return null; }
  }
  const S = st.S, bpo = S.bpo || 6;
  const main = st.test ? st.inns : st.inns.filter((x) => x.i <= 2);
  const ok = new Set(main.map((x) => x.i));
  let R = 0, B = 0, W = 0;
  for (const inn of main) { R += inn.runs; B += inn.legal; W += inn.wkts; }
  const rpb = B ? R / B : 1;                                  // ম্যাচে প্রতি বলে গড় রান
  const rpw = clamp(W ? R / W : R || 20, 8, 45);              // প্রতি উইকেটে গড় রান
  const innOf = new Map(st.inns.map((x) => [x.i, x]));
  // বোলারের মান: এই ম্যাচে অন্য ব্যাটারদের বিপক্ষে তাঁর বলে কত রান (যাঁর রান মাপছি, তাঁর মারা রান বাদ দিয়ে,
  // নইলে যিনি বেশি মেরেছেন তাঁর হিসাবেই বোলার দুর্বল দেখায়)। গড়ের চেয়ে কৃপণ বোলারকে মারা রানের দাম বেশি।
  const bt = new Map(), pair = new Map();
  for (const e of evs) {
    const i = e.i || 1; if (!ok.has(i) || !e.bowl) continue;
    const c = e.x === "wd" ? (S.wd ?? 1) + (e.xr || 0) : e.x === "nb" ? (S.nb ?? 1) + (e.r || 0) : e.x === "b" || e.x === "lb" ? 0 : e.r || 0;
    const l = e.x === "wd" || e.x === "nb" ? 0 : 1;
    const k = i + ":" + e.bowl, t = bt.get(k) || { r: 0, l: 0 }; t.r += c; t.l += l; bt.set(k, t);
    if (e.bat) { const pk = k + ":" + e.bat, u = pair.get(pk) || { r: 0, l: 0 }; u.r += c; u.l += l; pair.set(pk, u); }
  }
  const qOf = (i, bowl, bat) => {
    const t = bt.get(i + ":" + bowl); if (!t) return 1;
    const u = pair.get(i + ":" + bowl + ":" + bat) || { r: 0, l: 0 };
    const r = t.r - u.r, l = t.l - u.l;
    return l >= 6 ? clamp(rpb / Math.max(0.25, r / l), 0.85, 1.2) : 1;
  };

  const P = new Map();
  const g = (id, side) => { if (!P.has(id)) P.set(id, { id, side, bat: 0, bowl: 0, field: 0, r: 0, b: 0, w: 0, rc: 0, legal: 0, ct: 0, ro: 0, pr: 0, pn: 0 }); return P.get(id); };
  const run = new Map();   // ইনিংস ধরে চলমান অবস্থা
  const bs = new Map();    // ব্যাটারের চলমান রান (আউটের মুহূর্তের মান মাপতে)
  for (const e of evs) {
    const i = e.i || 1; if (!ok.has(i)) continue;
    const inn = innOf.get(i); if (!inn) continue;
    const s = run.get(i) || { r: 0, w: 0, l: 0, fh: false }; run.set(i, s);
    const fh = s.fh && S.freeHit; s.fh = e.x === "nb";
    const fside = inn.bat === "a" ? "b" : "a";
    const maxW = inn.maxW || 10;
    // চাপ (বল হওয়ার আগের অবস্থা)
    let pr = 1 + 0.35 * (s.w / maxW);
    if (!st.test && i === 2 && inn.target && inn.maxOv) {
      const need = inn.target - s.r, left = inn.maxOv * bpo - s.l;
      if (left > 0 && need > 0) pr = 1 + 0.4 * (need / left / Math.max(0.3, rpb) - 1) + 0.4 * (s.w / maxW);
      else pr = 0.9;
    }
    pr = clamp(pr, 0.85, 1.6);
    const bat = e.r || 0, xr = e.xr || 0, wd = e.x === "wd", nb = e.x === "nb", bye = e.x === "b" || e.x === "lb";
    const legal = !wd && !nb;
    const q = qOf(i, e.bowl, e.bat);
    if (e.bat && !wd) {
      const x = g(e.bat, inn.bat);
      const br = bye ? 0 : bat;
      x.bat += br * pr * q + 0.6 * (br - rpb) * pr;   // রানের মূল্য + গতির হিসাব (ডট বলে কিছুটা কমে)
      x.r += br; x.b += 1; x.pr += pr; x.pn++;
      bs.set(i + ":" + e.bat, (bs.get(i + ":" + e.bat) || 0) + br);
    }
    const conceded = wd ? (S.wd ?? 1) + xr : nb ? (S.nb ?? 1) + bat : bye ? 0 : bat;
    if (e.bowl) {
      const x = g(e.bowl, fside);
      x.bowl += ((legal ? rpb : 0) - conceded) * 0.8 * pr;   // গড়ের চেয়ে কম রান দেওয়া = রান বাঁচানো
      x.rc += conceded; if (legal) x.legal++;
    }
    s.r += wd ? (S.wd ?? 1) + xr : nb ? (S.nb ?? 1) + bat + xr : bye ? xr : bat;
    if (legal) s.l++;
    if (e.w && e.w.k) {
      const outId = e.w.out || e.bat;
      const ob = inn.batters.find((b) => b.id === outId);
      if (ob && !(fh && !["runout", "obstruct", "hittwice", "timedout", "retiredout"].includes(e.w.k))) {   // ফ্রি হিটে বাতিল আউট বাদ
        s.w++;
        const at = bs.get(i + ":" + outId) || 0;
        const val = 0.85 * rpw * ORDER_W(ob.order || 11) * (1 + 0.5 * Math.min(1.5, at / rpw)) * pr;
        if (BOWLER_W.has(e.w.k) && e.bowl) { const x = g(e.bowl, fside); x.bowl += val; x.w++; }
        if (e.w.f) {
          const f = g(e.w.f, fside);
          if (e.w.k === "runout") { f.field += val * 0.5; f.ro++; }
          else if (e.w.k === "caught" || e.w.k === "stumped") { f.field += 3 + 0.08 * val; f.ct++; }
        }
      }
    }
  }
  const list = [...P.values()].map((x) => ({ ...x, pts: Math.round(x.bat + x.bowl + x.field), bat: Math.round(x.bat), bowl: Math.round(x.bowl), field: Math.round(x.field),
    press: x.pn ? x.pr / x.pn : 1 })).sort((a, b) => b.pts - a.pts);
  return { list, rpb, rpw };
}

// ম্যাচসেরা বাছাই: জয়ী দলের সেরা, যদি না হেরে যাওয়া দলের কেউ অনেক এগিয়ে থাকেন
export function autoPotm(m, events, st) {
  if (!st?.cur?.over) return null;
  const R = smartImpact(m, events, st);
  if (!R?.list?.length) return null;
  const xi = new Set([...(m.xi?.a || []), ...(m.xi?.b || [])]);
  const list = R.list.filter((x) => !xi.size || xi.has(x.id));
  if (!list.length) return null;
  const win = st.result?.winner;
  let pick = list[0];
  if (win) {
    const bw = list.find((x) => x.side === win);
    if (bw && !(pick.side !== win && pick.pts > bw.pts * 1.5 + 10)) pick = bw;
  }
  return { id: pick.id, pick, list, rpw: R.rpw };
}
