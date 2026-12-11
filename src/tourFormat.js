// ═══════════════════════════════════════════════════════════════
//  টুর্নামেন্টের ফরম্যাট: লিগ, গ্রুপ + নকআউট, সরাসরি নকআউট
//  tournament.settings.fmt = {
//    type: "league" | "groups" | "ko",
//    legs: 1 | 2,          লিগ/গ্রুপে প্রতিটা জুটি কতবার খেলবে
//    groups: 2 | 3 | 4 | 8, গ্রুপ কয়টা (type "groups")
//    adv: n,               লিগ থেকে কয়টা দল (০ = শুধু লিগ, চ্যাম্পিয়ন টেবিলের শীর্ষ দল), গ্রুপ থেকে প্রতি গ্রুপে কয়টা
//    third: bool,          তৃতীয় স্থান নির্ধারণী
//    draw: "order" | "random"  সরাসরি নকআউটে প্রথম রাউন্ডের জুটি
//    po: "std" | "ipl"   লিগের শীর্ষ ৪: ১-৪ ও ২-৩ সেমিফাইনাল, নাকি আইপিএল ধাঁচ (কোয়ালিফায়ার ১, এলিমিনেটর, কোয়ালিফায়ার ২, ফাইনাল)
//  }
//  দলের গ্রুপ lc_tournament_teams.grp-এ ("A", "B"…)
//  নকআউট ম্যাচের জায়গা match.settings.slot = { r, k }: r = রাউন্ড (০ থেকে), k = সেই রাউন্ডে কত নম্বর
//  তৃতীয় স্থানের ম্যাচ: slot = { r: শেষ রাউন্ড, k: 1 }
// ═══════════════════════════════════════════════════════════════
import { pointsTable } from "./cricket.js";

export const GROUP_KEYS = "ABCDEFGH".split("");
export const GROUP_BN = { A: "এ", B: "বি", C: "সি", D: "ডি", E: "ই", F: "এফ", G: "জি", H: "এইচ" };
export const nextPow2 = (n) => { let p = 1; while (p < n) p *= 2; return p; };

// রাউন্ডের নাম (ইংরেজিতে রাখা; stageName বাংলা করে) · size = রাউন্ডে কয়টা দল
export function roundStage(size) {
  if (size <= 2) return "Final";
  if (size === 4) return "Semi-final";
  if (size === 8) return "Quarter-final";
  return `Round of ${size}`;
}
export const THIRD = "3rd place";
export const groupStage = (g) => `Group ${g}`;
export const LEAGUE = "League";
export const Q1 = "Qualifier 1", Q2 = "Qualifier 2", ELIM = "Eliminator", PLAYOFFS = "Playoffs";
// আইপিএল ধাঁচের প্লে-অফ
export const isIpl = (fmt) => fmt?.type === "league" && fmt.adv === 4 && fmt.po === "ipl";
// ম্যাচ এখনো শুরু হয়নি (নতুন সূচিতে মুছে ফেলা যায়)
export const unplayed = (m) => !m.status || m.status === "scheduled";
// নকআউটের পর্ব কিনা (পয়েন্ট টেবিলে গোনা হয় না)
export const KO_RE = /final|semi|quarter|eliminator|qualifier|knock|round of|3rd|third|ফাইনাল|সেমি|কোয়ার্টার|এলিমিনেটর|কোয়ালিফায়ার|শেষ ষোলো|শেষ বত্রিশ|তৃতীয়/i;

// ── রাউন্ড রবিন (চক্র পদ্ধতি): প্রতি রাউন্ডে প্রত্যেক দল একবার, বিজোড় হলে একজন বিশ্রামে ──
export function roundRobin(ids, legs = 1) {
  const t = [...ids];
  if (t.length < 2) return [];
  if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  let arr = t.slice();
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);   // ঘুরিয়ে দেওয়া, যাতে একই দল সবসময় প্রথমে না থাকে
    }
    rounds.push(pairs);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  const one = rounds.flat();
  return legs === 2 ? [...one, ...one.map(([a, b]) => [b, a])] : one;
}

// ── গ্রুপে ভাগ: সাপের মতো (১ম→A, ২য়→B … তারপর উল্টো), যাতে শক্তি ছড়িয়ে থাকে ──
export function splitGroups(ids, n) {
  const G = Object.fromEntries(GROUP_KEYS.slice(0, n).map((g) => [g, []]));
  ids.forEach((id, i) => { const row = Math.floor(i / n), col = i % n; G[GROUP_KEYS[row % 2 ? n - 1 - col : col]].push(id); });
  return G;
}
export const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

