// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেটের হিসাব: প্রতিটা বল (ঘটনা) থেকে পুরো ম্যাচের অবস্থা
//  স্কোরার, দর্শকের পাতা, PDF, টেবিল আর খেলোয়াড়ের ক্যারিয়ার, সবাই এই একই হিসাব ব্যবহার করে।
//
//  ঘটনা (lc_balls.data):
//   বল   {t:"b", i, bat, ns, bowl, r, x?, xr?, w?, run?}
//        i = ইনিংস (১, ২; সুপার ওভার ৩, ৪) · bat = স্ট্রাইকার · ns = নন-স্ট্রাইকার · bowl = বোলার
//        r = ব্যাট থেকে রান · x = "wd" | "nb" | "b" | "lb" · xr = বাই/লেগ বাই/ওয়াইডে দৌড়ে নেওয়া রান
//        run = r দৌড়ে নেওয়া (৪ মানেই বাউন্ডারি নয়)
//        xk = "lb" নো-বলে দৌড়ানো রান লেগ বাই (না থাকলে বাই) · ot = এর মধ্যে ওভারথ্রোর রান · short = শর্ট রান (কত রান কাটা গেল)
//        cross = ব্যাটাররা প্রান্ত বদলেছেন কি না (দেওয়া থাকলে স্ট্রাইক এটা দেখে; শর্ট রান, রান আউটে ক্রস করা)
//        বলের বিবরণ (ঐচ্ছিক, শুধু ছবি আর পরিসংখ্যানে): sh = শটের দিক [x,y] · pm = বল কোথায় পড়ল [x,y] (পিচে)
//        st = শটের ধরন · q = ব্যাটে কেমন লাগল (mid | edge | beat | miss | left | pad) · drop = {k: catch|runout|stump, f} হাতছাড়া সুযোগ · note = মন্তব্য
//        w = {k, out, f} আউট: k = bowled | caught | lbw | stumped | runout | hitwicket | obstruct | hittwice | timedout | retiredout
//   রিটায়ার্ড হার্ট {t:"ret", i, p}       (পরে আবার নামতে পারেন)
//   পেনাল্টি রান   {t:"pen", i, r, to?}   (ব্যাটিং দলকে; to = "field" হলে ফিল্ডিং দলকে: তাদের পরের ইনিংসে, না থাকলে আগের ইনিংসে)
//   ইনিংস শেষ     {t:"end", i}            (ঘোষণা বা অন্য কারণে)
//
//  নিয়ম (lc_matches.settings): overs, bpo (ওভারে বল, ৬), players (দলে, ১১), wd / nb (ওয়াইড ও নো-বলের রান, ১),
//  freeHit (নো-বলের পর ফ্রি হিট), lastMan (শেষ ব্যাটার একা খেলতে পারেন)
// ═══════════════════════════════════════════════════════════════

export const DEF = { overs: 20, bpo: 6, players: 11, wd: 1, nb: 1, freeHit: true, lastMan: false };
export const settingsOf = (m) => ({ ...DEF, ...(m?.settings || {}) });

// বোলারের নামে যায় এমন আউট
export const BOWLER_W = new Set(["bowled", "caught", "lbw", "stumped", "hitwicket", "fence"]);
export const W_BN = {
  bowled: "বোল্ড", caught: "ক্যাচ", lbw: "এলবিডব্লিউ", stumped: "স্টাম্পড", runout: "রান আউট", hitwicket: "হিট উইকেট",
  obstruct: "মাঠে বাধা", fence: "সীমানার বাইরে মেরে আউট", hittwice: "দুবার বল মারা", timedout: "টাইমড আউট", retiredout: "রিটায়ার্ড আউট",
};

const other = (s) => (s === "a" ? "b" : "a");
// কোন দল প্রথমে ব্যাট করল (টস থেকে); টস না থাকলে ক দল
export function firstBat(m) {
  const t = m?.toss;
  if (!t?.won) return "a";
  return t.chose === "bowl" ? other(t.won) : t.won;
}
// ১ম আর ২য় ইনিংস টস অনুযায়ী; সুপার ওভারে (৩য়, ৪র্থ) যারা পরে ব্যাট করেছিল তারা আগে
export const battingSide = (m, i) => (i <= 2 ? (i === 1 ? firstBat(m) : other(firstBat(m))) : (i === 3 ? other(firstBat(m)) : firstBat(m)));

export const oversTxt = (legal, bpo = 6) => `${Math.floor(legal / bpo)}${legal % bpo ? "." + (legal % bpo) : ""}`;

// বলের ছোট চিহ্ন (ওভারের ঘর): ০ = ডট
export function ballLabel(e, S = DEF) {
  if (e.t === "pen") return `${e.r}p`;
  if (e.t !== "b") return "";
  let s;
  if (e.x === "wd") s = `${(S.wd ?? 1) + (e.xr || 0) > 1 ? (S.wd ?? 1) + (e.xr || 0) : ""}wd`;
  else if (e.x === "nb") s = `${(e.r || 0) + (e.xr || 0) ? (e.r || 0) + (e.xr || 0) : ""}nb`;
  else if (e.x === "b" || e.x === "lb") s = `${e.xr || 0}${e.x}`;
  else s = String(e.r || 0);
  return e.w ? (s === "0" ? "W" : `${s}+W`) : s;
}

// দৌড়ে নেওয়া রান (স্ট্রাইক বদলের জন্য)
const ranRuns = (e) => {
  const bat = e.r || 0;
  const boundary = !e.run && (bat === 4 || bat === 6);
  return (boundary ? 0 : bat) + (e.xr || 0);
};
const isBoundary = (e, n) => !e.run && (e.r || 0) === n;

function newInnings(i, side) {
  return {
    i, bat: side, runs: 0, wkts: 0, legal: 0, extras: { wd: 0, nb: 0, b: 0, lb: 0, pen: 0 },
    batters: [], bowlers: [], fow: [], parts: [], overs: [[]], overTot: [0], done: false, endReason: null,
    f4: 0, f6: 0, dots: 0,
  };
}
const batterOf = (inn, id) => {
  if (!id) return null;
  let b = inn.batters.find((x) => x.id === id);
  if (!b) { b = { id, r: 0, b: 0, f4: 0, f6: 0, dots: 0, out: null, order: inn.batters.length + 1, retired: false }; inn.batters.push(b); }
  return b;
};
const bowlerOf = (inn, id) => {
  if (!id) return null;
  let b = inn.bowlers.find((x) => x.id === id);
  if (!b) { b = { id, legal: 0, r: 0, w: 0, md: 0, dots: 0, wd: 0, nb: 0, f4: 0, f6: 0, overRuns: 0, overLegal: 0 }; inn.bowlers.push(b); }
  return b;
};

