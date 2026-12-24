// ═══════════════════════════════════════════════════════════════
//  ম্যাচ শেষের হাইলাইট কার্ড: ফেসবুক/ইনস্টাগ্রাম স্টোরির মাপে (১০৮০×১৯২০) কয়েকটা ছবি
//  ১) ফল  ২) সেরা ব্যাটার  ৩) সেরা বোলার  ৪) ম্যাচসেরা  ৫) সবচেয়ে বড় জুটি
//  ব্রাউজারেই আঁকা, তাই বাংলা যুক্তাক্ষর ঠিক থাকে
// ═══════════════════════════════════════════════════════════════
import { CARD_FONT, clockLogo } from "./App.jsx";
import { resultText, bnNum } from "./cricket.js";

const W = 1080, H = 1920;
const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const fit = (x, t, maxW, size, weight = 700) => { let s = size; do { x.font = `${weight} ${s}px ${CARD_FONT}`; s -= 2; } while (x.measureText(t).width > maxW && s > 18); };
const rr = (x, a, b, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(a, b, w, h, r); else x.rect(a, b, w, h); };

function base(x, accent, label, bn) {
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0a3d2f"); g.addColorStop(0.55, "#064e3b"); g.addColorStop(1, "#04170f");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W * 0.85, 120, 0, W * 0.85, 120, W);
  glow.addColorStop(0, accent + "55"); glow.addColorStop(1, accent + "00");
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  x.strokeStyle = "rgba(255,255,255,0.05)"; x.lineWidth = 3;
  for (const r of [300, 480]) { x.beginPath(); x.arc(W / 2, 760, r, 0, Math.PI * 2); x.stroke(); }
  clockLogo(x, 104, 130, 42);
  x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#fff"; x.font = `700 46px ${CARD_FONT}`;
  x.fillText("খেলা কখন", 160, 133); const bw = x.measureText("খেলা কখন").width;
  x.fillStyle = "#f59e0b"; x.fillText("?", 164 + bw, 133);
  // ওপরের লেবেল
  x.font = `700 34px ${CARD_FONT}`; const lw = x.measureText(label).width + 56;
  x.fillStyle = accent; rr(x, W - 80 - lw, 104, lw, 60, 30); x.fill();
  x.fillStyle = "#06201a"; x.textAlign = "center"; x.fillText(label, W - 80 - lw / 2, 135);
  x.textAlign = "center";
  void bn;
}
function foot(x, m, bn) {
  const t = [m.tour?.name, m.venue].filter(Boolean).join(" · ") || (bn ? "লোকাল ক্রিকেট" : "Local cricket");
  x.fillStyle = "rgba(255,255,255,0.6)"; fit(x, t, W - 160, 32, 500); x.textAlign = "center"; x.fillText(t, W / 2, H - 170);
  x.fillStyle = "rgba(255,255,255,0.85)"; x.font = `600 30px ${CARD_FONT}`;
  x.fillText(bn ? "বল-বাই-বল স্কোরকার্ড: khelakokhon.com" : "Full scorecard: khelakokhon.com", W / 2, H - 110);
}
async function face(x, cx, cy, R, photo, name, ring = ["#fcd34d", "#c27803"]) {
  const img = await loadImg(photo);
  const g = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R); g.addColorStop(0, ring[0]); g.addColorStop(1, ring[1]);
  x.beginPath(); x.arc(cx, cy, R + 12, 0, Math.PI * 2); x.fillStyle = g; x.fill();
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.clip();
  if (img) { const m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, cx - R, cy - R, R * 2, R * 2); }
  else { const pg = x.createLinearGradient(0, cy - R, 0, cy + R); pg.addColorStop(0, "#3c5a99"); pg.addColorStop(1, "#23365f"); x.fillStyle = pg; x.fillRect(cx - R, cy - R, R * 2, R * 2);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.font = `700 ${R}px ${CARD_FONT}`; x.fillText((name || "?").trim().slice(0, 1), cx, cy + R * 0.08); }
  x.restore();
}
const canvas = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return [c, c.getContext("2d")]; };

