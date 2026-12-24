// ═══════════════════════════════════════════════════════════════
//  /api/extra?type=lcpush&id=<ম্যাচ> — লোকাল ক্রিকেটের ফলো করা ম্যাচের নোটিফিকেশন
//  স্কোরারের ফোন প্রতিটা বল সেভের পর ডাকে। সার্ভার নিজেই বল থেকে হিসাব করে শেষ কয়েকটা বলে নতুন কী ঘটল তা বের করে
//  (ম্যাচ শুরু, উইকেট, ফিফটি/সেঞ্চুরি, বোলারের ৩/৫ উইকেট, ইনিংস শেষ, ফল), আর যাঁরা ম্যাচ বা দুই দলের কোনোটা ফলো করেন
//  (lc_follows) তাঁদের ফোনে পাঠায়। একই ঘটনা একবারই (push_log), তাই বারবার ডাকলেও সমস্যা নেই। লেখা ফোন থেকে আসে না।
// ═══════════════════════════════════════════════════════════════
import { compute, resultText, bnNum } from "../src/cricket.js";

const N = (n) => bnNum(n, "bn");
const ORD = ["১ম", "২য়", "৩য়", "৪র্থ"];
// সম্বন্ধ পদ: স্বরে শেষ হলে "র", ব্যঞ্জনে "এর" (রাজাপুরের, গাংনীর); ইংরেজি নামে "-এর"
const er = (s) => (!s ? "" : /[a-z0-9]$/i.test(s) ? `${s}-এর` : /[\u09be-\u09cc\u0985-\u0994]$/.test(s) ? `${s}র` : `${s}ের`);

// শেষ কয়েকটা ঘটনায় যা নতুন ঘটেছে (আগের অবস্থা prev, এখনকার st)
export function lcEvents(m, st, prev, nm) {
  const out = [];
  const team = (s) => (s === "a" ? m.a : m.b)?.name_bn || (s === "a" ? m.a : m.b)?.name || "";
  const vs = `${team("a")} বনাম ${team("b")}`;
  const firstBall = (x) => x.inns.some((n) => n.legal > 0 || n.runs > 0);
  if (firstBall(st) && !firstBall(prev)) {
    const t = m.toss?.won ? `টস জিতে ${team(m.toss.won)} ${m.toss.chose === "bat" ? "ব্যাটিং" : "বোলিং"} নিয়েছে।` : "";
    out.push({ ev: "start", title: `খেলা শুরু: ${vs}`, body: t || "লাইভ স্কোর দেখুন" });
  }
  for (const inn of st.inns) {
    const p = prev.inns.find((x) => x.i === inn.i);
    const score = `${team(inn.bat)} ${N(inn.runs)}/${N(inn.wkts)} (${N(inn.oversTxt)} ওভার)`;
    // উইকেট
    for (const f of inn.fow) {
      if (p && p.fow.some((x) => x.w === f.w)) continue;
      const b = inn.batters.find((x) => x.id === f.id);
      out.push({ ev: `w:${inn.i}:${f.w}`, title: `আউট! ${nm(f.id)} ${b ? `${N(b.r)} (${N(b.b)})` : ""}`.trim(), body: score });
    }
    // ফিফটি, সেঞ্চুরি
    for (const b of inn.batters) {
      const old = p?.batters.find((x) => x.id === b.id)?.r || 0;
      for (const n of [50, 100, 150, 200]) if (old < n && b.r >= n) out.push({ ev: `ms:${inn.i}:${b.id}:${n}`, title: n >= 100 ? `সেঞ্চুরি! ${nm(b.id)} ${N(b.r)}` : `ফিফটি! ${nm(b.id)} ${N(b.r)}`, body: `${N(b.b)} বলে · ${score}` });
    }
    // বোলারের ৩ আর ৫ উইকেট
    for (const w of inn.bowlers) {
      const old = p?.bowlers.find((x) => x.id === w.id)?.w || 0;
      for (const n of [3, 5]) if (old < n && w.w >= n) out.push({ ev: `bw:${inn.i}:${w.id}:${n}`, title: `${er(nm(w.id))} ${N(w.w)} উইকেট`, body: `${N(w.w)}/${N(w.r)} (${N(w.oversTxt)} ওভার) · ${score}` });
    }
    // ইনিংস শেষ (পরের ইনিংস শুরু হলে বা শেষ ঘোষণা হলে)
    const ended = (x, i) => x.inns.find((y) => y.i === i)?.done || x.inns.some((y) => y.i > i);
    if (!st.result && ended(st, inn.i) && !ended(prev, inn.i)) {
      const nx = st.inns.find((y) => y.i === inn.i + 1);
      const tgt = inn.i === 1 && !st.test ? ` ${er(team(nx?.bat || (inn.bat === "a" ? "b" : "a")))} জিততে দরকার ${N(inn.runs + 1)} রান।` : "";
      out.push({ ev: `inn:${inn.i}`, title: `${ORD[inn.i - 1] || ""} ইনিংস শেষ`.trim(), body: `${score}।${tgt}` });
    }
  }
  if (st.result && !prev.result) out.push({ ev: "res", title: resultText(st.result, team, "bn"), body: vs });
  return out;
}