// ── শুধু স্কোরকার্ড থেকে (বল ধরে হিসাব নেই): ব্যাটিং, বোলিং, অতিরিক্ত, উইকেট পতন, ফল ──
// card = { inns: [{bat, runs, wkts, overs, extras:{wd,nb,b,lb,pen,other}, batters:[{id,r,b,f4,f6,out,retired,how}],
//          bowlers:[{id,o,md,r,w,dots,f4,f6,wd,nb}], fow:[{r,w,over,id}]}], result: {winner, by, margin, tie, method} }
const legalOf = (o, bpo) => { const [a, b] = String(o || "0").split("."); return (+a || 0) * bpo + (+b || 0); };
function fromCard(m) {
  const S = settingsOf(m);
  const maxW = S.lastMan ? S.players : S.players - 1;
  const inns = m.card.inns.map((c, k) => {
    const legal = legalOf(c.overs, S.bpo);
    const extras = { wd: 0, nb: 0, b: 0, lb: 0, pen: 0, ...(c.extras || {}) };
    const batters = (c.batters || []).map((b, j) => ({ id: b.id, r: b.r || 0, b: b.b || 0, f4: b.f4 || 0, f6: b.f6 || 0, dots: b.dots || 0,
      out: b.out || null, retired: !!b.retired, how: b.how || "", order: j + 1, sr: b.b ? ((b.r || 0) * 100) / b.b : 0 }));
    const bowlers = (c.bowlers || []).map((b) => {
      const l = legalOf(b.o, S.bpo);
      return { id: b.id, legal: l, r: b.r || 0, w: b.w || 0, md: b.md || 0, dots: b.dots || 0, wd: b.wd || 0, nb: b.nb || 0, f4: b.f4 || 0, f6: b.f6 || 0,
        oversTxt: oversTxt(l, S.bpo), econ: l ? ((b.r || 0) * S.bpo) / l : 0 };
    });
    return {
      i: k + 1, bat: c.bat, runs: c.runs || 0, wkts: c.wkts || 0, legal, extras, batters, bowlers, fow: c.fow || [], parts: [], overs: [], overTot: [],
      done: true, endReason: c.dec ? "dec" : (c.wkts || 0) >= maxW ? "allout" : "overs", maxOv: S.overs || 0, maxW,
      oversTxt: oversTxt(legal, S.bpo), rr: legal ? ((c.runs || 0) * S.bpo) / legal : 0,
      extrasTotal: ["wd", "nb", "b", "lb", "pen", "other"].reduce((a, x) => a + (extras[x] || 0), 0),
      f4: batters.reduce((a, b) => a + b.f4, 0), f6: batters.reduce((a, b) => a + b.f6, 0), dots: 0,
    };
  });
  const TEST = S.format === "test";
  if (inns[1] && !TEST) inns[1].target = inns[0].runs + 1;
  const result = m.card.result || null;
  const test = TEST ? { on: true, follow: false, draw: !!result?.draw, day: S.days || 1 } : null;
  return { S, inns, result, cur: { over: true, i: inns.length, result, ...(TEST ? { test: true, day: test.day } : {}) }, maxW, superOver: false, card: true, test };
}

// ── ডাকওয়ার্থ-লুইস (স্ট্যান্ডার্ড পদ্ধতির ধাঁচে) ──
// বাকি ওভার u আর হারানো উইকেট w থাকলে দলের হাতে কত "সম্পদ" (৫০ ওভার, ১০ উইকেট = ১০০%)।
// রূপ: Z(u,w) = F(w)·[1 − e^(−b·u/F(w))], স্বাভাবিক করা যাতে Z(50,0) = 100%। b আর F(w) এমনভাবে বাছা যে
// প্রকাশিত স্ট্যান্ডার্ড টেবিলের কাছাকাছি আসে (২০ ওভার ০ উইকেট ≈ ৫৯%, ১০ ওভার ≈ ৩৪%)।
// আইসিসির এখনকার DLS-এর পুরো হিসাব প্রকাশ্য নয়, তাই এটা হুবহু তা নয়; পাড়ার খেলার জন্য যথেষ্ট।
const DL_B = 0.0315, DL_F = [1, 0.93, 0.855, 0.763, 0.655, 0.536, 0.411, 0.285, 0.169, 0.074, 0];
const DL_NORM = 1 - Math.exp(-DL_B * 50);
export function dlRes(u, w) {
  if (u <= 0 || w >= 10) return 0;
  const f = DL_F[Math.max(0, Math.min(10, w))];
  return (100 * f * (1 - Math.exp((-DL_B * u) / f))) / DL_NORM;
}
// দলে ১১ জনের কম হলে উইকেটের হিসাব ১০ উইকেটের মাপে টেনে নেওয়া
const dlW = (w, maxW) => (maxW >= 10 ? w : Math.round((w * 10) / Math.max(1, maxW)));
const DL_G = 245;   // ৫০ ওভারে গড় রান (নিচের স্তরের খেলার জন্য প্রচলিত মান)

