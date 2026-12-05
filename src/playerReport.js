// ═══════════════════════════════════════════════════════════════
//  খেলোয়াড়ের সব পরিসংখ্যান ডাউনলোড: PDF রিপোর্ট আর এক্সেলে খোলার CSV
//  PDF-এর পাতা আগে HTML-এ আঁকা (বাংলা যুক্তাক্ষর ঠিক রাখতে), তারপর ছবি করে A4-এ (localPdf.js-এর htmlToPdf)
// ═══════════════════════════════════════════════════════════════
import { bnNum, W_BN, playerStats, stageName, keepersOf, isKeeperCatch, statInns } from "./cricket.js";
import { htmlToPdf } from "./localPdf.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ovTxt = (legal) => `${Math.floor(legal / 6)}${legal % 6 ? "." + (legal % 6) : ""}`;
const fmtOf = (m) => { const s = m.settings || {}; if (s.format === "test") return "test"; return s.overs ? String(s.overs) : ""; };

// প্রতিটা ম্যাচে খেলোয়াড় কী করেছেন: ব্যাট, বল, ফিল্ডিং, ফল
export function matchLog(id, shown) {
  const rows = [];
  for (const { m, st } of [...shown].sort((a, b) => new Date(a.m.scheduled_at || a.m.created_at) - new Date(b.m.scheduled_at || b.m.created_at))) {
    const my = (m.xi?.a || []).includes(id) ? "a" : "b", op = my === "a" ? m.b : m.a, me = my === "a" ? m.a : m.b;
    const bat = [], bowl = [], fld = { ct: 0, st: 0, ro: 0, ctwk: 0 };
    const K = { a: keepersOf(m, st, "a"), b: keepersOf(m, st, "b") };
    statInns(st).forEach((inn, ii) => {
      const k = inn.batters.findIndex((x) => x.id === id);
      if (k >= 0) { const b = inn.batters[k]; if (b.b > 0 || b.r > 0 || b.out) bat.push({ ...b, pos: k + 1, inn: ii + 1, first: ii === 0 }); }
      const w = inn.bowlers.find((x) => x.id === id);
      if (w && ((w.legal || 0) > 0 || w.r > 0)) bowl.push(w);
      for (const b of inn.batters) if (b.out?.f === id && b.out.k !== "bowled") { if (b.out.k === "caught") { fld.ct++; if (isKeeperCatch(b.out, K[inn.bat === "a" ? "b" : "a"])) fld.ctwk++; } else if (b.out.k === "stumped") fld.st++; else if (b.out.k === "runout") fld.ro++; }
    });
    const r = m.summary?.res || st.result;
    const res = m.status === "abandoned" ? "abd" : r?.draw ? "d" : r?.tie ? "t" : r?.winner === my ? "w" : r?.winner ? "l" : "";
    rows.push({ m, me, op, bat, bowl, fld, keeper: K[my].has(id), res, potm: m.potm === id, cap: m.settings?.roles?.[my]?.c === id, wk: m.settings?.roles?.[my]?.wk === id });
  }
  return rows;
}

function outTxt(o, nm, bn) {
  if (!o) return bn ? "অপরাজিত" : "not out";
  const f = o.f ? nm(o.f) : "", b = o.bowl ? nm(o.bowl) : "";
  if (!bn) return o.k === "bowled" ? `b ${b}` : o.k === "caught" ? (o.f === o.bowl ? `c & b ${b}` : `c ${o.wk ? "†" : ""}${f} b ${b}`) : o.k === "lbw" ? `lbw b ${b}` : o.k === "stumped" ? `st ${f} b ${b}` : o.k === "runout" ? `run out${f ? ` (${f})` : ""}` : o.k;
  return o.k === "bowled" ? `বো ${b}` : o.k === "caught" ? (o.f === o.bowl ? `কট অ্যান্ড বো ${b}` : `ক ${o.wk ? "†" : ""}${f} বো ${b}`) : o.k === "lbw" ? `এলবিডব্লিউ বো ${b}` : o.k === "stumped" ? `স্টা ${f} বো ${b}` : o.k === "runout" ? `রান আউট${f ? ` (${f})` : ""}` : W_BN[o.k] || o.k;
}

// ভাগ করে হিসাব (বছর, প্রতিপক্ষ, মাঠ, পজিশন, ফরম্যাট…): প্রতিটা দলে ব্যাট আর বলের যোগফল
function groupBy(rows, keyOf) {
  const G = new Map();
  for (const x of rows) for (const [k, label] of [].concat(keyOf(x)).filter((v) => v && v[0] != null)) {
    const g = G.get(k) || G.set(k, { label, m: 0, inns: 0, r: 0, b: 0, no: 0, f4: 0, f6: 0, hs: 0, f50: 0, w: 0, rc: 0, legal: 0, best: null, ct: 0, w_: 0, l_: 0 }).get(k);
    g.m++;
    for (const b of x.bat) { g.inns++; g.r += b.r; g.b += b.b; g.f4 += b.f4 || 0; g.f6 += b.f6 || 0; if (!b.out) g.no++; g.hs = Math.max(g.hs, b.r); if (b.r >= 50) g.f50++; }
    for (const w of x.bowl) { g.w += w.w; g.rc += w.r; g.legal += w.legal || 0; if (!g.best || w.w > g.best.w || (w.w === g.best.w && w.r < g.best.r)) g.best = { w: w.w, r: w.r }; }
    g.ct += x.fld.ct + x.fld.st + x.fld.ro;
    if (x.res === "w") g.w_++; else if (x.res === "l") g.l_++;
  }
  return [...G.values()];
}

