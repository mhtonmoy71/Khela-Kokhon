// ═══════════════════════════════════════════════════════════════
//  টুর্নামেন্টের সেরা একাদশ আর টুর্নামেন্টসেরা: পরিসংখ্যান থেকে নিজে থেকেই বাছাই, সাথে শেয়ারের কার্ড
//  নিয়ম: ১ উইকেটকিপার, ৪ ব্যাটার, ২ অলরাউন্ডার, ৪ বোলার; বোলিং বিকল্প অন্তত ৫ জন
// ═══════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { rankings } from "./cricket.js";
import { CARD_FONT, clockLogo } from "./App.jsx";
import { useL, Pic, lgo, useImgs } from "./Local.jsx";
import { shareImage } from "./localCard.js";

// ব্যাটিং আর বোলিংয়ের পয়েন্ট (ম্যাচপ্রতি নয়, পুরো টুর্নামেন্টের)
const batPts = (x) => x.r + x.f4 + x.f6 * 2 + x.f50 * 10 + x.f100 * 25 + (x.b >= 20 && x.sr ? (x.sr - 110) * 0.25 : 0);
const bowlPts = (x) => x.w * 22 + x.md * 8 + x.dots * 0.8 + x.w3 * 8 + x.w5 * 20 + (x.legal >= 18 && x.econ != null ? (7.5 - x.econ) * 6 : 0);
const fieldPts = (x) => (x.ct + x.st) * 8 + x.ro * 6;

// প্রত্যেক খেলোয়াড়ের মোট পয়েন্ট আর ভূমিকা (নিলামের ক্রমেও কাজে লাগে)
export function playerScores(items) {
  const R = rankings(items);
  const all = [...R.players.values()].filter((x) => x.matches > 0 || x.inns > 0 || x.legal > 0);
  for (const x of all) {
    x.bp = Math.max(0, batPts(x)); x.wp = Math.max(0, bowlPts(x)); x.fp = fieldPts(x);
    x.tot = x.bp + x.wp + x.fp + x.potm * 15;
    x.keep = x.ctwk + x.st;
    x.role = x.keep > 0 && x.wkm > 0 && x.wp < 20 ? "wk" : x.bp >= 40 && x.wp >= 40 && x.legal >= 12 ? "ar" : x.wp > x.bp ? "bowl" : "bat";
  }
  return all;
}

export function bestXI(items) {
  const all = playerScores(items);
  if (all.length < 11) return null;
  const pick = new Set(), xi = [];
  const take = (x, role) => { pick.add(x.id); xi.push({ ...x, slot: role }); };
  const best = (f, sort) => all.filter((x) => !pick.has(x.id) && f(x)).sort(sort);
  // কিপার: কিপিং আর ব্যাটিং মিলিয়ে
  const wk = best((x) => x.wkm > 0, (a, b) => b.bp + b.keep * 10 - (a.bp + a.keep * 10))[0];
  if (wk) take(wk, "wk");
  // অলরাউন্ডার দুজন: দুই দিকেই অবদান (ছোটটা বেশি হলে আগে)
  best((x) => x.legal >= 12 && x.inns > 0, (a, b) => Math.min(b.bp, b.wp) * 2 + b.tot * 0.3 - (Math.min(a.bp, a.wp) * 2 + a.tot * 0.3)).filter((x) => Math.min(x.bp, x.wp) >= 25).slice(0, 2).forEach((x) => take(x, "ar"));
  // বোলার চারজন
  best((x) => x.legal > 0, (a, b) => b.wp + b.fp * 0.3 - (a.wp + a.fp * 0.3)).slice(0, 4).forEach((x) => take(x, "bowl"));
  // ব্যাটার: বাকি জায়গা (মোট ১১)
  best((x) => x.inns > 0, (a, b) => b.bp + b.fp * 0.3 - (a.bp + a.fp * 0.3)).slice(0, 11 - xi.length).forEach((x) => take(x, "bat"));
  // এখনও কম হলে সামগ্রিক পয়েন্টে
  best(() => true, (a, b) => b.tot - a.tot).slice(0, 11 - xi.length).forEach((x) => take(x, x.wp > x.bp ? "bowl" : "bat"));
  // বোলিং বিকল্প অন্তত ৫
  const bowlers = () => xi.filter((x) => x.legal > 0 && (x.slot === "bowl" || x.slot === "ar" || x.wp >= 20)).length;
  while (bowlers() < 5) {
    const add = best((x) => x.legal > 0, (a, b) => b.wp - a.wp)[0];
    const drop = xi.filter((x) => x.slot === "bat" && !(x.wp >= 20)).sort((a, b) => a.bp - b.bp)[0];
    if (!add || !drop) break;
    xi.splice(xi.indexOf(drop), 1); pick.delete(drop.id); take(add, "bowl");
  }
  // ক্রম: ব্যাটার (রানে) → কিপার → অলরাউন্ডার → বোলার (উইকেটে)
  const order = { bat: 0, wk: 1, ar: 2, bowl: 3 };
  xi.sort((a, b) => order[a.slot] - order[b.slot] || (a.slot === "bowl" ? b.wp - a.wp : b.bp - a.bp));
  // অধিনায়ক: একাদশে সবচেয়ে বেশি পয়েন্ট
  const cap = [...xi].sort((a, b) => b.tot - a.tot)[0]?.id;
  // টুর্নামেন্টসেরা: সবার মধ্যে সর্বোচ্চ পয়েন্ট
  const pot = [...all].sort((a, b) => b.tot - a.tot)[0];
  const runner = [...all].sort((a, b) => b.tot - a.tot).slice(1, 3);
  return { xi, cap, pot, runner, ov: (l) => `${Math.floor(l / 6)}${l % 6 ? "." + (l % 6) : ""}` };
}