// ── মূল হিসাব ──
// m: ম্যাচ (settings, toss, xi, team_a, team_b), events: [{seq, data}] বা data-র তালিকা
// বাড়তি ঘটনা: {t:"rain", i, overs} (ইনিংসের ওভার কমানো) · {t:"end", i, reason:"rain"} (বৃষ্টিতে খেলা শেষ) · {t:"so"} (সুপার ওভার)
export function compute(m, events) {
  // পুরোনো ম্যাচ যার শুধু স্কোরকার্ড আছে (অন্য অ্যাপ থেকে আনা), বল নেই
  if (m?.card?.inns?.length && !(events || []).length) return fromCard(m);
  const S = settingsOf(m);
  const evs = (events || []).map((e) => (e && e.data ? { ...e.data, seq: e.seq } : e)).filter(Boolean).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const maxW0 = S.lastMan ? S.players : S.players - 1;
  const inns = [];
  let superOver = false;
  // টেস্ট (কয়েক দিনের) ম্যাচ: প্রতি দল দুই ইনিংস, ওভারের সীমা নেই, ফলো-অন, দিন শেষ, ড্র
  const TEST = S.format === "test";
  const T = { on: TEST, follow: false, draw: false, day: 1 };
  const sideFor = (k) => {
    if (!TEST || k <= 2) return battingSide(m, k);
    if (k === 3) return T.follow ? inns[1]?.bat || other(firstBat(m)) : inns[0]?.bat || firstBat(m);
    return other(inns[2]?.bat || firstBat(m));
  };
  const get = (i) => {
    while (inns.length < i) {
      const k = inns.length + 1, inn = newInnings(k, sideFor(k));
      if (TEST) { inn.maxOv = 0; inn.maxW = maxW0; }
      else if (k >= 3) { inn.maxOv = 1; inn.maxW = Math.min(2, maxW0); }
      else {
        inn.maxW = maxW0;
        // প্রথম ইনিংসে ওভার কমলে দ্বিতীয় ইনিংসও সেই ওভারে (আলাদা করে বদলানো যায়)
        inn.maxOv = k === 2 && inns[0]?.maxOv ? inns[0].maxOv : S.overs || 0;
      }
      inn.rStart = inn.maxOv ? dlRes(inn.maxOv, 0) : 100;
      inn.pp = { ov: k <= 2 ? ppOvers(S) : 0, r: 0, w: 0 };
      if (penDue[inn.bat]) { inn.runs += penDue[inn.bat]; inn.extras.pen += penDue[inn.bat]; penDue[inn.bat] = 0; }
      inn.rLost = 0;
      inns.push(inn);
    }
    return inns[i - 1];
  };
  const ovLeft = (inn, maxOv) => Math.max(0, maxOv - inn.legal / S.bpo);
  let part = null;
  const penDue = { a: 0, b: 0 };   // ফিল্ডিং দলের পেনাল্টি, তাদের পরের ইনিংস শুরু হলে যোগ হবে
  let freeHitNext = false;
  let last = null;

  for (const e of evs) {
    if (e.t === "so") { superOver = true; continue; }
    if (e.t === "fo") { T.follow = true; continue; }
    if (e.t === "day") { T.day++; continue; }
    if (e.t === "draw") { T.draw = true; continue; }
    const i = e.i || 1;
    const inn = get(i);
    if (e.t === "rain") {
      const n = Math.max(0, +e.overs || 0);
      if (!inn.legal && !inn.wkts) { inn.maxOv = n; inn.rStart = dlRes(n, 0); }
      else {
        const w = dlW(inn.wkts, inn.maxW);
        inn.rLost += dlRes(ovLeft(inn, inn.maxOv), w) - dlRes(ovLeft(inn, n), w);
        inn.maxOv = n;
      }
      inn.cut = true;
      if (inn.maxOv && inn.legal >= inn.maxOv * S.bpo) { inn.done = true; inn.endReason = inn.endReason || "overs"; }
      continue;
    }
    if (e.t === "end") { inn.done = true; inn.endReason = e.reason === "rain" ? "rain" : e.reason === "dec" ? "dec" : inn.endReason || "end"; continue; }
    if (e.t === "pen" && e.to === "field") {
      const fside = other(inn.bat);
      const later = inns.find((x) => x.bat === fside && x.i > i);
      const earlier = [...inns].reverse().find((x) => x.bat === fside && x.i < i);
      // সীমিত ওভারে প্রথম ইনিংসে হলে দ্বিতীয় ইনিংস শুরু হলে যোগ; নইলে আগের ইনিংসে
      const tgt = later || (TEST ? (i < 4 ? null : earlier) : i % 2 === 1 ? null : earlier);
      if (tgt) { tgt.runs += e.r || 0; tgt.extras.pen += e.r || 0; } else penDue[fside] += e.r || 0;
      continue;
    }
    if (e.t === "pen") { inn.runs += e.r || 0; inn.extras.pen += e.r || 0; inn.overs[inn.overs.length - 1].push(ballLabel(e, S)); inn.overTot[inn.overTot.length - 1] += e.r || 0; continue; }
    if (e.t === "ret") { const b = batterOf(inn, e.p); if (b) b.retired = true; continue; }
    if (e.t !== "b") continue;

    const st = batterOf(inn, e.bat); batterOf(inn, e.ns);
    const bw = bowlerOf(inn, e.bowl);
    if (st) st.retired = false;
    // জুটি
    const pk = [e.bat, e.ns].filter(Boolean).sort().join("|");
    if (!part || part.key !== pk || part.i !== i) { part = { key: pk, i, a: e.bat, b: e.ns, runs: 0, balls: 0, wkt: inn.wkts + 1, ind: {}, ex: 0 }; inn.parts.push(part); }

    const bat = e.r || 0, xr = e.xr || 0;
    const inPP = inn.pp?.ov && inn.legal < inn.pp.ov * S.bpo;
    let total = bat, bowlerRuns = bat, legal = true;
    if (e.x === "wd") { const ex = (S.wd ?? 1) + xr; total = ex; bowlerRuns = ex; legal = false; inn.extras.wd += ex; if (bw) bw.wd += ex; }
    else if (e.x === "nb") { const pen = S.nb ?? 1; total = pen + bat + xr; bowlerRuns = pen + bat; legal = false; inn.extras.nb += pen; inn.extras[e.xk === "lb" ? "lb" : "b"] += xr; if (bw) bw.nb += 1; }
    else if (e.x === "b" || e.x === "lb") { total = xr; bowlerRuns = 0; inn.extras[e.x] += xr; }

    inn.runs += total;
    part.runs += total;
    if (inPP) inn.pp.r += total;
    if (e.x !== "wd") { part.balls++; }
    // জুটিতে কার কত: ব্যাটের রান ব্যাটারের, বাকিটা অতিরিক্ত
    if (e.bat && e.x !== "wd") { const me = (part.ind[e.bat] ||= { r: 0, b: 0 }); me.b++; me.r += bat; part.ex += total - bat; }
    else part.ex += total;
    // ব্যাটার: ব্যাটের রান আর বল (ওয়াইড বাদে সব বলে বল খেলা)
    if (st && e.x !== "wd") {
      st.b++;
      st.r += bat;
      if (isBoundary(e, 4)) { st.f4++; inn.f4++; if (bw) bw.f4++; }
      if (isBoundary(e, 6)) { st.f6++; inn.f6++; if (bw) bw.f6++; }
      if (bat === 0) st.dots++;
      // কত বলে পঞ্চাশ আর সেঞ্চুরি (দ্রুততম তালিকার জন্য)
      if (!st.b50 && st.r >= 50) st.b50 = st.b;
      if (!st.b100 && st.r >= 100) st.b100 = st.b;
    }
    if (bw) {
      bw.r += bowlerRuns;
      bw.overRuns += bowlerRuns;
      if (legal) { bw.legal++; bw.overLegal++; if (bowlerRuns === 0) bw.dots++; }
    }
    if (legal) { inn.legal++; if (total === 0) inn.dots++; }
    inn.overs[inn.overs.length - 1].push(ballLabel(e, S));
    inn.overTot[inn.overTot.length - 1] += total;

    // আউট (ফ্রি হিটে শুধু রান আউট/বাধা/দুবার মারা); ওয়াইডে স্টাম্পড/রান আউট, নো-বলে রান আউটও হয়
    if (e.w && e.w.k) {
      const fh = freeHitNext && S.freeHit && !["runout", "obstruct", "hittwice", "timedout", "retiredout"].includes(e.w.k);
      if (!fh) {
        const outId = e.w.out || e.bat;
        const ob = batterOf(inn, outId);
        if (ob) ob.out = { k: e.w.k, bowl: BOWLER_W.has(e.w.k) ? e.bowl : null, f: e.w.f || null, ...(e.w.wk != null ? { wk: !!e.w.wk } : {}) };
        if (bw && BOWLER_W.has(e.w.k)) bw.w++;
        inn.wkts++;
        if (inPP) inn.pp.w++;
        inn.fow.push({ w: inn.wkts, r: inn.runs, over: oversTxt(inn.legal, S.bpo), id: outId });
      }
    }
    freeHitNext = e.x === "nb";

    // ওভার শেষ: মেডেন হিসাব আর নতুন ঘর
    if (legal && inn.legal % S.bpo === 0) {
      if (bw && bw.overLegal >= S.bpo && bw.overRuns === 0) bw.md++;
      if (bw) { bw.overRuns = 0; bw.overLegal = 0; }
      inn.overs.push([]);
      inn.overTot.push(0);
    }
    // ইনিংস শেষ
    if (inn.wkts >= inn.maxW) { inn.done = true; inn.endReason = "allout"; }
    if (inn.maxOv && inn.legal >= inn.maxOv * S.bpo) { inn.done = true; inn.endReason = inn.endReason || "overs"; }
    if (TEST ? i === 4 : i % 2 === 0) {
      const tgt = TEST ? testTarget(inns) : targetOf(inns, i, S);
      if (tgt && inn.runs >= tgt) { inn.done = true; inn.endReason = "target"; }
    }
    last = { e, inn };
  }
  // শেষ খালি ওভারের ঘর বাদ
  for (const inn of inns) if (inn.overs.length > 1 && !inn.overs[inn.overs.length - 1].length) { inn.overs.pop(); inn.overTot.pop(); }
  for (const inn of inns) {
    inn.oversTxt = oversTxt(inn.legal, S.bpo);
    inn.rr = inn.legal ? (inn.runs * S.bpo) / inn.legal : 0;
    inn.extrasTotal = Object.values(inn.extras).reduce((a, b) => a + b, 0);
    for (const b of inn.bowlers) { b.oversTxt = oversTxt(b.legal, S.bpo); b.econ = b.legal ? (b.r * S.bpo) / b.legal : 0; }
    for (const b of inn.batters) b.sr = b.b ? (b.r * 100) / b.b : 0;
  }
  if (TEST) { if (inns[3]) inns[3].target = testTarget(inns); }
  else for (let k = 2; k <= inns.length; k += 2) { inns[k - 1].target = targetOf(inns, k, S); inns[k - 1].dls = !!dlsOn(inns, k); }

  const result = TEST ? testResult(inns, T) : resultOf(m, inns, S);
  const cur = current(m, inns, S, last, freeHitNext, evs, superOver, T, result);
  return { S, inns, result, cur, maxW: maxW0, superOver, test: TEST ? T : null };
}

// ডাকওয়ার্থ-লুইস লাগবে কি না: কোনো ইনিংসে ওভার কমেছে বা দ্বিতীয় ইনিংসের ওভার প্রথমটার চেয়ে কম/বেশি
const dlsOn = (inns, i) => i === 2 && inns[0] && inns[1] && (inns[0].cut || inns[1].cut || inns[1].maxOv !== inns[0].maxOv) && inns[0].maxOv > 0;
const resOf = (inn) => Math.max(0, inn.rStart - inn.rLost);
// দ্বিতীয় (বা সুপার ওভারে চতুর্থ) ইনিংসের লক্ষ্য
function targetOf(inns, i, S) {
  const a = inns[i - 2];
  if (!a) return null;
  if (!dlsOn(inns, i)) return a.runs + 1;
  const R1 = resOf(a), R2 = resOf(inns[i - 1]);
  if (!R1) return a.runs + 1;
  const par = R2 <= R1 ? (a.runs * R2) / R1 : a.runs + (DL_G * (R2 - R1)) / 100;
  return Math.floor(par) + 1;
}
// বৃষ্টিতে দ্বিতীয় ইনিংস থেমে গেলে এই মুহূর্তের "পার" স্কোর
function parNow(inns, S) {
  const [a, b] = inns;
  const R1 = resOf(a) || 100;
  const used = Math.max(0, resOf(b) - dlRes(Math.max(0, b.maxOv - b.legal / S.bpo), dlW(b.wkts, b.maxW)));
  return (a.runs * used) / R1;
}