function compute(id, shown) {
  const rows = matchLog(id, shown);
  const s = playerStats(id, shown);
  const yr = (x) => x.m.scheduled_at ? [[new Date(x.m.scheduled_at).getFullYear(), String(new Date(x.m.scheduled_at).getFullYear())]] : [];
  return {
    rows, s,
    years: groupBy(rows, yr).sort((a, b) => +a.label - +b.label),
    teams: groupBy(rows, (x) => [[x.me?.id, x.me?.name]]).sort((a, b) => b.m - a.m),
    opps: groupBy(rows, (x) => [[x.op?.id, x.op?.name]]).sort((a, b) => b.m - a.m),
    venues: groupBy(rows, (x) => [[x.m.venue, x.m.venue]]).sort((a, b) => b.m - a.m),
    tours: groupBy(rows, (x) => [[x.m.tour ? x.m.tour.series || x.m.tour.id : "fr", x.m.tour ? x.m.tour.name : null]]).filter((g) => g.label).sort((a, b) => b.m - a.m),
    fmts: groupBy(rows, (x) => [[fmtOf(x.m), fmtOf(x.m)]]).sort((a, b) => (+a.label || 99) - (+b.label || 99)),
    result: groupBy(rows, (x) => [[x.res, x.res]]),
    pos: groupBy(rows.map((x) => ({ ...x, bowl: [], fld: { ct: 0, st: 0, ro: 0 } })).flatMap((x) => x.bat.map((b) => ({ ...x, bat: [b] }))), (x) => { const p = x.bat[0].pos; return [[p <= 2 ? 1 : p <= 4 ? 2 : p <= 7 ? 3 : 4, p <= 2 ? "1-2" : p <= 4 ? "3-4" : p <= 7 ? "5-7" : "8+"]]; }).sort((a, b) => a.label.localeCompare(b.label)),
    inn: groupBy(rows.flatMap((x) => x.bat.map((b) => ({ ...x, bat: [b], bowl: [] }))), (x) => [[x.bat[0].first ? 1 : 2, x.bat[0].first ? "first" : "chase"]]),
    outs: rows.flatMap((x) => x.bat).filter((b) => b.out).reduce((o, b) => ((o[b.out.k] = (o[b.out.k] || 0) + 1), o), {}),
    wkts: rows.reduce((o, x) => { for (const { st } of [shown.find((y) => y.m.id === x.m.id)]) for (const inn of statInns(st)) for (const b of inn.batters) if (b.out?.bowl === id && b.out.k !== "runout") o[b.out.k] = (o[b.out.k] || 0) + 1; return o; }, {}),
  };
}

