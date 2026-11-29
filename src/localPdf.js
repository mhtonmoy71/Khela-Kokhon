// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: ম্যাচ শেষে স্কোরকার্ডের PDF
//  বাংলা যুক্তাক্ষর ঠিক রাখতে স্কোরকার্ড আগে ব্রাউজারে আঁকা (HTML), তারপর ছবি করে A4 পাতায় (html2canvas + jsPDF)।
//  শুধু PDF চাইলে এই ফাইল আর লাইব্রেরি দুটো নামে, অন্যদের অ্যাপ ভারী হয় না।
// ═══════════════════════════════════════════════════════════════
import { resultText, bnNum, W_BN } from "./cricket.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function outTxt(o, nm, bn) {
  if (!o) return bn ? "অপরাজিত" : "not out";
  const f = o.f ? nm(o.f) : "", b = o.bowl ? nm(o.bowl) : "";
  if (!bn) return o.k === "bowled" ? `b ${b}` : o.k === "caught" ? `c ${f} b ${b}` : o.k === "lbw" ? `lbw b ${b}` : o.k === "stumped" ? `st ${f} b ${b}` : o.k === "runout" ? `run out${f ? ` (${f})` : ""}` : o.k;
  return o.k === "bowled" ? `বো ${b}` : o.k === "caught" ? (o.f === o.bowl ? `কট অ্যান্ড বো ${b}` : `ক ${f} বো ${b}`) : o.k === "lbw" ? `এলবিডব্লিউ বো ${b}`
    : o.k === "stumped" ? `স্টা ${f} বো ${b}` : o.k === "runout" ? `রান আউট${f ? ` (${f})` : ""}` : W_BN[o.k] || o.k;
}

function html(m, st, names, lang) {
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
          <tr><th style="${th};text-align:left">${bn ? "ব্যাটার" : "Batter"}</th><th style="${th}">R</th><th style="${th}">B</th><th style="${th}">4</th><th style="${th}">6</th><th style="${th}">SR</th></tr>
          ${bat}
          <tr><td style="${tdl}">${bn ? "অতিরিক্ত" : "Extras"} <span style="color:#5f726b;font-size:11.5px">(wd ${N(ex.wd)}, nb ${N(ex.nb)}, b ${N(ex.b)}, lb ${N(ex.lb)}${ex.pen ? `, p ${N(ex.pen)}` : ""})</span></td><td style="${td}"><b>${N(inn.extrasTotal)}</b></td><td colspan="4" style="${td}"></td></tr>
          <tr><td style="${tdl}"><b>${bn ? "মোট" : "Total"}</b></td><td style="${td}" colspan="5"><b>${N(inn.runs)}/${N(inn.wkts)}</b> (${N(inn.oversTxt)} ${bn ? "ওভার" : "ov"}, ${bn ? "রান রেট" : "RR"} ${N(inn.rr.toFixed(2))})</td></tr>
        </table>
        ${fow ? `<div style="padding:8px 12px;font-size:12px;color:#334">${bn ? "উইকেট পতন" : "Fall of wickets"}: ${fow}</div>` : ""}
        <table style="width:100%;border-collapse:collapse;margin-top:4px">
          <tr><th style="${th};text-align:left">${bn ? "বোলার" : "Bowler"}</th><th style="${th}">O</th><th style="${th}">M</th><th style="${th}">R</th><th style="${th}">W</th><th style="${th}">${bn ? "ডট" : "Dot"}</th><th style="${th}">Econ</th></tr>
          ${bowl}
        </table>
      </div>`;
  }).join("");
  const date = new Date(m.scheduled_at || m.created_at).toLocaleDateString(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "long", year: "numeric" });
  const toss = m.toss?.won ? (bn ? `টস: ${side(m.toss.won)}, ${m.toss.chose === "bat" ? "ব্যাটিং" : "বোলিং"} নিয়েছে` : `Toss: ${side(m.toss.won)}, chose to ${m.toss.chose}`) : "";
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
      ${inns}
      <div style="margin-top:16px;font-size:11px;color:#8a9a94;text-align:center">${bn ? "খেলা কখন? অ্যাপে বল-বাই-বল স্কোর করা" : "Scored ball by ball on Khela Kokhon"} · khelakokhon.com/local/m/${esc(m.id)}</div>
    </div>`;
}

export async function downloadScorecard(m, st, names, lang = "bn") {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
  box.innerHTML = html(m, st, names, lang);
  document.body.appendChild(box);
  try {
    await document.fonts?.ready;
    const canvas = await html2canvas(box.firstElementChild, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
    const imgH = (canvas.height * pw) / canvas.width;
    // লম্বা হলে কয়েক পাতায় ভাগ
    const pageCanvasH = Math.floor((canvas.width * ph) / pw);
    for (let y = 0, page = 0; y < canvas.height; y += pageCanvasH, page++) {
      const part = document.createElement("canvas");
      part.width = canvas.width; part.height = Math.min(pageCanvasH, canvas.height - y);
      part.getContext("2d").drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
      if (page) pdf.addPage();
      pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pw, (part.height * pw) / canvas.width);
    }
    void imgH;
    const fname = `${(m.a?.name || "A")}-vs-${(m.b?.name || "B")}-scorecard.pdf`.replace(/[\\/:*?"<>|\s]+/g, "-");
    pdf.save(fname);
  } finally {
    box.remove();
  }
}