// ── টেস্ট ম্যাচের হিসাব ──
const totOf = (inns, side, upto = 4) => inns.slice(0, upto).filter((x) => x.bat === side).reduce((a, x) => a + x.runs, 0);
// চতুর্থ ইনিংসের লক্ষ্য: প্রতিপক্ষের দুই ইনিংস মিলিয়ে − নিজেদের প্রথম ইনিংস + ১
function testTarget(inns) {
  const d = inns[3];
  if (!d) return null;
  return totOf(inns, other(d.bat), 3) - totOf(inns, d.bat, 3) + 1;
}
// ফলো-অনের জন্য এগিয়ে থাকতে হয়: ৫ দিনে ২০০, ৩-৪ দিনে ১৫০, ২ দিনে ১০০, ১ দিনে ৭৫ রান
export const followOnMargin = (days) => (days >= 5 ? 200 : days >= 3 ? 150 : days === 2 ? 100 : 75);
function testResult(inns, T) {
  if (T.draw) return { draw: true };
  const c = inns[2], d = inns[3];
  // তিন ইনিংসেই যে দল দুবার ব্যাট করেছে তারা পিছিয়ে থাকলে: ইনিংস ব্যবধানে হার
  if (c?.done && !d) {
    const x = c.bat, y = other(x);
    if (totOf(inns, x, 3) < totOf(inns, y, 3)) return { winner: y, by: "inns", margin: totOf(inns, y, 3) - totOf(inns, x, 3) };
  }
  if (!d) return null;
  const tgt = testTarget(inns);
  if (d.runs >= tgt) return { winner: d.bat, by: "wkts", margin: d.maxW - d.wkts };
  if (!d.done) return null;
  if (d.endReason !== "allout") return { draw: true };   // অলআউট না হয়ে খেলা শেষ: ড্র
  if (d.runs < tgt - 1) return { winner: other(d.bat), by: "runs", margin: tgt - 1 - d.runs };
  return { winner: null, tie: true };
}

// ── ফল ──
function resultOf(m, inns, S) {
  const [a, b] = inns;
  if (!a || !b) return null;
  // সুপার ওভার: যে দল বেশি রান করে
  if (inns[2]) {
    const [c, d] = [inns[2], inns[3]];
    if (!d) return null;
    if (d.runs > c.runs) return { winner: d.bat, by: "super", tie: false };
    if (!d.done) return null;
    if (d.runs < c.runs) return { winner: c.bat, by: "super", tie: false };
    return { winner: null, tie: true, by: "super" };
  }
  const tgt = b.target ?? a.runs + 1, dls = !!b.dls;
  // বৃষ্টিতে দ্বিতীয় ইনিংস থামলে পার স্কোরের সাথে তুলনা
  if (b.done && b.endReason === "rain" && b.runs < tgt) {
    const par = parNow(inns, S);
    if (b.runs > Math.floor(par)) return { winner: b.bat, by: "wkts", margin: b.maxW - b.wkts, dls: true, par: Math.floor(par) };
    if (b.runs < Math.floor(par)) return { winner: a.bat, by: "runs", margin: Math.floor(par) - b.runs, dls: true, par: Math.floor(par) };
    return { winner: null, tie: true, dls: true };
  }
  if (b.runs >= tgt) return { winner: b.bat, by: "wkts", margin: b.maxW - b.wkts, balls: b.maxOv ? b.maxOv * S.bpo - b.legal : null, dls };
  if (!b.done) return null;
  if (b.runs < tgt - 1) return { winner: a.bat, by: "runs", margin: tgt - 1 - b.runs, dls };
  return { winner: null, tie: true, dls };
}

// ── এখনকার অবস্থা: কে স্ট্রাইকে, কোন ইনিংস, নতুন ব্যাটার/বোলার লাগবে কি না ──
function current(m, inns, S, last, freeHit, evs, superOver, T, res0) {
  const res = res0 !== undefined ? res0 : resultOf(m, inns, S);
  const lastInn = inns[inns.length - 1];
  // কোন ইনিংস চলছে
  let i = lastInn ? lastInn.i : 1;
  // টেস্ট: ড্র বা ফল হলে শেষ; নইলে পরের ইনিংস (দ্বিতীয় ইনিংসের পর ফলো-অনের প্রশ্ন)
  if (T?.on && (T.draw || res)) return { over: true, i, result: res, day: T.day, test: true };
  if (T?.on && lastInn?.done) {
    if (inns.length >= 4) return { over: true, i, result: res, day: T.day, test: true };
    const k = lastInn.i + 1;
    const lead = inns.length === 2 ? inns[0].runs - inns[1].runs : 0;
    const bat = k === 3 ? (T.follow ? inns[1].bat : inns[0].bat) : other(inns[2]?.bat);
    return { i: k, striker: null, ns: null, bowler: null, needOpeners: true, needBowler: true, freeHit: false, overBalls: [], bat, day: T.day, test: true,
      canFollowOn: k === 3 && !T.follow && lead >= followOnMargin(S.days || 5), lead };
  }
  if (lastInn?.done) {
    // টাই হলে স্কোরার চাইলে সুপার ওভার (দ্বিতীয় ইনিংস যারা ব্যাট করেছে, তারা আগে ব্যাট করে)
    const tieNow = !res ? false : res.tie && inns.length === 2;
    if (inns.length === 2 && tieNow && superOver) return { i: 3, striker: null, ns: null, bowler: null, needOpeners: true, needBowler: true, freeHit: false, overBalls: [], superOver: true };
    if (res || inns.length >= 4 || (inns.length === 2 && !superOver)) return { over: true, i, result: res, canSuper: tieNow && !superOver };
    i = lastInn.i + 1;
    return { i, striker: null, ns: null, bowler: null, needOpeners: true, needBowler: true, freeHit: false, overBalls: [], superOver: i >= 3, maxOv: i === 2 ? inns[0]?.maxOv : 1 };
  }
  const inn = lastInn || null;
  if (!inn) return { i: 1, needOpeners: true, needBowler: true, overBalls: [] };
  // শেষ বল থেকে পরের অবস্থা
  const balls = evs.filter((e) => e.t === "b" && (e.i || 1) === i);
  const lb = balls[balls.length - 1];
  const retired = new Set(inn.batters.filter((b) => b.retired).map((b) => b.id));
  let striker = lb?.bat || null, ns = lb?.ns || null;
  if (lb) {
    if (lb.cross != null ? lb.cross : ranRuns(lb) % 2 === 1) [striker, ns] = [ns, striker];
    const overDone = lb.x !== "wd" && lb.x !== "nb" && inn.legal > 0 && inn.legal % S.bpo === 0;
    if (overDone) [striker, ns] = [ns, striker];
    // আউট হওয়া ব্যাটারের জায়গা খালি
    if (lb.w && inn.batters.find((b) => b.id === (lb.w.out || lb.bat))?.out) {
      const outId = lb.w.out || lb.bat;
      if (striker === outId) striker = null;
      if (ns === outId) ns = null;
    }
  }
  if (retired.has(striker)) striker = null;
  if (retired.has(ns)) ns = null;
  const overDone = lb && lb.x !== "wd" && lb.x !== "nb" && inn.legal % S.bpo === 0 && inn.legal > 0;
  const lastBowler = lb?.bowl || null;
  const alone = S.lastMan && i <= 2 && inn.wkts === inn.maxW - 1;   // শেষ ব্যাটার একা
  const tgt = i % 2 === 0 ? targetOf(inns, i, S) : null;
  return {
    i, striker, ns: alone ? null : ns, bowler: overDone ? null : lastBowler, lastBowler,
    needBatter: !striker || (!ns && !alone), needBowler: overDone || !lastBowler, alone,
    freeHit: freeHit && S.freeHit, overBalls: inn.overs[inn.overs.length - 1] || [],
    target: tgt, need: tgt != null ? tgt - inn.runs : null, dls: i === 2 && !!dlsOn(inns, 2),
    ballsLeft: inn.maxOv ? inn.maxOv * S.bpo - inn.legal : null, maxOv: inn.maxOv, superOver: !T?.on && i >= 3,
    ...(T?.on ? { test: true, day: T.day, target: i === 4 ? testTarget(inns) : null, need: i === 4 ? testTarget(inns) - inn.runs : null,
      // এগিয়ে/পিছিয়ে: ব্যাটিং দলের মোট − প্রতিপক্ষের মোট
      lead: totOf(inns, inn.bat) - totOf(inns, other(inn.bat)) } : {}),
  };
}

