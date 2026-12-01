// খেলোয়াড়ের ক্যারিয়ার কার্ড: ফেসবুক/ইনস্টাগ্রামে শেয়ারের ছবি (ব্রাউজারেই আঁকা, তাই বাংলা যুক্তাক্ষর ঠিক থাকে)
// স্টোরি ১০৮০×১৯২০, পোস্ট ১০৮০×১৩৫০
import { CARD_FONT, clockLogo } from "./App.jsx";


const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const fit = (ctx, t, maxW, size, weight = 700) => { let s = size; do { ctx.font = `${weight} ${s}px ${CARD_FONT}`; s -= 2; } while (ctx.measureText(t).width > maxW && s > 18); };

// d = { name, sub, scope, photo, potm, tiles:[[v,l],…3], grid:[[v,l],…], form:[{r,no}], bn, story }
export async function makePlayerCard(d) {
  try { await Promise.all([document.fonts.load(`700 60px ${CARD_FONT}`, "খেলা০১২৩"), document.fonts.load(`500 40px ${CARD_FONT}`, "খেলা০১২৩")]); } catch { /* ছাড়া */ }
  const W = 1080, H = d.story ? 1920 : 1350, S = d.story;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0a3d2f"); g.addColorStop(0.55, "#064e3b"); g.addColorStop(1, "#04170f");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W * 0.8, H * 0.08, 0, W * 0.8, H * 0.08, W * 0.9);
  glow.addColorStop(0, "rgba(245,183,51,0.22)"); glow.addColorStop(1, "rgba(245,183,51,0)");
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  // মাঠের মতো হালকা বৃত্ত
  x.strokeStyle = "rgba(255,255,255,0.05)"; x.lineWidth = 3;
  for (const r of [260, 420]) { x.beginPath(); x.arc(W / 2, S ? 640 : 470, r, 0, Math.PI * 2); x.stroke(); }

  // ব্র্যান্ড
  const top = S ? 130 : 92;
  clockLogo(x, 104, top, 42);
  x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#fff"; x.font = `700 46px ${CARD_FONT}`;
  x.fillText("খেলা কখন", 160, top + 3); const bw = x.measureText("খেলা কখন").width;
  x.fillStyle = "#f59e0b"; x.fillText("?", 164 + bw, top + 3);
  x.textAlign = "right"; x.fillStyle = "rgba(255,255,255,0.75)"; x.font = `600 32px ${CARD_FONT}`;
  x.fillText(d.bn ? "লোকাল ক্রিকেট" : "Local cricket", W - 80, top + 3);

  // ছবি
  const cy = S ? 470 : 330, R = S ? 170 : 130;
  const img = await loadImg(d.photo);
  const ring = x.createLinearGradient(W / 2 - R, cy - R, W / 2 + R, cy + R);
  ring.addColorStop(0, "#fcd34d"); ring.addColorStop(1, "#c27803");
  x.beginPath(); x.arc(W / 2, cy, R + 14, 0, Math.PI * 2); x.fillStyle = ring; x.fill();
  x.save(); x.beginPath(); x.arc(W / 2, cy, R, 0, Math.PI * 2); x.clip();
  if (img) { const m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, W / 2 - R, cy - R, R * 2, R * 2); }
  else { const pg = x.createLinearGradient(0, cy - R, 0, cy + R); pg.addColorStop(0, "#3c5a99"); pg.addColorStop(1, "#23365f"); x.fillStyle = pg; x.fillRect(W / 2 - R, cy - R, R * 2, R * 2);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.font = `700 ${R}px ${CARD_FONT}`; x.fillText((d.name || "?").trim().slice(0, 1), W / 2, cy + R * 0.08); }
  x.restore();

  // নাম, দল, কোন হিসাব
  let y = cy + R + (S ? 95 : 80);
  x.textAlign = "center"; x.fillStyle = "#fff"; fit(x, d.name, W - 160, S ? 76 : 66, 700); x.fillText(d.name, W / 2, y);
  y += S ? 66 : 56;
  if (d.sub) { x.fillStyle = "rgba(255,255,255,0.7)"; fit(x, d.sub, W - 180, 34, 500); x.fillText(d.sub, W / 2, y); y += 56; }
  // ছোট লেবেল: মোট ক্যারিয়ার / এসপিএল / ফরম্যাট, আর ম্যাচসেরা
  const pills = [d.scope, d.potm ? (d.bn ? `ম্যাচসেরা ${d.potm} বার` : `Player of the match ×${d.potm}`) : null].filter(Boolean);
  if (pills.length) {
    x.font = `600 30px ${CARD_FONT}`;
    const ws = pills.map((p) => x.measureText(p).width + 52), tot = ws.reduce((a, b) => a + b, 0) + (pills.length - 1) * 16;
    let px = W / 2 - tot / 2;
    pills.forEach((p, i) => {
      const gold = i === 1 || (pills.length === 1 && d.potm);
      x.fillStyle = gold ? "rgba(245,183,51,0.95)" : "rgba(255,255,255,0.12)";
      x.beginPath(); x.roundRect(px, y - 28, ws[i], 56, 28); x.fill();
      x.fillStyle = gold ? "#3a2400" : "#fff"; x.textAlign = "center"; x.fillText(p, px + ws[i] / 2, y + 1);
      px += ws[i] + 16;
    });
    y += 60;
  }

  // বড় তিনটা সংখ্যা
  y += S ? 50 : 30;
  const tw = (W - 160 - 2 * 24) / 3, th = S ? 210 : 180;
  d.tiles.forEach(([v, l], i) => {
    const tx = 80 + i * (tw + 24);
    x.fillStyle = "rgba(255,255,255,0.08)"; x.strokeStyle = "rgba(255,255,255,0.12)"; x.lineWidth = 2;
    x.beginPath(); x.roundRect(tx, y, tw, th, 32); x.fill(); x.stroke();
    x.textAlign = "center"; x.fillStyle = i === 0 ? "#fff" : "#7dffb8"; fit(x, String(v), tw - 40, S ? 96 : 84, 700); x.fillText(String(v), tx + tw / 2, y + th * 0.44);
    x.fillStyle = "rgba(255,255,255,0.7)"; x.font = `500 32px ${CARD_FONT}`; x.fillText(l, tx + tw / 2, y + th * 0.78);
  });
  y += th + (S ? 40 : 28);

  // বাকি হিসাব: দুই সারির গ্রিড
  const cols = 4, gw = (W - 160) / cols, gh = S ? 150 : 128;
  const rows = Math.ceil(d.grid.length / cols);
  x.fillStyle = "rgba(0,0,0,0.22)"; x.beginPath(); x.roundRect(80, y, W - 160, rows * gh + 20, 32); x.fill();
  d.grid.forEach(([v, l], i) => {
    const gx = 80 + (i % cols) * gw + gw / 2, gy = y + 10 + Math.floor(i / cols) * gh;
    x.textAlign = "center"; x.fillStyle = "#fff"; fit(x, String(v), gw - 24, S ? 60 : 54, 700); x.fillText(String(v), gx, gy + gh * 0.42);
    x.fillStyle = "rgba(255,255,255,0.62)"; fit(x, l, gw - 20, 28, 500); x.fillText(l, gx, gy + gh * 0.78);
  });
  y += rows * gh + 20;

  // সাম্প্রতিক ফর্ম (শুধু স্টোরিতে)
  if (S && d.form?.length) {
    y += 52;
    x.textAlign = "left"; x.fillStyle = "rgba(255,255,255,0.8)"; x.font = `600 32px ${CARD_FONT}`;
    x.fillText(d.bn ? "শেষ ইনিংসগুলো" : "Recent innings", 80, y);
    y += 40;
    const fh = 150, n = d.form.length, gap = 14, fw = (W - 160 - gap * (n - 1)) / n, mx = Math.max(10, ...d.form.map((f) => f.r));
    d.form.forEach((f, i) => {
      const h = Math.max(8, (f.r / mx) * (fh - 50)), fx = 80 + i * (fw + gap);
      x.fillStyle = f.r >= 50 ? "#f5b733" : f.r >= 30 ? "#00e676" : f.r === 0 && !f.no ? "rgba(225,29,72,0.85)" : "rgba(255,255,255,0.35)";
      x.beginPath(); x.roundRect(fx, y + fh - h, fw, h, 10); x.fill();
      x.fillStyle = "#fff"; x.textAlign = "center"; x.font = `600 ${n > 8 ? 24 : 28}px ${CARD_FONT}`;
      x.fillText(`${f.v}${f.no ? "*" : ""}`, fx + fw / 2, y + fh - h - 22);
    });
  }

  // নিচে ঠিকানা
  x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,0.72)"; x.font = `600 32px Inter, ${CARD_FONT}`;
  x.fillText("khelakokhon.com", W / 2, H - (S ? 58 : 64));
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}

