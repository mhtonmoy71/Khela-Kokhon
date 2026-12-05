// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: ম্যাচ শেষে স্কোরকার্ডের PDF
//  বাংলা যুক্তাক্ষর ঠিক রাখতে স্কোরকার্ড আগে ব্রাউজারে আঁকা (HTML), তারপর ছবি করে A4 পাতায় (html2canvas + jsPDF)।
//  শুধু PDF চাইলে এই ফাইল আর লাইব্রেরি দুটো নামে, অন্যদের অ্যাপ ভারী হয় না।
// ═══════════════════════════════════════════════════════════════
import { resultText, bnNum, W_BN, stageName } from "./cricket.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function outTxt(o, nm, bn) {
  if (!o) return bn ? "অপরাজিত" : "not out";
  const f = o.f ? nm(o.f) : "", b = o.bowl ? nm(o.bowl) : "";
  if (!bn) return o.k === "bowled" ? `b ${b}` : o.k === "caught" ? (o.f === o.bowl ? `c & b ${b}` : `c ${o.wk ? "†" : ""}${f} b ${b}`) : o.k === "lbw" ? `lbw b ${b}` : o.k === "stumped" ? `st ${f} b ${b}` : o.k === "runout" ? `run out${f ? ` (${f})` : ""}` : o.k;
  return o.k === "bowled" ? `বো ${b}` : o.k === "caught" ? (o.f === o.bowl ? `কট অ্যান্ড বো ${b}` : `ক ${o.wk ? "†" : ""}${f} বো ${b}`) : o.k === "lbw" ? `এলবিডব্লিউ বো ${b}`
    : o.k === "stumped" ? `স্টা ${f} বো ${b}` : o.k === "runout" ? `রান আউট${f ? ` (${f})` : ""}` : W_BN[o.k] || o.k;
}