// পাওয়ারপ্লে কত ওভার (নিয়মে না থাকলে মোট ওভারের ৩০%, সর্বোচ্চ ১০; ০ = নেই; টেস্টে নেই)
export const ppOvers = (S) => (S.format === "test" || S.pp === 0 ? 0 : S.pp || (S.overs ? Math.min(10, Math.round(S.overs * 0.3)) : 0));

// বোলারের সর্বোচ্চ ওভার (নিয়মে না থাকলে মোট ওভারের পাঁচ ভাগের এক ভাগ, ভগ্নাংশ ওপরে; ০ = সীমা নেই)
export const bowlerCap = (S) => (S.maxBo === 0 ? 0 : S.maxBo || (S.overs ? Math.ceil(S.overs / 5) : 0));

// ফলের লেখা (বাংলা/ইংরেজি); nm(side) → দলের নাম
const BN_D = "০১২৩৪৫৬৭৮৯";
export const bnNum = (n, lang = "bn") => (lang === "bn" ? String(n).replace(/\d/g, (d) => BN_D[d]) : String(n));
export function resultText(res, nm, lang = "bn") {
  if (!res) return "";
  const N = (n) => bnNum(n, lang);
  if (res.draw) return lang === "bn" ? "ম্যাচ ড্র" : "Match drawn";
  if (res.by === "inns") return lang === "bn" ? `${nm(res.winner)} জিতেছে এক ইনিংস ও ${N(res.margin)} রানে` : `${nm(res.winner)} won by an innings and ${res.margin} run${res.margin === 1 ? "" : "s"}`;
  if (res.tie) return lang === "bn" ? (res.by === "super" ? "সুপার ওভারও টাই" : res.dls ? "ম্যাচ টাই (ডাকওয়ার্থ-লুইস)" : "ম্যাচ টাই") : (res.by === "super" ? "Super over tied" : "Match tied");
  const w = nm(res.winner);
  if (res.by === "super") return lang === "bn" ? `সুপার ওভারে জিতেছে ${w}` : `${w} won the super over`;
  const dl = res.dls || res.method === "dls" ? (lang === "bn" ? " (ডাকওয়ার্থ-লুইস)" : " (DLS)") : res.method === "rr" ? (lang === "bn" ? " (রান রেট পদ্ধতিতে)" : " (run-rate method)") : "";
  if (res.by === "runs") return (lang === "bn" ? `${w} জিতেছে ${N(res.margin)} রানে` : `${w} won by ${res.margin} run${res.margin === 1 ? "" : "s"}`) + dl;
  const balls = res.balls ? (lang === "bn" ? ` (${N(res.balls)} বল বাকি থাকতে)` : ` (${res.balls} balls left)`) : "";
  return (lang === "bn" ? `${w} জিতেছে ${N(res.margin)} উইকেটে${balls}` : `${w} won by ${res.margin} wicket${res.margin === 1 ? "" : "s"}${balls}`) + dl;
}

// তালিকার জন্য ছোট হিসাব (lc_matches.summary)
export function summaryOf(m, st) {
  const s = {};
  for (const inn of st.inns.slice(0, 2)) s[inn.bat] = { r: inn.runs, w: inn.wkts, o: inn.oversTxt };
  // টেস্ট: দুই ইনিংস একসাথে ("২৪৫ ও ১২০/৩")
  if (st.test) for (const side of ["a", "b"]) {
    const l = st.inns.filter((x) => x.bat === side);
    if (l.length) s[side] = { ...s[side], t: l.map((x) => `${x.runs}${x.wkts < st.maxW && !(x.done && x.endReason === "dec") ? "/" + x.wkts : ""}${x.endReason === "dec" ? "d" : ""}`).join(" & ") };
  }
  return { ...s, res: st.result || null, i: st.cur?.i || 1, test: !!st.test };
}

// ── টুর্নামেন্টের পয়েন্ট টেবিল (নেট রান রেটসহ): জয় ২, টাই/ফল নেই ১ ──
// matches: [{m, st}] শেষ হওয়া ম্যাচ
export function pointsTable(teamIds, matches, pts = { win: 2, tie: 1, nr: 1 }) {
  const T = new Map(teamIds.map((id) => [id, { id, p: 0, w: 0, l: 0, t: 0, nr: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0 }]));
  for (const { m, st } of matches) {
    const A = T.get(m.team_a), B = T.get(m.team_b);
    if (!A || !B) continue;
    const id = (side) => (side === "a" ? m.team_a : m.team_b);
    if (m.status === "abandoned") { for (const x of [A, B]) { x.p++; x.nr++; x.pts += pts.nr; } continue; }
    const res = st.result;
    if (!res) continue;
    A.p++; B.p++;
    if (res.tie || res.draw) { A.t++; B.t++; A.pts += pts.tie; B.pts += pts.tie; }
    else { const W = T.get(id(res.winner)), L = T.get(id(res.winner === "a" ? "b" : "a")); W.w++; W.pts += pts.win; L.l++; }
    // নেট রান রেট: অলআউট হলে পুরো ওভার ধরে
    const full = st.S.overs * st.S.bpo;
    for (const inn of st.inns.slice(0, 2)) {
      const bat = T.get(id(inn.bat)), bowl = T.get(id(inn.bat === "a" ? "b" : "a"));
      const balls = inn.endReason === "allout" && full ? full : inn.legal;
      bat.rf += inn.runs; bat.bf += balls; bowl.ra += inn.runs; bowl.ba += balls;
    }
  }
  const bpo = 6;
  return [...T.values()].map((x) => ({ ...x, nrr: (x.bf ? (x.rf * bpo) / x.bf : 0) - (x.ba ? (x.ra * bpo) / x.ba : 0) }))
    .sort((a, b) => b.pts - a.pts || b.nrr - a.nrr || b.w - a.w);
}

// ── এই ম্যাচে কোন দিকের উইকেটকিপার(রা): লোকাল ক্রিকেটে কিপার বদলায়, তাই একাধিক হতে পারে ──
//    ম্যাচে বলা (settings.roles.wk), স্কোরিংয়ে "উইকেটকিপারের ক্যাচ" দাগ দেওয়া, আর যাঁরা স্টাম্পিং করেছেন
export function keepersOf(m, st, side) {
  const K = new Set();
  const r = m.settings?.roles?.[side]?.wk;
  if (r) K.add(r);
  for (const inn of st.inns) if (inn.bat !== side) for (const b of inn.batters) if (b.out?.f && (b.out.k === "stumped" || (b.out.k === "caught" && b.out.wk))) K.add(b.out.f);
  return K;
}
// পরিসংখ্যানে সুপার ওভার গোনা হয় না (আইসিসির নিয়ম); টেস্টে চার ইনিংসই আসল
export const statInns = (st) => (st.test ? st.inns : st.inns.filter((x) => x.i <= 2));
export const keeperOf = (m, st, side) => [...keepersOf(m, st, side)][0] || null;
// ক্যাচটা কি উইকেটকিপারের? স্কোরিংয়ে দাগ থাকলে সেটা; পুরনো বা আমদানি করা ম্যাচে কিপারের তালিকা দেখে
export const isKeeperCatch = (out, K) => out?.k === "caught" && (out.wk != null ? !!out.wk : K.has(out.f));