export async function shareImage(blob, name, text, toast, bn) {
  const file = new File([blob], name, { type: "image/png" });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast?.(bn ? "ছবি ডাউনলোড হয়েছে" : "Image downloaded");
}

// ── তুলনার কার্ড: দুজন মুখোমুখি, মাঝে "বনাম", নিচে মূল সংখ্যা দুই পাশে বার সহ (১০৮০×১৩৫০) ──
// d = { bn, a: {name, photo}, b: {name, photo}, scope, rows: [{ l, a, b, va, vb, low }] }
export async function makeCompareCard(d) {
  try { await Promise.all([document.fonts.load(`700 60px ${CARD_FONT}`, "খেলা০১২৩"), document.fonts.load(`500 40px ${CARD_FONT}`, "খেলা০১২৩")]); } catch { /* ছাড়া */ }
  const W = 1080, H = 1350, CA = "#10b981", CB = "#f5b733";
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#0a3d2f"); g.addColorStop(0.55, "#064e3b"); g.addColorStop(1, "#04170f");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (const [cx, col] of [[0, "rgba(16,185,129,0.22)"], [W, "rgba(245,183,51,0.22)"]]) { const r = x.createRadialGradient(cx, 380, 0, cx, 380, 560); r.addColorStop(0, col); r.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = r; x.fillRect(0, 0, W, H); }
  clockLogo(x, 104, 92, 42);
  x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#fff"; x.font = `700 46px ${CARD_FONT}`;
  x.fillText("খেলা কখন", 160, 95); const bw = x.measureText("খেলা কখন").width; x.fillStyle = "#f59e0b"; x.fillText("?", 164 + bw, 95);
  x.textAlign = "right"; x.fillStyle = "rgba(255,255,255,0.75)"; x.font = `600 32px ${CARD_FONT}`; x.fillText(d.bn ? "মুখোমুখি" : "Head to head", W - 80, 95);
  const imgs = await Promise.all([d.a.photo, d.b.photo].map((src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; })));
  const face = (img, name, cx, col) => {
    const cy = 330, R = 130;
    x.beginPath(); x.arc(cx, cy, R + 12, 0, Math.PI * 2); x.fillStyle = col; x.fill();
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.clip();
    if (img) { const m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, cx - R, cy - R, R * 2, R * 2); }
    else { x.fillStyle = "#23365f"; x.fillRect(cx - R, cy - R, R * 2, R * 2); x.fillStyle = "#fff"; x.textAlign = "center"; x.font = `700 ${R}px ${CARD_FONT}`; x.fillText((name || "?").slice(0, 1), cx, cy + 8); }
    x.restore();
    x.textAlign = "center"; x.fillStyle = "#fff"; fit(x, name, 420, 50, 700); x.fillText(name, cx, cy + R + 66);
  };
  face(imgs[0], d.a.name, 270, CA); face(imgs[1], d.b.name, W - 270, CB);
  x.textAlign = "center"; x.fillStyle = "#fff"; x.font = `800 54px ${CARD_FONT}`; x.fillText(d.bn ? "বনাম" : "vs", W / 2, 330);
  if (d.scope) { x.font = `500 30px ${CARD_FONT}`; x.fillStyle = "rgba(255,255,255,0.7)"; x.fillText(d.scope, W / 2, 590); }
  // সারি
  let y = 650; const rh = 76;
  for (const r of d.rows) {
    const va = r.va ?? null, vb = r.vb ?? null;
    const lead = va == null || vb == null || va === vb ? 0 : (r.low ? va < vb : va > vb) ? 1 : 2;
    x.fillStyle = "rgba(255,255,255,0.06)"; x.beginPath(); x.roundRect(70, y, W - 140, rh - 12, 18); x.fill();
    x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,0.75)"; x.font = `600 28px ${CARD_FONT}`; x.fillText(r.l, W / 2, y + (rh - 12) / 2);
    x.font = `800 40px ${CARD_FONT}`;
    x.textAlign = "left"; x.fillStyle = lead === 1 ? CA : "#fff"; x.fillText(String(r.a), 100, y + (rh - 12) / 2);
    x.textAlign = "right"; x.fillStyle = lead === 2 ? CB : "#fff"; x.fillText(String(r.b), W - 100, y + (rh - 12) / 2);
    if (lead) { x.fillStyle = lead === 1 ? CA : CB; x.beginPath(); x.arc(lead === 1 ? 82 : W - 82, y + (rh - 12) / 2, 7, 0, Math.PI * 2); x.fill(); }
    y += rh;
  }
  x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,0.72)"; x.font = `600 32px Inter, ${CARD_FONT}`; x.fillText("khelakokhon.com", W / 2, H - 50);
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}