// ── নকআউটে কয়টা দল ওঠে ──
export function koSize(fmt, nTeams) {
  if (!fmt) return 0;
  if (fmt.type === "ko") return nTeams >= 2 ? nextPow2(nTeams) : 0;
  if (fmt.type === "league") return fmt.adv >= 2 ? fmt.adv : 0;
  if (fmt.type === "groups") return nextPow2((fmt.groups || 2) * (fmt.adv || 1));
  return 0;
}

// ── প্রথম নকআউট রাউন্ডের জায়গাগুলো (দৈর্ঘ্য = koSize), প্রতিটা { src: "A1" | "L3" | "T:<id>" | null(বাই) } ──
//    গ্রুপ থেকে: A1 বনাম B2, B1 বনাম A2 (একই গ্রুপের দুজন যতটা সম্ভব দেরিতে মুখোমুখি)
//    লিগ থেকে: ১ বনাম ৪, ২ বনাম ৩ (৮ হলে ১-৮, ৪-৫, ২-৭, ৩-৬)
//    সরাসরি: তালিকার ক্রমে (বা ড্র), দল কম হলে ওপরের দলগুলো বাই পায়
export function seedOrder(n) {
  // মান বাছাইয়ের ক্রম: ১ আর ২ ফাইনালের আগে দেখা হয় না
  let s = [1];
  while (s.length < n) { const m = s.length * 2 + 1; s = s.flatMap((x) => [x, m - x]); }
  return s;
}
export function firstRound(fmt, teamIds, groupsMap) {
  const P = koSize(fmt, teamIds.length);
  if (!P) return [];
  if (fmt.type === "league") return seedOrder(P).map((s) => ({ src: "L" + s }));
  if (fmt.type === "groups") {
    const gs = GROUP_KEYS.slice(0, fmt.groups || 2), adv = fmt.adv || 1;
    const q = [];
    if (adv === 1) { for (const g of gs) q.push(g + "1"); }
    else {
      // প্রতি জোড়া গ্রুপ: A1-B2, B1-A2 (তিন গ্রুপ বা বেশি জনের বেলায় ক্রমিক মান)
      if (gs.length % 2 === 0 && adv === 2) {
        const pairs = [];
        for (let i = 0; i < gs.length; i += 2) pairs.push([gs[i] + "1", gs[i + 1] + "2"], [gs[i + 1] + "1", gs[i] + "2"]);
        // উপরের অর্ধে প্রতি জোড়ার প্রথম ম্যাচ, নিচের অর্ধে দ্বিতীয় (একই গ্রুপের দুজন ফাইনালের আগে নয়)
        const top = pairs.filter((_, i) => i % 2 === 0), bot = pairs.filter((_, i) => i % 2 === 1);
        return [...top, ...bot].flat().map((src) => ({ src }));
      }
      for (let r = 1; r <= adv; r++) for (const g of r % 2 ? gs : [...gs].reverse()) q.push(g + r);
    }
    const order = seedOrder(P);
    return order.map((s) => ({ src: q[s - 1] || null }));
  }
  // সরাসরি নকআউট
  const order = seedOrder(P), ids = fmt.order?.length ? [...fmt.order.filter((id) => teamIds.includes(id)), ...teamIds.filter((id) => !fmt.order.includes(id))] : teamIds;
  return order.map((s) => ({ src: ids[s - 1] ? "T:" + ids[s - 1] : null }));
}

// ── দলের টেবিল (লিগ বা প্রতিটা গ্রুপ) ──
export function tables(fmt, teamIds, groupsMap, items) {
  const isKo = (m) => KO_RE.test(m.stage || "") || m.settings?.slot;
  const lg = items.filter(({ m }) => !isKo(m));
  if (fmt?.type === "groups") {
    return GROUP_KEYS.slice(0, fmt.groups || 2).map((g) => {
      const ids = teamIds.filter((id) => groupsMap[id] === g);
      const set = new Set(ids);
      return { g, rows: pointsTable(ids, lg.filter(({ m }) => set.has(m.team_a) && set.has(m.team_b))) };
    });
  }
  return [{ g: null, rows: pointsTable(teamIds, lg) }];
}