// ── খেলোয়াড়ের হিসাব (ক্যারিয়ার/টুর্নামেন্ট): items = [{m, st}], pid; side(m) → খেলোয়াড় কোন দিকে ("a"/"b") ──
export function playerStats(pid, items) {
  const bat = { inns: 0, r: 0, b: 0, no: 0, f4: 0, f6: 0, hs: 0, hsNo: false, f30: 0, f50: 0, f100: 0, ducks: 0, dots: 0 };
  const bowl = { inns: 0, legal: 0, r: 0, w: 0, md: 0, dots: 0, wd: 0, nb: 0, best: null, w3: 0, w5: 0 };
  const field = { ct: 0, st: 0, ro: 0, ctwk: 0, wkm: 0 };   // ctwk: উইকেটকিপার হিসেবে ক্যাচ; wkm: কিপার হিসেবে ম্যাচ
  let matches = 0;
  for (const { m, st } of items) {
    if (![...(m.xi?.a || []), ...(m.xi?.b || [])].includes(pid)) continue;
    matches++;
    const K = { a: keepersOf(m, st, "a"), b: keepersOf(m, st, "b") };
    if (K.a.has(pid) || K.b.has(pid)) field.wkm++;
    for (const inn of statInns(st)) {
      const b = inn.batters.find((x) => x.id === pid);
      if (b && (b.b > 0 || b.out || b.r > 0)) {
        bat.inns++; bat.r += b.r; bat.b += b.b; bat.f4 += b.f4; bat.f6 += b.f6; bat.dots += b.dots;
        if (!b.out) bat.no++;
        if (b.r > bat.hs || (b.r === bat.hs && !b.out)) { bat.hs = b.r; bat.hsNo = !b.out; }
        if (b.r >= 100) bat.f100++; else if (b.r >= 50) bat.f50++; else if (b.r >= 30) bat.f30++;
        if (b.r === 0 && b.out) bat.ducks++;
      }
      const w = inn.bowlers.find((x) => x.id === pid);
      if (w && (w.legal || w.wd || w.nb)) {
        bowl.inns++; bowl.legal += w.legal; bowl.r += w.r; bowl.w += w.w; bowl.md += w.md; bowl.dots += w.dots; bowl.wd += w.wd; bowl.nb += w.nb;
        if (!bowl.best || w.w > bowl.best.w || (w.w === bowl.best.w && w.r < bowl.best.r)) bowl.best = { w: w.w, r: w.r };
        if (w.w >= 5) bowl.w5++; else if (w.w >= 3) bowl.w3++;
      }
      for (const x of inn.batters) {
        if (!x.out || x.out.f !== pid) continue;
        if (x.out.k === "caught") { field.ct++; if (isKeeperCatch(x.out, K[inn.bat === "a" ? "b" : "a"])) field.ctwk++; } else if (x.out.k === "stumped") field.st++; else if (x.out.k === "runout") field.ro++;
      }
    }
  }
  const outs = bat.inns - bat.no;
  bat.avg = outs ? bat.r / outs : null;
  bat.sr = bat.b ? (bat.r * 100) / bat.b : null;
  bowl.econ = bowl.legal ? (bowl.r * 6) / bowl.legal : null;
  bowl.avg = bowl.w ? bowl.r / bowl.w : null;
  bowl.sr = bowl.w ? bowl.legal / bowl.w : null;
  bowl.dotPct = bowl.legal ? (bowl.dots * 100) / bowl.legal : null;
  return { matches, bat, bowl, field };
}

// ── টুর্নামেন্টের সেরা: সর্বোচ্চ রান, উইকেট, ছক্কা ──
export function leaders(items) {
  const runs = new Map(), wkts = new Map(), sixes = new Map(), hs = [];
  const add = (map, id, v) => map.set(id, (map.get(id) || 0) + v);
  for (const { st } of items) for (const inn of statInns(st)) {
    for (const b of inn.batters) { add(runs, b.id, b.r); add(sixes, b.id, b.f6); hs.push({ id: b.id, r: b.r, b: b.b, no: !b.out }); }
    for (const w of inn.bowlers) add(wkts, w.id, w.w);
  }
  const top = (map) => [...map].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, v]) => ({ id, v }));
  return { runs: top(runs), wkts: top(wkts), sixes: top(sixes), hs: hs.sort((a, b) => b.r - a.r).slice(0, 5) };
}