const line = (x, L, N, ov) => {
  const bat = x.inns > 0 && (x.r > 0 || x.slot !== "bowl") ? L(`${N(x.r)} রান`, `${x.r} runs`) + (x.sr != null && x.b >= 10 ? L(` · স্ট্রা. রে. ${N(Math.round(x.sr))}`, ` · SR ${Math.round(x.sr)}`) : "") : null;
  const bowl = x.legal > 0 && (x.w > 0 || x.slot === "bowl" || x.slot === "ar") ? L(`${N(x.w)} উইকেট`, `${x.w} wkts`) + (x.econ != null && x.legal >= 12 ? L(` · ইকো. ${N(x.econ.toFixed(1))}`, ` · econ ${x.econ.toFixed(1)}`) : "") : null;
  const keep = x.slot === "wk" && x.keep ? L(`${N(x.keep)} ডিসমিসাল`, `${x.keep} dismissals`) : null;
  void ov;
  return (x.slot === "bowl" ? [bowl, bat] : [bat, bowl]).concat(keep).filter(Boolean).slice(0, 2).join(" · ");
};

// ── শেয়ারের কার্ড (১০৮০×১৯২০) ──
async function makeXICard({ tour, X, nm, photo, bn }) {
  try { await Promise.all([document.fonts.load(`700 60px ${CARD_FONT}`, "খেলা০১২৩"), document.fonts.load(`500 40px ${CARD_FONT}`, "খেলা০১২৩")]); } catch { /* ছাড়া */ }
  const L = (b, e) => (bn ? b : e);
  const N = (n) => (bn ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]) : String(n));
  const W = 1080, H = 1920;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#0a3d2f"); g.addColorStop(0.55, "#064e3b"); g.addColorStop(1, "#04170f");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W / 2, 0, 0, W / 2, 0, W); glow.addColorStop(0, "rgba(245,183,51,.25)"); glow.addColorStop(1, "rgba(245,183,51,0)");
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  clockLogo(x, 104, 120, 40);
  x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#fff"; x.font = `700 44px ${CARD_FONT}`; x.fillText("খেলা কখন", 158, 123);
  x.fillStyle = "#f59e0b"; x.fillText("?", 162 + x.measureText("খেলা কখন").width, 123);
  x.textAlign = "center";
  const fit = (t, mw, s, w = 700) => { do { x.font = `${w} ${s}px ${CARD_FONT}`; s -= 2; } while (x.measureText(t).width > mw && s > 18); };
  x.fillStyle = "#fcd34d"; fit(L("টুর্নামেন্টের সেরা একাদশ", "TEAM OF THE TOURNAMENT"), W - 160, 64); x.fillText(L("টুর্নামেন্টের সেরা একাদশ", "TEAM OF THE TOURNAMENT"), W / 2, 240);
  x.fillStyle = "rgba(255,255,255,.75)"; fit(tour, W - 200, 38, 500); x.fillText(tour, W / 2, 305);
  const imgs = await Promise.all(X.xi.map((p) => new Promise((ok) => { const s = photo(p.id); if (!s) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s; })));
  const top = 370, rowH = 106;
  X.xi.forEach((p, i) => {
    const y = top + i * rowH;
    x.fillStyle = i % 2 ? "rgba(255,255,255,.04)" : "rgba(255,255,255,.08)";
    x.beginPath(); if (x.roundRect) x.roundRect(70, y, W - 140, rowH - 12, 24); else x.rect(70, y, W - 140, rowH - 12); x.fill();
    const cy = y + (rowH - 12) / 2, R = 36;
    x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,.5)"; x.font = `700 34px ${CARD_FONT}`; x.fillText(N(i + 1), 115, cy);
    x.save(); x.beginPath(); x.arc(195, cy, R, 0, Math.PI * 2); x.clip();
    if (imgs[i]) { const m = Math.min(imgs[i].width, imgs[i].height); x.drawImage(imgs[i], (imgs[i].width - m) / 2, (imgs[i].height - m) / 2, m, m, 195 - R, cy - R, R * 2, R * 2); }
    else { x.fillStyle = "#2f4f7f"; x.fillRect(195 - R, cy - R, R * 2, R * 2); x.fillStyle = "#fff"; x.font = `700 36px ${CARD_FONT}`; x.fillText(nm(p.id).slice(0, 1), 195, cy + 2); }
    x.restore();
    x.textAlign = "left"; x.fillStyle = "#fff";
    const name = nm(p.id) + (p.id === X.cap ? L(" (অধি.)", " (c)") : "") + (p.slot === "wk" ? L(" (উই.)", " (wk)") : "");
    fit(name, 420, 40); x.fillText(name, 255, cy - 18);
    x.fillStyle = "rgba(255,255,255,.6)"; fit(p.team?.name || "", 420, 26, 500); x.fillText(p.team?.name || "", 255, cy + 22);
    x.textAlign = "right"; x.fillStyle = "#a7f3d0"; fit(line(p, L, N), 330, 30, 600); x.fillText(line(p, L, N), W - 100, cy);
  });
  // টুর্নামেন্টসেরা
  const py = top + 11 * rowH + 30;
  x.fillStyle = "rgba(245,183,51,.16)"; x.beginPath(); if (x.roundRect) x.roundRect(70, py, W - 140, 200, 30); else x.rect(70, py, W - 140, 200); x.fill();
  x.strokeStyle = "#f5b733"; x.lineWidth = 3; x.stroke();
  x.textAlign = "center"; x.fillStyle = "#fcd34d"; x.font = `700 32px ${CARD_FONT}`; x.fillText(L("টুর্নামেন্টসেরা", "PLAYER OF THE TOURNAMENT"), W / 2, py + 50);
  x.fillStyle = "#fff"; fit(nm(X.pot.id), W - 200, 60); x.fillText(nm(X.pot.id), W / 2, py + 112);
  x.fillStyle = "rgba(255,255,255,.75)"; const pl = [line({ ...X.pot, slot: X.pot.wp > X.pot.bp ? "bowl" : "bat" }, L, N), X.pot.potm ? L(`${N(X.pot.potm)} বার ম্যাচসেরা`, `${X.pot.potm}× POTM`) : null].filter(Boolean).join(" · ");
  fit(pl, W - 200, 30, 500); x.fillText(pl, W / 2, py + 165);
  x.fillStyle = "rgba(255,255,255,.7)"; x.font = `600 28px ${CARD_FONT}`; x.fillText(L("পরিসংখ্যান থেকে নিজে থেকে বাছাই · khelakokhon.com", "Picked from stats · khelakokhon.com"), W / 2, H - 70);
  return c;
}