// ── লিগ/গ্রুপ পর্ব শেষ? (যত ম্যাচ হওয়ার কথা সব শেষ বা পরিত্যক্ত) ──
export function stageDone(fmt, teamIds, groupsMap, matches) {
  const lg = matches.filter((m) => !(KO_RE.test(m.stage || "") || m.settings?.slot));
  const need = fmt.type === "groups"
    ? GROUP_KEYS.slice(0, fmt.groups || 2).reduce((s, g) => { const n = teamIds.filter((id) => groupsMap[id] === g).length; return s + (n * (n - 1) / 2) * (fmt.legs || 1); }, 0)
    : (teamIds.length * (teamIds.length - 1) / 2) * (fmt.legs || 1);
  const fin = lg.filter((m) => m.status === "done" || m.status === "abandoned").length;
  return need > 0 && fin >= need && lg.every((m) => m.status === "done" || m.status === "abandoned");
}

// ম্যাচের জয়ী দলের id (টাই বা ফল না হলে null)
export const winnerOf = (m) => {
  // টাই বা পরিত্যক্ত নকআউট ম্যাচে অ্যাডমিনের বেছে দেওয়া জয়ী (সুপার ওভার, টস ইত্যাদি)
  if (m.settings?.koWin && (m.settings.koWin === m.team_a || m.settings.koWin === m.team_b)) return m.settings.koWin;
  const r = m.result || m.summary?.res;
  if (!r || !r.winner) return null;
  return r.winner === "a" ? m.team_a : m.team_b;
};

// ── পুরো ব্র্যাকেট: রাউন্ড ধরে জায়গা, কে খেলছে, ম্যাচ, জয়ী ──
//   ফেরত { rounds: [{ size, stage, slots: [{ r, k, a, b, srcA, srcB, m, win }] }], third }
//   a/b = দলের id (জানা থাকলে), srcA/srcB = জায়গার উৎস (যেমন "A1", "W:1:0" = রাউন্ড ১-এর ০ নম্বরের জয়ী)
export function bracket(fmt, teamIds, groupsMap, matches, tbls) {
  const P = koSize(fmt, teamIds.length);
  if (P < 2) return null;
  const ko = matches.filter((m) => m.settings?.slot);
  const at = (r, k) => ko.find((m) => m.settings.slot.r === r && m.settings.slot.k === k && !m.settings.slot.third);
  const ready = fmt.type === "ko" || stageDone(fmt, teamIds, groupsMap, matches);
  // উৎস থেকে দল
  const pos = {};
  if (ready && tbls) for (const t of tbls) t.rows.forEach((row, i) => { pos[(t.g || "L") + (i + 1)] = row.id; });
  const resolve = (src) => (!src ? null : src.startsWith("T:") ? src.slice(2) : pos[src] || null);
  if (isIpl(fmt)) return iplBracket(ko, ready, resolve);
  const R = Math.log2(P), rounds = [];
  const first = firstRound(fmt, teamIds, groupsMap);
  for (let r = 0; r < R; r++) {
    const size = P >> r, slots = [];
    for (let k = 0; k < size / 2; k++) {
      let srcA, srcB, a, b;
      if (r === 0) { srcA = first[2 * k]?.src ?? null; srcB = first[2 * k + 1]?.src ?? null; a = resolve(srcA); b = resolve(srcB); }
      else {
        const pa = rounds[r - 1].slots[2 * k], pb = rounds[r - 1].slots[2 * k + 1];
        srcA = `W:${r - 1}:${2 * k}`; srcB = `W:${r - 1}:${2 * k + 1}`;
        a = pa.win; b = pb.win;
        if (pa.bye) srcA = pa.srcA || pa.srcB;
        if (pb.bye) srcB = pb.srcA || pb.srcB;
      }
      const m = at(r, k);
      // বাই: প্রথম রাউন্ডে একদিকে কেউ নেই
      const bye = r === 0 && (srcA === null) !== (srcB === null);
      let win = null;
      if (bye) win = a || b;
      else if (m) { win = winnerOf(m); if (win && win !== m.team_a && win !== m.team_b) win = null; }
      // ম্যাচ থাকলে দল ম্যাচ থেকেই (অ্যাডমিন হাতে বদলালেও)
      if (m) { a = m.team_a; b = m.team_b; }
      slots.push({ r, k, a, b, srcA, srcB, m, win, bye, empty: r === 0 && srcA === null && srcB === null });
    }
    rounds.push({ size, stage: roundStage(size), slots });
  }
  let third = null;
  if (fmt.third && P >= 4 && !isIpl(fmt)) {
    const semis = rounds[R - 2].slots;
    const lose = (s) => (s.win && s.a && s.b ? (s.win === s.a ? s.b : s.a) : null);
    const m = ko.find((x) => x.settings.slot.third);
    third = { r: R - 1, k: 1, third: true, a: m ? m.team_a : lose(semis[0]), b: m ? m.team_b : lose(semis[1]), srcA: `L:${R - 2}:0`, srcB: `L:${R - 2}:1`, m, win: m ? winnerOf(m) : null };
  }
  return { rounds, third, ready, P };
}