// ── র‍্যাংকিং: অনেক ম্যাচ মিলিয়ে প্রতিটা খেলোয়াড়ের পুরো হিসাব, তারপর নানা তালিকা (যোগ্যতার শর্তসহ) ──
// items = [{m, st}] · ফেরত { players: Map, cats: [{key, group, bn, en, list:[{id, v, sub}], dec}] }
export function rankings(items) {
  const P = new Map();
  const g = (id) => {
    if (!P.has(id)) P.set(id, { id, potm: 0, matches: 0, team: null, inns: 0, r: 0, b: 0, no: 0, f4: 0, f6: 0, hs: 0, hsNo: false, f30: 0, f50: 0, f100: 0, ducks: 0, bdots: 0,
      binns: 0, legal: 0, rc: 0, w: 0, md: 0, dots: 0, wd: 0, nb: 0, best: null, w3: 0, w5: 0, ct: 0, st: 0, ro: 0, ctwk: 0, wkm: 0, innsList: [], bowlList: [] });
    return P.get(id);
  };
  for (const { m, st } of items) {
    if (m.potm) g(m.potm).potm++;
    const won = m.status !== "abandoned" && (m.summary?.res || st.result)?.winner;
    for (const side of ["a", "b"]) for (const id of m.xi?.[side] || []) { const x = g(id); x.matches++; if (won) { if (won === side) x.won = (x.won || 0) + 1; else x.lost = (x.lost || 0) + 1; } const tm = side === "a" ? m.a : m.b; if (tm?.id) { x.tc ||= {}; const e = (x.tc[tm.id] ||= { t: tm, n: 0 }); e.n++; if (!x.team || e.n > (x.tc[x.team.id]?.n || 0)) x.team = tm; } }
    const K = { a: keepersOf(m, st, "a"), b: keepersOf(m, st, "b") };
    for (const k of new Set([...K.a, ...K.b])) g(k).wkm++;
    for (const inn of statInns(st)) {
      for (const b of inn.batters) {
        if (!(b.b > 0 || b.out || b.r > 0)) continue;
        const x = g(b.id);
        x.inns++; x.r += b.r; x.b += b.b; x.f4 += b.f4; x.f6 += b.f6; x.bdots += b.dots;
        if (!b.out) x.no++;
        if (b.r > x.hs || (b.r === x.hs && !b.out)) { x.hs = b.r; x.hsNo = !b.out; }
        if (b.r >= 100) x.f100++; else if (b.r >= 50) x.f50++; else if (b.r >= 30) x.f30++;
        if (b.r === 0 && b.out) x.ducks++;
        x.innsList.push({ r: b.r, b: b.b, no: !b.out, m: m.id, b50: b.b50 || null, b100: b.b100 || null });
      }
      for (const w of inn.bowlers) {
        if (!(w.legal || w.wd || w.nb)) continue;
        const x = g(w.id);
        x.binns++; x.legal += w.legal; x.rc += w.r; x.w += w.w; x.md += w.md; x.dots += w.dots; x.wd += w.wd; x.nb += w.nb;
        // ডটের হার শুধু যেসব ম্যাচে ডট লেখা আছে (আমদানি করা কার্ডে অনেক সময় থাকে না)
        if (!st.card || inn.bowlers.some((y) => y.dots)) { x.dl = (x.dl || 0) + w.legal; x.dd = (x.dd || 0) + w.dots; }
        if (!x.best || w.w > x.best.w || (w.w === x.best.w && w.r < x.best.r)) x.best = { w: w.w, r: w.r };
        if (w.w >= 5) x.w5++; else if (w.w >= 3) x.w3++;
        x.bowlList.push({ w: w.w, r: w.r, legal: w.legal, m: m.id });
      }
      for (const b of inn.batters) {
        if (!b.out?.f) continue;
        const x = g(b.out.f);
        if (b.out.k === "caught") { x.ct++; if (isKeeperCatch(b.out, K[inn.bat === "a" ? "b" : "a"])) x.ctwk++; } else if (b.out.k === "stumped") x.st++; else if (b.out.k === "runout") x.ro++;
      }
    }
  }
  const all = [...P.values()];
  for (const x of all) {
    const outs = x.inns - x.no;
    x.avg = outs ? x.r / outs : null;
    x.sr = x.b ? (x.r * 100) / x.b : null;
    x.econ = x.legal ? (x.rc * 6) / x.legal : null;
    x.bavg = x.w ? x.rc / x.w : null;
    x.bsr = x.w ? x.legal / x.w : null;
    x.bpct = x.r ? ((x.f4 * 4 + x.f6 * 6) * 100) / x.r : null;
    // সবচেয়ে মূল্যবান: রান ১, চার ১, ছক্কা ২, উইকেট ২০, মেডেন ৮, ক্যাচ/স্টাম্পিং ৮, রান আউট ৬, ডট বল ১
    x.mvp = x.r + x.f4 + x.f6 * 2 + x.w * 20 + x.md * 8 + (x.ct + x.st) * 8 + x.ro * 6 + x.dots;
  }
  const ov = (l) => `${Math.floor(l / 6)}${l % 6 ? "." + (l % 6) : ""}`;
  const top = (arr, val, sub, dir = -1, n = 50) => arr.filter((x) => val(x) != null && (dir < 0 ? val(x) > 0 : true))
    .sort((a, b) => (dir < 0 ? val(b) - val(a) : val(a) - val(b)) || b.matches - a.matches).slice(0, n).map((x) => ({ id: x.id, v: val(x), sub: sub(x) }));
  // এক ইনিংসের তালিকা (সর্বোচ্চ রান, সেরা বোলিং)
  const hsList = all.flatMap((x) => x.innsList.map((i) => ({ id: x.id, v: i.r, no: i.no, sub: { b: i.b, no: i.no } }))).sort((a, b) => b.v - a.v || a.sub.b - b.sub.b).slice(0, 50);
  const bbList = all.flatMap((x) => x.bowlList.filter((i) => i.w > 0).map((i) => ({ id: x.id, v: i.w, sub: { r: i.r, o: ov(i.legal) } }))).sort((a, b) => b.v - a.v || a.sub.r - b.sub.r).slice(0, 50);
  const bat = all.filter((x) => x.inns > 0), bowl = all.filter((x) => x.legal > 0);
  const fast = (k) => all.flatMap((x) => x.innsList.filter((i) => i[k]).map((i) => ({ id: x.id, v: i[k], sub: { r: i.r, no: i.no } }))).sort((a, b) => a.v - b.v || b.sub.r - a.sub.r).slice(0, 50);
  const spells = all.flatMap((x) => x.bowlList.filter((i) => i.legal >= 12).map((i) => ({ id: x.id, v: (i.r * 6) / i.legal, sub: { w: i.w, r: i.r, o: ov(i.legal) } }))).sort((a, b) => a.v - b.v || b.sub.w - a.sub.w).slice(0, 50);
  const cats = [
    { key: "mvp", group: "all", bn: "সবচেয়ে মূল্যবান", en: "Most valuable", list: top(all, (x) => x.mvp, (x) => ({ r: x.r, w: x.w })), hint: { bn: "রান, উইকেট, ক্যাচ আর ডট বল মিলিয়ে পয়েন্ট", en: "Points from runs, wickets, catches and dots" } },
    { key: "runs", group: "bat", bn: "সর্বোচ্চ রান", en: "Most runs", list: top(bat, (x) => x.r, (x) => ({ inns: x.inns, avg: x.avg, sr: x.sr })) },
    { key: "hs", group: "bat", bn: "এক ইনিংসে সর্বোচ্চ", en: "Highest score", list: hsList },
    { key: "avg", group: "bat", bn: "সেরা গড়", en: "Best average", dec: 2, list: top(bat.filter((x) => x.inns >= 3 && x.inns - x.no >= 1), (x) => x.avg, (x) => ({ inns: x.inns, r: x.r })), hint: { bn: "অন্তত ৩ ইনিংস", en: "Min 3 innings" } },
    { key: "sr", group: "bat", bn: "সেরা স্ট্রাইক রেট", en: "Best strike rate", dec: 1, list: top(bat.filter((x) => x.b >= 30), (x) => x.sr, (x) => ({ r: x.r, b: x.b })), hint: { bn: "অন্তত ৩০ বল", en: "Min 30 balls" } },
    { key: "f6", group: "bat", bn: "সবচেয়ে বেশি ছক্কা", en: "Most sixes", list: top(bat, (x) => x.f6, (x) => ({ r: x.r, inns: x.inns })) },
    { key: "f4", group: "bat", bn: "সবচেয়ে বেশি চার", en: "Most fours", list: top(bat, (x) => x.f4, (x) => ({ r: x.r, inns: x.inns })) },
    { key: "f50", group: "bat", bn: "পঞ্চাশ ও সেঞ্চুরি", en: "50s & 100s", list: top(bat, (x) => x.f50 + x.f100, (x) => ({ f50: x.f50, f100: x.f100 })) },
    { key: "bpct", group: "bat", bn: "বাউন্ডারি থেকে রান (%)", en: "Boundary %", dec: 0, list: top(bat.filter((x) => x.r >= 50), (x) => x.bpct, (x) => ({ r: x.r })), hint: { bn: "অন্তত ৫০ রান", en: "Min 50 runs" } },
    { key: "wkts", group: "bowl", bn: "সর্বোচ্চ উইকেট", en: "Most wickets", list: top(bowl, (x) => x.w, (x) => ({ o: ov(x.legal), econ: x.econ, avg: x.bavg })) },
    { key: "bb", group: "bowl", bn: "এক ইনিংসে সেরা বোলিং", en: "Best bowling", list: bbList },
    { key: "econ", group: "bowl", bn: "সেরা ইকোনমি", en: "Best economy", dec: 2, list: top(bowl.filter((x) => x.legal >= 24), (x) => x.econ, (x) => ({ o: ov(x.legal), w: x.w }), 1), hint: { bn: "অন্তত ৪ ওভার", en: "Min 4 overs" } },
    { key: "bavg", group: "bowl", bn: "সেরা বোলিং গড়", en: "Best bowling average", dec: 2, list: top(bowl.filter((x) => x.w >= 3), (x) => x.bavg, (x) => ({ w: x.w, o: ov(x.legal) }), 1), hint: { bn: "অন্তত ৩ উইকেট", en: "Min 3 wickets" } },
    { key: "dots", group: "bowl", bn: "সবচেয়ে বেশি ডট বল", en: "Most dot balls", list: top(bowl, (x) => x.dots, (x) => ({ o: ov(x.legal), pct: x.legal ? (x.dots * 100) / x.legal : 0 })) },
    { key: "md", group: "bowl", bn: "সবচেয়ে বেশি মেডেন", en: "Most maidens", list: top(bowl, (x) => x.md, (x) => ({ o: ov(x.legal) })) },
    { key: "ct", group: "field", bn: "ক্যাচ (ফিল্ডার)", en: "Catches (fielder)", list: top(all, (x) => x.ct - x.ctwk, (x) => ({ m: x.matches })) },
    { key: "wk", group: "field", bn: "কিপার হিসেবে আউট", en: "Keeping dismissals", list: top(all, (x) => x.ctwk + x.st, (x) => ({ ct: x.ctwk, st: x.st, m: x.wkm })) },
    { key: "potm", group: "all", bn: "সবচেয়ে বেশি ম্যাচসেরা", en: "Most player of the match", list: top(all, (x) => x.potm, (x) => ({ m: x.matches })) },
    { key: "mat", group: "all", bn: "সবচেয়ে বেশি ম্যাচ", en: "Most matches", list: top(all, (x) => x.matches, (x) => ({ r: x.r, w: x.w })) },
    { key: "won", group: "all", bn: "সবচেয়ে বেশি জয়", en: "Most wins", list: top(all, (x) => x.won || 0, (x) => ({ m: x.matches, l: x.lost || 0 })) },
    { key: "f30", group: "bat", bn: "৩০+ রানের ইনিংস", en: "30+ scores", list: top(bat, (x) => x.f30 + x.f50 + x.f100, (x) => ({ inns: x.inns, r: x.r })) },
    { key: "w3", group: "bowl", bn: "৩+ উইকেটের ইনিংস", en: "3+ wicket hauls", list: top(bowl, (x) => x.w3 + x.w5, (x) => ({ w: x.w, o: ov(x.legal) })) },
    { key: "bsr", group: "bowl", bn: "সেরা বোলিং স্ট্রাইক রেট", en: "Best bowling strike rate", dec: 1, list: top(bowl.filter((x) => x.w >= 3), (x) => x.bsr, (x) => ({ w: x.w, o: ov(x.legal) }), 1), hint: { bn: "কত বল পরপর উইকেট · অন্তত ৩ উইকেট", en: "Balls per wicket · min 3 wickets" } },
    { key: "st", group: "field", bn: "সবচেয়ে বেশি স্টাম্পিং", en: "Most stumpings", list: top(all, (x) => x.st, (x) => ({ m: x.matches })) },
    { key: "ro", group: "field", bn: "সবচেয়ে বেশি রান আউট", en: "Most run outs", list: top(all, (x) => x.ro, (x) => ({ m: x.matches })) },
    { key: "f50fast", group: "bat", bn: "দ্রুততম পঞ্চাশ", en: "Fastest fifty", list: fast("b50"), hint: { bn: "কত বলে পঞ্চাশ (বল ধরে স্কোর করা ম্যাচ)", en: "Balls taken (ball-by-ball matches)" } },
    { key: "f100fast", group: "bat", bn: "দ্রুততম সেঞ্চুরি", en: "Fastest hundred", list: fast("b100") },
    { key: "bpb", group: "bat", bn: "সবচেয়ে কম বলে বাউন্ডারি", en: "Balls per boundary", dec: 1, list: top(bat.filter((x) => x.b >= 30 && x.f4 + x.f6 > 0), (x) => x.b / (x.f4 + x.f6), (x) => ({ f4: x.f4, f6: x.f6, b: x.b }), 1), hint: { bn: "অন্তত ৩০ বল", en: "Min 30 balls" } },
    { key: "no", group: "bat", bn: "সবচেয়ে বেশি অপরাজিত", en: "Most not outs", list: top(bat, (x) => x.no, (x) => ({ inns: x.inns, r: x.r })) },
    { key: "ducks", group: "bat", bn: "সবচেয়ে বেশি শূন্য", en: "Most ducks", list: top(bat, (x) => x.ducks, (x) => ({ inns: x.inns, r: x.r })) },
    { key: "spell", group: "bowl", bn: "এক ইনিংসে সেরা ইকোনমি", en: "Best economy in a spell", dec: 2, list: spells, hint: { bn: "অন্তত ২ ওভার", en: "Min 2 overs" } },
    { key: "dotpct", group: "bowl", bn: "ডট বলের হার", en: "Dot-ball %", dec: 0, list: top(bowl.filter((x) => x.dl >= 24), (x) => (x.dd * 100) / x.dl, (x) => ({ o: ov(x.dl), d: x.dd })), hint: { bn: "অন্তত ৪ ওভার", en: "Min 4 overs" } },
    { key: "w5", group: "bowl", bn: "পাঁচ উইকেট", en: "Five-wicket hauls", list: top(bowl, (x) => x.w5, (x) => ({ w: x.w, o: ov(x.legal) })) },
    { key: "ex", group: "bowl", bn: "সবচেয়ে বেশি ওয়াইড-নো বল", en: "Most wides & no-balls", list: top(bowl, (x) => x.wd + x.nb, (x) => ({ wd: x.wd, nb: x.nb, o: ov(x.legal) })) },
    { key: "dis", group: "field", bn: "সবচেয়ে বেশি আউটে ভূমিকা", en: "Most dismissals", list: top(all, (x) => x.ct + x.st + x.ro, (x) => ({ ct: x.ct, st: x.st, ro: x.ro })) },
  ];
  return { players: P, cats: cats.filter((c) => c.list.length) };
}