function html(m, st, names, lang, balls) {
  const bn = lang === "bn";
  const N = (n) => bnNum(n, lang);
  const nm = (id) => esc(names[id] || "");
  const side = (s) => esc((s === "a" ? m.a?.name : m.b?.name) || "");
  const res = st.result ? resultText(st.result, (s) => (s === "a" ? m.a?.name : m.b?.name) || "", lang) : "";
  const th = "padding:6px 8px;text-align:right;font-weight:700;color:#5f726b;font-size:12px;border-bottom:1px solid #dfe7e4";
  const td = "padding:6px 8px;text-align:right;border-bottom:1px solid #eef2f1;font-size:13px";
  const tdl = "padding:6px 8px;text-align:left;border-bottom:1px solid #eef2f1;font-size:13px";
  const inns = st.inns.map((inn) => {
    const ex = inn.extras;
    const bat = inn.batters.map((b) => `<tr><td style="${tdl}"><b>${nm(b.id)}</b><div style="color:#5f726b;font-size:11.5px">${esc(b.retired && !b.out ? (bn ? "রিটায়ার্ড হার্ট" : "retired hurt") : outTxt(b.out, nm, bn))}</div></td>
      <td style="${td}"><b>${N(b.r)}</b></td><td style="${td}">${N(b.b)}</td><td style="${td}">${N(b.f4)}</td><td style="${td}">${N(b.f6)}</td><td style="${td}">${N(b.sr.toFixed(1))}</td></tr>`).join("");
    const bowl = inn.bowlers.map((b) => `<tr><td style="${tdl}"><b>${nm(b.id)}</b></td><td style="${td}">${N(b.oversTxt)}</td><td style="${td}">${N(b.md)}</td><td style="${td}">${N(b.r)}</td><td style="${td}"><b>${N(b.w)}</b></td><td style="${td}">${N(b.dots)}</td><td style="${td}">${N(b.econ.toFixed(1))}</td></tr>`).join("");
    const fow = inn.fow.map((f) => `${N(f.r)}/${N(f.w)} (${nm(f.id)}, ${N(f.over)})`).join(", ");
    return `
      <div style="margin-top:18px;border:1px solid #dfe7e4;border-radius:10px;overflow:hidden">
        <div style="display:flex;justify-content:space-between;background:#064e3b;color:#fff;padding:9px 12px;font-size:15px">
          <b>${side(inn.bat)}</b><b>${N(inn.runs)}/${N(inn.wkts)} <span style="font-weight:400;font-size:13px">(${N(inn.oversTxt)} ${bn ? "ওভার" : "ov"})</span></b>
        </div>
        <table style="width:100%;border-collapse:collapse">
          <tr><th style="${th};text-align:left">${bn ? "ব্যাটার" : "Batter"}</th><th style="${th}">${bn ? "রান" : "R"}</th><th style="${th}">${bn ? "বল" : "B"}</th><th style="${th}">${bn ? "৪" : "4s"}</th><th style="${th}">${bn ? "৬" : "6s"}</th><th style="${th}">${bn ? "স্ট্রাইক রেট" : "SR"}</th></tr>
          ${bat}
          <tr><td style="${tdl}">${bn ? "অতিরিক্ত" : "Extras"} <span style="color:#5f726b;font-size:11.5px">(${bn ? `ওয়াইড ${N(ex.wd)}, নো-বল ${N(ex.nb)}, বাই ${N(ex.b)}, লেগ বাই ${N(ex.lb)}${ex.pen ? `, পেনাল্টি ${N(ex.pen)}` : ""}` : `wd ${N(ex.wd)}, nb ${N(ex.nb)}, b ${N(ex.b)}, lb ${N(ex.lb)}${ex.pen ? `, p ${N(ex.pen)}` : ""}`})</span></td><td style="${td}"><b>${N(inn.extrasTotal)}</b></td><td colspan="4" style="${td}"></td></tr>
          <tr><td style="${tdl}"><b>${bn ? "মোট" : "Total"}</b></td><td style="${td}" colspan="5"><b>${N(inn.runs)}/${N(inn.wkts)}</b> (${N(inn.oversTxt)} ${bn ? "ওভার" : "ov"}, ${bn ? "রান রেট" : "RR"} ${N(inn.rr.toFixed(2))})</td></tr>
        </table>
        ${fow ? `<div style="padding:8px 12px;font-size:12px;color:#334">${bn ? "উইকেট পতন" : "Fall of wickets"}: ${fow}</div>` : ""}
        <table style="width:100%;border-collapse:collapse;margin-top:4px">
          <tr><th style="${th};text-align:left">${bn ? "বোলার" : "Bowler"}</th><th style="${th}">${bn ? "ওভার" : "O"}</th><th style="${th}">${bn ? "মেডেন" : "M"}</th><th style="${th}">${bn ? "রান" : "R"}</th><th style="${th}">${bn ? "উইকেট" : "W"}</th><th style="${th}">${bn ? "ডট" : "Dot"}</th><th style="${th}">${bn ? "ইকোনমি" : "Econ"}</th></tr>
          ${bowl}
        </table>
      </div>`;
  }).join("");
  const date = new Date(m.scheduled_at || m.created_at).toLocaleDateString(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "long", year: "numeric" });
  const toss = m.toss?.won && !m.toss.none ? (bn ? `টস: ${side(m.toss.won)}, ${m.toss.chose === "bat" ? "ব্যাটিং" : "বোলিং"} নিয়েছে` : `Toss: ${side(m.toss.won)}, chose to ${m.toss.chose}`) : "";
  return `
    <div style="width:760px;padding:28px 30px;background:#fff;color:#0e1a16;font-family:'Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #00875a;padding-bottom:10px">
        <div style="font-size:22px;font-weight:800">খেলা কখন<span style="color:#c27803">?</span></div>
        <div style="font-size:12px;color:#5f726b;text-align:right">${bn ? "স্কোরকার্ড" : "Scorecard"}<br>khelakokhon.com</div>
      </div>
      <div style="margin-top:14px;font-size:20px;font-weight:800">${side("a")} ${bn ? "বনাম" : "vs"} ${side("b")}</div>
      <div style="font-size:13px;color:#5f726b;margin-top:3px">${[esc(m.tour?.name), esc(m.stage), esc(m.venue), date].filter(Boolean).join(" · ")}</div>
      ${toss ? `<div style="font-size:13px;color:#5f726b;margin-top:2px">${toss}</div>` : ""}
      ${res ? `<div style="margin-top:12px;padding:10px 12px;background:#e1f5ec;border-radius:10px;font-weight:700;color:#00654a;font-size:15px">${esc(res)}</div>` : ""}
      ${m.potm && names[m.potm] ? `<div style="margin-top:8px;padding:9px 12px;background:#fff3cf;border-radius:10px;font-size:14px;color:#5a3a00"><span style="font-size:11px;font-weight:800;letter-spacing:.05em;color:#9a5b00">${bn ? "ম্যাচসেরা" : "PLAYER OF THE MATCH"}</span>&nbsp; <b>${nm(m.potm)}</b></div>` : ""}
      ${inns}
      ${analysis(m, st, names, balls, lang)}
      <div style="margin-top:16px;font-size:11px;color:#8a9a94;text-align:center">${m.card ? (bn ? "অন্য অ্যাপের স্কোরকার্ড থেকে আনা" : "Imported scorecard") : bn ? "খেলা কখন? অ্যাপে বল-বাই-বল স্কোর করা" : "Scored ball by ball on Khela Kokhon"} · khelakokhon.com/local/m/${esc(m.id)}</div>
    </div>`;
}


