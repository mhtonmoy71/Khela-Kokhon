// ═══════════════════════════════════════════════════════════════
//  খেলোয়াড়ের সব পরিসংখ্যান ডাউনলোড: PDF রিপোর্ট আর এক্সেলে খোলার CSV
//  PDF-এর পাতা আগে HTML-এ আঁকা (বাংলা যুক্তাক্ষর ঠিক রাখতে), তারপর ছবি করে A4-এ (localPdf.js-এর htmlToPdf)
// ═══════════════════════════════════════════════════════════════
import { bnNum, W_BN, playerStats, stageName } from "./cricket.js";
import { htmlToPdf } from "./localPdf.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ovTxt = (legal) => `${Math.floor(legal / 6)}${legal % 6 ? "." + (legal % 6) : ""}`;
const fmtOf = (m) => { const s = m.settings || {}; if (s.format === "test") return "test"; return s.overs ? String(s.overs) : ""; };

// প্রতিটা ম্যাচে খেলোয়াড় কী করেছেন: ব্যাট, বল, ফিল্ডিং, ফল
export function matchLog(id, shown) {
  const rows = [];
  for (const { m, st } of [...shown].sort((a, b) => new Date(a.m.scheduled_at || a.m.created_at) - new Date(b.m.scheduled_at || b.m.created_at))) {
    const my = (m.xi?.a || []).includes(id) ? "a" : "b", op = my === "a" ? m.b : m.a, me = my === "a" ? m.a : m.b;
    const bat = [], bowl = [], fld = { ct: 0, st: 0, ro: 0 };
    st.inns.forEach((inn, ii) => {
      const k = inn.batters.findIndex((x) => x.id === id);
      if (k >= 0) { const b = inn.batters[k]; if (b.b > 0 || b.r > 0 || b.out) bat.push({ ...b, pos: k + 1, inn: ii + 1, first: ii === 0 }); }
      const w = inn.bowlers.find((x) => x.id === id);
      if (w && ((w.legal || 0) > 0 || w.r > 0)) bowl.push(w);
      for (const b of inn.batters) if (b.out?.f === id && b.out.k !== "bowled") { if (b.out.k === "caught") fld.ct++; else if (b.out.k === "stumped") fld.st++; else if (b.out.k === "runout") fld.ro++; }
    });
    const r = m.summary?.res || st.result;
    const res = m.status === "abandoned" ? "abd" : r?.draw ? "d" : r?.tie ? "t" : r?.winner === my ? "w" : r?.winner ? "l" : "";
    rows.push({ m, me, op, bat, bowl, fld, res, potm: m.potm === id, cap: m.settings?.roles?.[my]?.c === id, wk: m.settings?.roles?.[my]?.wk === id });
  }
  return rows;
}

function outTxt(o, nm, bn) {
  if (!o) return bn ? "অপরাজিত" : "not out";
  const f = o.f ? nm(o.f) : "", b = o.bowl ? nm(o.bowl) : "";
  if (!bn) return o.k === "bowled" ? `b ${b}` : o.k === "caught" ? (o.f === o.bowl ? `c & b ${b}` : `c ${f} b ${b}`) : o.k === "lbw" ? `lbw b ${b}` : o.k === "stumped" ? `st ${f} b ${b}` : o.k === "runout" ? `run out${f ? ` (${f})` : ""}` : o.k;
  return o.k === "bowled" ? `বো ${b}` : o.k === "caught" ? (o.f === o.bowl ? `কট অ্যান্ড বো ${b}` : `ক ${f} বো ${b}`) : o.k === "lbw" ? `এলবিডব্লিউ বো ${b}` : o.k === "stumped" ? `স্টা ${f} বো ${b}` : o.k === "runout" ? `রান আউট${f ? ` (${f})` : ""}` : W_BN[o.k] || o.k;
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
    wkts: rows.reduce((o, x) => { for (const { st } of [shown.find((y) => y.m.id === x.m.id)]) for (const inn of st.inns) for (const b of inn.batters) if (b.out?.bowl === id && b.out.k !== "runout") o[b.out.k] = (o[b.out.k] || 0) + 1; return o; }, {}),
  };
}