// ── আইপিএল ধাঁচ: কোয়ালিফায়ার ১ (১ বনাম ২) আর এলিমিনেটর (৩ বনাম ৪) →
//    কোয়ালিফায়ার ২ (কোয়ালিফায়ার ১-এর পরাজিত বনাম এলিমিনেটরের জয়ী) → ফাইনাল (কোয়ালিফায়ার ১-এর জয়ী বনাম কোয়ালিফায়ার ২-এর জয়ী)
function iplBracket(ko, ready, resolve) {
  const at = (r, k) => ko.find((m) => m.settings.slot.r === r && m.settings.slot.k === k && !m.settings.slot.third);
  const lose = (s) => (s.win && s.a && s.b ? (s.win === s.a ? s.b : s.a) : null);
  const mk = (r, k, stage, srcA, srcB, a, b) => {
    const m = at(r, k);
    let win = m ? winnerOf(m) : null;
    if (m) { a = m.team_a; b = m.team_b; if (win && win !== a && win !== b) win = null; }
    return { r, k, stage, srcA, srcB, a, b, m, win, bye: false, empty: false };
  };
  const q1 = mk(0, 0, Q1, "L1", "L2", resolve("L1"), resolve("L2"));
  const el = mk(0, 1, ELIM, "L3", "L4", resolve("L3"), resolve("L4"));
  const q2 = mk(1, 0, Q2, "L:0:0", "W:0:1", lose(q1), el.win);
  const fi = mk(2, 0, "Final", "W:0:0", "W:1:0", q1.win, q2.win);
  return { rounds: [{ size: 4, stage: PLAYOFFS, slots: [q1, el] }, { size: 2, stage: Q2, slots: [q2] }, { size: 2, stage: "Final", slots: [fi] }], third: null, ready, P: 4, ipl: true };
}

// ── এখন যেসব নকআউট ম্যাচ বানানো যায় (দুই দলই জানা, ম্যাচ নেই) ──
export function pendingKo(br) {
  if (!br) return [];
  const out = [];
  for (const rd of br.rounds) for (const s of rd.slots) if (!s.m && !s.bye && s.a && s.b) out.push({ ...s, stage: s.stage || rd.stage });
  if (br.third && !br.third.m && br.third.a && br.third.b) out.push({ ...br.third, stage: THIRD });
  return out;
}

// ── প্রথম পর্বের সূচি: লিগ বা প্রতিটা গ্রুপের রাউন্ড রবিন (যে জুটি আগেই আছে সেগুলো বাদ) ──
export function stageFixtures(fmt, teamIds, groupsMap, existing) {
  const have = new Map();
  for (const m of existing) if (!(KO_RE.test(m.stage || "") || m.settings?.slot)) { const k = [m.team_a, m.team_b].sort().join("|"); have.set(k, (have.get(k) || 0) + 1); }
  const take = (a, b) => { const k = [a, b].sort().join("|"); const n = have.get(k) || 0; if (n > 0) { have.set(k, n - 1); return false; } return true; };
  const out = [];
  if (fmt.type === "league") for (const [a, b] of roundRobin(teamIds, fmt.legs || 1)) { if (take(a, b)) out.push({ a, b, stage: LEAGUE }); }
  if (fmt.type === "groups") {
    // গ্রুপগুলোর ম্যাচ পালা করে (এ, বি, এ, বি…), যাতে কোনো গ্রুপ পিছিয়ে না থাকে
    const per = GROUP_KEYS.slice(0, fmt.groups || 2).map((g) => roundRobin(teamIds.filter((id) => groupsMap[id] === g), fmt.legs || 1).map(([a, b]) => ({ a, b, stage: groupStage(g), grp: g })));
    const max = Math.max(0, ...per.map((x) => x.length));
    for (let i = 0; i < max; i++) for (const l of per) if (l[i] && take(l[i].a, l[i].b)) out.push(l[i]);
  }
  return out;
}