// পর্বের নাম ভাষা অনুযায়ী (ডেটায় যেভাবেই লেখা থাকুক)
const STAGES = [[/^group\s*\w?\s*(stage|match)?$|^গ্রুপ পর্ব$/i, "গ্রুপ পর্ব", "Group stage"], [/^quarter[- ]?final$|^কোয়ার্টার ফাইনাল$/i, "কোয়ার্টার ফাইনাল", "Quarter-final"],
  [/^semi[- ]?final$|^সেমিফাইনাল$/i, "সেমিফাইনাল", "Semi-final"], [/^final$|^ফাইনাল$/i, "ফাইনাল", "Final"], [/^eliminator$|^এলিমিনেটর$/i, "এলিমিনেটর", "Eliminator"], [/^qualifier 1$/i, "কোয়ালিফায়ার ১", "Qualifier 1"], [/^qualifier 2$/i, "কোয়ালিফায়ার ২", "Qualifier 2"], [/^playoffs?$/i, "প্লে-অফ", "Playoffs"], [/^qualifier( \d)?$|^কোয়ালিফায়ার$/i, "কোয়ালিফায়ার", "Qualifier"]];
const GBN = { A: "এ", B: "বি", C: "সি", D: "ডি", E: "ই", F: "এফ", G: "জি", H: "এইচ" };
export const stageName = (x, lang) => {
  const t = (x || "").trim(), bn = lang === "bn";
  const g = /^group\s+([a-h])$/i.exec(t);
  if (g) { const k = g[1].toUpperCase(); return bn ? `গ্রুপ ${GBN[k]}` : `Group ${k}`; }
  const r = /^round of (\d+)$/i.exec(t);
  if (r) { const n = +r[1]; return bn ? (n === 16 ? "শেষ ষোলো" : n === 32 ? "শেষ বত্রিশ" : n === 64 ? "শেষ চৌষট্টি" : `শেষ ${bnNum(n, "bn")}`) : `Round of ${n}`; }
  if (/^3rd place$/i.test(t)) return bn ? "তৃতীয় স্থান নির্ধারণী" : "Third-place match";
  if (/^league$/i.test(t)) return bn ? "লিগ পর্ব" : "League";
  const h = STAGES.find(([re]) => re.test(t)); return h ? (bn ? h[1] : h[2]) : t;
};

// ঘড়ির সময় (ঢাকা): বাংলায় "বিকেল ৩:৩০", ইংরেজিতে "3:30 PM"
export function clockText(iso, lang = "bn") {
  const d = new Date(Date.parse(iso) + 6 * 3600e3), h = d.getUTCHours(), mi = String(d.getUTCMinutes()).padStart(2, "0"), h12 = ((h + 11) % 12) + 1;
  if (lang !== "bn") return `${h12}:${mi} ${h < 12 ? "AM" : "PM"}`;
  const part = h < 5 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকেল" : h < 20 ? "সন্ধ্যা" : "রাত";
  return `${part} ${bnNum(`${h12}:${mi}`, "bn")}`;
}
