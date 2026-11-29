// ═══════════════════════════════════════════════════════════════
//  খেলা শেষের বাংলা ম্যাচ রিপোর্ট, AI দিয়ে প্রাণবন্ত করে লেখা (প্রতি ম্যাচে একবার, তারপর জমা)
//  report.js-এর তথ্যভিত্তিক খসড়া (গোল, কার্ড, পরিসংখ্যান, রেটিং) আর ম্যাচের মূল তথ্য AI-কে দেওয়া হয়;
//  AI শুধু সেই তথ্য দিয়ে পত্রিকার খেলার পাতার মতো লেখে। জমা থাকে api_cache-এর mrep7:<ম্যাচ id>-এ।
//  AI বন্ধ / ব্যর্থ হলে null, তখন সাইট খসড়াটাই দেখায়।
// ═══════════════════════════════════════════════════════════════
import { matchReport, cleanNames } from "../src/report.js";
import { clubBn } from "../src/clubsBn.js";
import { bnPlayer } from "../src/playersBn.js";
import { writeReport } from "./_ask-ai.js";

const base = () => (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const H = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" });
const get = (p) => fetch(`${base()}/rest/v1/${p}`, { headers: H() }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
const tn = (t) => t?.name_bn || clubBn(t?.short_en) || clubBn(t?.name_en) || t?.short_en || t?.name_en || "";

// জমা থাকা রিপোর্ট (শুধু পড়া; page.js গুগলের জন্য এটা ব্যবহার করে)
export async function cachedReport(id) {
  const [row] = await get(`api_cache?key=eq.mrep7%3A${id}&select=data`);
  return row?.data?.paras?.length ? row.data : null;
}

const pn = (n) => bnPlayer(n, "bn") || n;
// প্রতিটা গোলের পর স্কোর কত (ঘরের দল আগে), যাতে "ব্যবধান দ্বিগুণ/তিনে" ধরনের কথা ভুল না হয়
function goalTimeline(ev, m) {
  const off = (ev || []).filter((e) => e.t === "Var" && /cancel|disallow/i.test(e.d || ""));
  const gs = (ev || []).filter((e) => e.t === "Goal" && !/missed/i.test(e.d || "") && !off.some((c) => c.p === e.p && Math.abs((c.m || 0) - (e.m || 0)) <= 3))
    .sort((a, b) => (a.m - b.m) || ((a.x || 0) - (b.x || 0)));
  if (gs.filter((g) => g.s === "h").length !== m.home_score || gs.filter((g) => g.s === "a").length !== m.away_score) return null;   // হিসাব না মিললে দেওয়াই নয়
  let h = 0, a = 0;
  return gs.map((g) => {
    if (g.s === "h") h++; else a++;
    return { minute: g.x ? `${g.m}+${g.x}` : `${g.m}`, team: tn(g.s === "h" ? m.home : m.away), scorer: g.p ? pn(g.p) : null, ...(g.a ? { assist: pn(g.a) } : {}), ...(/own/i.test(g.d || "") ? { own_goal: true } : {}), ...(/penalty/i.test(g.d || "") ? { penalty: true } : {}), score_after: `${h}-${a}` };
  });
}

function goalsByPlayer(ev) {
  const by = new Map();
  const off = (ev || []).filter((e) => e.t === "Var" && /cancel|disallow/i.test(e.d || ""));   // VAR-এ বাতিল গোল বাদ
  for (const e of ev || []) {
    if (e.t !== "Goal" || /missed|own/i.test(e.d || "") || !e.p) continue;
    if (off.some((c) => c.p === e.p && Math.abs((c.m || 0) - (e.m || 0)) <= 3)) continue;
    const k = pn(e.p);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(e.x ? `${e.m}+${e.x}` : `${e.m}`);
  }
  return [...by].map(([player, minutes]) => ({ player, goals: minutes.length, minutes }));
}

const inflight = new Map();
export async function aiMatchReport(id) {
  const have = await cachedReport(id);
  if (have) return have;
  if (inflight.has(id)) return inflight.get(id);
  const job = (async () => {
    const T = "name_en,short_en,name_bn";
    const [m] = await get(`matches?select=id,utc_date,status,home_score,away_score,pen_home,pen_away,stage,competition_code,group_name,home:teams!matches_home_fk(${T}),away:teams!matches_away_fk(${T}),competition:competitions(name_bn,name_en)&id=eq.${id}`);
    if (!m || m.status !== "FINISHED" || m.home_score == null) return null;
    const [L] = await get(`match_live?select=events,stats,players,lineups&match_id=eq.${id}`);
    if (!L?.events) return null;
    const comp = m.competition_code === "BAN" && m.group_name ? `বাংলাদেশ · ${m.group_name}` : m.competition?.name_bn || m.competition?.name_en || "";
    const draft = matchReport(m, L, { tn, pn: (n) => bnPlayer(n, "bn") || n, comp });
    if (!draft) return null;
    const hs = m.home_score, as = m.away_score, pens = m.pen_home != null && m.pen_away != null && m.pen_home !== m.pen_away;
    const winSide = hs > as ? "home" : as > hs ? "away" : pens ? (m.pen_home > m.pen_away ? "home" : "away") : null;
    const facts = {
      // মূল ফল আলাদা করে, যাতে কে জিতল/হারল আর কার মাঠে, গুলিয়ে না যায়
      result_sentence: draft.paras[0],
      home_team_playing_at_its_own_ground: tn(m.home), away_team: tn(m.away),
      winner: winSide ? tn(winSide === "home" ? m.home : m.away) : null,
      loser: winSide ? tn(winSide === "home" ? m.away : m.home) : null,
      draw: !winSide,
      competition: comp, stage: m.stage || null, home: tn(m.home), away: tn(m.away),
      score: `${m.home_score}-${m.away_score}`, ...(m.pen_home != null && m.pen_away != null ? { penalties: `${m.pen_home}-${m.pen_away}` } : {}),
      // কে কয়টা গোল করলেন, কোন কোন মিনিটে (হ্যাটট্রিক কোন গোলে পূর্ণ হলো, সেটা যেন না গুলিয়ে যায়)
      goals_by_player: goalsByPlayer(cleanNames(L).events),
      goal_timeline: goalTimeline(cleanNames(L).events, m),
      draft_title: draft.title, draft: draft.paras,
    };
    const out = await writeReport(facts);
    if (!out) return null;
    await fetch(`${base()}/rest/v1/api_cache?on_conflict=key`, { method: "POST", headers: { ...H(), Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: `mrep7:${id}`, data: { ...out, at: new Date().toISOString() }, updated_at: new Date().toISOString() }) }).catch(() => {});
    return out;
  })().finally(() => setTimeout(() => inflight.delete(id), 1000));
  inflight.set(id, job);
  return job;
}
