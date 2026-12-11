// ═══════════════════════════════════════════════════════════════
//  টুর্নামেন্টের পুরো সূচির ছবি (PNG): তারিখ ধরে ম্যাচ, দলের লোগো, পর্ব, শেষ হওয়া ম্যাচের ফল
//  বাংলা যুক্তাক্ষর ঠিক রাখতে আগে HTML-এ আঁকা, তারপর html2canvas দিয়ে ছবি
//  শুধু ছবি চাইলে এই ফাইল আর লাইব্রেরি নামে
// ═══════════════════════════════════════════════════════════════
import { sb } from "./App.jsx";
import { bnNum, stageName, resultText, clockText } from "./cricket.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const TZ = { timeZone: "Asia/Dhaka" };
const dayKey = (iso) => new Date(Date.parse(iso) + 6 * 3600e3).toISOString().slice(0, 10);

function logo(id, name, logos, size) {
  const u = logos[id];
  const ch = esc((name || "?").trim().charAt(0).toUpperCase());
  return u
    ? `<div style="width:${size}px;height:${size}px;border-radius:12px;overflow:hidden;flex:none;background:#fff;border:2px solid rgba(255,255,255,.15)"><img src="${esc(u)}" style="width:100%;height:100%;object-fit:cover" crossorigin="anonymous"/></div>`
    : `<div style="width:${size}px;height:${size}px;border-radius:12px;flex:none;text-align:center;line-height:${size}px;background:linear-gradient(135deg,#0b8f5e,#056847);color:#fff;font-weight:800;font-size:${Math.round(size * 0.46)}px;font-family:Inter,system-ui,sans-serif">${ch}</div>`;
}

