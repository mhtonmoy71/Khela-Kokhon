// নিলামের ডেটা: হোস্টের কনসোল, বিডারের পেডল আর পাবলিক পর্দা তিনটাই এখান থেকে পড়ে
// রিয়েলটাইমে lc_auctions-এর সারি বদলালেই নতুন করে আনে; রিয়েলটাইম না চললেও কয়েক সেকেন্ড পরপর দেখে নেয়
import { useEffect, useRef, useState } from "react";
import { sb } from "./App.jsx";
import { compute, playerStats } from "./cricket.js";

export const aucMissing = (e) => /lc_auction|relation|function .* does not exist|schema cache|column .* does not exist/i.test(String(e?.message || e));

// ডাকের ধাপ (দাম বাড়লে ধাপও বাড়ে)
export function stepAt(a, p) {
  const t = (Array.isArray(a?.tiers) ? a.tiers : []).filter((x) => +x.from <= p && +x.step > 0).sort((x, y) => y.from - x.from)[0];
  return t ? +t.step : a?.step || 0;
}
export const nextBid = (a) => (a?.cur_team ? a.cur_bid + stepAt(a, a.cur_bid) : a?.cur_bid);
// দলের সর্বোচ্চ ডাক: ন্যূনতম খেলোয়াড় কেনার টাকা রেখে
export function maxBid(a, pl, tid) {
  const mine = pl.filter((x) => x.team_id === tid && x.status === "sold");
  const spent = mine.reduce((s, x) => s + (x.price || 0), 0);
  const reserve = a.min_players > 0 ? a.base * Math.max(0, a.min_players - 1 - mine.length) : 0;
  return { left: a.budget - spent, max: a.budget - spent - reserve, spent, count: mine.length };
}
// দলের রং: লোগো না থাকলে নামের অক্ষর থেকে একটা নির্দিষ্ট রং
const PAL = ["#e11d48", "#2563eb", "#f59e0b", "#7c3aed", "#059669", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#4f46e5"];
export const teamColor = (id) => { let h = 0; for (const c of String(id || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };

export function useAuctionData(tourId, lang = "bn") {
  const [s, setS] = useState({ a: undefined, tour: null, teams: [], pl: [], bids: [], bidders: [], photos: {}, logos: {} });
  const rev = useRef(-1), photoIds = useRef(new Set()), alive = useRef(true);
  const nm = (x) => (x ? (lang === "bn" && x.name_bn ? x.name_bn : x.name) : "");

  async function load(force) {
    const { data: a, error } = await sb.from("lc_auctions").select("*").eq("tournament_id", tourId).maybeSingle();
    if (!alive.current) return;
    if (error) { setS((o) => ({ ...o, a: aucMissing(error) ? false : null })); return; }
    if (!a) { setS((o) => ({ ...o, a: null })); return; }
    if (!force && a.rev === rev.current) return;
    rev.current = a.rev;
    const [p, b, bd] = await Promise.all([
      sb.from("lc_auction_players").select("player_id,base,role,grp,status,team_id,price,sold_at,ord,player:lc_players(id,name,name_bn,user_id)").eq("auction_id", a.id).order("ord"),
      sb.from("lc_auction_bids").select("*").eq("auction_id", a.id).order("id", { ascending: false }).limit(30),
      sb.from("lc_auction_bidders").select("team_id,user_id,name").eq("auction_id", a.id).then((r) => r, () => ({ data: [] })),
    ]);
    // নতুন SQL (lc_auction_v2) চালানোর আগে grp কলাম নেই: তখন সেটা বাদ দিয়ে আবার
    if (p.error && /grp/.test(p.error.message || "")) Object.assign(p, await sb.from("lc_auction_players").select("player_id,base,role,status,team_id,price,sold_at,ord,player:lc_players(id,name,name_bn,user_id)").eq("auction_id", a.id).order("ord"));
    const pl = (p.data || []).map((x) => ({ ...x, name: nm(x.player) || "…" }));
    // নতুন খেলোয়াড়ের ছবি
    const need = pl.map((x) => x.player_id).filter((id) => !photoIds.current.has(id));
    let photos = null;
    if (need.length) {
      need.forEach((id) => photoIds.current.add(id));
      const r = await sb.rpc("lc_photos", { p_ids: need }).then((x) => x.data || {}, () => ({}));
      photos = r;
    }
    if (!alive.current) return;
    setS((o) => ({ ...o, a, pl, bids: b.data || [], bidders: bd.data || [], photos: photos ? { ...o.photos, ...photos } : o.photos }));
  }
  async function loadStatic() {
    const [t, tt] = await Promise.all([
      sb.from("lc_tournaments").select("id,name,name_bn,logo,code").eq("id", tourId).maybeSingle(),
      sb.from("lc_tournament_teams").select("team:lc_teams(id,name,name_bn,short,logo)").eq("tournament_id", tourId),
    ]);
    if (!alive.current) return;
    const teams = (tt.data || []).map((x) => x.team).filter(Boolean).map((x) => ({ ...x, name: nm(x), color: teamColor(x.id) }));
    setS((o) => ({ ...o, tour: t.data ? { ...t.data, name: nm(t.data) } : null, teams, logos: Object.fromEntries(teams.map((x) => [x.id, x.logo])) }));
  }
  useEffect(() => {
    alive.current = true; rev.current = -1;
    loadStatic(); load(true);
    return () => { alive.current = false; };
  }, [tourId, lang]);
  // রিয়েলটাইম + ঘড়ি ধরে দেখা
  const id = s.a?.id, live = s.a?.status === "live";
  useEffect(() => {
    if (!id) return;
    let ch = null;
    try {
      ch = sb.channel("auc-" + id).on("postgres_changes", { event: "*", schema: "public", table: "lc_auctions", filter: `id=eq.${id}` }, () => load()).subscribe();
    } catch { /* রিয়েলটাইম না থাকলে ঘড়িই ভরসা */ }
    const iv = setInterval(() => !document.hidden && load(), live ? 2500 : 12000);
    return () => { clearInterval(iv); if (ch) sb.removeChannel(ch); };
  }, [id, live]);
  return { ...s, reload: () => load(true) };
}

// খেলোয়াড়ের ক্যারিয়ার (পর্দায় দেখানোর জন্য), একবার আনলে মনে থাকে
const CAREER = new Map();
export function useCareer(pid) {
  const [c, setC] = useState(pid ? CAREER.get(pid) : null);
  useEffect(() => {
    if (!pid) { setC(null); return; }
    if (CAREER.has(pid)) { setC(CAREER.get(pid)); return; }
    let a = true; setC(null);
    (async () => {
      const r = await sb.rpc("lc_player_matches", { p_player: pid });
      const ids = (r.data || []).map((m) => m.id).slice(0, 60);
      if (!ids.length) return { matches: 0 };
      const ms = (await sb.from("lc_matches").select("*").in("id", ids)).data || [];
      const live = ms.filter((m) => m.status !== "scheduled");
      const ballIds = live.filter((m) => !m.card).map((m) => m.id);
      const balls = [];
      for (let i = 0; i < ballIds.length; i += 40) balls.push(...((await sb.from("lc_balls").select("match_id,seq,data").in("match_id", ballIds.slice(i, i + 40)).order("seq").limit(20000)).data || []));
      const items = live.map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) }));
      const ps = playerStats(pid, items);
      return { matches: ps.matches, ...ps.bat, bw: ps.bowl.w, econ: ps.bowl.econ, best: ps.bowl.best, legal: ps.bowl.legal, ct: ps.field?.ct || 0 };
    })().then((v) => { CAREER.set(pid, v); if (a) setC(v); }).catch(() => { if (a) setC({ matches: 0 }); });
    return () => { a = false; };
  }, [pid]);
  return c;
}