export async function lcPush(req, res, sb) {
  const id = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ ok: false });
  res.setHeader("Cache-Control", "no-store");
  try {
    const TEAM = "id,name,name_bn";
    const [m] = await sb(`lc_matches?select=*,a:lc_teams!lc_matches_team_a_fkey(${TEAM}),b:lc_teams!lc_matches_team_b_fkey(${TEAM})&id=eq.${id}`);
    if (!m || m.hidden) return res.status(200).json({ ok: true, sent: 0 });
    // পুরোনো ম্যাচে (৩ ঘণ্টার বেশি আগে হালনাগাদ) কিছু পাঠানো হয় না
    if (m.updated_at && Date.now() - Date.parse(m.updated_at) > 3 * 3600000) return res.status(200).json({ ok: true, sent: 0, old: true });
    const fol = await sb(`lc_follows?select=user_id&or=(and(kind.eq.match,target_id.eq.${id}),and(kind.eq.team,target_id.in.(${[m.team_a, m.team_b].filter(Boolean).join(",")})))`).catch(() => []);
    const users = [...new Set(fol.map((f) => f.user_id))];
    if (!users.length) return res.status(200).json({ ok: true, sent: 0 });
    const balls = await sb(`lc_balls?select=seq,data&match_id=eq.${id}&order=seq`);
    const st = compute(m, balls);
    const prev = compute(m, balls.slice(0, Math.max(0, balls.length - 4)));
    const ids = new Set();
    for (const inn of st.inns) { inn.batters.forEach((b) => ids.add(b.id)); inn.bowlers.forEach((b) => ids.add(b.id)); }
    const ps = ids.size ? await sb(`lc_players?select=id,name,name_bn&id=in.(${[...ids].filter(Boolean).join(",")})`).catch(() => []) : [];
    const nm = (pid) => { const p = ps.find((x) => x.id === pid); return p?.name_bn || p?.name || ""; };
    const evs = lcEvents(m, st, prev, nm);
    if (!evs.length) return res.status(200).json({ ok: true, sent: 0 });
    const { pushToUsers } = await import("./live.js");
    const items = evs.flatMap((e) => users.map((u) => ({ uid: u, mid: 0, ev: `lc:${id}:${e.ev}:${u}`, kind: "lc", title: e.title, body: e.body, url: `/local/m/${id}`, tag: `lc-${id}` })));
    const sent = await pushToUsers(items);
    return res.status(200).json({ ok: true, sent, evs: evs.map((e) => e.ev) });
  } catch (e) {
    return res.status(200).json({ ok: false, error: String(e.message || e).slice(0, 120) });
  }
}