function html(t, ms, logos, lang, fmtLine) {
  const bn = lang === "bn", L = (a, b) => (bn ? a : b), N = (n) => bnNum(n, lang);
  const loc = bn ? "bn-BD" : "en-GB";
  // তারিখ ধরে ভাগ (তারিখ না থাকলে শেষে)
  const groups = new Map();
  for (const m of ms) { const k = m.scheduled_at ? dayKey(m.scheduled_at) : "~"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
  const keys = [...groups.keys()].sort();
  let no = 0;
  const big = ms.length > 24;
  const lg = big ? 34 : 40, fs = big ? 20 : 22;
  const blocks = keys.map((k) => {
    const list = groups.get(k);
    const head = k === "~" ? L("তারিখ ঠিক হয়নি", "Date to be fixed")
      : new Date(k + "T06:00:00Z").toLocaleDateString(loc, { ...TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const rows = list.map((m) => {
      no++;
      const time = m.scheduled_at ? clockText(m.scheduled_at, lang) : "";
      const s = m.summary || {};
      const done = m.status === "done" && s.res;
      const res = done ? resultText(s.res, (x) => (x === "a" ? m.a?.name : m.b?.name) || "", lang) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Abandoned") : m.status === "live" ? L("লাইভ চলছে", "Live now") : "";
      const sc = (x) => (s[x] && done ? `<div style="font-weight:800;color:#0b8f5e;font-size:18px;margin-top:2px">${s[x].t ? N(s[x].t) : `${N(s[x].r)}/${N(s[x].w)}`}</div>` : "");
      const fin = /final/i.test(m.stage || "") && !/semi|quarter/i.test(m.stage || "");
      const stg = m.stage ? `<span style="display:inline-block;padding:4px 12px;border-radius:99px;background:${fin ? "#f5b301" : "#e7f3ee"};color:${fin ? "#3d2a00" : "#056847"};font-size:15px;font-weight:700;white-space:nowrap">${esc(stageName(m.stage, lang))}</span>` : "";
      const nm = (x) => `<div style="font-weight:700;font-size:${fs}px;color:#0f2d23;white-space:nowrap;line-height:1.2">${esc(x || "—")}</div>`;
      return `<div style="border-top:1px solid #e8eeec;padding:16px 24px">
        <div style="display:flex;align-items:center">
          <div style="width:${big ? 130 : 150}px;flex:none"><div style="font-weight:800;font-size:${fs - 2}px;color:#0f2d23;white-space:nowrap">${esc(time) || "—"}</div><div style="color:#93a39d;font-weight:700;font-size:14px;margin-top:2px">${L(`ম্যাচ ${N(no)}`, `Match ${no}`)}</div></div>
          <div style="flex:1;min-width:0;display:flex;align-items:center">
            <div style="flex:1;min-width:0;display:flex;align-items:center;justify-content:flex-end"><div style="text-align:right;margin-right:12px;min-width:0">${nm(m.a?.name)}${sc("a")}</div>${logo(m.team_a, m.a?.name, logos, lg)}</div>
            <div style="flex:none;width:58px;text-align:center;font-weight:800;color:#93a39d;font-size:15px">${L("বনাম", "vs")}</div>
            <div style="flex:1;min-width:0;display:flex;align-items:center">${logo(m.team_b, m.b?.name, logos, lg)}<div style="margin-left:12px;min-width:0">${nm(m.b?.name)}${sc("b")}</div></div>
          </div>
          <div style="width:${big ? 150 : 170}px;flex:none;text-align:right">${stg}</div>
        </div>
        ${res ? `<div style="margin:8px ${big ? 150 : 170}px 0 ${big ? 130 : 150}px;text-align:center;font-size:15px;color:#056847;font-weight:700">${esc(res)}</div>` : ""}
      </div>`;
    }).join("");
    return `<div style="margin-top:22px;background:#fff;border-radius:22px">
      <div style="padding:14px 24px;background:#dff0e8;border-radius:22px 22px 0 0;font-weight:800;font-size:20px;color:#056847">${esc(head)}</div>${rows}</div>`;
  }).join("");
  const sub = [t.season ? L(`মৌসুম ${bnNum(t.season, lang)}`, `Season ${t.season}`) : null, t.place].filter(Boolean).map(esc).join(" · ");
  return `<div style="width:1080px;padding:0 0 40px;background:#eef4f1;font-family:'Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif;color:#0f2d23">
    <div style="position:relative;padding:56px 56px 48px;background:linear-gradient(135deg,#043d2c 0%,#066c49 55%,#0b8f5e 100%);color:#fff;overflow:hidden">
      <div style="position:absolute;right:-120px;top:-120px;width:420px;height:420px;border-radius:50%;border:60px solid rgba(255,255,255,.06)"></div>
      <div style="position:absolute;right:120px;bottom:-160px;width:300px;height:300px;border-radius:50%;background:rgba(245,179,1,.12)"></div>
      <div style="display:flex;align-items:center;gap:26px;position:relative">
        ${logos.__tour ? `<div style="width:120px;height:120px;border-radius:28px;overflow:hidden;flex:none;background:#fff"><img src="${esc(logos.__tour)}" style="width:100%;height:100%;object-fit:cover"/></div>` : ""}
        <div style="min-width:0">
          <div style="font-size:22px;font-weight:700;letter-spacing:.06em;color:#f5b301">${L("পূর্ণ সূচি", "FULL SCHEDULE")}</div>
          <div style="font-size:${t.name.length > 28 ? 50 : 62}px;font-weight:800;line-height:1.15;margin-top:6px">${esc(t.name)}</div>
          ${sub ? `<div style="font-size:24px;margin-top:8px;opacity:.85">${sub}</div>` : ""}
        </div>
      </div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:28px;position:relative">
        <span style="padding:8px 18px;border-radius:99px;background:rgba(255,255,255,.14);font-size:19px;font-weight:700">${L(`${N(ms.length)}টি ম্যাচ`, `${ms.length} matches`)}</span>
        ${fmtLine ? `<span style="padding:8px 18px;border-radius:99px;background:rgba(255,255,255,.14);font-size:19px;font-weight:700">${esc(fmtLine)}</span>` : ""}
        ${keys.filter((k) => k !== "~").length ? `<span style="padding:8px 18px;border-radius:99px;background:rgba(255,255,255,.14);font-size:19px;font-weight:700">${esc(new Date(keys[0] + "T06:00:00Z").toLocaleDateString(loc, { ...TZ, day: "numeric", month: "short" }))} – ${esc(new Date(keys.filter((k) => k !== "~").pop() + "T06:00:00Z").toLocaleDateString(loc, { ...TZ, day: "numeric", month: "short" }))}</span>` : ""}
      </div>
    </div>
    <div style="padding:6px 40px 0">${blocks || `<div style="padding:60px;text-align:center;font-size:24px;color:#5f726b">${L("এখনো কোনো ম্যাচ নেই", "No matches yet")}</div>`}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;padding:30px 56px 0;font-size:20px;color:#5f726b">
      <span>${L("লাইভ স্কোর আর আপডেট", "Live scores & updates")}: <b style="color:#056847">khelakokhon.com/local/t/${esc(t.code || t.id)}</b></span>
      <b style="color:#0f2d23;font-size:24px">${L("খেলা কখন?", "Khela Kokhon?")}</b>
    </div>
  </div>`;
}

export async function downloadSchedule(t, ms, lang = "bn", fmtLine = "") {
  const ids = [...new Set(ms.flatMap((m) => [m.team_a, m.team_b]).filter(Boolean))];
  const logos = {};
  try {
    const [{ data: tl }, { data: tr }] = await Promise.all([
      ids.length ? sb.from("lc_teams").select("id,logo").in("id", ids) : Promise.resolve({ data: [] }),
      sb.from("lc_tournaments").select("id,logo").eq("id", t.id),
    ]);
    for (const x of tl || []) if (x.logo) logos[x.id] = x.logo;
    if (tr?.[0]?.logo) logos.__tour = tr[0].logo;
  } catch { /* লোগো ছাড়াই */ }
  const { default: html2canvas } = await import("html2canvas");
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
  box.innerHTML = html(t, ms, logos, lang, fmtLine);
  document.body.appendChild(box);
  try {
    await document.fonts?.ready;
    await Promise.all([...box.querySelectorAll("img")].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
    const canvas = await html2canvas(box.firstElementChild, { scale: 1, backgroundColor: "#eef4f1", useCORS: true });
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    const fname = `${t.name}-schedule.png`.replace(/[\\/:*?"<>|\s]+/g, "-");
    const file = new File([blob], fname, { type: "image/png" });
    // ফোনে সরাসরি শেয়ার/সেভ, না হলে ডাউনলোড
    if (navigator.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: t.name }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } finally {
    box.remove();
  }
}