// ═════ ম্যাচ বিশ্লেষণ: অ্যাপের পরিসংখ্যান ট্যাবের চার্টগুলো, PDF-এর জন্য সরাসরি SVG ═════
const COL = { a: "#0f9d68", b: "#e0a526" };
const nice = (v) => [5, 10, 20, 25, 50, 100, 150, 200, 250, 300, 400, 500].find((x) => x >= v) || Math.ceil(v / 100) * 100;
const ballsOfOver = (o, bpo) => { const [a, b = "0"] = String(o || "0").split("."); return (+a || 0) * bpo + (+b || 0); };
const zoneOf = ([x, y]) => { const a = (Math.atan2(x, -y) * 180) / Math.PI; return Math.floor(((((a + 22.5) % 360) + 360) % 360) / 45) % 8; };
const ZN = [["স্ট্রেইট", "Straight"], ["কাভার", "Cover"], ["পয়েন্ট", "Point"], ["থার্ড ম্যান", "Third man"], ["উইকেটের পেছনে", "Behind"], ["ফাইন লেগ", "Fine leg"], ["স্কয়ার লেগ", "Square leg"], ["মিড উইকেট", "Mid-wicket"]];

function analysis(m, st, names, balls, lang) {
  const bn = lang === "bn", N = (n) => bnNum(n, lang), T = (b, e) => (bn ? b : e);
  const nm = (id) => esc(names[id] || "");
  const side = (s) => esc((s === "a" ? m.a?.name : m.b?.name) || "");
  const bpo = st.S.bpo;
  const inns = st.inns.filter((x) => x.legal || x.runs).slice(0, st.test ? 4 : 2);
  if (!inns.length) return "";
  const hasBalls = !st.card && (balls || []).some((b) => b.data?.t === "b");
  const card = (title, body, note = "") => `<div data-cut data-keep style="margin-top:14px;border:1px solid #dfe7e4;border-radius:12px;padding:14px 16px;background:#fff">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px"><b style="font-size:15px">${title}</b>${legend()}</div>${body}${note ? `<div style="font-size:11px;color:#6b7c76;margin-top:6px">${note}</div>` : ""}</div>`;
  const legend = () => `<span style="font-size:11.5px;font-weight:700;display:flex;gap:12px">${inns.slice(0, 2).map((x) => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${COL[x.bat]};margin-right:5px;vertical-align:-1px"></i>${side(x.bat)}</span>`).join("")}</span>`;
  const out = [];

  // ১) রানের ধারা: বল ধরে হলে প্রতি ওভারের শেষে, নইলে উইকেট পতন থেকে
  const ser = inns.slice(0, 2).map((x) => {
    let pts;
    if (hasBalls) { let c = 0; pts = [[0, 0]]; (x.overTot || []).forEach((r, k) => { c += r; pts.push([k + 1, c]); }); if (x.legal % bpo && pts.length > 1) pts[pts.length - 1][0] = x.legal / bpo; }
    else { pts = [[0, 0], ...(x.fow || []).map((f) => [ballsOfOver(f.over, bpo) / bpo, f.r]), [x.legal / bpo, x.runs]]; }
    const wk = hasBalls ? (x.overs || []).flatMap((o, k) => o.filter((b) => /W/.test(b)).map(() => pts[Math.min(k + 1, pts.length - 1)])) : pts.slice(1, -1);
    return { x, pts, wk };
  });
  {
    const W = 660, H = 230, pl = 36, pb = 24, pt = 10, pr = 10;
    const maxO = Math.max(1, st.S.overs || 0, ...ser.map((s) => s.pts[s.pts.length - 1][0]));
    const maxR = nice(Math.max(10, ...ser.map((s) => s.x.runs)));
    const X = (o) => pl + ((W - pl - pr) * o) / maxO, Y = (r) => pt + (H - pt - pb) * (1 - r / maxR);
    const step = maxO > 30 ? 10 : maxO > 12 ? 2 : 1;
    let g = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxR * f)).map((t) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e5ecea"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="#6b7c76">${N(t)}</text>`).join("");
    for (let o = 0; o <= maxO; o += step) g += `<text x="${X(o)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#6b7c76">${N(o)}</text>`;
    for (const s of ser) {
      const d = s.pts.map(([o, r], k) => `${k ? "L" : "M"}${X(o).toFixed(1)} ${Y(r).toFixed(1)}`).join(" ");
      g += `<path d="${d} L${X(s.pts[s.pts.length - 1][0])} ${Y(0)} L${X(0)} ${Y(0)} Z" fill="${COL[s.x.bat]}" opacity=".08"/><path d="${d}" fill="none" stroke="${COL[s.x.bat]}" stroke-width="2.6" stroke-linejoin="round"/>`;
      g += s.wk.map(([o, r]) => `<circle cx="${X(o)}" cy="${Y(r)}" r="4.2" fill="#e5484d" stroke="#fff" stroke-width="1.4"/>`).join("");
    }
    out.push(card(hasBalls ? T("ওয়ার্ম: ওভার ধরে মোট রান", "Worm: runs by over") : T("উইকেট পতনের ধারা", "Fall of wickets"), `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`,
      hasBalls ? T("লাল বিন্দু = সেই ওভারে উইকেট", "Red dot = wicket in that over") : T("লাল বিন্দু = উইকেট পড়ার সময়ের রান আর ওভার; মাঝের রেখা আনুমানিক", "Red dots: score at each wicket; lines between are approximate")));
  }

  // ২) ম্যানহাটান (বল ধরে হলে)
  if (hasBalls) {
    const I = inns.slice(0, 2), n = Math.max(1, ...I.map((x) => (x.overTot || []).length)), mx = Math.max(4, ...I.flatMap((x) => x.overTot || []));
    const W = 660, H = 180, pb = 20, cw = (W - 10) / n, bw = Math.min(16, (cw - 4) / I.length);
    let g = "";
    for (let k = 0; k < n; k++) {
      I.forEach((x, j) => {
        const r = x.overTot?.[k]; if (r == null) return;
        const h = ((H - pb - 12) * r) / mx, xx = 5 + k * cw + (cw - bw * I.length) / 2 + j * bw;
        g += `<rect x="${xx}" y="${H - pb - h}" width="${bw - 1}" height="${Math.max(1.5, h)}" rx="2" fill="${COL[x.bat]}"/>`;
        if ((x.overs?.[k] || []).some((b) => /W/.test(b))) g += `<circle cx="${xx + (bw - 1) / 2}" cy="${H - pb - h - 6}" r="3.6" fill="#e5484d"/>`;
      });
      if (k === 0 || (k + 1) % (n > 20 ? 5 : n > 10 ? 2 : 1) === 0) g += `<text x="${5 + k * cw + cw / 2}" y="${H - 5}" text-anchor="middle" font-size="10.5" fill="#6b7c76">${N(k + 1)}</text>`;
    }
    out.push(card(T("ম্যানহাটান: প্রতি ওভারে রান", "Manhattan: runs per over"), `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`, T("লাল বিন্দু = উইকেট", "Red dot = wicket")));
  }

  // ৩) ওয়াগন হুইল (শটের দিক রাখা থাকলে)
  const shots = hasBalls ? balls.filter((b) => b.data?.t === "b" && Array.isArray(b.data.sh) && b.data.r > 0) : [];
  if (shots.length) {
    const col = (r) => (r >= 6 ? "#a855f7" : r >= 4 ? "#eab308" : r >= 2 ? "#38bdf8" : "#ffffff");
    const wheel = (x) => {
      const S2 = shots.filter((b) => (b.data.i || 1) === x.i), byZ = Array(8).fill(0);
      S2.forEach((b) => { byZ[zoneOf(b.data.sh)] += b.data.r; });
      const tot = byZ.reduce((a, v) => a + v, 0) || 1;
      let g = `<circle r="104" fill="#2a8f55" stroke="#fff" stroke-width="1.5"/><circle r="58" fill="none" stroke="#fff" stroke-opacity=".35" stroke-dasharray="3 4"/><rect x="-4" y="-17" width="8" height="30" rx="1.5" fill="#d8c48f"/>`;
      g += S2.map((b) => `<line x1="0" y1="0" x2="${b.data.sh[0] * 100}" y2="${b.data.sh[1] * 100}" stroke="${col(b.data.r)}" stroke-width="${b.data.r >= 4 ? 1.8 : 1.1}" stroke-linecap="round"/>`).join("");
      g += byZ.map((v, k) => (v ? `<text x="${82 * Math.sin((k * Math.PI) / 4)}" y="${-82 * Math.cos((k * Math.PI) / 4) + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="2" paint-order="stroke">${N(v)}</text>` : "")).join("");
      g += `<circle r="2.6" fill="#fff"/><text y="-92" text-anchor="middle" font-size="8" fill="#fff" opacity=".75" font-weight="700">${T("বোলার", "Bowler")}</text>`;
      const top = byZ.map((v, k) => [v, k]).filter(([v]) => v).sort((p, q) => q[0] - p[0]).slice(0, 4).map(([v, k]) => `<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0"><span>${bn ? ZN[k][0] : ZN[k][1]}</span><b>${N(v)} <span style="color:#6b7c76;font-weight:600">(${N(Math.round((v * 100) / tot))}%)</span></b></div>`).join("");
      return S2.length ? `<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:13px;margin-bottom:6px;color:${COL[x.bat]}">${side(x.bat)}</div><svg width="230" height="230" viewBox="-110 -110 220 220" style="display:block;margin:0 auto">${g}</svg><div style="margin-top:6px">${top}</div></div>` : "";
    };
    out.push(card(T("ওয়াগন হুইল", "Wagon wheel"), `<div style="display:flex;gap:20px">${inns.slice(0, 2).map(wheel).join("")}</div>`,
      T("সাদা = ১, নীল = ২-৩, হলুদ = ৪, বেগুনি = ৬। অঞ্চলের নাম ডানহাতি ব্যাটার ধরে।", "White 1, blue 2-3, yellow 4, purple 6. Zones assume a right-hander.")));
  }

  // ৪) রান যেভাবে এসেছে
  const bar = (parts, n) => `<div style="display:flex;height:24px;border-radius:8px;overflow:hidden;gap:2px">${parts.filter(([v]) => v).map(([v, c]) => `<div style="flex:${v};background:${c};color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center">${(v * 100) / n >= 7 ? N(v) : ""}</div>`).join("")}</div>`;
  const key = (arr) => `<div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;font-weight:700;margin-top:6px">${arr.map(([c, l]) => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${c};margin-right:4px;vertical-align:-1px"></i>${l}</span>`).join("")}</div>`;
  if (hasBalls) {
    const rows = inns.map((x) => {
      const c = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 6: 0, ex: 0 };
      for (const b of balls) { const d = b.data; if (d?.t !== "b" || (d.i || 1) !== x.i) continue; if (d.x === "wd" || d.x === "b" || d.x === "lb") { c.ex++; continue; } const r = d.r || 0; if (r === 4 || r === 6) c[r]++; else c[Math.min(3, r)]++; }
      const n = Object.values(c).reduce((a, v) => a + v, 0) || 1;
      return `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><b>${side(x.bat)}</b><span style="color:#6b7c76">${T(`ডট ${N(Math.round((c[0] * 100) / n))}%`, `Dots ${Math.round((c[0] * 100) / n)}%`)}</span></div>${bar([[c[0], "#9aa5b1"], [c[1], "#6cc4a1"], [c[2], "#2fa37a"], [c[3], "#1d7a5a"], [c[4], "#f2b316"], [c[6], "#8b5cf6"], [c.ex, "#f97316"]], n)}</div>`;
    }).join("");
    out.push(card(T("রান যেভাবে এসেছে (বল ধরে)", "Scoring mix (balls)"), rows + key([["#9aa5b1", T("ডট", "Dot")], ["#6cc4a1", "১"], ["#2fa37a", "২"], ["#1d7a5a", "৩"], ["#f2b316", "৪"], ["#8b5cf6", "৬"], ["#f97316", T("অতিরিক্ত", "Extras")]])));
  } else {
    const rows = inns.map((x) => {
      const f4 = x.batters.reduce((a, b) => a + (b.f4 || 0), 0) * 4, f6 = x.batters.reduce((a, b) => a + (b.f6 || 0), 0) * 6, ex = x.extrasTotal || 0, run = Math.max(0, x.runs - f4 - f6 - ex), n = x.runs || 1;
      return `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><b>${side(x.bat)}</b><span style="color:#6b7c76">${T(`বাউন্ডারিতে ${N(Math.round(((f4 + f6) * 100) / n))}%`, `${Math.round(((f4 + f6) * 100) / n)}% in boundaries`)}</span></div>${bar([[run, "#2fa37a"], [f4, "#f2b316"], [f6, "#8b5cf6"], [ex, "#f97316"]], n)}</div>`;
    }).join("");
    out.push(card(T("রান কোথা থেকে এসেছে", "Where the runs came from"), rows + key([["#2fa37a", T("দৌড়ে", "Running")], ["#f2b316", T("চার", "Fours")], ["#8b5cf6", T("ছক্কা", "Sixes")], ["#f97316", T("অতিরিক্ত", "Extras")]])));
  }

  // ৫) উইকেট ধরে জুটি
  const ord = (n) => (bn ? ["১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম", "৯ম", "১০ম", "১১তম"][n - 1] || N(n) : ["1st", "2nd", "3rd"][n - 1] || `${n}th`);
  const P = inns.map((x) => {
    let ps;
    if (hasBalls && x.parts?.length) {
      const byW = new Map();
      for (const p of x.parts) { const q = byW.get(p.wkt) || { w: p.wkt, runs: 0, balls: 0, pair: [] }; q.runs += p.runs; q.balls += p.balls; for (const id of [p.a, p.b]) if (id && !q.pair.includes(id)) q.pair.push(id); byW.set(p.wkt, q); }
      ps = [...byW.values()].filter((q) => q.runs || q.balls);
    } else {
      const order = [...x.batters].sort((p, q) => (p.order || 0) - (q.order || 0)).map((b) => b.id);
      let crease = order.slice(0, 2), next = 2, pr = 0, pb = 0; ps = [];
      for (const f of x.fow || []) { const b = ballsOfOver(f.over, bpo); ps.push({ w: f.w, runs: f.r - pr, balls: b - pb, pair: crease.slice() }); pr = f.r; pb = b; if (crease.includes(f.id)) { crease = crease.filter((id) => id !== f.id); if (order[next]) crease.push(order[next++]); } else crease = []; }
      if (x.runs > pr || x.legal > pb) ps.push({ w: (x.fow || []).length + 1, runs: x.runs - pr, balls: x.legal - pb, pair: crease.slice() });
    }
    return { x, ps };
  });
  const maxP = Math.max(10, ...P.flatMap((p) => p.ps.map((q) => q.runs)));
  if (P.some((p) => p.ps.length > 1)) {
    out.push(card(T("উইকেট ধরে জুটি", "Partnerships by wicket"), `<div style="display:flex;gap:20px">${P.slice(0, 2).map(({ x, ps }) => `<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:13px;margin-bottom:6px;color:${COL[x.bat]}">${side(x.bat)}</div>${ps.map((p) => `
      <div style="display:grid;grid-template-columns:30px 1fr 60px;gap:8px;align-items:center;margin-bottom:6px">
        <span style="font-size:11px;font-weight:800;color:#6b7c76">${ord(p.w)}</span>
        <div><div style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.pair.slice(0, 2).map(nm).join(" &amp; ") || "–"}</div><div style="height:8px;border-radius:5px;background:#eef2f1;margin-top:3px"><div style="height:100%;width:${(p.runs * 100) / maxP}%;border-radius:5px;background:${COL[x.bat]}"></div></div></div>
        <b style="font-size:13px;text-align:right">${N(p.runs)} <span style="font-size:10.5px;color:#6b7c76;font-weight:600">(${N(p.balls)})</span></b>
      </div>`).join("")}</div>`).join("")}</div>`));
  }

  // ৬) কে কতটা অবদান রেখেছেন: ব্যাটার আর বোলার
  const srC = (sr) => (sr >= 150 ? "#8b5cf6" : sr >= 110 ? "#0f9d68" : sr >= 80 ? "#f2b316" : "#9aa5b1");
  const contrib = inns.map((x) => {
    const bats = [...x.batters].filter((b) => b.b || b.r || b.out).sort((p, q) => (p.order || 0) - (q.order || 0));
    const mr = Math.max(10, ...bats.map((b) => b.r));
    const bows = x.bowlers.filter((b) => b.legal || b.r), me = Math.max(6, ...bows.map((b) => b.econ || 0));
    const row = (name, w, c, val) => `<div style="display:grid;grid-template-columns:150px 1fr 70px;gap:10px;align-items:center;margin-bottom:5px"><span style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${name}</span><div style="height:10px;border-radius:6px;background:#eef2f1"><div style="height:100%;width:${w}%;border-radius:6px;background:${c}"></div></div><span style="font-size:12.5px;text-align:right">${val}</span></div>`;
    return `<div style="display:flex;gap:22px;margin-bottom:12px">
      <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:13px;margin-bottom:6px;color:${COL[x.bat]}">${side(x.bat)} ${T("ব্যাটিং", "batting")}</div>${bats.map((b) => row(nm(b.id) + (!b.out && !b.retired ? "*" : ""), (b.r * 100) / mr, srC(b.sr || 0), `<b>${N(b.r)}</b> <span style="color:#6b7c76;font-size:10.5px">(${N(b.b)})</span>`)).join("")}</div>
      <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:13px;margin-bottom:6px;color:${COL[x.bat === "a" ? "b" : "a"]}">${side(x.bat === "a" ? "b" : "a")} ${T("বোলিং", "bowling")}</div>${bows.map((b) => row(nm(b.id), ((b.econ || 0) * 100) / me, (b.econ || 0) <= 6 ? "#0f9d68" : (b.econ || 0) <= 9 ? "#f2b316" : "#e5484d", `<b>${N(b.w)}-${N(b.r)}</b> <span style="color:#6b7c76;font-size:10.5px">(${N(b.oversTxt)})</span>`)).join("")}</div>
    </div>`;
  }).join("");
  out.push(card(T("কে কতটা অবদান রেখেছেন", "Who contributed what"), contrib + key([["#8b5cf6", T("স্ট্রাইক রেট ১৫০+", "SR 150+")], ["#0f9d68", T("১১০–১৫০ / ইকোনমি ৬-এর মধ্যে", "110–150 / econ ≤6")], ["#f2b316", T("৮০–১১০ / ইকোনমি ৬–৯", "80–110 / econ 6–9")], ["#9aa5b1", T("৮০-এর কম", "under 80")], ["#e5484d", T("ইকোনমি ৯+", "econ 9+")]])));

  return `<div data-cut data-break style="margin-top:26px;padding-top:14px;border-top:3px solid #00875a"><div style="font-size:19px;font-weight:800">${T("ম্যাচ বিশ্লেষণ", "Match analysis")}</div><div style="font-size:12px;color:#6b7c76;margin-top:2px">${T("চার্ট আর গ্রাফে পুরো ম্যাচ", "The match in charts")}</div></div>${out.join("")}`;
}

export async function downloadScorecard(m, st, names, lang = "bn", balls = []) {
  const fname = `${(m.a?.name || "A")}-vs-${(m.b?.name || "B")}-scorecard.pdf`.replace(/[\\/:*?"<>|\s]+/g, "-");
  await htmlToPdf(html(m, st, names, lang, balls), fname);
}

// যেকোনো HTML থেকে A4 PDF (সারির মাঝখান দিয়ে পাতা না কেটে)
export async function htmlToPdf(markup, fname) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
  box.innerHTML = markup;
  document.body.appendChild(box);
  try {
    await document.fonts?.ready;
    const root = box.firstElementChild, SC = 2;
    // পাতা ভাঙার নিরাপদ জায়গা: প্রতিটা সারি/অংশের নিচের কিনারা (সারির মাঝখান দিয়ে যেন না কাটে)
    const top0 = root.getBoundingClientRect().top;
    const cuts = [...new Set([...root.querySelectorAll("tr, [data-cut], :scope > div, :scope > div > div")].map((el) => Math.round((el.getBoundingClientRect().bottom - top0) * SC)))].sort((x, y) => x - y);
    // পটভূমির রং (রিপোর্টের হালকা সবুজ বা স্কোরকার্ডের সাদা): পাতার ফাঁকা অংশও একই রঙে
    // data-keep: পুরো কার্ড এক পাতায় (ভেতর দিয়ে কাটা নয়)
    const keeps = [...root.querySelectorAll("[data-keep]")].map((el) => { const r = el.getBoundingClientRect(); return [Math.round((r.top - top0) * SC), Math.round((r.bottom - top0) * SC)]; });
    for (let k = cuts.length - 1; k >= 0; k--) if (keeps.some(([a, b]) => cuts[k] > a + 2 && cuts[k] < b - 2)) cuts.splice(k, 1);
    // data-break: এখান থেকে নতুন পাতা
    const breaks = [...root.querySelectorAll("[data-break]")].map((el) => Math.round((el.getBoundingClientRect().top - top0) * SC) - 8 * SC);
    const bg = root.dataset.bg || "#ffffff";
    const canvas = await html2canvas(root, { scale: SC, backgroundColor: bg, useCORS: true });
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
    const imgH = (canvas.height * pw) / canvas.width;
    // লম্বা হলে কয়েক পাতায় ভাগ; পরের পাতাগুলোয় ওপরে একটু ফাঁকা
    const pageCanvasH = Math.floor((canvas.width * ph) / pw), PAD = 48;
    for (let y = 0, page = 0; y < canvas.height - 2; page++) {
      const room = pageCanvasH - (page ? PAD : 0);
      let end = Math.min(canvas.height, y + room);
      const fb = breaks.find((v) => v > y + 40 && v < end);
      if (fb) end = fb;
      else if (end < canvas.height) { const c = cuts.filter((v) => v > y + room * 0.5 && v <= end).pop(); if (c) end = c; }
      const part = document.createElement("canvas");
      part.width = canvas.width; part.height = end - y + (page ? PAD : 0);
      const g = part.getContext("2d");
      g.fillStyle = bg; g.fillRect(0, 0, part.width, part.height);
      g.drawImage(canvas, 0, y, canvas.width, end - y, 0, page ? PAD : 0, canvas.width, end - y);
      if (page) pdf.addPage();
      if (bg !== "#ffffff" && bg !== "#fff") { const h = bg.replace("#", ""); pdf.setFillColor(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)); pdf.rect(0, 0, pw, ph, "F"); }
      pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pw, (part.height * pw) / canvas.width);
      y = end;
    }
    void imgH;
    pdf.save(fname);
  } finally {
    box.remove();
  }
}