// d = { m, st, nm, photo(id), logo(id), potm, bn }
export async function makeHighlights(d) {
  const { m, st, nm, bn } = d;
  const lang = bn ? "bn" : "en";
  const N = (n) => bnNum(n, lang);
  const L = (b, e) => (bn ? b : e);
  try { await Promise.all([document.fonts.load(`700 60px ${CARD_FONT}`, "খেলা০১২৩"), document.fonts.load(`500 40px ${CARD_FONT}`, "খেলা০১২৩")]); } catch { /* ছাড়া */ }
  const team = (s) => (s === "a" ? m.a : m.b);
  const inns = st.inns.filter((x) => st.test || x.i <= 2);
  const out = [];

  // ── ১) ফল ──
  {
    const [c, x] = canvas();
    base(x, "#f5b733", L("ফল", "RESULT"), bn);
    let y = 420;
    for (const s of ["a", "b"]) {
      const my = inns.filter((n) => n.bat === s);
      const won = st.result?.winner === s;
      const t = team(s);
      x.fillStyle = won ? "rgba(245,183,51,0.16)" : "rgba(255,255,255,0.07)"; rr(x, 80, y, W - 160, 300, 36); x.fill();
      if (won) { x.strokeStyle = "#f5b733"; x.lineWidth = 4; rr(x, 80, y, W - 160, 300, 36); x.stroke(); }
      const logo = await loadImg(d.logo?.(t?.id));
      if (logo) { x.save(); rr(x, 130, y + 90, 120, 120, 28); x.clip(); x.drawImage(logo, 130, y + 90, 120, 120); x.restore(); }
      else { x.fillStyle = won ? "#f5b733" : "rgba(255,255,255,0.18)"; rr(x, 130, y + 90, 120, 120, 28); x.fill(); x.fillStyle = won ? "#06201a" : "#fff"; x.font = `700 60px ${CARD_FONT}`; x.textAlign = "center"; x.fillText((t?.name || "?").slice(0, 1), 190, y + 152); }
      x.textAlign = "left"; x.fillStyle = "#fff"; fit(x, t?.name || "", 470, 50, 700); x.fillText(t?.name || "", 280, y + 115);
      x.fillStyle = "rgba(255,255,255,0.65)"; x.font = `500 32px ${CARD_FONT}`;
      x.fillText(my.map((n) => L(`${N(n.oversTxt)} ওভার`, `${n.oversTxt} ov`)).join(" & "), 280, y + 180);
      x.textAlign = "right"; x.fillStyle = won ? "#fcd34d" : "#fff"; x.font = `800 104px ${CARD_FONT}`;
      x.fillText(my.map((n) => `${N(n.runs)}${n.wkts < st.maxW ? "/" + N(n.wkts) : ""}`).join(" & ") || "–", W - 130, y + 150);
      y += 340;
    }
    const res = st.result ? resultText(st.result, (s) => team(s)?.name || "", lang) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Match abandoned") : "";
    x.textAlign = "center"; x.fillStyle = "#fcd34d"; fit(x, res, W - 140, 60, 700); x.fillText(res, W / 2, y + 90);
    if (d.potm) { x.fillStyle = "rgba(255,255,255,0.8)"; fit(x, L(`ম্যাচসেরা: ${nm(d.potm)}`, `Player of the match: ${nm(d.potm)}`), W - 160, 40, 600); x.fillText(L(`ম্যাচসেরা: ${nm(d.potm)}`, `Player of the match: ${nm(d.potm)}`), W / 2, y + 180); }
    foot(x, m, bn);
    out.push({ k: "result", c });
  }

  // খেলোয়াড়ভিত্তিক হিসাব
  const P = new Map();
  const g = (id, sd) => { if (!P.has(id)) P.set(id, { id, sd, r: 0, b: 0, f4: 0, f6: 0, out: 0, w: 0, rc: 0, legal: 0 }); return P.get(id); };
  for (const inn of inns) {
    const bowlSd = inn.bat === "a" ? "b" : "a";
    for (const b of inn.batters) { const p = g(b.id, inn.bat); p.r += b.r; p.b += b.b; p.f4 += b.f4 || 0; p.f6 += b.f6 || 0; if (b.out) p.out++; }
    for (const w of inn.bowlers) { const p = g(w.id, bowlSd); p.w += w.w; p.rc += w.r; p.legal += w.legal || 0; }
  }
  const all = [...P.values()];
  const bpo = st.S.bpo || 6;
  const ov = (l) => `${Math.floor(l / bpo)}${l % bpo ? "." + (l % bpo) : ""}`;

  // ── ২, ৩) সেরা ব্যাটার / বোলার: তিনজন ──
  const tri = async (k, label, accent, list, val, sub) => {
    if (!list.length) return;
    const [c, x] = canvas();
    base(x, accent, label, bn);
    const vs = `${team("a")?.name || ""} ${L("বনাম", "vs")} ${team("b")?.name || ""}`;
    x.fillStyle = "#fff"; fit(x, vs, W - 160, 60, 700); x.fillText(vs, W / 2, 290);
    let y = 420;
    for (const [i, p] of list.entries()) {
      const big = i === 0, h = big ? 420 : 300;
      x.fillStyle = big ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.06)"; rr(x, 80, y, W - 160, h, 40); x.fill();
      const R = big ? 120 : 84;
      await face(x, 80 + 60 + R, y + h / 2, R, d.photo?.(p.id), nm(p.id), big ? ["#fcd34d", "#c27803"] : ["#a7f3d0", "#059669"]);
      const tx = 80 + 60 + R * 2 + 50;
      x.textAlign = "left"; x.fillStyle = "#fff"; fit(x, nm(p.id), W - 160 - tx, big ? 58 : 46, 700); x.fillText(nm(p.id), tx, y + h / 2 - (big ? 70 : 50));
      x.fillStyle = "rgba(255,255,255,0.6)"; fit(x, team(p.sd)?.name || "", W - 160 - tx, 30, 500); x.fillText(team(p.sd)?.name || "", tx, y + h / 2 - (big ? 18 : 6));
      x.fillStyle = big ? "#fcd34d" : "#fff"; x.font = `800 ${big ? 96 : 68}px ${CARD_FONT}`; x.fillText(val(p), tx, y + h / 2 + (big ? 70 : 52));
      const vw = x.measureText(val(p)).width;
      x.fillStyle = "rgba(255,255,255,0.7)"; x.font = `500 ${big ? 34 : 28}px ${CARD_FONT}`; x.fillText(sub(p), tx + vw + 20, y + h / 2 + (big ? 78 : 58));
      y += h + 40;
    }
    foot(x, m, bn);
    out.push({ k, c });
  };
  await tri("bat", L("সেরা ব্যাটার", "TOP BATTERS"), "#34d399",
    all.filter((p) => p.r > 0 || p.b > 0).sort((p, q) => q.r - p.r || p.b - q.b).slice(0, 3),
    (p) => `${N(p.r)}${p.out ? "" : "*"}`, (p) => L(`${N(p.b)} বল · ${N(p.f4)}×৪ · ${N(p.f6)}×৬`, `${p.b} b · ${p.f4}×4 · ${p.f6}×6`));
  await tri("bowl", L("সেরা বোলার", "TOP BOWLERS"), "#60a5fa",
    all.filter((p) => p.legal > 0).sort((p, q) => q.w - p.w || p.rc - q.rc).slice(0, 3),
    (p) => `${N(p.w)}/${N(p.rc)}`, (p) => L(`${N(ov(p.legal))} ওভার`, `${ov(p.legal)} ov`));

  // ── ৪) ম্যাচসেরা ──
  if (d.potm && P.has(d.potm)) {
    const p = P.get(d.potm);
    const [c, x] = canvas();
    base(x, "#f5b733", L("ম্যাচসেরা", "PLAYER OF THE MATCH"), bn);
    await face(x, W / 2, 640, 230, d.photo?.(p.id), nm(p.id));
    x.fillStyle = "#fff"; fit(x, nm(p.id), W - 160, 92, 700); x.fillText(nm(p.id), W / 2, 1000);
    x.fillStyle = "rgba(255,255,255,0.65)"; fit(x, team(p.sd)?.name || "", W - 200, 40, 500); x.fillText(team(p.sd)?.name || "", W / 2, 1075);
    const tiles = [p.b || p.r ? [`${N(p.r)}${p.out ? "" : "*"}`, L(`রান (${N(p.b)} বল)`, `runs (${p.b} b)`)] : null, p.legal ? [`${N(p.w)}/${N(p.rc)}`, L(`বোলিং (${N(ov(p.legal))} ওভার)`, `bowling (${ov(p.legal)} ov)`)] : null, p.f6 ? [N(p.f6), L("ছক্কা", "sixes")] : p.f4 ? [N(p.f4), L("চার", "fours")] : null].filter(Boolean);
    const tw = (W - 160 - (tiles.length - 1) * 30) / tiles.length;
    tiles.forEach(([v, l], i) => {
      const tx = 80 + i * (tw + 30);
      x.fillStyle = "rgba(255,255,255,0.08)"; rr(x, tx, 1160, tw, 240, 32); x.fill();
      x.fillStyle = "#fcd34d"; x.font = `800 88px ${CARD_FONT}`; x.fillText(v, tx + tw / 2, 1260);
      x.fillStyle = "rgba(255,255,255,0.75)"; fit(x, l, tw - 30, 30, 500); x.fillText(l, tx + tw / 2, 1345);
    });
    const res = st.result ? resultText(st.result, (s) => team(s)?.name || "", lang) : "";
    if (res) { x.fillStyle = "rgba(255,255,255,0.85)"; fit(x, res, W - 160, 40, 600); x.fillText(res, W / 2, 1500); }
    foot(x, m, bn);
    out.push({ k: "potm", c });
  }

  // ── ৫) সবচেয়ে বড় জুটি ──
  const parts = inns.flatMap((n) => (n.parts || []).map((p) => ({ ...p, bat: n.bat }))).filter((p) => p.a && p.b && p.runs > 0).sort((p, q) => q.runs - p.runs);
  const bp = parts[0];
  if (bp && bp.runs >= 20) {
    const [c, x] = canvas();
    base(x, "#a78bfa", L("সেরা জুটি", "TOP PARTNERSHIP"), bn);
    await face(x, W / 2 - 220, 600, 170, d.photo?.(bp.a), nm(bp.a), ["#34d399", "#047857"]);
    await face(x, W / 2 + 220, 600, 170, d.photo?.(bp.b), nm(bp.b), ["#fbbf24", "#b45309"]);
    x.fillStyle = "#fff"; x.font = `800 200px ${CARD_FONT}`; x.fillText(N(bp.runs), W / 2, 980);
    x.fillStyle = "rgba(255,255,255,0.7)"; x.font = `500 40px ${CARD_FONT}`; x.fillText(L(`রান · ${N(bp.balls)} বল · ${team(bp.bat)?.name || ""}`, `runs · ${bp.balls} balls · ${team(bp.bat)?.name || ""}`), W / 2, 1090);
    const ra = bp.ind?.[bp.a]?.r || 0, rb = bp.ind?.[bp.b]?.r || 0, ex = bp.ex || 0, tot = Math.max(1, bp.runs);
    // ভাগ করা দণ্ড
    const bx = 120, bwid = W - 240, by = 1200;
    x.fillStyle = "rgba(255,255,255,0.08)"; rr(x, bx, by, bwid, 40, 20); x.fill();
    let px = bx;
    for (const [v, col] of [[ra, "#34d399"], [ex, "#94a3b8"], [rb, "#fbbf24"]]) { if (!v) continue; const w = (v / tot) * bwid; x.fillStyle = col; x.fillRect(px, by, w, 40); px += w; }
    x.textAlign = "left"; x.fillStyle = "#34d399"; fit(x, `${nm(bp.a)} ${N(ra)}`, bwid / 2 - 20, 44, 700); x.fillText(`${nm(bp.a)} ${N(ra)}`, bx, by + 100);
    x.textAlign = "right"; x.fillStyle = "#fbbf24"; fit(x, `${N(rb)} ${nm(bp.b)}`, bwid / 2 - 20, 44, 700); x.fillText(`${N(rb)} ${nm(bp.b)}`, bx + bwid, by + 100);
    if (ex) { x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,0.55)"; x.font = `500 30px ${CARD_FONT}`; x.fillText(L(`অতিরিক্ত ${N(ex)}`, `extras ${ex}`), W / 2, by + 170); }
    x.textAlign = "center";
    foot(x, m, bn);
    out.push({ k: "part", c });
  }
  return out;
}