// ── এক নজরে ফরম্যাটের বিবরণ (দল কয়টা জানা থাকলে ম্যাচের সংখ্যাসহ) ──
export function describe(fmt, n, L, N) {
  if (!fmt) return "";
  const legs = fmt.legs === 2 ? L("দুবার করে", "home & away") : L("একবার করে", "once");
  const rr = (k) => (k * (k - 1) / 2) * (fmt.legs || 1);
  const koTxt = (size) => {
    if (size < 2) return "";
    const names = [];
    for (let s = size; s >= 2; s /= 2) names.push(stageLabel(roundStage(s), L));
    return names.join(" → ");
  };
  if (fmt.type === "league") {
    const parts = [L(`সবাই সবার সঙ্গে ${legs}`, `Round robin, ${legs}`)];
    if (n >= 2) parts.push(L(`${N(rr(n))}টি লিগ ম্যাচ`, `${rr(n)} league matches`));
    if (isIpl(fmt)) parts.push(L("শীর্ষ ৪: কোয়ালিফায়ার ১ ও এলিমিনেটর → কোয়ালিফায়ার ২ → ফাইনাল", "Top 4: Qualifier 1 & Eliminator → Qualifier 2 → Final"));
    else parts.push(fmt.adv >= 2 ? L(`শীর্ষ ${N(fmt.adv)} দল: ${koTxt(fmt.adv)}`, `Top ${fmt.adv}: ${koTxt(fmt.adv)}`) : L("টেবিলের শীর্ষ দল চ্যাম্পিয়ন", "Top of the table wins"));
    return parts.join(" · ");
  }
  if (fmt.type === "groups") {
    const g = fmt.groups || 2, per = n ? Math.ceil(n / g) : 0;
    const parts = [L(`${N(g)}টি গ্রুপ${per ? `, প্রতিটিতে ${N(per)}টি করে দল` : ""}`, `${g} groups${per ? ` of ${per}` : ""}`)];
    if (n >= 2) { let tot = 0; const G = splitGroups(Array.from({ length: n }, (_, i) => i), g); for (const k in G) tot += rr(G[k].length); parts.push(L(`${N(tot)}টি গ্রুপ ম্যাচ`, `${tot} group matches`)); }
    parts.push(L(`প্রতি গ্রুপের সেরা ${N(fmt.adv || 1)}টি দল: ${koTxt(koSize(fmt, n))}`, `Top ${fmt.adv || 1} per group: ${koTxt(koSize(fmt, n))}`));
    return parts.join(" · ");
  }
  if (fmt.type === "ko") {
    const P = n >= 2 ? nextPow2(n) : 0;
    const parts = [L("প্রথম রাউন্ড থেকেই হারলে বাদ", "Single elimination")];
    if (P) { parts.push(koTxt(P)); if (P > n) parts.push(L(`${N(P - n)}টি দল বাই পাবে`, `${P - n} byes`)); parts.push(L(`মোট ${N(n - 1 + (fmt.third ? 1 : 0))}টি ম্যাচ`, `${n - 1 + (fmt.third ? 1 : 0)} matches`)); }
    return parts.join(" · ");
  }
  return "";
}
// পর্বের বাংলা/ইংরেজি নাম
export function stageLabel(s, L) {
  const m = /^Round of (\d+)$/.exec(s || "");
  if (m) { const n = +m[1]; return L(n === 16 ? "শেষ ষোলো" : n === 32 ? "শেষ বত্রিশ" : n === 64 ? "শেষ চৌষট্টি" : `শেষ ${n}`, s); }
  const g = /^Group ([A-H])$/.exec(s || "");
  if (g) return L(`গ্রুপ ${GROUP_BN[g[1]]}`, s);
  return ({ Final: L("ফাইনাল", "Final"), "Semi-final": L("সেমিফাইনাল", "Semi-final"), "Quarter-final": L("কোয়ার্টার ফাইনাল", "Quarter-final"), [THIRD]: L("তৃতীয় স্থান নির্ধারণী", "Third place"), [LEAGUE]: L("লিগ পর্ব", "League"), [Q1]: L("কোয়ালিফায়ার ১", "Qualifier 1"), [Q2]: L("কোয়ালিফায়ার ২", "Qualifier 2"), [ELIM]: L("এলিমিনেটর", "Eliminator"), [PLAYOFFS]: L("প্লে-অফ", "Playoffs") })[s] || s;
}