const SLOT = { bat: ["ব্যাটার", "Batter"], wk: ["উইকেটকিপার", "Keeper"], ar: ["অলরাউন্ডার", "All-rounder"], bowl: ["বোলার", "Bowler"] };

export function TourBestXI({ items, names, tour, toast }) {
  const { L, N, lang } = useL();
  const done = useMemo(() => (items || []).filter(({ m }) => m.status === "done"), [items]);
  const X = useMemo(() => { try { return done.length >= 2 ? bestXI(done) : null; } catch { return null; } }, [done]);
  const photo = useImgs("player", X ? [...X.xi.map((p) => p.id), X.pot.id] : []);
  const [busy, setBusy] = useState(false);
  if (!X) return null;
  const nm = (id) => names[id] || "…";
  const share = async () => {
    setBusy(true);
    try {
      const c = await makeXICard({ tour, X, nm, photo, bn: lang === "bn" });
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
      await shareImage(blob, "best-xi.png", L(`${tour}: টুর্নামেন্টের সেরা একাদশ`, `${tour}: team of the tournament`), toast, lang === "bn");
    } finally { setBusy(false); }
  };
  return (
    <>
      <h2 className="lc-ts-h">{L("টুর্নামেন্টসেরা", "Player of the tournament")}</h2>
      <button className="card xi-pot" onClick={() => lgo(`/local/p/${X.pot.id}`)}>
        <Pic kind="player" id={X.pot.id} name={nm(X.pot.id)} size={72} />
        <span className="xi-pot-t">
          <small>{L("এখন পর্যন্ত এগিয়ে", "Leading so far")}</small>
          <b>{nm(X.pot.id)}</b>
          <em>{[X.pot.team?.name, line({ ...X.pot, slot: X.pot.wp > X.pot.bp ? "bowl" : "bat" }, L, N), X.pot.potm ? L(`${N(X.pot.potm)} বার ম্যাচসেরা`, `${X.pot.potm}× POTM`) : null].filter(Boolean).join(" · ")}</em>
        </span>
        <i className="xi-pts">{N(Math.round(X.pot.tot))}<small>{L("পয়েন্ট", "pts")}</small></i>
      </button>
      {X.runner.length > 0 && <p className="muted lc-note xi-run">{L("পেছনে: ", "Next: ")}{X.runner.map((r) => `${nm(r.id)} (${N(Math.round(r.tot))})`).join(", ")}</p>}
      <h2 className="lc-ts-h xi-h">{L("টুর্নামেন্টের সেরা একাদশ", "Team of the tournament")}<button className="btn sm" disabled={busy} onClick={share}>{busy ? L("তৈরি হচ্ছে…", "Creating…") : L("কার্ড শেয়ার", "Share card")}</button></h2>
      <div className="card xi">
        {X.xi.map((p, i) => (
          <button key={p.id} className="xi-r" onClick={() => lgo(`/local/p/${p.id}`)}>
            <span className="xi-n">{N(i + 1)}</span>
            <Pic kind="player" id={p.id} name={nm(p.id)} size={38} />
            <span className="xi-who"><b>{nm(p.id)}{p.id === X.cap && <em className="xi-c">{L("অধি.", "C")}</em>}</b><small>{[L(...SLOT[p.slot]), p.team?.name].filter(Boolean).join(" · ")}</small></span>
            <span className="xi-st">{line(p, L, N)}</span>
          </button>
        ))}
      </div>
      <p className="muted lc-note">{L("রান, উইকেট, স্ট্রাইক রেট, ইকোনমি, ক্যাচ আর ম্যাচসেরা মিলিয়ে নিজে থেকে বাছাই। একাদশে ১ কিপার, ৪ ব্যাটার, ২ অলরাউন্ডার, ৪ বোলার।", "Auto-picked from runs, wickets, strike rate, economy, catches and POTM awards: 1 keeper, 4 batters, 2 all-rounders, 4 bowlers.")}</p>
    </>
  );
}