// ── PDF: পত্রিকার মানের রিপোর্ট (কভার, বড় সংখ্যা, চার্ট, সাজানো টেবিল, ম্যাচ ধরে কার্ড) ──
const C = { g9: "#062e24", g8: "#064e3b", g6: "#0f7a57", g4: "#34d399", g1: "#e8f6ef", gold: "#f5b733", goldD: "#c27803", red: "#e11d48", ink: "#0f1f1a", mute: "#62746d", line: "#e3ebe7", soft: "#f5f8f7" };
const OUTC = { bowled: "#e5383b", caught: "#3c5a99", lbw: "#c27803", stumped: "#7b3fd1", runout: "#12805c", hitwicket: "#8a4b20", fence: "#0ea5b7" };
export async function downloadPlayerPdf({ id, p, shown, names, scope, lang = "bn", photo }) {
  const bn = lang === "bn", N = (n) => bnNum(n, lang), L = (b, e) => (bn ? b : e);
  const D = compute(id, shown), s = D.s;
  const nm = (x) => esc(names[x] || "");
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null ? "–" : N(v.toFixed(2)));
  const date = (m) => m.scheduled_at ? new Date(m.scheduled_at).toLocaleDateString(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : "";
  const I = D.rows.flatMap((x) => x.bat), B = D.rows.flatMap((x) => x.bowl.map((w) => ({ ...w, x })));
  const nPotm = D.rows.filter((x) => x.potm).length, caps = D.rows.filter((x) => x.cap);
  const W = D.rows.filter((x) => x.res === "w").length, Ls = D.rows.filter((x) => x.res === "l").length;
  const resTxt = { w: L("জয়", "Won"), l: L("হার", "Lost"), t: L("টাই", "Tied"), d: L("ড্র", "Drawn"), abd: L("পরিত্যক্ত", "Abandoned"), "": "–" };
  const resCol = { w: C.g6, l: C.red, t: "#64748b", d: "#64748b", abd: "#94a3b8", "": "#94a3b8" };

  // ছোট ছোট গড়ন
  const card = (inner, extra = "") => `<div data-cut style="background:#fff;border:1px solid ${C.line};border-radius:18px;padding:18px 20px;${extra}">${inner}</div>`;
  const head = (t, sub = "") => `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px"><div style="display:flex;align-items:center;gap:9px"><span style="width:6px;height:20px;border-radius:3px;background:linear-gradient(${C.g4},${C.g6})"></span><span style="font-size:17px;font-weight:800;color:${C.ink}">${t}</span></div><span style="font-size:12px;color:${C.mute}">${sub}</span></div>`;
  const stat = (v, l, col = C.ink, big = 24) => `<div style="background:${C.soft};border-radius:14px;padding:12px 8px;text-align:center"><div style="font-size:${big}px;font-weight:800;color:${col};line-height:1.15">${v}</div><div style="font-size:11.5px;color:${C.mute};margin-top:3px">${l}</div></div>`;
  const grid = (n, items, gap = 8) => `<div style="display:grid;grid-template-columns:repeat(${n},1fr);gap:${gap}px">${items.join("")}</div>`;
  const stack = (parts) => { const t = parts.reduce((a, x) => a + x[0], 0) || 1; return `<div style="display:flex;height:16px;border-radius:999px;overflow:hidden;background:${C.soft}">${parts.filter((x) => x[0]).map(([v, c]) => `<div style="width:${(v * 100) / t}%;background:${c}"></div>`).join("")}</div>`; };
  const legend = (parts) => { const t = parts.reduce((a, x) => a + x[0], 0) || 1; return `<div style="display:grid;gap:7px;margin-top:12px">${parts.map(([v, c, l]) => `<div style="display:flex;align-items:center;gap:9px;font-size:13px"><span style="width:11px;height:11px;border-radius:3px;background:${c}"></span><span style="flex:1">${l}</span><b>${N(Math.round((v * 100) / t))}%</b><span style="width:44px;text-align:right;color:${C.mute};font-size:12px">${N(v)}</span></div>`).join("")}</div>`; };
  const vbars = (arr, h = 120) => { const mx = Math.max(1, ...arr.map((a) => a[1])); return `<div style="display:flex;align-items:flex-end;gap:10px;height:${h + 40}px">${arr.map(([l, v, c]) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><div style="font-size:12.5px;font-weight:800;margin-bottom:4px">${v ? N(v) : ""}</div><div style="width:100%;height:${Math.max(3, (v / mx) * h)}px;border-radius:9px 9px 3px 3px;background:${c}"></div><div style="font-size:11px;color:${C.mute};margin-top:6px;white-space:nowrap">${l}</div></div>`).join("")}</div>`; };
  const hbar = (l, v, mx, sub, c = `linear-gradient(90deg,${C.g6},${C.g4})`) => `<div data-cut style="padding:8px 0;border-top:1px solid ${C.line}"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px"><b>${l}</b><span style="color:${C.mute};font-size:11.5px">${sub}</span></div><div style="display:flex;align-items:center;gap:8px"><div style="height:11px;border-radius:999px;width:${Math.max(1, (v / mx) * 86)}%;background:${c}"></div><b style="font-size:13px">${N(v)}</b></div></div>`;
  const GR = { g: `linear-gradient(180deg,${C.g4},${C.g6})`, gold: `linear-gradient(180deg,#fcd34d,${C.goldD})`, red: "linear-gradient(180deg,#fb7185,#be123c)", gray: "linear-gradient(180deg,#cbd5e1,#64748b)" };
  const th = `padding:8px 7px;text-align:right;font-weight:700;color:${C.g8};font-size:11px;white-space:nowrap;background:${C.g1}`;
  const td = `padding:7px 7px;text-align:right;font-size:12px;white-space:nowrap;border-bottom:1px solid ${C.line}`;
  const tdl = `padding:7px 9px;text-align:left;font-size:12.5px;border-bottom:1px solid ${C.line}`;
  const wl = (w, l) => `<span style="color:${C.g6};font-weight:800">${N(w)}</span><span style="color:${C.mute}">–</span><span style="color:${C.red};font-weight:800">${N(l)}</span>`;
  const gHead = ["", L("ম্যাচ", "M"), L("ইনিংস", "Inn"), L("রান", "Runs"), L("গড়", "Avg"), L("স্ট্রা. রেট", "SR"), L("সর্বোচ্চ", "HS"), L("৪/৬", "4s/6s"), L("উইকেট", "Wkts"), L("ইকোনমি", "Econ"), L("সেরা", "Best"), L("জয়–হার", "W–L")];
  const gTable = (list, labelOf = (g) => g.label) => list.length ? `<div style="border-radius:14px;overflow:hidden;border:1px solid ${C.line}"><table style="width:100%;border-collapse:collapse"><tr>${gHead.map((h, i) => `<th style="${th}${i === 0 ? ";text-align:left;padding-left:12px" : ""}">${h}</th>`).join("")}</tr>${list.map((g, k) => { const outs = g.inns - g.no; return `<tr style="background:${k % 2 ? C.soft : "#fff"}"><td style="${tdl};padding-left:12px"><b>${esc(labelOf(g))}</b></td><td style="${td}">${N(g.m)}</td><td style="${td}">${N(g.inns)}</td><td style="${td}"><b style="color:${C.g8}">${N(g.r)}</b></td><td style="${td}">${outs ? f1(g.r / outs) : "–"}</td><td style="${td}">${g.b ? f1((g.r * 100) / g.b) : "–"}</td><td style="${td}">${N(g.hs)}</td><td style="${td}">${N(g.f4)}/${N(g.f6)}</td><td style="${td}"><b style="color:${C.goldD}">${N(g.w)}</b></td><td style="${td}">${g.legal ? f2((g.rc * 6) / g.legal) : "–"}</td><td style="${td}">${g.best ? `${N(g.best.w)}/${N(g.best.r)}` : "–"}</td><td style="${td}">${wl(g.w_, g.l_)}</td></tr>`; }).join("")}</table></div>` : "";
  const section = (title, sub, body) => body ? `<div style="margin-top:22px">${card(head(title, sub) + body)}</div>` : "";

  // ── কভার ──
  const ring = (pct, col, label, val) => `<div style="text-align:center"><div style="width:86px;height:86px;border-radius:50%;margin:0 auto;background:rgba(255,255,255,.08);border:7px solid rgba(255,255,255,.14);position:relative;display:flex;align-items:center;justify-content:center"><div style="position:absolute;inset:-7px;border-radius:50%;border:7px solid transparent;border-top-color:${col};border-right-color:${pct > 25 ? col : "transparent"};border-bottom-color:${pct > 50 ? col : "transparent"};border-left-color:${pct > 75 ? col : "transparent"};transform:rotate(-45deg)"></div><b style="font-size:21px">${val}</b></div><div style="font-size:11.5px;opacity:.8;margin-top:6px">${label}</div></div>`;
  const winPct = W + Ls ? Math.round((W * 100) / (W + Ls)) : 0;
  const cover = `
    <div style="position:relative;overflow:hidden;border-radius:26px;background:linear-gradient(140deg,#0b4a37 0%,${C.g8} 45%,${C.g9} 100%);color:#fff;padding:30px 30px 26px">
      <div style="position:absolute;right:-90px;top:-110px;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(245,183,51,.30),rgba(245,183,51,0) 70%)"></div>
      <div style="position:absolute;left:-60px;bottom:-140px;width:320px;height:320px;border-radius:50%;border:2px solid rgba(255,255,255,.06)"></div>
      <div style="position:relative;display:flex;justify-content:space-between;align-items:center;font-size:13px">
        <div style="display:flex;align-items:center;gap:8px"><b style="font-size:19px">খেলা কখন<span style="color:${C.gold}">?</span></b><span style="opacity:.6">·</span><span style="opacity:.8">${L("লোকাল ক্রিকেট", "Local cricket")}</span></div>
        <div style="opacity:.8">${esc(L("খেলোয়াড়ের পূর্ণ রিপোর্ট", "Player report"))} · ${esc(new Date().toLocaleDateString(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" }))}</div>
      </div>
      <div style="position:relative;display:flex;align-items:center;gap:24px;margin-top:24px">
        <div style="flex:none;width:136px;height:136px;border-radius:50%;padding:5px;background:linear-gradient(135deg,#fcd34d,${C.goldD})">${photo ? `<img src="${photo}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid ${C.g8};box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:linear-gradient(#3c5a99,#23365f);display:flex;align-items:center;justify-content:center;font-size:56px;font-weight:800;border:3px solid ${C.g8};box-sizing:border-box">${esc((p.name || "?").slice(0, 1))}</div>`}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:38px;font-weight:800;line-height:1.15">${esc(p.name)}</div>
          <div style="font-size:14px;opacity:.82;margin-top:6px">${esc(D.teams.map((t) => t.label).filter(Boolean).join(" · "))}</div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <span style="font-size:12.5px;display:inline-block;line-height:1;padding:4px 13px 9px;border-radius:999px;background:rgba(255,255,255,.14)">${esc(scope)}</span>
            ${nPotm ? `<span style="font-size:12.5px;display:inline-block;line-height:1;padding:4px 13px 9px;border-radius:999px;background:linear-gradient(135deg,#fcd34d,${C.gold});color:#3a2400;font-weight:800">★ ${esc(L(`ম্যাচসেরা ${N(nPotm)} বার`, `Player of the match ×${nPotm}`))}</span>` : ""}
            ${caps.length ? `<span style="font-size:12.5px;display:inline-block;line-height:1;padding:4px 13px 9px;border-radius:999px;background:rgba(255,255,255,.14)">${esc(L(`অধিনায়ক ${N(caps.length)} ম্যাচে`, `Captain in ${caps.length}`))}</span>` : ""}
          </div>
        </div>
        ${W + Ls >= 3 ? ring(winPct, C.g4, L("দলের জয়", "Team won"), N(winPct) + "%") : ""}
      </div>
      <div style="position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:26px">
        ${[[N(s.matches), L("ম্যাচ", "Matches"), "#fff"], [N(s.bat.r), L("রান", "Runs"), C.g4], [N(s.bowl.w), L("উইকেট", "Wickets"), "#fcd34d"], [`${N(s.bat.hs)}${s.bat.hsNo ? "*" : ""}`, L("সর্বোচ্চ রান", "Highest score"), "#fff"]].map(([v, l, c]) => `<div style="background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:16px 8px;text-align:center"><div style="font-size:40px;font-weight:800;color:${c};line-height:1.1">${v}</div><div style="font-size:12.5px;opacity:.8;margin-top:4px">${l}</div></div>`).join("")}
      </div>
    </div>`;

  // ── ব্যাটিং আর বোলিং পাশাপাশি ──
  const batCard = card(head(L("ব্যাটিং", "Batting"), L(`${N(s.bat.inns)} ইনিংস`, `${s.bat.inns} innings`)) + grid(3, [
    stat(f1(s.bat.avg), L("গড়", "Average"), C.g8), stat(f1(s.bat.sr), L("স্ট্রাইক রেট", "Strike rate"), C.g8), stat(N(s.bat.no), L("অপরাজিত", "Not out")),
    stat(N(s.bat.f4), L("চার", "Fours")), stat(N(s.bat.f6), L("ছক্কা", "Sixes")), stat(N(s.bat.b), L("বল", "Balls")),
    stat(N(s.bat.f30), L("৩০+", "30+")), stat(N(s.bat.f50 + s.bat.f100), L("৫০+", "50+"), C.goldD), stat(N(s.bat.ducks), L("শূন্য", "Ducks"), C.red)], 7), "flex:1");
  const bowlCard = card(head(L("বোলিং", "Bowling"), L(`${N(s.bowl.inns)} ইনিংস`, `${s.bowl.inns} innings`)) + grid(3, [
    stat(s.bowl.best ? `${N(s.bowl.best.w)}/${N(s.bowl.best.r)}` : "–", L("সেরা", "Best"), C.goldD), stat(f2(s.bowl.econ), L("ইকোনমি", "Economy"), C.g8), stat(f1(s.bowl.avg), L("গড়", "Average")),
    stat(N(ovTxt(s.bowl.legal)), L("ওভার", "Overs")), stat(f1(s.bowl.sr), L("স্ট্রাইক রেট", "Strike rate")), stat(N(s.bowl.md), L("মেডেন", "Maidens")),
    stat(N(s.bowl.wd), L("ওয়াইড", "Wides")), stat(N(s.bowl.nb), L("নো-বল", "No-balls")), stat(N(s.bowl.w3), L("৩+ উইকেট", "3+ wkts"), C.goldD)], 7), "flex:1");
  const fieldStrip = card(head(L("ফিল্ডিং ও অধিনায়কত্ব", "Fielding & captaincy"), s.field.wkm ? L(`${N(s.field.wkm)} ম্যাচে উইকেটকিপার`, `kept wicket in ${s.field.wkm}`) : "") + grid(s.field.wkm || s.field.st ? 6 : 3, [stat(N(s.field.ct - s.field.ctwk), L("ক্যাচ (ফিল্ডার)", "Catches (fielder)")), stat(N(s.field.ro), L("রান আউট", "Run outs")),
    ...(s.field.wkm || s.field.st ? [stat(N(s.field.ctwk), L("ক্যাচ (কিপার)", "Catches (keeper)"), C.g8), stat(N(s.field.st), L("স্টাম্পিং", "Stumpings"), C.g8), stat(N(s.field.ctwk + s.field.st), L("কিপিংয়ে মোট আউট", "Keeping dismissals"), C.g8)] : []),
    stat(caps.length ? wl(caps.filter((x) => x.res === "w").length, caps.filter((x) => x.res === "l").length) : "–", L(`অধিনায়ক হিসেবে জয়–হার`, "As captain W–L"))]));

  // ── চার্টগুলো ──
  const R = s.bat.r, R4 = s.bat.f4 * 4, R6 = s.bat.f6 * 6, Rr = Math.max(0, R - R4 - R6);
  const runSrc = R ? card(head(L("রান কোথা থেকে", "Where the runs come from")) + stack([[R6, C.gold], [R4, C.g6], [Rr, "#94a3b8"]]) + legend([[R6, C.gold, L("ছক্কা থেকে", "From sixes")], [R4, C.g6, L("চার থেকে", "From fours")], [Rr, "#94a3b8", L("দৌড়ে আর অতিরিক্ত", "Running & other")]]), "flex:1") : "";
  const bins = [[L("শূন্য", "Duck"), (b) => b.r === 0 && b.out, GR.red], ["1–9", (b) => b.r >= 1 && b.r <= 9, GR.g], ["10–19", (b) => b.r >= 10 && b.r <= 19, GR.g], ["20–29", (b) => b.r >= 20 && b.r <= 29, GR.g], ["30–49", (b) => b.r >= 30 && b.r <= 49, GR.g], ["50+", (b) => b.r >= 50, GR.gold]];
  const spread = I.length ? card(head(L("স্কোরের ধরন", "Score spread"), L(`${N(I.length)} ইনিংস`, `${I.length} inns`)) + vbars(bins.map(([l, f, c]) => [bn ? l.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]) : l, I.filter(f).length, c]), 110), "flex:1") : "";
  const cons = I.length >= 3 ? card(head(L("ধারাবাহিকতা", "Consistency"), L("কত ভাগ ইনিংসে অন্তত", "share of innings with")) + [10, 20, 30, 50].map((t) => { const n = I.filter((b) => b.r >= t).length, pc = Math.round((n * 100) / I.length); return `<div style="display:flex;align-items:center;gap:10px;padding:6px 0"><span style="width:62px;font-size:13px;font-weight:700">${N(t)}+</span><div style="flex:1;height:12px;border-radius:999px;background:${C.soft}"><div style="height:100%;width:${Math.max(pc, 1)}%;border-radius:999px;background:${t >= 50 ? `linear-gradient(90deg,${C.goldD},#fcd34d)` : `linear-gradient(90deg,${C.g6},${C.g4})`}"></div></div><b style="width:42px;text-align:right;font-size:13px">${N(pc)}%</b></div>`; }).join(""), "flex:1") : "";
  const wtype = (obj, title) => { const e = Object.entries(obj).sort((a, b) => b[1] - a[1]); return e.length ? card(head(title, N(e.reduce((a, x) => a + x[1], 0))) + stack(e.map(([k, n]) => [n, OUTC[k] || "#94a3b8"])) + legend(e.map(([k, n]) => [n, OUTC[k] || "#94a3b8", esc(L(W_BN[k] || k, k))])), "flex:1") : ""; };
  const yMax = Math.max(1, ...D.years.map((g) => g.r)), ywMax = Math.max(1, ...D.years.map((g) => g.w));
  const years = D.years.length > 1 ? card(head(L("বছর ধরে", "Year by year"), `<span style="color:${C.g6}">■</span> ${L("রান", "Runs")} &nbsp;<span style="color:${C.goldD}">■</span> ${L("উইকেট", "Wkts")}`) + `<div style="display:flex;align-items:flex-end;gap:18px;height:190px;padding-top:10px">${D.years.map((g) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><div style="display:flex;align-items:flex-end;gap:6px;height:140px"><div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><b style="font-size:12px;margin-bottom:3px">${N(g.r)}</b><div style="width:30px;height:${Math.max(3, (g.r / yMax) * 118)}px;border-radius:8px 8px 3px 3px;background:${GR.g}"></div></div><div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><b style="font-size:12px;margin-bottom:3px">${N(g.w)}</b><div style="width:22px;height:${Math.max(3, (g.w / ywMax) * 80)}px;border-radius:8px 8px 3px 3px;background:${GR.gold}"></div></div></div><div style="font-size:13px;font-weight:800;margin-top:7px">${N(g.label)}</div><div style="font-size:11px;color:${C.mute}">${L(`${N(g.m)} ম্যাচ`, `${g.m} matches`)}</div></div>`).join("")}</div>`) : "";
  const posMax = Math.max(1, ...D.pos.map((g) => g.r));
  const pos = D.pos.length > 1 ? card(head(L("ব্যাটিং পজিশন", "Batting position")) + D.pos.map((g) => { const o = g.inns - g.no; return hbar(bn ? `${g.label.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d])} ${L("নম্বরে", "")}` : `No. ${g.label}`, g.r, posMax, L(`${N(g.inns)} ইনিংস · গড় ${o ? f1(g.r / o) : "–"} · স্ট্রা. রেট ${g.b ? f1((g.r * 100) / g.b) : "–"}`, `${g.inns} inns · avg ${o ? f1(g.r / o) : "–"} · SR ${g.b ? f1((g.r * 100) / g.b) : "–"}`)); }).join(""), "flex:1") : "";
  const F = D.inn.find((g) => g.label === "first"), Ch = D.inn.find((g) => g.label === "chase");
  const vsRow = (l, a, b, d) => `<div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:7px 0;border-top:1px solid ${C.line}"><b style="font-size:20px;text-align:center;color:${a != null && b != null && a > b ? C.g6 : C.ink}">${d ? f1(a) : N(a ?? 0)}</b><span style="font-size:12px;color:${C.mute};min-width:90px;text-align:center">${l}</span><b style="font-size:20px;text-align:center;color:${a != null && b != null && b > a ? C.g6 : C.ink}">${d ? f1(b) : N(b ?? 0)}</b></div>`;
  const avg = (g) => (g && g.inns - g.no ? g.r / (g.inns - g.no) : null), sr = (g) => (g && g.b ? (g.r * 100) / g.b : null);
  const vs = F && Ch ? card(head(L("আগে ব্যাট বনাম রান তাড়া", "Setting vs chasing")) + `<div style="display:grid;grid-template-columns:1fr auto 1fr;font-size:12px;color:${C.mute};text-align:center;margin-bottom:4px"><span>${L("আগে ব্যাট", "Batting first")}</span><span style="min-width:90px"></span><span>${L("রান তাড়ায়", "Chasing")}</span></div>` + vsRow(L("ইনিংস", "Innings"), F.inns, Ch.inns) + vsRow(L("রান", "Runs"), F.r, Ch.r) + vsRow(L("গড়", "Average"), avg(F), avg(Ch), 1) + vsRow(L("স্ট্রাইক রেট", "Strike rate"), sr(F), sr(Ch), 1), "flex:1") : "";
  const topList = (title, list, val, sub) => list.length ? card(head(title) + list.map((x, k) => `<div data-cut style="display:flex;align-items:center;gap:12px;padding:9px 0;border-top:${k ? `1px solid ${C.line}` : "0"}"><span style="width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;${k === 0 ? `background:linear-gradient(135deg,#fcd34d,${C.goldD});color:#3a2400` : `background:${C.soft};color:${C.mute}`}">${N(k + 1)}</span><div style="flex:1;min-width:0"><b style="font-size:13.5px">${esc(L("বিপক্ষে ", "v "))}${esc(x.x.op?.name || "")}</b><div style="font-size:11.5px;color:${C.mute}">${esc(date(x.x.m))}</div></div><div style="text-align:right"><b style="font-size:20px;color:${C.g8}">${val(x)}</b><div style="font-size:11px;color:${C.mute}">${sub(x)}</div></div></div>`).join(""), "flex:1") : "";
  const topBat = topList(L("সেরা ৫ ইনিংস", "Top 5 innings"), D.rows.flatMap((x) => x.bat.map((b) => ({ ...b, x }))).sort((a, b) => b.r - a.r || a.b - b.b).slice(0, 5), (b) => `${N(b.r)}${b.out ? "" : "*"}`, (b) => L(`${N(b.b)} বল · ${N(b.f4 || 0)}×৪ · ${N(b.f6 || 0)}×৬`, `${b.b} b · ${b.f4 || 0}×4 · ${b.f6 || 0}×6`));
  const topBowl = topList(L("সেরা ৫ বোলিং", "Top 5 bowling"), B.filter((w) => w.w).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 5), (w) => `${N(w.w)}/${N(w.r)}`, (w) => L(`${N(ovTxt(w.legal || 0))} ওভার`, `${ovTxt(w.legal || 0)} ov`));
  const pair = (a, b) => (a && b ? `<div style="display:flex;gap:16px;margin-top:22px">${a}${b}</div>` : a || b ? `<div style="margin-top:22px">${a || b}</div>` : "");

  // ── ম্যাচ ধরে ──
  const log = D.rows.slice().reverse().map((x) => {
    const bat = x.bat.map((b) => `<div><b style="font-size:16px;color:${C.g8}">${N(b.r)}${b.out ? "" : "*"}</b> <span style="color:${C.mute};font-size:12px">(${N(b.b)})</span><div style="font-size:11px;color:${C.mute}">${esc(b.retired && !b.out ? L("রিটায়ার্ড", "retired") : outTxt(b.out, nm, bn))}</div></div>`).join("") || `<span style="color:#b8c4bf">${L("ব্যাট করেননি", "DNB")}</span>`;
    const bowl = x.bowl.map((w) => `<div><b style="font-size:16px;color:${C.goldD}">${N(w.w)}/${N(w.r)}</b><div style="font-size:11px;color:${C.mute}">${N(ovTxt(w.legal || 0))} ${L("ওভার", "ov")}</div></div>`).join("") || `<span style="color:#b8c4bf">–</span>`;
    const fl = x.fld.ct + x.fld.st + x.fld.ro;
    return `<div data-cut style="display:grid;grid-template-columns:92px 1fr 132px 92px 62px;gap:10px;align-items:center;padding:11px 14px;border-top:1px solid ${C.line};background:${x.potm ? "#fffaeb" : "#fff"}">
      <div style="font-size:11.5px;color:${C.mute}">${esc(date(x.m))}</div>
      <div style="min-width:0"><b style="font-size:13.5px">${esc(L("বিপক্ষে ", "v "))}${esc(x.op?.name || "")}</b><div style="font-size:11px;color:${C.mute}">${esc([x.me?.name, x.m.tour?.name, x.m.stage && stageName(x.m.stage, lang)].filter(Boolean).join(" · "))}</div>${x.potm || x.cap ? `<div style="margin-top:3px">${x.potm ? `<span style="font-size:10.5px;font-weight:800;color:#3a2400;background:#fcd34d;border-radius:999px;display:inline-block;line-height:1;padding:1px 8px 5px">★ ${L("ম্যাচসেরা", "POTM")}</span> ` : ""}${x.cap ? `<span style="font-size:10.5px;font-weight:700;color:${C.g8};background:${C.g1};border-radius:999px;display:inline-block;line-height:1;padding:1px 8px 5px">${L("অধিনায়ক", "Captain")}</span>` : ""}</div>` : ""}</div>
      <div>${bat}</div><div style="text-align:center">${bowl}${fl ? `<div style="font-size:11px;color:${C.mute};margin-top:2px">${L(`ফিল্ডিং ${N(fl)}`, `${fl} fld`)}</div>` : ""}</div>
      <div style="text-align:right"><span style="font-size:11.5px;font-weight:800;color:#fff;background:${resCol[x.res]};border-radius:999px;display:inline-block;line-height:1;padding:2px 10px 7px">${resTxt[x.res]}</span></div></div>`;
  }).join("");
  const logCard = `<div style="margin-top:22px;border:1px solid ${C.line};border-radius:18px;overflow:hidden;background:#fff">
    <div data-cut style="padding:16px 20px 12px">${head(L("ম্যাচ ধরে সব হিসাব", "Match by match"), L(`${N(D.rows.length)} ম্যাচ · নতুন থেকে পুরনো`, `${D.rows.length} matches · newest first`))}</div>
    <div style="display:grid;grid-template-columns:92px 1fr 132px 92px 62px;gap:10px;padding:8px 14px;background:${C.g1};font-size:11px;font-weight:700;color:${C.g8}"><span>${L("তারিখ", "Date")}</span><span>${L("ম্যাচ", "Match")}</span><span>${L("ব্যাটিং", "Batting")}</span><span style="text-align:center">${L("বোলিং", "Bowling")}</span><span style="text-align:right">${L("ফল", "Result")}</span></div>
    ${log}</div>`;

  const html = `<div data-bg="#eef3f1" style="width:880px;padding:28px;font-family:'Hind Siliguri',Inter,sans-serif;color:${C.ink};background:#eef3f1">
    ${cover}
    <div style="display:flex;gap:16px;margin-top:22px">${batCard}${bowlCard}</div>
    <div style="margin-top:22px">${fieldStrip}</div>
    ${pair(runSrc, spread)}
    ${pair(cons, vs)}
    ${pair(topBat, topBowl)}
    ${years ? `<div style="margin-top:22px">${years}</div>` : ""}
    ${pair(pos, wtype(D.outs, L("যেভাবে আউট হয়েছেন", "How dismissed")))}
    ${pair(wtype(D.wkts, L("উইকেট যেভাবে নিয়েছেন", "How wickets came")), "")}
    ${section(L("ফরম্যাট ধরে", "By format"), "", gTable(D.fmts, (g) => (g.label === "test" ? L("টেস্ট", "Test") : g.label ? L(`${N(g.label)} ওভার`, `${g.label} overs`) : "–")))}
    ${D.tours.length ? section(L("টুর্নামেন্ট ধরে", "By tournament"), "", gTable(D.tours)) : ""}
    ${section(L("দল ধরে", "By team"), "", gTable(D.teams))}
    ${section(L("বছর ধরে, বিস্তারিত", "By year, in detail"), "", gTable(D.years, (g) => N(g.label)))}
    ${section(L("প্রতিপক্ষ ধরে", "By opponent"), L(`${N(D.opps.length)} দল`, `${D.opps.length} teams`), gTable(D.opps))}
    ${D.venues.length ? section(L("মাঠ ধরে", "By ground"), "", gTable(D.venues)) : ""}
    ${section(L("ম্যাচের ফল ধরে", "By result"), "", gTable(D.result.filter((g) => g.label), (g) => resTxt[g.label]))}
    ${logCard}
    <div style="margin-top:20px;text-align:center;font-size:12px;color:${C.mute}"><b style="color:${C.g8}">খেলা কখন<span style="color:${C.goldD}">?</span></b> · khelakokhon.com/local/p/${esc(id)}</div>
  </div>`;
  await htmlToPdf(html, `${p.name_en || p.name}-stats.pdf`.replace(/[\\/:*?"<>|\s]+/g, "-"));
}

// ── CSV (এক্সেল/গুগল শিটে খোলা যায়): ম্যাচ ধরে প্রতিটা ইনিংস ──
export function downloadPlayerCsv({ id, p, shown, names, lang = "bn" }) {
  const bn = lang === "bn", L = (b, e) => (bn ? b : e);
  const rows = matchLog(id, shown);
  const nm = (x) => names[x] || "";
  const q = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const head = [L("তারিখ", "Date"), L("দল", "Team"), L("প্রতিপক্ষ", "Opponent"), L("টুর্নামেন্ট", "Tournament"), L("পর্ব", "Stage"), L("মাঠ", "Ground"), L("ওভার", "Overs"), L("ফল", "Result"), L("অধিনায়ক", "Captain"), L("ম্যাচসেরা", "POTM"),
    L("পজিশন", "Position"), L("রান", "Runs"), L("বল", "Balls"), L("চার", "4s"), L("ছক্কা", "6s"), L("স্ট্রাইক রেট", "SR"), L("আউট", "Dismissal"),
    L("ওভার (বোলিং)", "Overs bowled"), L("মেডেন", "Maidens"), L("রান দিয়েছেন", "Runs conceded"), L("উইকেট", "Wickets"), L("ইকোনমি", "Economy"), L("উইকেটকিপার", "Wicketkeeper"), L("ক্যাচ (ফিল্ডার)", "Catches (fielder)"), L("ক্যাচ (কিপার)", "Catches (keeper)"), L("স্টাম্পিং", "Stumpings"), L("রান আউট", "Run outs"), L("লিংক", "Link")];
  const resTxt = { w: L("জয়", "Won"), l: L("হার", "Lost"), t: L("টাই", "Tied"), d: L("ড্র", "Drawn"), abd: L("পরিত্যক্ত", "Abandoned"), "": "" };
  const lines = [head.map(q).join(",")];
  for (const x of rows) {
    const n = Math.max(1, x.bat.length, x.bowl.length);
    for (let i = 0; i < n; i++) {
      const b = x.bat[i], w = x.bowl[i];
      lines.push([x.m.scheduled_at ? new Date(new Date(x.m.scheduled_at).getTime() + 6 * 3600e3).toISOString().slice(0, 10) : "", x.me?.name, x.op?.name, x.m.tour?.name || L("ফ্রেন্ডলি", "Friendly"), x.m.stage ? stageName(x.m.stage, lang) : "", x.m.venue || "", fmtOf(x.m), resTxt[x.res], x.cap ? "✓" : "", x.potm ? "✓" : "",
        b ? b.pos : "", b ? b.r : "", b ? b.b : "", b ? b.f4 || 0 : "", b ? b.f6 || 0 : "", b && b.b ? ((b.r * 100) / b.b).toFixed(1) : "", b ? (b.out ? outTxt(b.out, nm, bn) : L("অপরাজিত", "not out")) : "",
        w ? ovTxt(w.legal || 0) : "", w ? w.md || 0 : "", w ? w.r : "", w ? w.w : "", w && w.legal ? ((w.r * 6) / w.legal).toFixed(2) : "",
        i === 0 && x.keeper ? "✓" : "", i === 0 ? x.fld.ct - x.fld.ctwk : "", i === 0 ? x.fld.ctwk : "", i === 0 ? x.fld.st : "", i === 0 ? x.fld.ro : "", `https://khelakokhon.com/local/m/${x.m.id}`].map(q).join(","));
    }
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${p.name_en || p.name}-matches.csv`.replace(/[\\/:*?"<>|\s]+/g, "-");
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