// ── PDF ──
export async function downloadPlayerPdf({ id, p, shown, names, scope, lang = "bn", photo }) {
  const bn = lang === "bn", N = (n) => bnNum(n, lang), L = (b, e) => (bn ? b : e);
  const D = compute(id, shown), s = D.s;
  const nm = (x) => esc(names[x] || "");
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null ? "–" : N(v.toFixed(2)));
  const date = (m) => m.scheduled_at ? new Date(m.scheduled_at).toLocaleDateString(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : "";
  const th = "padding:5px 6px;text-align:right;font-weight:700;color:#5f726b;font-size:11px;border-bottom:1px solid #dfe7e4;white-space:nowrap";
  const td = "padding:5px 6px;text-align:right;border-bottom:1px solid #eef2f1;font-size:12px;white-space:nowrap";
  const tdl = "padding:5px 6px;text-align:left;border-bottom:1px solid #eef2f1;font-size:12px";
  const sec = (title, body) => `<div style="margin-top:18px"><div style="font-size:15px;font-weight:800;color:#064e3b;border-left:4px solid #0f7a57;padding-left:8px;margin-bottom:8px">${title}</div>${body}</div>`;
  const tiles = (arr) => `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${arr.map(([v, l]) => `<div style="background:#f3f7f5;border-radius:8px;padding:8px 6px;text-align:center"><div style="font-size:17px;font-weight:800">${v}</div><div style="font-size:10.5px;color:#5f726b">${l}</div></div>`).join("")}</div>`;
  const table = (head, rows) => `<table style="width:100%;border-collapse:collapse"><tr>${head.map((h, i) => `<th style="${th}${i === 0 ? ";text-align:left" : ""}">${h}</th>`).join("")}</tr>${rows.join("")}</table>`;
  const gHead = [L("", ""), L("ম্যাচ", "M"), L("ইনিংস", "Inn"), L("রান", "Runs"), L("গড়", "Avg"), L("স্ট্রাইক রেট", "SR"), L("সর্বোচ্চ", "HS"), "৪/৬", L("উইকেট", "Wkts"), L("ইকোনমি", "Econ"), L("সেরা", "Best"), L("জয়-হার", "W-L")];
  const gRow = (g, label) => { const outs = g.inns - g.no; return `<tr><td style="${tdl}"><b>${esc(label)}</b></td><td style="${td}">${N(g.m)}</td><td style="${td}">${N(g.inns)}</td><td style="${td}"><b>${N(g.r)}</b></td><td style="${td}">${outs ? f1(g.r / outs) : "–"}</td><td style="${td}">${g.b ? f1((g.r * 100) / g.b) : "–"}</td><td style="${td}">${N(g.hs)}</td><td style="${td}">${N(g.f4)}/${N(g.f6)}</td><td style="${td}"><b>${N(g.w)}</b></td><td style="${td}">${g.legal ? f2((g.rc * 6) / g.legal) : "–"}</td><td style="${td}">${g.best ? `${N(g.best.w)}/${N(g.best.r)}` : "–"}</td><td style="${td}">${N(g.w_)}-${N(g.l_)}</td></tr>`; };
  const gTable = (list, labelOf = (g) => g.label) => list.length ? table(gHead, list.map((g) => gRow(g, labelOf(g)))) : "";
  const share = (obj) => { const e = Object.entries(obj).sort((a, b) => b[1] - a[1]), t = e.reduce((x, y) => x + y[1], 0); return t ? table([L("ধরন", "Type"), L("সংখ্যা", "Count"), "%"], e.map(([k, n]) => `<tr><td style="${tdl}">${esc(L(W_BN[k] || k, k))}</td><td style="${td}">${N(n)}</td><td style="${td}">${N(Math.round((n * 100) / t))}%</td></tr>`)) : ""; };
  const resTxt = { w: L("জয়", "Won"), l: L("হার", "Lost"), t: L("টাই", "Tied"), d: L("ড্র", "Drawn"), abd: L("পরিত্যক্ত", "Abandoned"), "": "–" };
  const I = D.rows.flatMap((x) => x.bat);
  const bins = [[L("শূন্য", "Duck"), (b) => b.r === 0 && b.out], ["1-9", (b) => b.r >= 1 && b.r <= 9], ["10-19", (b) => b.r >= 10 && b.r <= 19], ["20-29", (b) => b.r >= 20 && b.r <= 29], ["30-49", (b) => b.r >= 30 && b.r <= 49], ["50+", (b) => b.r >= 50]];
  const nPotm = D.rows.filter((x) => x.potm).length, caps = D.rows.filter((x) => x.cap);
  const logRows = D.rows.map((x) => {
    const bat = x.bat.map((b) => `<b>${N(b.r)}${b.out ? "" : "*"}</b> (${N(b.b)})<div style="color:#5f726b;font-size:10.5px">${esc(b.retired && !b.out ? L("রিটায়ার্ড", "retired") : outTxt(b.out, nm, bn))}</div>`).join("<br>") || "–";
    const bowl = x.bowl.map((w) => `${N(ovTxt(w.legal || 0))}-${N(w.md || 0)}-${N(w.r)}-<b>${N(w.w)}</b>`).join("<br>") || "–";
    const fl = x.fld.ct + x.fld.st + x.fld.ro;
    return `<tr><td style="${tdl};white-space:nowrap">${esc(date(x.m))}</td><td style="${tdl}"><b>${esc(L("বিপক্ষে ", "v "))}${esc(x.op?.name || "")}</b><div style="color:#5f726b;font-size:10.5px">${esc([x.me?.name, x.m.tour?.name, x.m.stage && stageName(x.m.stage, lang)].filter(Boolean).join(" · "))}${x.cap ? esc(L(" · অধিনায়ক", " · captain")) : ""}${x.potm ? ` · <b style="color:#9a5b00">${esc(L("ম্যাচসেরা", "POTM"))}</b>` : ""}</div></td><td style="${tdl}">${bat}</td><td style="${td}">${bowl}</td><td style="${td}">${fl ? N(fl) : "–"}</td><td style="${td}">${resTxt[x.res]}</td></tr>`;
  });
  const html = `
    <div style="width:820px;padding:30px 34px;font-family:'Hind Siliguri',Inter,sans-serif;color:#10201b;background:#fff">
      <div style="display:flex;align-items:center;gap:16px;background:linear-gradient(135deg,#0a3d2f,#064e3b);color:#fff;border-radius:14px;padding:18px 20px">
        ${photo ? `<img src="${photo}" style="width:84px;height:84px;border-radius:50%;object-fit:cover;border:3px solid #f5b733">` : `<div style="width:84px;height:84px;border-radius:50%;background:#3c5a99;border:3px solid #f5b733;display:grid;place-items:center;font-size:38px;font-weight:800">${esc((p.name || "?").slice(0, 1))}</div>`}
        <div style="flex:1"><div style="font-size:26px;font-weight:800;line-height:1.2">${esc(p.name)}</div>
          <div style="font-size:13px;opacity:.85;margin-top:3px">${esc(D.teams.map((t) => t.label).filter(Boolean).join(" · "))}</div>
          <div style="font-size:12px;margin-top:6px;display:inline-block;background:rgba(255,255,255,.14);padding:3px 10px;border-radius:999px">${esc(scope)}</div></div>
        <div style="text-align:right;font-size:12px;opacity:.85">${esc(L("খেলা কখন? · লোকাল ক্রিকেট", "Khela Kokhon · Local cricket"))}<br>${esc(new Date().toLocaleDateString(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" }))}</div>
      </div>
      ${sec(L("এক নজরে", "Overview"), tiles([[N(s.matches), L("ম্যাচ", "Matches")], [N(s.bat.r), L("রান", "Runs")], [N(s.bowl.w), L("উইকেট", "Wickets")], [N(nPotm), L("ম্যাচসেরা", "POTM")]]))}
      ${sec(L("ব্যাটিং", "Batting"), tiles([[N(s.bat.inns), L("ইনিংস", "Innings")], [N(s.bat.no), L("অপরাজিত", "Not outs")], [f1(s.bat.avg), L("গড়", "Average")], [f1(s.bat.sr), L("স্ট্রাইক রেট", "Strike rate")], [`${N(s.bat.hs)}${s.bat.hsNo ? "*" : ""}`, L("সর্বোচ্চ", "Highest")], [N(s.bat.b), L("বল", "Balls")], [N(s.bat.f4), L("চার", "Fours")], [N(s.bat.f6), L("ছক্কা", "Sixes")], [N(s.bat.f30), L("৩০+", "30s")], [N(s.bat.f50), L("৫০", "50s")], [N(s.bat.f100), L("১০০", "100s")], [N(s.bat.ducks), L("শূন্য", "Ducks")]]))}
      ${sec(L("বোলিং", "Bowling"), tiles([[N(s.bowl.inns), L("ইনিংস", "Innings")], [N(ovTxt(s.bowl.legal)), L("ওভার", "Overs")], [N(s.bowl.r), L("রান দিয়েছেন", "Runs")], [N(s.bowl.w), L("উইকেট", "Wickets")], [s.bowl.best ? `${N(s.bowl.best.w)}/${N(s.bowl.best.r)}` : "–", L("সেরা", "Best")], [f2(s.bowl.econ), L("ইকোনমি", "Economy")], [f1(s.bowl.avg), L("গড়", "Average")], [f1(s.bowl.sr), L("স্ট্রাইক রেট", "Strike rate")], [N(s.bowl.md), L("মেডেন", "Maidens")], [N(s.bowl.dots), L("ডট বল", "Dots")], [N(s.bowl.wd), L("ওয়াইড", "Wides")], [N(s.bowl.nb), L("নো-বল", "No-balls")], [N(s.bowl.w3), L("৩ উইকেট", "3W")], [N(s.bowl.w5), L("৫ উইকেট", "5W")]]))}
      ${sec(L("ফিল্ডিং ও অধিনায়কত্ব", "Fielding & captaincy"), tiles([[N(s.field.ct), L("ক্যাচ", "Catches")], [N(s.field.st), L("স্টাম্পিং", "Stumpings")], [N(s.field.ro), L("রান আউট", "Run outs")], [caps.length ? `${N(caps.filter((x) => x.res === "w").length)}-${N(caps.filter((x) => x.res === "l").length)}` : "–", L(`অধিনায়ক (${N(caps.length)}) জয়-হার`, `Captain (${caps.length}) W-L`)]]))}
      ${sec(L("ফরম্যাট ধরে", "By format"), gTable(D.fmts, (g) => (g.label === "test" ? L("টেস্ট", "Test") : g.label ? L(`${N(g.label)} ওভার`, `${g.label} overs`) : "–")))}
      ${D.tours.length ? sec(L("টুর্নামেন্ট ধরে", "By tournament"), gTable(D.tours)) : ""}
      ${sec(L("দল ধরে", "By team"), gTable(D.teams))}
      ${sec(L("বছর ধরে", "By year"), gTable(D.years, (g) => N(g.label)))}
      ${sec(L("প্রতিপক্ষ ধরে", "By opponent"), gTable(D.opps))}
      ${D.venues.length ? sec(L("মাঠ ধরে", "By ground"), gTable(D.venues)) : ""}
      ${sec(L("ব্যাটিং পজিশন", "Batting position"), gTable(D.pos, (g) => N(g.label)))}
      ${sec(L("আগে ব্যাট বনাম রান তাড়া", "Setting vs chasing"), gTable(D.inn, (g) => (g.label === "first" ? L("আগে ব্যাট", "Batting first") : L("রান তাড়া", "Chasing"))))}
      ${sec(L("ম্যাচের ফল ধরে", "By result"), gTable(D.result.filter((g) => g.label), (g) => resTxt[g.label]))}
      ${I.length ? sec(L("স্কোরের ধরন", "Score spread"), table([L("রান", "Runs"), L("ইনিংস", "Innings"), "%"], bins.map(([l, f]) => { const n = I.filter(f).length; return `<tr><td style="${tdl}">${esc(bn ? l.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]) : l)}</td><td style="${td}">${N(n)}</td><td style="${td}">${N(Math.round((n * 100) / I.length))}%</td></tr>`; }))) : ""}
      ${Object.keys(D.outs).length ? sec(L("যেভাবে আউট হয়েছেন", "How dismissed"), share(D.outs)) : ""}
      ${Object.keys(D.wkts).length ? sec(L("উইকেট যেভাবে নিয়েছেন", "How wickets were taken"), share(D.wkts)) : ""}
      ${sec(L(`ম্যাচ ধরে সব হিসাব (${N(D.rows.length)} ম্যাচ)`, `Match by match (${D.rows.length})`), table([L("তারিখ", "Date"), L("ম্যাচ", "Match"), L("ব্যাটিং", "Batting"), L("বোলিং (ও-মে-রা-উ)", "Bowling (O-M-R-W)"), L("ফিল্ডিং", "Fld"), L("ফল", "Result")], logRows))}
      <div style="margin-top:18px;font-size:11px;color:#8a9a94;text-align:center">khelakokhon.com/local/p/${esc(id)}</div>
    </div>`;
  await htmlToPdf(html, `${p.name}-stats.pdf`.replace(/[\\/:*?"<>|\s]+/g, "-"));
}

// ── CSV (এক্সেল/গুগল শিটে খোলা যায়): ম্যাচ ধরে প্রতিটা ইনিংস ──
export function downloadPlayerCsv({ id, p, shown, names, lang = "bn" }) {
  const bn = lang === "bn", L = (b, e) => (bn ? b : e);
  const rows = matchLog(id, shown);
  const nm = (x) => names[x] || "";
  const q = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const head = [L("তারিখ", "Date"), L("দল", "Team"), L("প্রতিপক্ষ", "Opponent"), L("টুর্নামেন্ট", "Tournament"), L("পর্ব", "Stage"), L("মাঠ", "Ground"), L("ওভার", "Overs"), L("ফল", "Result"), L("অধিনায়ক", "Captain"), L("ম্যাচসেরা", "POTM"),
    L("পজিশন", "Position"), L("রান", "Runs"), L("বল", "Balls"), L("চার", "4s"), L("ছক্কা", "6s"), L("স্ট্রাইক রেট", "SR"), L("আউট", "Dismissal"),
    L("ওভার (বোলিং)", "Overs bowled"), L("মেডেন", "Maidens"), L("রান দিয়েছেন", "Runs conceded"), L("উইকেট", "Wickets"), L("ইকোনমি", "Economy"), L("ক্যাচ", "Catches"), L("স্টাম্পিং", "Stumpings"), L("রান আউট", "Run outs"), L("লিংক", "Link")];
  const resTxt = { w: L("জয়", "Won"), l: L("হার", "Lost"), t: L("টাই", "Tied"), d: L("ড্র", "Drawn"), abd: L("পরিত্যক্ত", "Abandoned"), "": "" };
  const lines = [head.map(q).join(",")];
  for (const x of rows) {
    const n = Math.max(1, x.bat.length, x.bowl.length);
    for (let i = 0; i < n; i++) {
      const b = x.bat[i], w = x.bowl[i];
      lines.push([x.m.scheduled_at ? new Date(new Date(x.m.scheduled_at).getTime() + 6 * 3600e3).toISOString().slice(0, 10) : "", x.me?.name, x.op?.name, x.m.tour?.name || L("ফ্রেন্ডলি", "Friendly"), x.m.stage ? stageName(x.m.stage, lang) : "", x.m.venue || "", fmtOf(x.m), resTxt[x.res], x.cap ? "✓" : "", x.potm ? "✓" : "",
        b ? b.pos : "", b ? b.r : "", b ? b.b : "", b ? b.f4 || 0 : "", b ? b.f6 || 0 : "", b && b.b ? ((b.r * 100) / b.b).toFixed(1) : "", b ? (b.out ? outTxt(b.out, nm, bn) : L("অপরাজিত", "not out")) : "",
        w ? ovTxt(w.legal || 0) : "", w ? w.md || 0 : "", w ? w.r : "", w ? w.w : "", w && w.legal ? ((w.r * 6) / w.legal).toFixed(2) : "",
        i === 0 ? x.fld.ct : "", i === 0 ? x.fld.st : "", i === 0 ? x.fld.ro : "", `https://khelakokhon.com/local/m/${x.m.id}`].map(q).join(","));
    }
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${p.name}-matches.csv`.replace(/[\\/:*?"<>|\s]+/g, "-");
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