// ── ফরম্যাটের হিসাব: মোট ম্যাচ, প্রতিটা দল অন্তত/সর্বোচ্চ কয়টা খেলবে ──
export function fmtStats(fmt, n) {
  const legs = fmt.legs || 1;
  const rr = (k) => (k * (k - 1) / 2) * legs;
  if (fmt.type === "ko") {
    const P = nextPow2(n), R = Math.log2(P);
    return { total: n - 1 + (fmt.third && P >= 4 ? 1 : 0), min: P > n ? 1 : 1, max: R, ko: n - 1 };
  }
  let first = 0, min = 0, max = 0;
  if (fmt.type === "league") { first = rr(n); min = max = (n - 1) * legs; }
  else {
    const G = splitGroups(Array.from({ length: n }, (_, i) => i), fmt.groups || 2);
    const sz = Object.values(G).map((x) => x.length);
    first = sz.reduce((a, k) => a + rr(k), 0);
    min = (Math.min(...sz) - 1) * legs; max = (Math.max(...sz) - 1) * legs;
  }
  const P = koSize(fmt, n);
  let ko = 0, extra = 0;
  if (isIpl(fmt)) { ko = 4; extra = 3; }
  else if (P >= 2) {
    const q = fmt.type === "groups" ? (fmt.groups || 2) * (fmt.adv || 1) : P;
    ko = q - 1 + (fmt.third && P >= 4 ? 1 : 0);
    extra = Math.log2(P) + (fmt.third && P >= 4 ? 0 : 0);
  }
  return { total: first + ko, first, ko, min, max: max + extra };
}

// ── দলের সংখ্যা ধরে সাজানো ফরম্যাটের প্রস্তাব (সেরাটা প্রথমে) ──
//    প্রতিটা { key, fmt, best } · যত বেশি দল, তত কম ম্যাচের ফরম্যাট বেছে নেওয়া
export function presets(n) {
  const out = [];
  const add = (fmt) => { const key = JSON.stringify(fmt); if (!out.some((x) => x.key === key)) out.push({ key, fmt: { third: false, draw: "order", ...fmt }, st: fmtStats({ third: false, ...fmt }, n) }); };
  if (n < 2) return [];
  // লিগ
  const lg = (legs) => {
    if (n <= 3) { add({ type: "league", legs, adv: 0 }); add({ type: "league", legs, adv: 2 }); return; }
    add({ type: "league", legs, adv: 2 });
    if (n >= 5) { add({ type: "league", legs, adv: 4, po: "ipl" }); add({ type: "league", legs, adv: 4, po: "std" }); }
    if (n >= 10) add({ type: "league", legs, adv: 8 });
    if (n <= 6) add({ type: "league", legs, adv: 0 });
  };
  if (n <= 16) lg(1);
  if (n <= 12) lg(2);
  // গ্রুপ: প্রতি গ্রুপে ৩ থেকে ৬ দল
  for (const g of [2, 3, 4, 8]) {
    const per = n / g;
    if (per < 3 || per > 6) continue;
    add({ type: "groups", groups: g, adv: 2, legs: 1 });
    if (g >= 4) add({ type: "groups", groups: g, adv: 1, legs: 1 });
  }
  // সরাসরি নকআউট
  if (n >= 3) add({ type: "ko" });
  // সেরা প্রস্তাব: দল অনুযায়ী
  const want = n <= 4 ? { type: "league", legs: 1, adv: 2 }
    : n <= 6 ? { type: "league", legs: 1, adv: 4, po: "ipl" }
    : n <= 10 ? { type: "groups", groups: 2, adv: 2, legs: 1 }
    : n <= 12 ? { type: "groups", groups: 4, adv: 2, legs: 1 }
    : n <= 24 ? { type: "groups", groups: n <= 18 ? 4 : 8, adv: 2, legs: 1 }
    : { type: "ko" };
  const same = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);
  let bi = out.findIndex((x) => same(x.fmt, want));
  if (bi < 0) bi = out.findIndex((x) => x.fmt.type === want.type);
  if (bi < 0) bi = 0;
  const best = out.splice(bi, 1)[0];
  best.best = true;
  // বাকিগুলো মোট ম্যাচের ক্রমে
  out.sort((a, b) => a.st.total - b.st.total);
  return [best, ...out];
}
