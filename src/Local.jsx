// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: পাড়া-মহল্লার ম্যাচ আর টুর্নামেন্ট (দর্শকের পাতা, দল, টুর্নামেন্ট, খেলোয়াড়, প্রোফাইল)
//  স্কোর তোলা আর নতুন ম্যাচ খোলা: LocalScore.jsx · হিসাব: cricket.js · ডেটাবেস: supabase/local_cricket.sql
//  ঠিকানা: /local · /local/m/<id> · /local/m/<id>/score · /local/new · /local/t/<id> · /local/team/<id> · /local/p/<id>
// ═══════════════════════════════════════════════════════════════
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { sb, DEMO, enablePush, pushOk, BellIcon, nameScore, bnSound, soundOf, useT, Loading, TrophyIcon, UserAvatar, DateStrip, dayRangeUTC, dayKey } from "./App.jsx";
import { compute, resultText, pointsTable, playerStats, rankings, W_BN, bnNum, settingsOf, followOnMargin, stageName, keepersOf, ppOvers, statInns, BOWLER_W, clockText } from "./cricket.js";
import { play, fxOf, soundOn, setSound } from "./lcFx.js";
import { voiceOk, voiceOn, setVoice, speak, stopVoice, bnVoice, callOf } from "./lcVoice.js";
import { makePlayerCard, shareImage } from "./localCard.js";
import { MatchViz, CardViz } from "./matchViz.jsx";
import { DetailViz, hasDetail, Commentary, PlayerExtra } from "./ballDetail.jsx";
import { FormatSheet, ScheduleEditor, DateSheet, FmtTables, Bracket, rulesOf, koSize, fmtShort } from "./TourFormat.jsx";
import { KO_RE, unplayed, bracket, pendingKo, stageDone } from "./tourFormat.js";
import { WinProb, LiveWin, Projected, Phases, Turning, Impact, useWin } from "./insightsViz.jsx";
import { autoPotm } from "./potm.js";
import { MatchMatchups, PlayerMatchups } from "./Matchup.jsx";
import { QrSheet } from "./Qr.jsx";
import { TourBestXI } from "./BestXI.jsx";
import AuctionBanner from "./AuctionBanner.jsx";

// আলাদা অংশ নামাতে না পারলে (পুরোনো খোলা পাতা, সার্ভারে নতুন সংস্করণ): একবার নিজে থেকেই রিলোড, এরর পর্দা নয়
const CHUNK_RE = /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Loading chunk|Unable to preload CSS|Loading CSS chunk/i;
const lazyRetry = (load) => lazy(() => load().catch((e) => {
  if (window.__kkReload) return new Promise(() => {});   // রিলোড চলছে: খালি import() থেকে এরর দেখানো নয়
  let last = 0; try { last = +(sessionStorage.getItem("kk_chunk_reload") || 0); } catch { /* ignore */ }
  if (CHUNK_RE.test(String(e?.message || e)) && Date.now() - last > 120000) {
    try { sessionStorage.setItem("kk_chunk_reload", String(Date.now())); } catch { /* ignore */ }
    location.reload();
    return new Promise(() => {});
  }
  throw e;
}));
const NewMatch = lazyRetry(() => import("./LocalScore.jsx").then((m) => ({ default: m.NewMatch })));
const ScorePage = lazyRetry(() => import("./LocalScore.jsx").then((m) => ({ default: m.ScorePage })));
const StartMatch = lazyRetry(() => import("./LocalScore.jsx").then((m) => ({ default: m.StartMatch })));
const ComparePage = lazyRetry(() => import("./Compare.jsx"));
const SeasonCompare = lazyRetry(() => import("./Compare.jsx").then((m) => ({ default: m.SeasonCompare })));
const Auction = lazyRetry(() => import("./Auction.jsx"));

// অ্যাপের ভেতরে পাতা বদল (App.jsx-এর popstate ঠিকানা দেখে পাতা বসায়)
export const lgo = (path, replace) => {
  if (replace) history.replaceState({ inApp: 1 }, "", path); else history.pushState({ inApp: 1 }, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
};

// ── ডেটা ──
const TEAM_SEL = "id,name,name_bn,short,code,place";
export const M_SEL = `*, a:lc_teams!lc_matches_team_a_fkey(${TEAM_SEL}), b:lc_teams!lc_matches_team_b_fkey(${TEAM_SEL}), tour:lc_tournaments(id,name,name_bn,code,series)`;
// দল আর খেলোয়াড়ের নাম ভাষা অনুযায়ী: বাংলায় থাকলে name_bn দেখায় (আসল নাম name_en-এ থাকে, খোঁজে কাজে লাগে)
const curLang = () => { try { return localStorage.getItem("kk_lang") || "bn"; } catch { return "bn"; } };
const bnify = (x) => {
  if (Array.isArray(x)) return x.map(bnify);
  if (!x || typeof x !== "object") return x;
  const o = {};
  for (const k in x) o[k] = x[k] && typeof x[k] === "object" ? bnify(x[k]) : x[k];
  for (const k of ["name", "venue", "place"]) if (typeof o[k] === "string" && o[k + "_bn"]) { o[k + "_en"] = o[k]; if (curLang() === "bn") o[k] = o[k + "_bn"]; }
  return o;
};
export const okr = ({ data, error }) => { if (error) throw error; return bnify(data); };
// আগে দেখা পাতার তথ্য মনে রাখা: ফিরে এলে সঙ্গে সঙ্গে দেখায়, পেছনে নতুন করে আনে (ফাঁকা লোডিং আসে না)
const STICK = new Map();
const STICK_DAY = { d: null };
// ভাষা বদলালে মনে রাখা তথ্যের নামগুলো সঙ্গে সঙ্গে অন্য ভাষায় (নতুন করে আনার অপেক্ষা নেই)
const NM = new Map();   // খেলোয়াড় id → { en, bn }
const relocal = (x, nameKeyed) => {
  const bn = curLang() === "bn";
  if (nameKeyed && x && typeof x === "object" && !Array.isArray(x)) return Object.fromEntries(Object.entries(x).map(([id, v]) => { const n = NM.get(id); return [id, n ? (bn && n.bn ? n.bn : n.en) : v]; }));
  if (Array.isArray(x)) return x.map((y) => relocal(y));
  if (!x || typeof x !== "object" || Object.getPrototypeOf(x) !== Object.prototype) return x;
  const o = {};
  for (const k in x) o[k] = x[k] && typeof x[k] === "object" ? relocal(x[k]) : x[k];
  for (const k of ["name", "venue", "place"]) if (o[k + "_bn"]) o[k] = bn ? o[k + "_bn"] : o[k + "_en"] || o[k];
  return o;
};
export const stick = (k, v) => STICK.set(k, v);
export function useStick(key, init) {
  const k = key;
  const [v, setV] = useState(() => (STICK.has(k) ? relocal(STICK.get(k), /names/.test(k)) : init));
  const set = useCallback((x) => setV((old) => { const nv = typeof x === "function" ? x(old) : x; STICK.set(k, nv); return nv; }), [k]);
  // ভাষা বদলালে পাতা নতুন করে না খুলে জায়গাতেই নাম বদলানো
  const { lang } = useT();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setV((old) => { const nv = relocal(old, /names/.test(k)); STICK.set(k, nv); return nv; });
  }, [lang]);
  return [v, set];
}
export const lc = {
  mine: () => sb.rpc("lc_mine").then(okr),
  onDay: (day) => {
    const [from, to] = dayRangeUTC(day).map((d) => new Date(d).toISOString());
    return sb.from("lc_matches").select(M_SEL).eq("hidden", false)
      .or(`and(scheduled_at.gte.${from},scheduled_at.lt.${to}),and(scheduled_at.is.null,created_at.gte.${from},created_at.lt.${to})`)
      .order("scheduled_at", { ascending: true, nullsFirst: false }).limit(200).then(okr);
  },
  live: () => sb.from("lc_matches").select(M_SEL).eq("status", "live").eq("hidden", false).order("updated_at", { ascending: false }).limit(30).then(okr),
  recent: () => sb.from("lc_matches").select(M_SEL).eq("status", "done").eq("hidden", false).order("scheduled_at", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).limit(10).then(okr),
  match: (id) => sb.from("lc_matches").select(M_SEL).eq("id", id).maybeSingle().then(okr),
  balls: (id) => sb.from("lc_balls").select("seq,data").eq("match_id", id).order("seq").then(okr),
  // ম্যাচ (বা id) ধরে বল; অন্য অ্যাপ থেকে আনা স্কোরকার্ডের ম্যাচে বল নেই, তাই সেগুলো চাওয়া হয় না
  ballsOf: async (list) => {
    const ids = (list || []).filter((x) => typeof x === "string" || !x.card).map((x) => (typeof x === "string" ? x : x.id));
    if (!ids.length) return [];
    const out = [];
    for (let i = 0; i < ids.length; i += 40) out.push(...okr(await sb.from("lc_balls").select("match_id,seq,data").in("match_id", ids.slice(i, i + 40)).order("seq").limit(20000)));
    return out;
  },
  players: async (ids) => {
    const u = [...new Set(ids.filter(Boolean))];
    return u.length ? okr(await sb.from("lc_players").select("id,name,name_bn,user_id,created_by").in("id", u)) : [];
  },
  can: (scope, id, min = "scorer") => sb.rpc("lc_can", { p_scope: scope, p_id: id, p_min: min }).then(okr).catch(() => false),
  team: (id) => sb.from("lc_teams").select("*").eq("id", id).maybeSingle().then(okr),
  teamByCode: (code) => sb.from("lc_teams").select("*").eq("code", String(code).toUpperCase().trim()).maybeSingle().then(okr),
  members: (tid) => sb.from("lc_team_players").select("player:lc_players(id,name,user_id)").eq("team_id", tid).then(okr).then((r) => r.map((x) => x.player).filter(Boolean)),
  children: (tid) => sb.from("lc_teams").select("id,name,name_bn").eq("parent_id", tid).eq("hidden", false).then(okr).catch(() => []),
  teamMatches: (tid) => sb.from("lc_matches").select(M_SEL).or([].concat(tid).map((x) => `team_a.eq.${x},team_b.eq.${x}`).join(",")).eq("hidden", false).order("scheduled_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(500).then(okr),
  tours: () => sb.from("lc_tournaments").select("*").eq("hidden", false).order("created_at", { ascending: false }).limit(100).then(okr),
  tourCounts: (ids) => ids.length ? sb.from("lc_matches").select("tournament_id,status").in("tournament_id", ids).then(okr) : Promise.resolve([]),
  seasons: (t) => (t?.series ? sb.from("lc_tournaments").select("id,name,name_bn,season,created_at").eq("series", t.series).order("created_at").then(okr) : Promise.resolve(t ? [t] : [])),
  tour: (id) => sb.from("lc_tournaments").select("*").eq("id", id).maybeSingle().then(okr),
  tourByCode: (code) => sb.from("lc_tournaments").select("*").eq("code", String(code).toUpperCase().trim()).maybeSingle().then(okr),
  tourTeams: (id) => sb.from("lc_tournament_teams").select(`grp, team:lc_teams(${TEAM_SEL})`).eq("tournament_id", id).then(okr).then((r) => r.filter((x) => x.team)),
  tourMatches: (id) => sb.from("lc_matches").select(M_SEL).eq("tournament_id", id).order("scheduled_at", { ascending: true, nullsFirst: false }).order("created_at").then(okr),
  newTeam: (name, place) => sb.from("lc_teams").insert({ name: name.trim().slice(0, 60), place: place?.trim() || null }).select("*").single().then(okr),
  newPlayer: (name) => sb.from("lc_players").insert({ name: name.trim().slice(0, 60) }).select("id,name,name_bn,user_id,created_by").single().then(okr),
  addMember: (tid, pid) => sb.from("lc_team_players").insert({ team_id: tid, player_id: pid }).then(okr),
  rpc: (fn, args) => sb.rpc(fn, args).then(okr),
};
export const nameMap = (list) => Object.fromEntries((list || []).map((p) => { NM.set(p.id, { en: p.name_en || p.name, bn: p.name_bn || null }); return [p.id, p.name]; }));

// ── ছবি: দলের লোগো, টুর্নামেন্টের লোগো, খেলোয়াড়ের ছবি ──
// তালিকার সাথে না এনে আলাদা করে, একসাথে কয়েকটা (ফোনে জমা থাকে); ছবির কলাম না থাকলে চুপচাপ ছবি ছাড়াই চলে
const IMG = { team: new Map(), tour: new Map(), player: new Map() };
const imgWait = { team: new Set(), tour: new Set(), player: new Set() };
const imgSubs = new Set();
let imgTimer = null;
function imgFlush() {
  imgTimer = null;
  for (const kind of ["team", "tour", "player"]) {
    const ids = [...imgWait[kind]]; imgWait[kind].clear();
    if (!ids.length) continue;
    const done = (map) => { for (const id of ids) IMG[kind].set(id, map[id] || null); imgSubs.forEach((f) => f()); };
    if (kind === "player") sb.rpc("lc_photos", { p_ids: ids }).then(({ data }) => done(data || {})).catch(() => done({}));
    else sb.from(kind === "team" ? "lc_teams" : "lc_tournaments").select("id,logo").in("id", ids)
      .then(({ data }) => done(Object.fromEntries((data || []).map((x) => [x.id, x.logo])))).catch(() => done({}));
  }
}
export function useImgs(kind, ids) {
  const [, tick] = useState(0);
  const key = (ids || []).filter(Boolean).join(",");
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    imgSubs.add(f);
    let need = false;
    for (const id of (ids || []).filter(Boolean)) if (!IMG[kind].has(id)) { imgWait[kind].add(id); need = true; }
    if (need && !imgTimer) imgTimer = setTimeout(imgFlush, 40);
    return () => { imgSubs.delete(f); };
  }, [kind, key]);
  return (id) => IMG[kind].get(id) || null;
}
export const setImg = (kind, id, url) => { IMG[kind].set(id, url); imgSubs.forEach((f) => f()); };
// ছবি বা নামের প্রথম অক্ষর
export function Pic({ kind, id, name, size = 32, round = kind === "player" }) {
  const get = useImgs(kind, [id]);
  const src = get(id);
  const st = { width: size, height: size, borderRadius: round ? "50%" : Math.round(size * 0.28), fontSize: Math.round(size * 0.44) };
  return src ? <img className="lc-pic" src={src} alt="" style={st} /> : <i className={"lc-pic lc-pic-fb k-" + kind} style={st}>{(name || "?").trim().slice(0, 1)}</i>;
}
// ছবি ছোট করা (১৬০×১৬০, মাঝখান থেকে বর্গ)
function shrink(file, S = 160) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = S;
      const m = Math.min(img.width, img.height), x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, S, S);
      x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("img")); };
    img.src = url;
  });
}
// ছবির ওপর ছোট ক্যামেরা বোতাম: বেছে নিলে ছোট করে সেভ
export function PicEdit({ kind, id, name, size = 72, toast }) {
  const { L } = useL();
  const [busy, setBusy] = useState(false);
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setBusy(true);
    try {
      const d = await shrink(f);
      let error;
      if (kind === "player") { const r = await lc.rpc("lc_set_player_photo", { p_player: id, p_photo: d }); if (!r?.ok) error = r?.error || "x"; }
      else ({ error } = await sb.from(kind === "team" ? "lc_teams" : "lc_tournaments").update({ logo: d }).eq("id", id));
      if (error) throw error;
      setImg(kind, id, d); toast?.(L("ছবি সেভ হয়েছে", "Photo saved"));
    } catch { toast?.(L("ছবি সেভ করা গেল না", "Couldn't save the photo"), 3000); }
    setBusy(false);
  }
  return (
    <label className="lc-picedit" style={{ width: size, height: size }} aria-label={L("ছবি দিন", "Add photo")}>
      <Pic kind={kind} id={id} name={name} size={size} />
      <span className="lc-cam">{busy ? "…" : <svg viewBox="0 0 24 24"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>}</span>
      <input type="file" accept="image/*" onChange={pick} hidden />
    </label>
  );
}

// ── বড় মুহূর্ত: চার, ছক্কা, আউট (পর্দাজুড়ে ঝলক + শব্দ) ──
const FX_MS = { four: 1900, six: 2500, out: 2000, win: 3600 };
export function useFx() {
  const [fx, setFx] = useState(null);
  const fire = (kind) => {
    if (!kind) return;
    play(kind);
    if (!FX_MS[kind]) return;
    const k = Date.now();
    setFx({ kind, k });
    setTimeout(() => setFx((x) => (x && x.k === k ? null : x)), FX_MS[kind]);
    // ছক্কা, আউট আর জয়ে পর্দা কেঁপে ওঠে
    if (kind !== "four" && !matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const amp = kind === "six" ? 7 : kind === "out" ? 9 : 5;
      document.getElementById("root")?.animate?.([0, 1, 2, 3, 4, 5, 6].map((i) => ({ transform: i === 6 ? "none" : `translate(${(i % 2 ? -1 : 1) * amp * (1 - i / 6)}px, ${(i % 3 - 1) * amp * 0.5 * (1 - i / 6)}px)` })), { duration: 420, delay: kind === "out" ? 60 : 120, easing: "ease-out" });
    }
  };
  return [fx, fire];
}
// কনফেটি/ঝলকের কণা: প্রতিবার নতুন এলোমেলো
const FX_COL = { four: ["#22c55e", "#facc15", "#ffffff", "#16a34a"], six: ["#a855f7", "#facc15", "#f472b6", "#ffffff", "#38bdf8"], out: ["#ef4444", "#ffffff", "#fca5a5", "#7f1d1d"], win: ["#facc15", "#f59e0b", "#ffffff", "#22c55e", "#ef4444", "#38bdf8", "#a855f7"] };
function fxParts(kind) {
  const n = kind === "win" ? 70 : kind === "six" ? 56 : kind === "four" ? 40 : 30, col = FX_COL[kind];
  return Array.from({ length: n }, (_, i) => {
    const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 45;
    return { x: kind === "win" ? `${Math.random() * 100 - 50}vw` : `${Math.cos(a) * d}vmin`, y: kind === "win" ? `${-60 - Math.random() * 40}vh` : `${Math.sin(a) * d}vmin`, r: `${Math.random() * 720 - 360}deg`, dl: `${(kind === "win" ? Math.random() * 1.2 : Math.random() * 0.15) + (kind === "out" ? 0.15 : 0.05)}s`, c: col[i % col.length], w: 6 + Math.random() * 8, h: kind === "out" ? 4 + Math.random() * 10 : 4 + Math.random() * 6, rd: i % 3 === 0 ? "50%" : "2px" };
  });
}
export function Confetti({ k, kind = "six" }) {
  const parts = useMemo(() => fxParts(kind), [k]);
  return <div className="lc-fx-parts">{parts.map((p, i) => <i key={i} style={{ "--x": p.x, "--y": p.y, "--r": p.r, "--dl": p.dl, background: p.c, width: p.w, height: p.h, borderRadius: p.rd }} />)}</div>;
}
export function FxOverlay({ fx }) {
  const { L } = useL();
  const parts = useMemo(() => (fx ? fxParts(fx.kind) : []), [fx?.k]);
  if (!fx) return null;
  const k = fx.kind;
  const t = { four: L("চার!", "FOUR!"), six: L("ছক্কা!", "SIX!"), out: L("আউট!", "OUT!"), win: L("জয়!", "WIN!") }[k];
  const sub = { four: L("সোজা বাউন্ডারিতে", "to the rope"), six: L("মাঠের বাইরে!", "out of the park!"), out: L("উইকেট পড়ল", "wicket falls"), win: L("ম্যাচ শেষ", "match over") }[k];
  return (
    <div key={fx.k} className={"lc-fx fx-" + k} aria-hidden="true">
      <div className="lc-fx-flash" />
      {(k === "six" || k === "win") && <div className="lc-fx-rays" />}
      <div className="lc-fx-burst" />
      <div className="lc-fx-ring" /><div className="lc-fx-ring r2" />
      {k === "four" && <div className="lc-fx-ball b4"><i /></div>}
      {k === "six" && <div className="lc-fx-ball b6"><i /></div>}
      {k === "out" && (
        <svg className="lc-fx-stumps" viewBox="0 0 120 140">
          <g className="st s1"><rect x="22" y="30" width="10" height="105" rx="4" /></g>
          <g className="st s2"><rect x="55" y="30" width="10" height="105" rx="4" /></g>
          <g className="st s3"><rect x="88" y="30" width="10" height="105" rx="4" /></g>
          <rect className="bail b1" x="24" y="22" width="36" height="7" rx="3.5" />
          <rect className="bail b2" x="60" y="22" width="36" height="7" rx="3.5" />
        </svg>
      )}
      {k === "win" && <svg className="lc-fx-trophy" viewBox="0 0 64 64"><defs><linearGradient id="fxtg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fde68a" /><stop offset=".55" stopColor="#f59e0b" /><stop offset="1" stopColor="#b45309" /></linearGradient></defs><path d="M18 8h28v12c0 9-6 16-14 16S18 29 18 20z" fill="url(#fxtg)" /><path d="M18 12H9c0 8 4 13 10 14M46 12h9c0 8-4 13-10 14" fill="none" stroke="#f59e0b" strokeWidth="3.5" /><rect x="28" y="36" width="8" height="10" fill="#d97706" /><rect x="20" y="46" width="24" height="8" rx="2" fill="url(#fxtg)" /><path d="M26 14l2 6M24 16" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" /></svg>}
      <div className="lc-fx-parts">{parts.map((p, i) => <i key={i} style={{ "--x": p.x, "--y": p.y, "--r": p.r, "--dl": p.dl, background: p.c, width: p.w, height: p.h, borderRadius: p.rd }} />)}</div>
      <div className="lc-fx-t"><span data-t={t}>{t}</span><small>{sub}</small></div>
    </div>
  );
}
export function SoundBtn() {
  const { L } = useL();
  const [on, setOn] = useState(soundOn());
  return (
    <button className="lc-snd" onClick={() => { setSound(!on); setOn(!on); if (!on) play("run"); }} aria-label={L("শব্দ", "Sound")}>
      {on ? <svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>
        : <svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="m17 9 5 6M22 9l-5 6" /></svg>}
    </button>
  );
}

// কণ্ঠে ঘোষণা চালু/বন্ধ (চার, ছক্কা, আউট, ওভার শেষ, ফল বাংলায় বলে)
export function VoiceBtn() {
  const { L } = useL();
  const [on, setOn] = useState(voiceOn());
  if (!voiceOk()) return null;
  const click = () => {
    const v = !on; setVoice(v); setOn(v);
    if (v) speak(bnVoice() ? "কণ্ঠে ঘোষণা চালু হলো" : "Voice commentary on", bnVoice() ? "bn" : "en"); else stopVoice();
  };
  return (
    <button className={"lc-snd lc-voice" + (on ? " on" : "")} onClick={click} aria-pressed={on} aria-label={L("কণ্ঠে ঘোষণা", "Voice commentary")} title={L("কণ্ঠে ঘোষণা", "Voice commentary")}>
      <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />{!on && <path d="M4 4l16 16" />}</svg>
    </button>
  );
}

// ছোট সহায়ক
export function useL() {
  const { lang } = useT();
  const bn = lang === "bn";
  return { lang, bn, L: (b, e) => (bn ? b : e), N: (n) => bnNum(n, lang) };
}
export const tName = (t) => t?.short || t?.name || "";
export const sideName = (m, s) => (s === "a" ? m?.a?.name : m?.b?.name) || "";
const missingDb = (e) => /lc_|relation|function .* does not exist|schema cache/i.test(String(e?.message || e));

// ── মূল ঢোকার পথ: ঠিকানা দেখে পাতা ──
export function LocalPage({ user, goProfile, toast }) {
  const parts = window.location.pathname.split("/").filter(Boolean);   // ["local", "m", id, "score"]
  const [, k, id, sub] = parts;
  if (DEMO) return <div className="sec"><div className="card empty">ডেমো মোডে লোকাল ক্রিকেট নেই</div></div>;
  const P = { user, goProfile, toast };
  let page;
  if (k === "m" && id && sub === "score") page = <ScorePage key={id} id={id} {...P} />;
  else if (k === "m" && id && sub === "start") page = <StartMatch key={id} id={id} {...P} />;
  else if (k === "m" && id) page = <MatchView key={id} id={id} {...P} />;
  else if (k === "join" && id) page = <JoinInvite key={id} token={id} {...P} />;
  else if (k === "paddle" && id) page = <JoinPaddle key={id} token={id} {...P} />;
  else if (k === "new") page = <NewMatch {...P} />;
  else if (k === "t" && id) page = <TourPage key={id} id={id} {...P} />;
  else if (k === "team" && id) page = <TeamPage key={id} id={id} {...P} />;
  else if (k === "p" && id) page = <PlayerPage key={id} id={id} {...P} />;
  else if (k === "new-tournament") page = <NewTour {...P} />;
  else if (k === "tournaments") page = <TourList {...P} />;
  else if (k === "score") page = <ScoreHub {...P} />;
  else if (k === "stats") page = <StatsPage {...P} />;
  else if (k === "compare") page = <ComparePage {...P} />;
  else if (k === "sync") page = <SyncPage {...P} />;
  else page = <LocalHome {...P} />;
  return <div className="lc"><Suspense fallback={<Loading />}>{page}</Suspense></div>;
}

// প্রফেশনাল | লোকাল (ম্যাচ পাতার ওপরে)
export function ProLocal({ on }) {
  const { L } = useL();
  return (
    <div className="seg lc-pl">
      <button className={on === "pro" ? "on" : ""} onClick={() => on !== "pro" && lgo("/")}>{L("প্রফেশনাল", "Pro")}</button>
      <button className={on === "local" ? "on" : ""} onClick={() => on !== "local" && lgo("/local")}>{L("লোকাল", "Local")}</button>
    </div>
  );
}

export function Back({ to }) {
  return <button className="lc-back" onClick={() => (history.state?.inApp ? history.back() : lgo(to || "/local"))} aria-label="back">←</button>;
}

function NeedLogin({ goProfile, text }) {
  const { L } = useL();
  return (
    <div className="card lc-need">
      <p>{text || L("ম্যাচ বা টুর্নামেন্ট খুলতে, স্কোর তুলতে বা দলে যোগ দিতে লগইন করুন। আলাদা কোনো নিবন্ধন লাগবে না।", "Log in to create matches, score or join teams.")}</p>
      <button className="btn block" onClick={goProfile}>{L("লগইন / রেজিস্ট্রেশন", "Log in / Sign up")}</button>
    </div>
  );
}

// ── ম্যাচের কার্ড (তালিকায়) ──
// ম্যাচের ধরন: টুর্নামেন্টের ছোট নাম (Syndicate Premier League → SPL), নইলে ফ্রেন্ডলি
// মৌসুমের নাম ভাষা অনুযায়ী অঙ্কে ("১" ইংরেজিতে "1", "2" বাংলায় "২"); শুধু অঙ্ক না হলে যেমন আছে
export const sn = (v, N) => { if (!v) return ""; const a = String(v).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)); return /^\d+$/.test(a) ? N(+a) : v; };
const LET_BN = { A: "এ", B: "বি", C: "সি", D: "ডি", E: "ই", F: "এফ", G: "জি", H: "এইচ", I: "আই", J: "জে", K: "কে", L: "এল", M: "এম", N: "এন", O: "ও", P: "পি", Q: "কিউ", R: "আর", S: "এস", T: "টি", U: "ইউ", V: "ভি", W: "ডব্লিউ", X: "এক্স", Y: "ওয়াই", Z: "জেড" };
// টুর্নামেন্টের ছোট নাম: ৩+ শব্দ হলে ইংরেজি নামের আদ্যক্ষর (SPL); বাংলায় উচ্চারণে (এসপিএল)
export const tourShort = (t, lang) => {
  const nm = typeof t === "string" ? t : t?.name_en || t?.name || "";
  const w = nm.split(/\s+/).filter(Boolean);
  if (w.length < 3) return typeof t === "string" ? t : t?.name || nm;
  const ab = w.map((x) => x[0]).join("").toUpperCase();
  return lang === "bn" && /^[A-Z]+$/.test(ab) ? [...ab].map((c) => LET_BN[c]).join("") : ab;
};
function MatchTag({ m }) {
  const { L } = useL();
  const test = !m.tour && m.settings?.format === "test";
  return (
    <span className={"lc-type" + (m.tour ? "" : test ? " ts" : " fr")} title={m.tour?.name}>
      {m.tour
        ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3M17 6h2.5a2.5 2.5 0 0 1-2.6 3M12 13v4M8.5 20h7M10 17h4" /></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5" /><circle cx="16.8" cy="9" r="2.6" /><path d="M16.5 14.6c2.3.1 4 1.6 4.5 4.4" /></svg>}
      {m.tour ? tourShort(m.tour, L("bn", "en")) : test ? L("টেস্ট", "Test") : L("ফ্রেন্ডলি", "Friendly")}
    </span>
  );
}
export function MatchCard({ m, inTour, season, onDate }) {
  const { L, N, lang } = useL();
  const s = m.summary || {};
  const row = (side) => {
    const t = side === "a" ? m.a : m.b, sc = s[side];
    return (
      <div className="lc-mc-row">
        <b className="lc-mc-tn"><Pic kind="team" id={t?.id} name={t?.name} size={22} />{t?.name || "—"}</b>
        <span>{sc ? (sc.t ? N(sc.t) : <>{N(sc.r)}/{N(sc.w)} <small className="muted">({N(sc.o)})</small></>) : ""}</span>
      </div>
    );
  };
  const st = m.status;
  const res = s.res ? resultText(s.res, (x) => tName(x === "a" ? m.a : m.b), lang) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Match abandoned") : "";
  return (
    <button className="card lc-mc" onClick={() => lgo(`/local/m/${m.id}`)}>
      <div className="lc-mc-top">
        {inTour
          ? <span className="lc-mc-k">{season && <span className="lc-type sn">{L(`মৌসুম ${season}`, `Season ${season}`)}</span>}<span className="muted">{[stageName(m.stage, lang), m.scheduled_at && new Date(m.scheduled_at).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ")}</span></span>
          : <span className="lc-mc-k"><MatchTag m={m} /><span className="muted">{[m.tour?.name, stageName(m.stage, lang)].filter(Boolean).join(" · ")}</span></span>}
        {st === "live" ? <span className="lc-live">{L("লাইভ", "LIVE")}</span> : st === "scheduled" && onDate ? <span role="button" tabIndex={0} className="tf-dchip" onClick={(e) => { e.stopPropagation(); onDate(m); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onDate(m); } }}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>{m.scheduled_at ? when(m.scheduled_at, lang) : L("তারিখ দিন", "Set date")}</span> : st === "scheduled" ? <span className="muted">{m.scheduled_at ? when(m.scheduled_at, lang) : L("শুরু হয়নি", "Not started")}</span> : null}
      </div>
      {row("a")}{row("b")}
      {res && <div className="lc-mc-res">{res}</div>}
    </button>
  );
}
const when = (iso, lang) => `${new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" })}, ${clockText(iso, lang)}`;

// ═════════ লোকাল হোম: ফুটবলের মতো তারিখের সারি, দিনের ম্যাচ টুর্নামেন্ট ধরে ═════════
function LocalHome({ user, goProfile, toast }) {
  const { L, N, lang } = useL();
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [list, setList] = useStick("home:list", null);
  const [live, setLive] = useStick("home:live", null);
  const [liveOn, setLiveOn] = useState(false);
  const [err, setErr] = useState(null);
  const [code, setCode] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [recent, setRecent] = useStick("home:recent", null);
  useEffect(() => { lc.recent().then(setRecent).catch(() => setRecent([])); }, []);
  useEffect(() => {
    let a = true;
    if (day !== STICK_DAY.d) { setList(null); STICK_DAY.d = day; }
    const load = () => {
      lc.onDay(day).then((r) => a && setList(r)).catch((e) => { if (a) { setList([]); setErr(e); } });
      lc.live().then((r) => a && setLive(r)).catch(() => a && setLive([]));
    };
    load();
    const iv = setInterval(() => !document.hidden && load(), 20000);
    return () => { a = false; clearInterval(iv); };
  }, [day]);

  async function go(e) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length < 4) return;
    const t = await lc.tourByCode(c).catch(() => null);
    if (t) return lgo(`/local/t/${t.id}`);
    if (!user) return goProfile();
    const r = await lc.rpc("lc_join_team", { p_code: c }).catch(() => null);
    if (r?.ok) { toast(L(`"${r.team.name}" দলে যোগ দিয়েছেন`, `Joined ${r.team.name}`)); lgo(`/local/team/${r.team.id}`); }
    else toast(L("এই কোডে কোনো দল বা টুর্নামেন্ট পাওয়া যায়নি", "No team or tournament with this code"), 3000);
  }
  const shown = liveOn ? live || [] : list;
  const nLive = (live || []).length;
  const wide = useWide();
  return (
    <div className={wide ? "lch-grid" : undefined}>
    <div className="lch-main">
      <DateStrip day={day} setDay={(d) => { setLiveOn(false); setDay(d); }} />
      <div className="lc-bar">
        <button className={"chip" + (!liveOn ? " on" : "")} onClick={() => setLiveOn(false)}>{L("সব", "All")}</button>
        <button className={"chip lc-livechip" + (liveOn ? " on" : "")} onClick={() => setLiveOn(true)}><i />{L("লাইভ", "Live")} {nLive ? N(nLive) : ""}</button>
        <span className="lc-bar-sp" />
        <button className="lc-act" onClick={() => (user ? lgo("/local/new") : goProfile())} aria-label={L("নতুন ম্যাচ", "New match")}>+ {L("ম্যাচ", "Match")}</button>
        <button className="lc-act ghost" onClick={() => setJoinOpen((x) => !x)}>{L("কোড", "Code")}</button>
      </div>
      {joinOpen && (
        <form className="sec lc-code" onSubmit={go}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={L("দল বা টুর্নামেন্টের কোড", "Team or tournament code")} maxLength={8} autoFocus autoCapitalize="characters" />
          <button className="btn">{L("যান", "Go")}</button>
        </form>
      )}
      {err && missingDb(err) && <div className="sec"><div className="card empty">{L("লোকাল ক্রিকেট এখনো চালু হয়নি।", "Local cricket isn't set up yet.")}</div></div>}
      <AuctionBanner lang={lang} onOpen={(p) => lgo(p)} />
      <div className="sec">
        <div className="sec-h"><h2>{liveOn ? L("এখন চলছে", "Live now") : dayTitle(day, L, N)}</h2></div>
        {shown === null ? <div className="card"><div className="spin" /></div> : shown.length ? <TourGroups list={shown} /> : (
          <div className="lc-none">
            <span>{liveOn ? L("এই মুহূর্তে কোনো ম্যাচ চলছে না", "No match is live right now") : L("এই দিনে কোনো ম্যাচ নেই", "No matches on this day")}</span>
            {!liveOn && <button className="link" onClick={() => (user ? lgo("/local/new") : goProfile())}>{L("ম্যাচ শুরু করুন ›", "Start a match ›")}</button>}
          </div>
        )}
      </div>
      <div className="sec lc-links">
        <button className="card lc-link" onClick={() => lgo("/local/stats")}><TrophyIcon /><span>{L("র‍্যাংকিং", "Rankings")}</span></button>
        <button className="card lc-link" onClick={() => (user ? lgo("/local/score") : goProfile())}><svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V2.8h6V4M9 12.5h6M12 9.5v6" /></svg><span>{L("আমার ম্যাচ ও স্কোর", "My matches")}</span></button>
        <button className="card lc-link" onClick={() => (user ? lgo("/local/new-tournament") : goProfile())}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg><span>{L("টুর্নামেন্ট খুলুন", "New tournament")}</span></button>
        {user && <button className="card lc-link" onClick={() => lgo("/local/sync")}><svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="3.2" /><circle cx="16" cy="9" r="3.2" /><path d="M3 20c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M11 20c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6" /></svg><span>{L("খেলোয়াড় মেলান", "Match players")}</span></button>}
      </div>
      {!liveOn && recent === null && <div className="sec"><div className="skel-block tall" aria-hidden="true"><i /><i /><i /><i className="s" /><i /><i className="s" /></div></div>}
      {!liveOn && recent?.length > 0 && (
        <div className="sec">
          <div className="sec-h"><h2>{L("সাম্প্রতিক ফল", "Recent results")}</h2></div>
          <div className="card lc-grp">{recent.filter((m) => !(shown || []).some((x) => x.id === m.id)).map((m) => <LcRow key={m.id} m={m} dated />)}</div>
        </div>
      )}
    </div>
    {wide && <LocalSide user={user} goProfile={goProfile} />}
    </div>
  );
}
// ডেস্কটপ (১১০০px+): ডান পাশের কলাম
function useWide() {
  const q = "(min-width: 1100px)";
  const [w, setW] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(q).matches);
  useEffect(() => { const mq = window.matchMedia?.(q); if (!mq) return; const f = () => setW(mq.matches); mq.addEventListener?.("change", f); return () => mq.removeEventListener?.("change", f); }, []);
  return w;
}
function LocalSide({ user, goProfile }) {
  const { L, N } = useL();
  const [tours, setTours] = useStick("side:tours", null);
  const [items, setItems] = useStick("side:items", null);
  const [names, setNames] = useStick("side:names", {});
  const [k, setK] = useState("bat");
  useEffect(() => {
    if (!tours) (async () => {
      const ts = await lc.tours();
      const ms = await lc.tourCounts(ts.slice(0, 40).map((t) => t.id));
      const c = {};
      for (const m of ms) { const x = (c[m.tournament_id] ||= { live: 0, open: 0, n: 0 }); x.n++; if (m.status === "live") x.live++; else if (m.status !== "done" && m.status !== "abandoned") x.open++; }
      setTours(ts.slice(0, 40).map((t) => ({ t, ...(c[t.id] || { live: 0, open: 0, n: 0 }) }))
        .filter((x) => x.live || x.open || Date.now() - new Date(x.t.created_at) < 45 * 864e5)
        .sort((a, b) => b.live - a.live || b.open - a.open || new Date(b.t.created_at) - new Date(a.t.created_at)).slice(0, 5));
    })().catch(() => setTours([]));
    if (!items) (async () => {
      const ms = okr(await sb.from("lc_matches").select(M_SEL).eq("status", "done").eq("hidden", false).order("updated_at", { ascending: false }).limit(80));
      const bb = await lc.ballsOf(ms);
      setItems(ms.map((m) => ({ m, st: compute(m, bb.filter((b) => b.match_id === m.id)) })));
      lc.players(ms.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames(nameMap(ps)));
    })().catch(() => setItems([]));
  }, []);
  const top = useMemo(() => {
    if (!items?.length) return null;
    const ps = [...rankings(items).players.values()];
    return {
      bat: ps.filter((p) => p.r > 0).sort((a, b) => b.r - a.r || a.b - b.b).slice(0, 5).map((p) => ({ id: p.id, v: N(p.r), sub: L(`${N(p.inns)} ইনিংস`, `${p.inns} inns`) })),
      bowl: ps.filter((p) => p.w > 0).sort((a, b) => b.w - a.w || a.rc - b.rc).slice(0, 5).map((p) => ({ id: p.id, v: N(p.w), sub: L(`${N(p.rc)} রান দিয়ে`, `${p.rc} runs`) })),
    };
  }, [items, N, L]);
  const list = top?.[k] || [];
  useImgs("player", list.map((x) => x.id));
  return (
    <aside className="lch-side">
      <div className="side-card lch-card">
        <div className="lch-h"><b>{L("চলমান টুর্নামেন্ট", "Tournaments")}</b><button className="link" onClick={() => lgo("/local/tournaments")}>{L("সব", "All")} ›</button></div>
        {tours === null ? <div className="spin" /> : !tours.length ? <p className="muted lc-note">{L("এখন কোনো টুর্নামেন্ট চলছে না", "No tournament running")}</p> : tours.map(({ t, live, open, n }) => (
          <button key={t.id} className="lch-row" onClick={() => lgo(`/local/t/${t.id}`)}>
            <Pic kind="tour" id={t.id} name={t.name} size={34} round={false} />
            <span className="lch-nm"><b>{t.name}</b><small className="muted">{live ? <em className="lch-live"><i />{L(`${N(live)}টি ম্যাচ লাইভ`, `${live} live`)}</em> : open ? L(`${N(open)}টি ম্যাচ বাকি`, `${open} to play`) : L(`${N(n)}টি ম্যাচ`, `${n} matches`)}</small></span>
          </button>
        ))}
      </div>
      <div className="side-card lch-card">
        <div className="lch-h"><b>{L("সেরা খেলোয়াড়", "Top players")}</b><button className="link" onClick={() => lgo("/local/stats")}>{L("র‍্যাংকিং", "Rankings")} ›</button></div>
        <div className="lch-seg">{[["bat", L("সর্বোচ্চ রান", "Most runs")], ["bowl", L("সর্বোচ্চ উইকেট", "Most wickets")]].map(([x, l]) => <button key={x} className={k === x ? "on" : ""} onClick={() => setK(x)}>{l}</button>)}</div>
        {items === null ? <div className="spin" /> : !list.length ? <p className="muted lc-note">{L("শেষ হওয়া ম্যাচ থেকে তালিকা তৈরি হবে", "Appears after finished matches")}</p> : list.map((x, j) => (
          <button key={x.id} className="lch-row" onClick={() => lgo(`/local/p/${x.id}`)}>
            <span className={"lch-rk" + (j === 0 ? " g" : "")}>{N(j + 1)}</span>
            <Pic kind="player" id={x.id} name={names[x.id] || "?"} size={30} />
            <span className="lch-nm"><b>{names[x.id] || "…"}</b><small className="muted">{x.sub}</small></span>
            <b className="lch-v">{x.v}</b>
          </button>
        ))}
        <small className="muted lch-foot">{L("সাম্প্রতিক ৮০টি ম্যাচ থেকে", "From the last 80 matches")}</small>
      </div>
      <button className="side-card side-ask lch-cta" onClick={() => (user ? lgo("/local/new") : goProfile())}>
        <b>{L("আপনার মাঠের ম্যাচ স্কোর করুন", "Score your local match")}</b>
        <span className="muted">{L("বল বাই বল স্কোর, লাইভ লিংক, স্কোরকার্ড আর খেলোয়াড়ের পরিসংখ্যান, সব বিনা খরচে।", "Ball-by-ball scoring, live link, scorecard and player stats, free.")}</span>
        <span className="side-go">{L("ম্যাচ শুরু করুন", "Start a match")} →</span>
      </button>
    </aside>
  );
}
const dayTitle = (day, L, N) => {
  const t = dayKey(new Date()), d = new Date(day + "T00:00:00+06:00");
  const diff = Math.round((d - new Date(t + "T00:00:00+06:00")) / 86400000);
  if (diff === 0) return L("আজ", "Today");
  if (diff === -1) return L("গতকাল", "Yesterday");
  if (diff === 1) return L("আগামীকাল", "Tomorrow");
  return d.toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" });
};
// টুর্নামেন্ট ধরে ভাগ করা ম্যাচ (ফুটবলের লিগ ধরে ভাগের মতো)
function TourGroups({ list }) {
  const { L } = useL();
  const groups = [];
  for (const m of list) {
    const k = m.tour?.id || "single";
    let g = groups.find((x) => x.k === k);
    if (!g) { g = { k, tour: m.tour, ms: [] }; groups.push(g); }
    g.ms.push(m);
  }
  groups.sort((a, b) => (b.ms.some((m) => m.status === "live") - a.ms.some((m) => m.status === "live")) || (a.k === "single") - (b.k === "single"));
  return (
    <div className="lc-groups">
      {groups.map((g) => (
        <div key={g.k} className="card lc-grp">
          <button className="lc-grp-h" onClick={() => g.tour && lgo(`/local/t/${g.tour.id}`)}>
            {g.tour ? <Pic kind="tour" id={g.tour.id} name={g.tour.name} size={20} /> : <i className="lc-grp-dot" />}
            <b>{g.tour?.name || L("ফ্রেন্ডলি ম্যাচ", "Friendlies")}</b>
            {g.tour && <span className="muted">›</span>}
          </button>
          {g.ms.map((m) => <LcRow key={m.id} m={m} />)}
        </div>
      ))}
    </div>
  );
}
// এক ম্যাচের সারি: দুই দল আর স্কোর, ডানে অবস্থা
function LcRow({ m, dated }) {
  const { L, N, lang } = useL();
  const s = m.summary || {};
  const res = s.res ? resultText(s.res, (x) => tName(x === "a" ? m.a : m.b), lang) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Match abandoned") : "";
  const team = (side) => {
    const t = side === "a" ? m.a : m.b, sc = s[side], lost = s.res?.winner && s.res.winner !== side;
    return (
      <div className={"lc-row-t" + (lost ? " lost" : "")}>
        <Pic kind="team" id={t?.id} name={t?.name} size={22} />
        <span className="lc-row-n">{t?.name || "—"}</span>
        <span className="lc-row-s">{sc ? (sc.t ? N(sc.t) : <>{N(sc.r)}/{N(sc.w)} <small>({N(sc.o)})</small></>) : ""}</span>
      </div>
    );
  };
  return (
    <button className="lc-row" onClick={() => lgo(`/local/m/${m.id}`)}>
      <span className="lc-row-st">
        {m.status === "live" ? <span className="lc-live">{L("লাইভ", "LIVE")}</span>
          : m.status === "done" ? (dated && m.scheduled_at ? <span className="lc-done">{new Date(m.scheduled_at).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" })}</span> : <span className="lc-done">{L("শেষ", "FT")}</span>)
          : m.status === "abandoned" ? <span className="lc-done">{L("পরিত্যক্ত", "ABD")}</span>
          : <span className="muted">{m.scheduled_at ? new Date(m.scheduled_at).toLocaleTimeString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit" }) : ""}</span>}
        {dated ? <MatchTag m={m} /> : m.stage && <small className="muted">{stageName(m.stage, lang)}</small>}
      </span>
      <span className="lc-row-b">{team("a")}{team("b")}{res && <span className="lc-row-r">{res}</span>}</span>
    </button>
  );
}

// ═════════ ম্যাচের পাতা (দর্শক) ═════════
function MatchView({ id, user, goProfile, toast }) {
  const { L, N, lang } = useL();
  const [m, setM] = useStick("m:" + id, null);
  const [balls, setBalls] = useStick("m:balls:" + id, null);
  const [names, setNames] = useStick("m:names:" + id, {});
  const [can, setCan] = useState(false);
  const [canAdmin, setCanAdmin] = useState(false);
  const [tab, setTab] = useStick("m:tab:" + id, "sum");
  const [fx, fire] = useFx();
  const [ovOpen, setOvOpen] = useState(false);
  const [qr, setQr] = useState(false);
  const [hl, setHl] = useState(false);
  const namesRef = useRef(names); namesRef.current = names;
  const lastSeq = useRef(null);
  useEffect(() => {
    let a = true;
    const load = async () => {
      try {
        const [mm, bb] = await Promise.all([lc.match(id), lc.balls(id)]);
        if (!a) return;
        // নতুন বল এলে (দর্শকের পাতায়) চার/ছক্কা/আউটের ঝলক আর শব্দ
        const top = bb?.[bb.length - 1];
        if (lastSeq.current != null && top && top.seq > lastSeq.current) {
          fire(fxOf(top.data));
          if (voiceOn() && mm) {
            const c = callOf(mm, compute(mm, bb.slice(0, -1)), compute(mm, bb), top.data, (pid) => namesRef.current[pid] || "");
            if (c) setTimeout(() => speak(c.text, c.lang), 700);
          }
        }
        lastSeq.current = top?.seq ?? 0;
        setM(mm || false); setBalls(bb);
        if (mm) {
          const ids = [...(mm.xi?.a || []), ...(mm.xi?.b || []), mm.potm].filter(Boolean);
          const missing = ids.filter((x) => !names[x]);
          if (missing.length) lc.players(ids).then((ps) => a && setNames(nameMap(ps)));
        }
      } catch { if (a) setM((x) => x ?? false); }
    };
    load();
    const iv = setInterval(() => { if (!document.hidden && m?.status !== "done") load(); }, 8000);
    return () => { a = false; clearInterval(iv); };
  }, [id, m?.status]);
  useEffect(() => { if (user) { lc.can("match", id).then(setCan); lc.can("match", id, "admin").then(setCanAdmin); } }, [id, user?.id]);
  const st = useMemo(() => (m && balls ? compute(m, balls) : null), [m, balls]);
  // স্কোরকার্ডে থাকা সবার নাম (একাদশের বাইরের ফিল্ডার, বদলি ইত্যাদি)
  useEffect(() => {
    if (!st) return;
    const ids = new Set();
    for (const inn of st.inns) {
      for (const b of inn.batters) { ids.add(b.id); if (b.out?.f) ids.add(b.out.f); if (b.out?.bowl) ids.add(b.out.bowl); }
      for (const w of inn.bowlers) ids.add(w.id);
      for (const f of inn.fow) if (f.id) ids.add(f.id);
    }
    const miss = [...ids].filter((x) => x && typeof x === "string" && !names[x]);
    if (miss.length) lc.players(miss).then((ps) => setNames((o) => ({ ...o, ...nameMap(ps) }))).catch(() => {});
  }, [st]);
  if (m === null) return <Loading />;
  if (!m) return <><Back /><div className="sec"><div className="card empty">{L("ম্যাচটি পাওয়া যায়নি", "Match not found")}</div></div></>;
  const nm = (pid) => names[pid] || "…";
  const sideNm = (s) => sideName(m, s);
  const res = st?.result ? resultText(st.result, (s) => sideNm(s), lang) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Match abandoned") : "";
  const share = () => {
    const url = `${location.origin}/local/m/${m.id}`;
    if (navigator.share) navigator.share({ title: `${m.a?.name} বনাম ${m.b?.name}`, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => toast(L("লিংক কপি হয়েছে", "Link copied")));
  };
  const pdf = async () => {
    toast(L("PDF তৈরি হচ্ছে…", "Preparing PDF…"));
    try { const { downloadScorecard } = await import("./localPdf.js"); await downloadScorecard(m, st, names, lang, balls || []); }
    catch { toast(L("PDF তৈরি করা গেল না", "Couldn't create the PDF"), 3000); }
  };
  return (
    <>
      <FxOverlay fx={fx} />
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{m.tour ? <button className="link" onClick={() => lgo(`/local/t/${m.tour.id}`)}>{m.tour.name}</button> : L("ফ্রেন্ডলি ম্যাচ", "Friendly match")}</span>{m.status === "live" && <VoiceBtn />}<SoundBtn /></div>
      <div className="lc-board">
        <div className="lc-board-k">
          {m.status === "live" ? <span className="lc-pill live">{L("লাইভ", "LIVE")}</span> : m.status === "done" ? <span className="lc-pill">{L("ফল", "RESULT")}</span> : m.status === "abandoned" ? <span className="lc-pill">{L("পরিত্যক্ত", "ABANDONED")}</span> : <span className="lc-pill">{L("আসছে", "UPCOMING")}</span>}
          <MatchTag m={m} />
          {st?.test && m.status === "live" && <span className="lc-pill">{L(`দিন ${N(st.test.day)}`, `DAY ${st.test.day}`)}</span>}
          <span>{[stageName(m.stage, lang), m.venue, st?.test ? L(`${N(st.S.days || 1)} দিনের টেস্ট`, `${st.S.days || 1}-day match`) : st?.S?.overs ? L(`${N(st.S.overs)} ওভার`, `${st.S.overs} overs`) : null].filter(Boolean).join(" · ")}</span>
        </div>
        {["a", "b"].map((s) => {
          const inns = (st?.inns || []).filter((x) => x.bat === s && (st.test || x.i <= 2));
          const inn = inns[inns.length - 1];
          const batting = st?.cur && !st.cur.over && st.inns[st.cur.i - 1]?.bat === s;
          const prev = st?.test ? inns.slice(0, -1).map((x) => `${N(x.runs)}${x.wkts < st.maxW && x.endReason !== "dec" ? "/" + N(x.wkts) : ""}${x.endReason === "dec" ? "d" : ""}`).join(" & ") : "";
          const lost = st?.result?.winner && st.result.winner !== s;
          const tm = s === "a" ? m.a : m.b;
          return (
            <div key={s} className={"lc-board-r" + (batting ? " on" : "") + (lost ? " lost" : "")}>
              <button className="lc-board-tn" onClick={() => lgo(`/local/team/${tm?.id}`)}><Pic kind="team" id={tm?.id} name={tm?.name} size={40} /><span>{tm?.name}</span>{batting && <i className="lc-bat-dot" />}</button>
              <span className="lc-board-sc">{inn ? <>{prev ? <small className="lc-prev">{prev} &amp;</small> : null}{inn.legal && !st.test ? <small>({N(inn.oversTxt)})</small> : null}<b>{N(inn.runs)}{inn.wkts < st.maxW ? <em>/{N(inn.wkts)}</em> : null}</b></> : <small>{m.status === "live" ? L("ব্যাট করবে", "Yet to bat") : ""}</small>}</span>
            </div>
          );
        })}
        <div className="lc-board-st">
          {m.status === "scheduled" ? (m.scheduled_at ? when(m.scheduled_at, lang) : L("এখনো শুরু হয়নি", "Not started"))
            : res ? res
            : st?.test && st.cur?.lead != null && !st.cur.over && st.cur.need == null && st.inns.length > 1 ? (st.cur.lead >= 0 ? L(`${sideNm(st.inns[st.cur.i - 1]?.bat)} এগিয়ে ${N(st.cur.lead)} রানে`, `${sideNm(st.inns[st.cur.i - 1]?.bat)} lead by ${st.cur.lead}`) : L(`${sideNm(st.inns[st.cur.i - 1]?.bat)} পিছিয়ে ${N(-st.cur.lead)} রানে`, `${sideNm(st.inns[st.cur.i - 1]?.bat)} trail by ${-st.cur.lead}`))
            : st?.cur?.need != null ? <>{st.cur.superOver ? L("সুপার ওভার · ", "Super over · ") : ""}{L(`জিততে দরকার ${N(st.cur.need)} রান, ${N(st.cur.ballsLeft)} বলে`, `Need ${st.cur.need} from ${st.cur.ballsLeft} balls`)}{st.cur.dls ? <small className="lc-dls">{L(`ডাকওয়ার্থ-লুইস লক্ষ্য ${N(st.cur.target)}`, `DLS target ${st.cur.target}`)}</small> : null}</>
            : m.toss?.none ? "" : m.toss ? L(`টস জিতে ${sideNm(m.toss.won)} ${m.toss.chose === "bat" ? "ব্যাটিং" : "বোলিং"} নিয়েছে`, `${sideNm(m.toss.won)} won the toss and chose to ${m.toss.chose}`) : ""}
        </div>
      </div>
      <div className="lc-actions">
        {can && m.status === "scheduled" && <button className="btn" onClick={() => lgo(`/local/m/${m.id}/start`)}>{L("ম্যাচ শুরু করুন", "Start match")}</button>}
        {can && m.status === "live" && <button className="btn" onClick={() => lgo(`/local/m/${m.id}/score`)}>{L("স্কোর তুলুন", "Score")}</button>}
        <button className="btn ghost" onClick={share}>{L("শেয়ার", "Share")}</button>
        <button className="btn ghost" onClick={() => setQr(true)}>{L("কিউআর", "QR")}</button>
        {m.status !== "done" && m.status !== "abandoned" && <FollowBtn user={user} kind="match" id={m.id} goProfile={goProfile} toast={toast} />}
        {m.status === "done" && <button className="btn ghost" onClick={pdf}>PDF</button>}
        {m.status === "done" && st && <button className="btn ghost" onClick={() => setHl(true)}>{L("হাইলাইট কার্ড", "Highlights")}</button>}
        {can && m.status !== "done" && <button className="btn ghost" onClick={() => setOvOpen((x) => !x)} aria-expanded={ovOpen}>{L("স্ট্রিম ওভারলে", "Stream overlay")}</button>}
      </div>
      {ovOpen && <OverlayBox m={m} toast={toast} onClose={() => setOvOpen(false)} />}
      {hl && st && <HighlightSheet m={m} st={st} nm={nm} balls={balls} toast={toast} onClose={() => setHl(false)} />}
      {qr && <QrSheet bn={lang === "bn"} toast={toast} onClose={() => setQr(false)} url={`${location.origin}/local/m/${m.id}`} file={`match-${m.id.slice(0, 8)}-qr.png`}
        title={`${m.a?.name || ""} ${L("বনাম", "vs")} ${m.b?.name || ""}`} sub={m.tour?.name || (m.venue || "")} note={L("স্ক্যান করে বল-বাই-বল লাইভ স্কোর দেখুন", "Scan for ball-by-ball live score")} />}
      {m.status !== "scheduled" && st && (
        <>
          <MatchTabs m={m} st={st} balls={balls} nm={nm} tab={tab} setTab={setTab}>
            {(m.potm || m.status === "done") && <Potm m={m} st={st} balls={balls} nm={nm} canEdit={canAdmin && m.status === "done"} onSet={(p) => setM((x) => ({ ...x, ...p }))} toast={toast} />}
          </MatchTabs>
        </>
      )}
      {canAdmin && <div className="sec"><AdminBox scope="match" id={m.id} toast={toast} title={L("এই ম্যাচের অ্যাডমিন ও স্কোরার", "Match admins & scorers")} /></div>}
      {canAdmin && (
        <div className="sec">
          <DeleteButton label={L("ম্যাচ মুছে ফেলুন", "Delete match")} warn={L(`${m.a?.name} বনাম ${m.b?.name} ম্যাচটি সব স্কোরসহ মুছে যাবে। খেলোয়াড়দের ক্যারিয়ার থেকেও এই ম্যাচের হিসাব বাদ যাবে। পরে আর ফেরানো যাবে না।`, "This match and all its scores will be deleted permanently.")}
            onYes={async () => {
              const { error } = await sb.from("lc_matches").delete().eq("id", m.id);
              if (error) return toast(L("মোছা গেল না", "Couldn't delete"), 3000);
              toast(L("ম্যাচ মুছে ফেলা হয়েছে", "Match deleted"));
              lgo(m.tournament_id ? `/local/t/${m.tournament_id}` : "/local", true);
            }} />
        </div>
      )}
      {!user && m.status !== "done" && <div className="sec"><p className="muted lc-note">{L("স্কোরার হলে লগইন করুন।", "Scorer? Log in.")} <button className="link" onClick={goProfile}>{L("লগইন", "Log in")}</button></p></div>}
    </>
  );
}

// ── ম্যাচ শেষের হাইলাইট কার্ড: স্টোরির মাপে কয়েকটা ছবি, একটা একটা করে বা একসাথে শেয়ার ──
function HighlightSheet({ m, st, nm, balls, toast, onClose }) {
  const { L, lang } = useL();
  const ids = useMemo(() => { const s = new Set([m.potm]); for (const inn of st.inns) { inn.batters.forEach((b) => s.add(b.id)); inn.bowlers.forEach((b) => s.add(b.id)); } return [...s].filter(Boolean); }, [st]);
  const photo = useImgs("player", ids);
  const logo = useImgs("team", [m.a?.id, m.b?.id]);
  const [cards, setCards] = useState(null);
  const potm = m.potm || (() => { try { return autoPotm(m, balls || [], st)?.id || null; } catch { return null; } })();
  useEffect(() => {
    let a = true;
    // ছবিগুলো আসার একটু সময় দিয়ে আঁকা
    const t = setTimeout(async () => {
      try {
        const { makeHighlights } = await import("./highlights.js");
        const list = await makeHighlights({ m, st, nm, photo, logo, potm, bn: lang === "bn" });
        const withBlob = await Promise.all(list.map((x) => new Promise((ok) => x.c.toBlob((b) => ok({ k: x.k, url: x.c.toDataURL("image/jpeg", 0.85), blob: b }), "image/png"))));
        if (a) setCards(withBlob);
      } catch { if (a) setCards(false); }
    }, 700);
    return () => { a = false; clearTimeout(t); };
  }, []);
  const name = (k) => `${(m.a?.name || "a").slice(0, 12)}-${(m.b?.name || "b").slice(0, 12)}-${k}.png`.replace(/\s+/g, "-");
  const text = `${m.a?.name} ${L("বনাম", "vs")} ${m.b?.name}\n${location.origin}/local/m/${m.id}`;
  const shareAll = async () => {
    const files = cards.map((c) => new File([c.blob], name(c.k), { type: "image/png" }));
    try { if (navigator.canShare?.({ files })) { await navigator.share({ files, text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
    for (const c of cards) await shareImage(c.blob, name(c.k), text, null, lang === "bn");
    toast(L("সব ছবি ডাউনলোড হয়েছে", "All images downloaded"));
  };
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet hl-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <div className="qr-h"><b>{L("ম্যাচের হাইলাইট কার্ড", "Match highlight cards")}</b><button className="link" onClick={onClose}>{L("বন্ধ", "Close")}</button></div>
        <p className="muted lc-note">{L("ফেসবুক বা ইনস্টাগ্রাম স্টোরির মাপে। যেকোনো ছবিতে চাপলে সেটা শেয়ার হবে।", "Story-sized. Tap any card to share it.")}</p>
        <div className="hl-row">
          {cards === null ? [0, 1, 2].map((k) => <div key={k} className="hl-card wait" />)
            : cards === false ? <p className="muted">{L("ছবি তৈরি করা গেল না", "Couldn't create the cards")}</p>
            : cards.map((c) => <button key={c.k} className="hl-card" onClick={() => shareImage(c.blob, name(c.k), text, toast, lang === "bn")}><img src={c.url} alt="" /></button>)}
        </div>
        <button className="btn block" disabled={!cards} onClick={shareAll}>{L("সব একসাথে শেয়ার", "Share all")}</button>
      </div>
    </div>
  );
}

// ── নিলামের পেডল: /local/paddle/<টোকেন> → সেই দলের অনুমোদিত বিডার ──
function JoinPaddle({ token, user, goProfile }) {
  const { L } = useL();
  const [st, setSt] = useState(null);
  useEffect(() => { if (user) lc.rpc("lc_auction_join", { p_token: token }).then(setSt).catch(() => setSt({ error: "x" })); }, [user?.id, token]);
  useEffect(() => {
    if (!st?.ok) return;
    stick("t:tab:" + st.tournament, "auction");
    const k = setTimeout(() => lgo(`/local/t/${st.tournament}`, true), 1400);
    return () => clearTimeout(k);
  }, [st]);
  if (!user) return <><Back /><div className="sec"><NeedLogin goProfile={goProfile} text={L("দলের হয়ে নিলামে ডাক দিতে আগে লগইন করুন। তারপর আবার কিউআর স্ক্যান করুন বা এই পাতায় ফিরুন।", "Log in first to bid for your team, then scan the QR again.")} /></div></>;
  if (!st) return <Loading />;
  return (
    <><Back /><div className="sec"><div className="card empty">
      {st.ok ? <><b className="lc-join-ok">{L("আপনি এখন দলের বিডার", "You're now a team bidder")}</b><p className="muted">{L("নিলামের পাতা খুলছে…", "Opening the auction…")}</p></>
        : st.error === "expired" ? L("এই পেডলের মেয়াদ শেষ। হোস্টের কাছে নতুন কিউআর চেয়ে নিন।", "This paddle has expired. Ask the host for a new QR.")
        : st.error === "invalid" ? L("পেডলটি ঠিক নেই। হোস্টের কাছে নতুন কিউআর চেয়ে নিন।", "Invalid paddle. Ask the host for a new QR.")
        : L("যুক্ত করা গেল না। নিলামের ডেটাবেস হালনাগাদ হয়েছে কি না হোস্টকে জিজ্ঞেস করুন।", "Couldn't join. Try again later.")}
    </div></div></>
  );
}

// ── কিউআর আমন্ত্রণে যোগ: /local/join/<টোকেন> ──
function JoinInvite({ token, user, goProfile }) {
  const { L } = useL();
  const [st, setSt] = useState(null);   // null | {ok,...} | {error}
  useEffect(() => {
    if (!user) return;
    lc.rpc("lc_use_invite", { p_token: token }).then(setSt).catch(() => setSt({ error: "x" }));
  }, [user?.id, token]);
  useEffect(() => {
    if (!st?.ok) return;
    const to = st.scope === "match" ? `/local/m/${st.id}` : st.scope === "tournament" ? `/local/t/${st.id}` : `/local/team/${st.id}`;
    const t = setTimeout(() => lgo(to, true), 1600);
    return () => clearTimeout(t);
  }, [st]);
  if (!user) return <><Back /><div className="sec"><NeedLogin goProfile={goProfile} text={L("স্কোরার বা অ্যাডমিন হিসেবে যুক্ত হতে আগে লগইন করুন। তারপর আবার কিউআর স্ক্যান করুন বা এই পাতায় ফিরুন।", "Log in first, then scan the QR again.")} /></div></>;
  if (!st) return <Loading />;
  return (
    <>
      <Back />
      <div className="sec">
        <div className="card empty">
          {st.ok ? <><b className="lc-join-ok">{st.role === "admin" ? L("আপনি এখন অ্যাডমিন", "You're now an admin") : L("আপনি এখন স্কোরার", "You're now a scorer")}</b><p className="muted">{L("পাতা খুলছে…", "Opening…")}</p></>
            : st.error === "expired" ? L("এই আমন্ত্রণের মেয়াদ শেষ। নতুন কিউআর চেয়ে নিন।", "This invite has expired. Ask for a new QR.")
            : st.error === "invalid" ? L("আমন্ত্রণটি ঠিক নেই। নতুন কিউআর চেয়ে নিন।", "Invalid invite. Ask for a new QR.")
            : L("যুক্ত করা গেল না। পরে আবার চেষ্টা করুন।", "Couldn't join. Try again later.")}
        </div>
      </div>
    </>
  );
}

// ── ফলো: ম্যাচ বা দলের খবর ফোনে (উইকেট, ফিফটি, ইনিংস শেষ, ফল) · lc_follows, পাঠায় /api/extra?type=lcpush ──
const followCache = new Map();
function FollowBtn({ user, kind, id, goProfile, toast, small }) {
  const { L } = useL();
  const key = `${user?.id}:${kind}:${id}`;
  const [on, setOn] = useState(followCache.get(key) ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user || DEMO) { setOn(false); return; }
    if (followCache.has(key)) return;
    sb.from("lc_follows").select("target_id").eq("user_id", user.id).eq("kind", kind).eq("target_id", id).maybeSingle()
      .then(({ data, error }) => { const v = error ? false : !!data; followCache.set(key, v); setOn(v); });
  }, [key]);
  const click = async () => {
    if (!user) return goProfile?.();
    setBusy(true);
    try {
      if (on) {
        const { error } = await sb.from("lc_follows").delete().eq("user_id", user.id).eq("kind", kind).eq("target_id", id);
        if (error) throw error;
        followCache.set(key, false); setOn(false); toast(L("ফলো বন্ধ করা হয়েছে", "Unfollowed"));
      } else {
        const { error } = await sb.from("lc_follows").upsert({ user_id: user.id, kind, target_id: id }, { onConflict: "user_id,kind,target_id" });
        if (error) throw error;
        followCache.set(key, true); setOn(true);
        // এই ফোনে নোটিফিকেশন চালু না থাকলে চালু করা
        const r = pushOk() && Notification.permission === "granted" ? "ok" : await enablePush(user);
        if (r === "ok") toast(kind === "team" ? L("ফলো করছেন। এই দলের প্রতিটা ম্যাচের উইকেট, ফিফটি আর ফল ফোনে আসবে", "Following: you'll get this team's match alerts") : L("ফলো করছেন। উইকেট, ফিফটি, ইনিংস শেষ আর ফল ফোনে আসবে", "Following: wickets, fifties and the result will come to your phone"), 3600);
        else if (r === "blocked") toast(L("ফলো হয়েছে, তবে এই ব্রাউজারে নোটিফিকেশন আটকানো। সাইটের সেটিংস থেকে চালু করুন", "Followed, but notifications are blocked in this browser"), 4200);
        else toast(L("ফলো হয়েছে। খবর পেতে প্রোফাইল থেকে নোটিফিকেশন চালু করুন", "Followed. Turn on notifications in Profile to get alerts"), 3800);
      }
    } catch (e) {
      toast(missingDb(e) ? L("ফলো করার সুবিধা শিগগির চালু হবে", "Following is coming soon") : L("হলো না, আবার চেষ্টা করুন", "Didn't work, try again"), 3000);
    }
    setBusy(false);
  };
  return (
    <button className={"btn ghost lc-follow" + (on ? " on" : "") + (small ? " sm" : "")} onClick={click} disabled={busy || on === null} aria-pressed={!!on}>
      <BellIcon on={!!on} size={small ? 15 : 17} />{on ? L("ফলো করছেন", "Following") : L("ফলো", "Follow")}
    </button>
  );
}

// ── লাইভ স্ট্রিমের ওভারলে: লিংক, বাছাই আর কীভাবে বসাবেন ──
function OverlayBox({ m, toast, onClose }) {
  const { L, lang } = useL();
  const [o, setO] = useState({ lang, pos: "bottom", bg: "" });
  const q = new URLSearchParams({ ...(o.lang === "en" ? { lang: "en" } : {}), ...(o.pos === "top" ? { pos: "top" } : {}), ...(o.bg ? { bg: o.bg } : {}) }).toString();
  const url = `${location.origin}/local/m/${m.id}/overlay${q ? "?" + q : ""}`;
  const copy = () => navigator.clipboard?.writeText(url).then(() => toast(L("ওভারলের লিংক কপি হয়েছে", "Overlay link copied"))).catch(() => window.prompt(L("কপি করুন:", "Copy:"), url));
  const Seg = ({ k, opts }) => <div className="seg lc-ov-seg">{opts.map(([v, l]) => <button key={v} className={o[k] === v ? "on" : ""} onClick={() => setO({ ...o, [k]: v })}>{l}</button>)}</div>;
  return (
    <div className="sec">
      <div className="card lc-ov">
        <div className="lc-ov-h"><b>{L("লাইভ স্ট্রিমের স্কোর ওভারলে", "Live stream score overlay")}</b><button className="link" onClick={onClose}>{L("বন্ধ", "Close")}</button></div>
        <p className="muted">{L("ফেসবুক বা ইউটিউবে লাইভ দেখালে ভিডিওর ওপর টিভির মতো স্কোর বার বসান। আপনি বল দিলেই বার আপনা থেকে বদলাবে, চার-ছক্কা-উইকেটে বড় ঘোষণা আসবে।", "Put a TV-style score bar over your Facebook or YouTube live video. It updates as you score.")}</p>
        <div className="lc-ov-opts">
          <span>{L("ভাষা", "Language")}</span><Seg k="lang" opts={[["bn", "বাংলা"], ["en", "English"]]} />
          <span>{L("জায়গা", "Position")}</span><Seg k="pos" opts={[["bottom", L("নিচে", "Bottom")], ["top", L("ওপরে", "Top")]]} />
          <span>{L("পটভূমি", "Background")}</span><Seg k="bg" opts={[["", L("স্বচ্ছ", "Transparent")], ["green", L("সবুজ পর্দা", "Green screen")]]} />
        </div>
        <code className="lc-ov-url">{url}</code>
        <div className="lc-ov-act"><button className="btn" onClick={copy}>{L("লিংক কপি করুন", "Copy link")}</button><a className="btn ghost" href={url} target="_blank" rel="noopener noreferrer">{L("খুলে দেখুন", "Preview")}</a></div>
        <ol className="lc-ov-steps">
          <li>{L("কম্পিউটারে ওবিএস বা স্ট্রিমল্যাবস: Sources-এ + চেপে Browser নিন, লিংকটা বসান, মাপ ১৯২০ × ১০৮০।", "OBS / Streamlabs: add a Browser source, paste the link, size 1920 × 1080.")}</li>
          <li>{L("মোবাইলে (যেমন Prism Live বা Streamlabs অ্যাপ): Overlay বা Web/Browser widget-এ লিংকটা দিন।", "On mobile (e.g. Prism Live, Streamlabs): add it as a web/browser overlay.")}</li>
          <li>{L("যে অ্যাপে স্বচ্ছ পটভূমি কাজ করে না, সেখানে \"সবুজ পর্দা\" বেছে ক্রোমা কি চালু করুন।", "If transparency isn't supported, pick Green screen and use chroma key.")}</li>
        </ol>
      </div>
    </div>
  );
}

// ম্যাচের পাবলিক ট্যাব (দর্শকের পাতা আর স্কোর তোলার মাঝে একই জিনিস); children বসে ট্যাবের নিচে, বিষয়ের ওপরে
export function MatchTabs({ m, st, balls, nm, tab, setTab, children }) {
  const { L } = useL();
  const T = [["sum", m.status === "live" ? L("লাইভ", "Live") : L("সংক্ষেপ", "Summary")], ["card", L("স্কোরকার্ড", "Scorecard")], ["stats", L("পরিসংখ্যান", "Stats")], ...(m.xi?.a?.length || m.xi?.b?.length ? [["squad", L("স্কোয়াড", "Squads")]] : []), ...(st.card ? [] : [["balls", L("ওভার ধরে", "Overs")]])];
  const t = T.some((x) => x[0] === tab) ? tab : "sum";
  return (
    <>
      <div className="mp-tabs afp-tabs" role="tablist">
        {T.map(([k, l]) => <button key={k} className={t === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {children}
      {t === "sum" && <Summary m={m} st={st} nm={nm} />}
      {t === "card" && <Scorecard m={m} st={st} nm={nm} />}
      {t === "stats" && <MatchStats m={m} st={st} nm={nm} balls={balls} />}
      {t === "squad" && <MatchSquads m={m} st={st} nm={nm} />}
      {t === "card" && st.card && <p className="sec muted lc-note lc-imp-note">{L(`এই ম্যাচ অন্য অ্যাপ থেকে আনা স্কোরকার্ড${m.card?.src ? ` (${m.card.src})` : ""}; বল ধরে হিসাব নেই। "হিসাবের বাইরে" রান মূল স্কোরকার্ডেও কোনো ব্যাটারের নামে ছিল না।`, "Imported scorecard; no ball-by-ball data.")}</p>}
      {t === "balls" && <BallByBall st={st} m={m} balls={balls} nm={nm} />}
    </>
  );
}

// ═════════ ম্যাচের পরিসংখ্যান: দুই দলের তুলনা আর সেরা পারফরম্যান্স ═════════
function MatchStats({ m, st, nm, balls }) {
  const { L, N } = useL();
  const win = useWin(m, st, balls);
  const S = useMemo(() => {
    const side = { a: { r: 0, w: 0, legal: 0, f4: 0, f6: 0, dots: 0, ex: 0, bound: 0, hi: 0, ct: 0 }, b: { r: 0, w: 0, legal: 0, f4: 0, f6: 0, dots: 0, ex: 0, bound: 0, hi: 0, ct: 0 } };
    const P = new Map();
    const g = (id, sd) => { if (!P.has(id)) P.set(id, { id, sd, r: 0, b: 0, f4: 0, f6: 0, out: 0, w: 0, rc: 0, legal: 0, ct: 0, dots: 0 }); return P.get(id); };
    for (const inn of st.inns) {
      const bat = inn.bat, bowl = bat === "a" ? "b" : "a", A = side[bat];
      A.r += inn.runs; A.w += inn.wkts; A.legal += inn.legal || 0; side[bowl].ex += inn.extrasTotal || 0;
      for (const b of inn.batters) {
        A.f4 += b.f4 || 0; A.f6 += b.f6 || 0; A.dots += b.dots || 0; A.hi = Math.max(A.hi, b.r);
        const x = g(b.id, bat); x.r += b.r; x.b += b.b; x.f4 += b.f4 || 0; x.f6 += b.f6 || 0; if (b.out) x.out++;
        if (b.out?.f && ["caught", "stumped", "runout"].includes(b.out.k)) { g(b.out.f, bowl).ct++; side[bowl].ct++; }
      }
      for (const w of inn.bowlers) { const x = g(w.id, bowl); x.w += w.w; x.rc += w.r; x.legal += w.legal; x.dots += w.dots || 0; }
    }
    for (const sd of ["a", "b"]) side[sd].bound = side[sd].f4 * 4 + side[sd].f6 * 6;
    const all = [...P.values()];
    const top = (f, v, n = 5) => all.filter(f).sort((p, q) => v(q) - v(p)).slice(0, n);
    return {
      side,
      runs: top((x) => x.b > 0 || x.r > 0, (x) => x.r * 1000 - x.b),
      wkts: top((x) => x.w > 0, (x) => x.w * 1000 - x.rc),
      six: top((x) => x.f6 > 0, (x) => x.f6 * 100 + x.r / 1000),
      four: top((x) => x.f4 > 0, (x) => x.f4 * 100 + x.r / 1000),
      sr: top((x) => x.b >= 10, (x) => (x.r * 100) / x.b),
      eco: top((x) => x.legal >= 12, (x) => -(x.rc * 6) / x.legal),
      field: top((x) => x.ct > 0, (x) => x.ct),
    };
  }, [st]);
  const tm = (sd) => (sd === "a" ? m.a : m.b);
  const A = S.side.a, B = S.side.b;
  const rr = (x) => (x.legal ? (x.r * 6) / x.legal : 0);
  const ov = (l) => `${Math.floor(l / 6)}${l % 6 ? "." + (l % 6) : ""}`;
  const rows = [
    [L("রান", "Runs"), A.r, B.r],
    [L("রান রেট", "Run rate"), rr(A), rr(B), 2],
    [L("উইকেট হারিয়েছে", "Wickets lost"), A.w, B.w, 0, true],
    [L("চার", "Fours"), A.f4, B.f4],
    [L("ছক্কা", "Sixes"), A.f6, B.f6],
    [L("বাউন্ডারি থেকে রান", "Runs in boundaries"), A.bound, B.bound],
    [L("সর্বোচ্চ ব্যক্তিগত", "Top score"), A.hi, B.hi],
    [L("অতিরিক্ত দিয়েছে", "Extras conceded"), A.ex, B.ex, 0, true],
    ...(A.dots + B.dots > 0 ? [[L("ডট বল খেলেছে", "Dot balls faced"), A.dots, B.dots, 0, true]] : []),
    [L("ক্যাচ/রান আউট/স্টাম্পিং", "Catches, run outs, stumpings"), A.ct, B.ct],
  ];
  const fmt = (v, d) => N(d ? v.toFixed(d) : v);
  const CATS = [
    { k: "runs", t: L("রান", "Runs"), list: S.runs, val: (x) => <>{N(x.r)}{x.out ? "" : "*"}<small> ({N(x.b)})</small></>, sub: (x) => L(`চার ${N(x.f4)} · ছক্কা ${N(x.f6)}`, `${x.f4}×4 · ${x.f6}×6`) },
    { k: "wkts", t: L("উইকেট", "Wickets"), list: S.wkts, val: (x) => `${N(x.w)}/${N(x.rc)}`, sub: (x) => L(`${N(ov(x.legal))} ওভার`, `${ov(x.legal)} ov`) },
    { k: "six", t: L("ছক্কা", "Sixes"), list: S.six, val: (x) => N(x.f6), sub: (x) => L(`${N(x.r)} রান`, `${x.r} runs`) },
    { k: "four", t: L("চার", "Fours"), list: S.four, val: (x) => N(x.f4), sub: (x) => L(`${N(x.r)} রান`, `${x.r} runs`) },
    { k: "sr", t: L("স্ট্রাইক রেট", "Strike rate"), hint: L("কমপক্ষে ১০ বল", "Min. 10 balls"), list: S.sr, val: (x) => N(((x.r * 100) / x.b).toFixed(1)), sub: (x) => L(`${N(x.r)} রান, ${N(x.b)} বল`, `${x.r} off ${x.b}`) },
    { k: "eco", t: L("ইকোনমি", "Economy"), hint: L("কমপক্ষে ২ ওভার", "Min. 2 overs"), list: S.eco, val: (x) => N(((x.rc * 6) / x.legal).toFixed(2)), sub: (x) => L(`${N(ov(x.legal))} ওভারে ${N(x.rc)} রান`, `${x.rc} in ${ov(x.legal)} ov`) },
    { k: "field", t: L("ফিল্ডিং", "Fielding"), list: S.field, val: (x) => N(x.ct), sub: () => L("ক্যাচ, রান আউট, স্টাম্পিং", "dismissals") },
  ].filter((c) => c.list.length);
  const [ck, setCk] = useStick("ms:k:" + m.id, "runs");
  const cat = CATS.find((c) => c.k === ck) || CATS[0];
  return (
    <div className="sec cx">
      <div className="card cx-cmp">
        <div className="cx-teams">
          <span><Pic kind="team" id={m.a?.id} name={m.a?.name} size={28} /><b>{m.a?.name}</b></span>
          <span><b>{m.b?.name}</b><Pic kind="team" id={m.b?.id} name={m.b?.name} size={28} /></span>
        </div>
        {rows.filter(([, a, b]) => a || b).map(([l, a, b, d, low]) => {
          const tot = a + b || 1;
          return (
            <div key={l} className="cx-row">
              <div className="cx-vals"><b className={a !== b && ((low ? a < b : a > b)) ? "win" : ""}>{fmt(a, d)}</b><span>{l}</span><b className={a !== b && ((low ? b < a : b > a)) ? "win" : ""}>{fmt(b, d)}</b></div>
              <div className="cx-bar"><i className="a" style={{ width: `${(a * 100) / tot}%` }} /><i className="b" style={{ width: `${(b * 100) / tot}%` }} /></div>
            </div>
          );
        })}
        <div className="cx-foot muted">{L(`ওভার: ${N(ov(A.legal))} বনাম ${N(ov(B.legal))}`, `Overs: ${ov(A.legal)} v ${ov(B.legal)}`)}</div>
      </div>
      {!st.card && balls?.length > 0 && <WinProb m={m} st={st} win={win} />}
      {!st.card && balls?.length > 0 && <MatchViz m={m} st={st} balls={balls} nm={nm} />}
      {!st.test && <Phases m={m} st={st} balls={balls} />}
      {!st.card && balls?.length > 0 && <Turning m={m} st={st} balls={balls} nm={nm} win={win} />}
      <Impact m={m} st={st} nm={nm} balls={balls} />
      {!st.card && balls?.length > 0 && <MatchMatchups m={m} st={st} balls={balls} nm={nm} />}
      {!st.card && hasDetail(balls) && <DetailViz m={m} st={st} balls={balls} nm={nm} />}
      <CardViz m={m} st={st} nm={nm} balls={balls} />
      <h2 className="lc-ts-h">{L("সেরা পারফরম্যান্স", "Top performers")}</h2>
      {cat && (
        <div className="lc-lb cx-lb">
          <div className="lc-chips">{CATS.map((c) => <button key={c.k} className={"chip" + (c === cat ? " on" : "")} onClick={() => setCk(c.k)}>{c.t}</button>)}</div>
          {cat.hint && <p className="muted lc-note lc-lb-hint">{cat.hint}</p>}
          <div className="lc-lb-wrap">
            <div className="lc-podium" key={cat.k}>
              {[1, 0, 2].map((k) => {
                const x = cat.list[k];
                if (!x) return <div key={k} className="lc-pod empty" />;
                return (
                  <div key={k} role="button" tabIndex={0} className={"lc-pod p" + (k + 1)} onClick={() => lgo(`/local/p/${x.id}`)} style={{ animationDelay: `${[0.15, 0, 0.3][k]}s` }}>
                    <span className={"lc-pod-ph " + MEDAL[k]}><Pic kind="player" id={x.id} name={nm(x.id)} size={k === 0 ? 76 : 60} /><i>{N(k + 1)}</i></span>
                    <b className="lc-pod-n">{nm(x.id)}</b>
                    <small className="lc-pod-t">{tm(x.sd)?.name || ""}</small>
                    <span className="lc-pod-v">{cat.val(x)}</span>
                    <span className={"lc-pod-base " + MEDAL[k]}>{N(k + 1)}</span>
                  </div>
                );
              })}
            </div>
            <div className="card lc-lb-list" key={"l" + cat.k}>
              {cat.list.map((x, k) => (
                <button key={x.id} className={"lc-lb-r" + (k < 3 ? " top " + MEDAL[k] : "")} onClick={() => lgo(`/local/p/${x.id}`)}>
                  <span className="lc-lb-k">{N(k + 1)}</span>
                  <Pic kind="player" id={x.id} name={nm(x.id)} size={36} />
                  <span className="lc-lb-n"><b>{nm(x.id)}</b><small className="muted">{[tm(x.sd)?.name, cat.sub(x)].filter(Boolean).join(" · ")}</small></span>
                  <span className="lc-lb-v">{cat.val(x)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═════════ খেলোয়াড়ের গভীর পরিসংখ্যান: রানের উৎস, স্কোরের ধরন, পজিশন, আগে ব্যাট বনাম তাড়া, বছর, প্রতিপক্ষ, উইকেটের ধরন, দলের ফল ═════════
function PlayerDeep({ id, shown, teamOf }) {
  const { L, N } = useL();
  const D = useMemo(() => {
    const inns = [], wk = {}, years = new Map(), opp = new Map(), res = { w: 0, l: 0, o: 0, rw: [], rl: [], wo: 0, lo: 0 };
    const bw = [], venues = new Map(), share = { r: 0, tr: 0, w: 0, tw: 0 }, cap = { m: 0, w: 0, l: 0 };
    for (const { m, st } of shown) {
      const my = (m.xi?.a || []).includes(id) ? "a" : (m.xi?.b || []).includes(id) ? "b" : null;
      const op = my === "a" ? m.b : m.a;
      const yr = m.scheduled_at ? new Date(m.scheduled_at).getFullYear() : null;
      const Y = yr && (years.get(yr) || years.set(yr, { r: 0, w: 0, m: 0 }).get(yr));
      const O = op && (opp.get(op.id) || opp.set(op.id, { t: op, m: 0, r: 0, w: 0, outs: 0 }).get(op.id));
      if (Y) Y.m++; if (O) O.m++;
      let mr = 0, batted = false, mo = 0;
      statInns(st).forEach((inn, ii) => {
        const k = inn.batters.findIndex((x) => x.id === id);
        if (k >= 0) {
          const b = inn.batters[k];
          if (b.b > 0 || b.r > 0 || b.out) {
            batted = true; mr += b.r; if (b.out) mo++;
            inns.push({ r: b.r, b: b.b, f4: b.f4 || 0, f6: b.f6 || 0, out: !!b.out, pos: k + 1, first: !st.test ? ii === 0 : ii % 2 === 0, m, op });
            share.r += b.r; share.tr += inn.runs;
            if (Y) Y.r += b.r; if (O) { O.r += b.r; if (b.out) O.outs++; }
          }
        }
        for (const b of inn.batters) if (b.out?.bowl === id && b.out.k !== "runout") { wk[b.out.k] = (wk[b.out.k] || 0) + 1; if (Y) Y.w++; if (O) O.w++; }
        const bo = inn.bowlers.find((x) => x.id === id);
        if (bo && ((bo.legal || 0) > 0 || bo.r > 0)) { bw.push({ w: bo.w, r: bo.r, legal: bo.legal || 0, m, op }); share.w += bo.w; share.tw += inn.wkts; }
      });
      const r = m.summary?.res || st.result;
      if (m.venue) { const V = venues.get(m.venue) || venues.set(m.venue, { v: m.venue, m: 0, r: 0, w: 0 }).get(m.venue); V.m++; V.r += mr; }
      if (my && m.settings?.roles?.[my]?.c === id) { cap.m++; if (r?.winner === my) cap.w++; else if (r?.winner) cap.l++; }
      if (my && r) { if (r.winner === my) { res.w++; if (batted) { res.rw.push(mr); res.wo += mo; } } else if (r.winner && r.winner !== my) { res.l++; if (batted) { res.rl.push(mr); res.lo += mo; } } else res.o++; }
    }
    for (const x of bw) { const V = x.m.venue && venues.get(x.m.venue); if (V) V.w += x.w; }
    return { inns, wk, years: [...years].sort((a, b) => a[0] - b[0]), opp: [...opp.values()].sort((a, b) => b.r + b.w * 20 - (a.r + a.w * 20)).slice(0, 6), res, bw, share, cap,
      venues: [...venues.values()].sort((a, b) => b.m - a.m).slice(0, 5) };
  }, [shown, id]);
  const I = D.inns;
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const avgOf = (a) => { const o = a.filter((x) => x.out).length; return o ? sum(a, (x) => x.r) / o : null; };
  const srOf = (a) => { const b = sum(a, (x) => x.b); return b ? (sum(a, (x) => x.r) * 100) / b : null; };
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1)));
  const R = sum(I, (x) => x.r), R4 = sum(I, (x) => x.f4) * 4, R6 = sum(I, (x) => x.f6) * 6, Rrun = Math.max(0, R - R4 - R6);
  const bins = [[L("শূন্য", "Duck"), (x) => x.r === 0 && x.out], ["১–৯", (x) => x.r >= 1 && x.r <= 9], ["১০–১৯", (x) => x.r >= 10 && x.r <= 19], ["২০–২৯", (x) => x.r >= 20 && x.r <= 29], ["৩০–৪৯", (x) => x.r >= 30 && x.r <= 49], ["৫০+", (x) => x.r >= 50]].map(([l, f]) => [L(l, l.replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d))), I.filter(f).length]);
  const bMax = Math.max(1, ...bins.map((b) => b[1]));
  const pos = [[L("ওপেনার (১–২)", "Openers (1–2)"), (p) => p <= 2], [L("টপ অর্ডার (৩–৪)", "Top order (3–4)"), (p) => p >= 3 && p <= 4], [L("মিডল অর্ডার (৫–৭)", "Middle (5–7)"), (p) => p >= 5 && p <= 7], [L("লোয়ার অর্ডার (৮+)", "Lower (8+)"), (p) => p >= 8]]
    .map(([l, f]) => { const a = I.filter((x) => f(x.pos)); return { l, n: a.length, r: sum(a, (x) => x.r), avg: avgOf(a), sr: srOf(a) }; }).filter((x) => x.n);
  const pMax = Math.max(1, ...pos.map((x) => x.r));
  const F = I.filter((x) => x.first), C = I.filter((x) => !x.first);
  const wks = Object.entries(D.wk).sort((a, b) => b[1] - a[1]), wTot = sum(wks, (x) => x[1]);
  const yMax = Math.max(1, ...D.years.map(([, y]) => y.r)), yWMax = Math.max(1, ...D.years.map(([, y]) => y.w));
  const games = D.res.w + D.res.l + D.res.o, winPct = D.res.w + D.res.l ? Math.round((D.res.w * 100) / (D.res.w + D.res.l)) : null;
  const avgArr = (a) => (a.length ? sum(a, (x) => x) / a.length : null);
  if (!I.length && !wTot && !D.bw.length) return null;
  return (
    <div className="pd">
      <h2 className="lc-ts-h">{L("আরও গভীরে", "In depth")}</h2>
      {R > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("রান কোথা থেকে", "Where the runs come from")}</div>
          <div className="pd-stack">{[[R6, "s6"], [R4, "s4"], [Rrun, "sr"]].filter(([v]) => v).map(([v, c]) => <i key={c} className={c} style={{ flex: v }} />)}</div>
          <div className="pd-leg">
            {[[R6, "s6", L("ছক্কা থেকে", "From sixes")], [R4, "s4", L("চার থেকে", "From fours")], [Rrun, "sr", L("দৌড়ে আর অতিরিক্ত", "Running & other")]].map(([v, c, l]) => (
              <div key={c}><i className={c} /><span>{l}</span><b>{N(Math.round((v * 100) / R))}%</b><small className="muted">{N(v)}</small></div>
            ))}
          </div>
          <p className="muted pd-note">{L(`প্রতি ${f1(sum(I, (x) => x.b) / Math.max(1, sum(I, (x) => x.f4 + x.f6)))} বলে একটা বাউন্ডারি`, `A boundary every ${f1(sum(I, (x) => x.b) / Math.max(1, sum(I, (x) => x.f4 + x.f6)))} balls`)}</p>
        </div>
      )}
      {I.length >= 3 && (
        <div className="card pd-c">
          <div className="pd-h">{L("স্কোরের ধরন", "Score spread")}<small className="muted">{L(`${N(I.length)} ইনিংস`, `${I.length} inns`)}</small></div>
          <div className="pd-hist">{bins.map(([l, n], k) => (
            <div key={k} className={"pd-hb" + (k === 0 ? " duck" : k === 5 ? " fifty" : "")}><b>{n ? N(n) : ""}</b><i style={{ height: `${(n / bMax) * 100}%` }} /><small>{l}</small></div>
          ))}</div>
        </div>
      )}
      {pos.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ব্যাটিং পজিশন", "Batting position")}</div>
          {pos.map((x) => (
            <div key={x.l} className="pd-row">
              <div className="pd-row-t"><span>{x.l}</span><small className="muted">{L(`${N(x.n)} ইনিংস · গড় ${f1(x.avg)} · স্ট্রাইক রেট ${f1(x.sr)}`, `${x.n} inns · avg ${f1(x.avg)} · SR ${f1(x.sr)}`)}</small></div>
              <div className="pd-bar"><i style={{ width: `${(x.r / pMax) * 100}%` }} /><b>{N(x.r)}</b></div>
            </div>
          ))}
        </div>
      )}
      {F.length > 0 && C.length > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("আগে ব্যাট বনাম রান তাড়া", "Setting vs chasing")}</div>
          <div className="pd-vs">
            <div><small className="muted">{L("আগে ব্যাট", "Batting first")}</small></div><div /><div><small className="muted">{L("রান তাড়ায়", "Chasing")}</small></div>
            {[[L("ইনিংস", "Inns"), F.length, C.length, 0], [L("রান", "Runs"), sum(F, (x) => x.r), sum(C, (x) => x.r), 0], [L("গড়", "Average"), avgOf(F), avgOf(C), 1], [L("স্ট্রাইক রেট", "Strike rate"), srOf(F), srOf(C), 1]].map(([l, a, b, d]) => (
              <Fragment key={l}><b className={a != null && b != null && a > b ? "up" : ""}>{d ? f1(a) : N(a)}</b><span>{l}</span><b className={a != null && b != null && b > a ? "up" : ""}>{d ? f1(b) : N(b)}</b></Fragment>
            ))}
          </div>
        </div>
      )}
      {I.length >= 3 && (
        <div className="card pd-c">
          <div className="pd-h">{L("সেরা ইনিংস", "Best innings")}</div>
          {[...I].sort((a, b) => b.r - a.r || a.b - b.b).slice(0, 5).map((x, k) => (
            <button key={k} className="pd-top" onClick={() => lgo(`/local/m/${x.m.id}`)}>
              <span className={"pd-top-k" + (k === 0 ? " g" : "")}>{N(k + 1)}</span>
              <span className="pd-top-n"><b>{L(`বিপক্ষে ${x.op?.name || ""}`, `vs ${x.op?.name || ""}`)}</b><small className="muted">{x.m.scheduled_at ? new Date(x.m.scheduled_at).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : ""}{x.b ? L(` · স্ট্রাইক রেট ${f1((x.r * 100) / x.b)}`, ` · SR ${f1((x.r * 100) / x.b)}`) : ""}</small></span>
              <span className="pd-top-v"><b>{N(x.r)}{x.out ? "" : "*"}</b><small className="muted">{L(`${N(x.b)} বল`, `${x.b} b`)}</small></span>
            </button>
          ))}
        </div>
      )}
      {D.bw.length >= 2 && D.bw.some((x) => x.w) && (
        <div className="card pd-c">
          <div className="pd-h">{L("সেরা বোলিং", "Best bowling")}</div>
          {[...D.bw].sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 5).filter((x) => x.w).map((x, k) => (
            <button key={k} className="pd-top" onClick={() => lgo(`/local/m/${x.m.id}`)}>
              <span className={"pd-top-k" + (k === 0 ? " g" : "")}>{N(k + 1)}</span>
              <span className="pd-top-n"><b>{L(`বিপক্ষে ${x.op?.name || ""}`, `vs ${x.op?.name || ""}`)}</b><small className="muted">{x.m.scheduled_at ? new Date(x.m.scheduled_at).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : ""}</small></span>
              <span className="pd-top-v"><b>{N(x.w)}/{N(x.r)}</b><small className="muted">{L(`${N(`${Math.floor(x.legal / 6)}${x.legal % 6 ? "." + (x.legal % 6) : ""}`)} ওভার`, `${Math.floor(x.legal / 6)}${x.legal % 6 ? "." + (x.legal % 6) : ""} ov`)}</small></span>
            </button>
          ))}
        </div>
      )}
      {I.length >= 5 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ধারাবাহিকতা", "Consistency")}<small className="muted">{L("কত ভাগ ইনিংসে অন্তত এত রান", "share of innings reaching")}</small></div>
          {[10, 20, 30, 50].map((t) => { const n = I.filter((x) => x.r >= t).length, pc = Math.round((n * 100) / I.length); return (
            <div key={t} className="pd-cons"><span>{L(`${N(t)}+ রান`, `${t}+ runs`)}</span><div className="pd-bar"><i className={t >= 50 ? "g" : ""} style={{ width: `${Math.max(pc, 1)}%` }} /><b>{N(pc)}%</b></div><small className="muted">{N(n)}</small></div>
          ); })}
        </div>
      )}
      {(D.share.tr > 0 || D.share.tw > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("দলে অবদান", "Share of the team")}</div>
          <div className="pd-rings">
            {D.share.tr > 0 && <div><div className="pd-ring sm" style={{ "--p": Math.round((D.share.r * 100) / D.share.tr) }}><b>{N(Math.round((D.share.r * 100) / D.share.tr))}%</b></div><small>{L("দলের রানের", "of team runs")}</small><small className="muted">{L("যে ইনিংসে ব্যাট করেছেন", "in innings batted")}</small></div>}
            {D.share.tw > 0 && <div><div className="pd-ring sm gold" style={{ "--p": Math.round((D.share.w * 100) / D.share.tw) }}><b>{N(Math.round((D.share.w * 100) / D.share.tw))}%</b></div><small>{L("দলের উইকেটের", "of team wickets")}</small><small className="muted">{L("যে ইনিংসে বল করেছেন", "in innings bowled")}</small></div>}
          </div>
        </div>
      )}
      {D.bw.length >= 3 && (
        <div className="card pd-c">
          <div className="pd-h">{L("এক ইনিংসে উইকেট", "Wickets per spell")}<small className="muted">{L(`${N(D.bw.length)} ইনিংস`, `${D.bw.length} spells`)}</small></div>
          {(() => { const wb = [0, 1, 2, 3, 4].map((k) => [k === 4 ? "৪+" : String(k), D.bw.filter((x) => (k === 4 ? x.w >= 4 : x.w === k)).length]); const mx = Math.max(1, ...wb.map((b) => b[1])); return (
            <div className="pd-hist five">{wb.map(([l, n], k) => <div key={k} className={"pd-hb gold" + (k >= 3 ? " fifty" : "")}><b>{n ? N(n) : ""}</b><i style={{ height: `${(n / mx) * 100}%` }} /><small>{L(`${l} উই.`, `${l.replace("৪", "4")} w`)}</small></div>)}</div>
          ); })()}
        </div>
      )}
      {D.cap.m > 0 && (
        <div className="card pd-c pd-cap">
          <div className="pd-h">{L("অধিনায়ক হিসেবে", "As captain")}</div>
          <div className="pd-capg"><div><b>{N(D.cap.m)}</b><small className="muted">{L("ম্যাচ", "Matches")}</small></div><div><b className="w">{N(D.cap.w)}</b><small className="muted">{L("জয়", "Won")}</small></div><div><b className="l">{N(D.cap.l)}</b><small className="muted">{L("হার", "Lost")}</small></div><div><b>{D.cap.w + D.cap.l ? N(Math.round((D.cap.w * 100) / (D.cap.w + D.cap.l))) + "%" : "–"}</b><small className="muted">{L("জয়ের হার", "Win %")}</small></div></div>
        </div>
      )}
      {D.venues.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("মাঠ ধরে", "By ground")}</div>
          {D.venues.map((v) => (
            <div key={v.v} className="pd-opp static">
              <span className="pd-pin"><svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.4" /></svg></span>
              <span className="pd-opp-n"><b>{v.v}</b><small className="muted">{L(`${N(v.m)} ম্যাচ`, `${v.m} matches`)}</small></span>
              <span className="pd-opp-v"><b>{N(v.r)}</b><small className="muted">{L("রান", "runs")}</small></span>
              <span className="pd-opp-v"><b>{N(v.w)}</b><small className="muted">{L("উইকেট", "wkts")}</small></span>
            </div>
          ))}
        </div>
      )}
      {D.years.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("বছর ধরে", "Year by year")}<span className="pd-key"><i className="r" />{L("রান", "Runs")}<i className="w" />{L("উইকেট", "Wkts")}</span></div>
          <div className="pd-years">{D.years.map(([yr, y]) => (
            <div key={yr} className="pd-yr">
              <div className="pd-yb"><i className="r" style={{ height: `${(y.r / yMax) * 100}%` }}><b>{N(y.r)}</b></i><i className="w" style={{ height: `${(y.w / yWMax) * 60}%` }}><b>{y.w ? N(y.w) : ""}</b></i></div>
              <small>{N(yr)}</small><small className="muted">{L(`${N(y.m)} ম্যাচ`, `${y.m} m`)}</small>
            </div>
          ))}</div>
        </div>
      )}
      {wTot > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("উইকেট যেভাবে", "How the wickets came")}<small className="muted">{L(`${N(wTot)} উইকেট`, `${wTot} wkts`)}</small></div>
          <div className="pd-stack">{wks.map(([k, n]) => <i key={k} className={"o-" + k} style={{ flex: n }} />)}</div>
          <div className="pd-leg">{wks.map(([k, n]) => <div key={k}><i className={"o-" + k} /><span>{L(W_BN[k] || k, k)}</span><b>{N(Math.round((n * 100) / wTot))}%</b><small className="muted">{N(n)}</small></div>)}</div>
        </div>
      )}
      {D.opp.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("প্রতিপক্ষ ধরে", "Against opponents")}</div>
          {D.opp.map((o) => (
            <button key={o.t.id} className="pd-opp" onClick={() => lgo(`/local/team/${o.t.id}`)}>
              <Pic kind="team" id={o.t.id} name={o.t.name} size={28} />
              <span className="pd-opp-n"><b>{o.t.name}</b><small className="muted">{L(`${N(o.m)} ম্যাচ`, `${o.m} matches`)}</small></span>
              <span className="pd-opp-v"><b>{N(o.r)}</b><small className="muted">{L("রান", "runs")}</small></span>
              <span className="pd-opp-v"><b>{N(o.w)}</b><small className="muted">{L("উইকেট", "wkts")}</small></span>
            </button>
          ))}
        </div>
      )}
      {games >= 3 && winPct != null && (
        <div className="card pd-c">
          <div className="pd-h">{L("খেললে দলের ফল", "Team results when playing")}</div>
          <div className="pd-res">
            <div className="pd-ring" style={{ "--p": winPct }}><b>{N(winPct)}%</b><small>{L("জয়", "won")}</small></div>
            <div className="pd-res-l">
              <div><i className="w" />{L("জয়", "Won")} <b>{N(D.res.w)}</b></div>
              <div><i className="l" />{L("হার", "Lost")} <b>{N(D.res.l)}</b></div>
              {D.res.o > 0 && <div><i className="o" />{L("টাই/ড্র/ফল নেই", "Tie/draw/NR")} <b>{N(D.res.o)}</b></div>}
              {D.res.rw.length > 0 && D.res.rl.length > 0 && <p className="muted pd-note">{L(`ব্যাটিং গড়: জেতা ম্যাচে ${D.res.wo ? f1(D.res.rw.reduce((a, b) => a + b, 0) / D.res.wo) : "–"}, হারা ম্যাচে ${D.res.lo ? f1(D.res.rl.reduce((a, b) => a + b, 0) / D.res.lo) : "–"}। প্রতি ইনিংসে রান: জেতা ম্যাচে ${f1(avgArr(D.res.rw))}, হারা ম্যাচে ${f1(avgArr(D.res.rl))}।`, `Batting average: ${D.res.wo ? f1(D.res.rw.reduce((a, b) => a + b, 0) / D.res.wo) : "–"} in wins, ${D.res.lo ? f1(D.res.rl.reduce((a, b) => a + b, 0) / D.res.lo) : "–"} in defeats. Runs per innings: ${f1(avgArr(D.res.rw))} and ${f1(avgArr(D.res.rl))}.`)}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═════════ দলের গভীর পরিসংখ্যান: টস, আগে ব্যাট বনাম তাড়া, বছর, প্রতিপক্ষ, গড় সংগ্রহ, রানের উৎস, উইকেটের ধরন ═════════
function TeamDeep({ items, sidesOf, team }) {
  const { L, N } = useL();
  const D = useMemo(() => {
    const toss = { won: 0, wonW: 0, lost: 0, lostW: 0, bat: 0, bowl: 0 }, mode = { f: { w: 0, l: 0 }, c: { w: 0, l: 0 } };
    const years = new Map(), opp = new Map(), sc = { fr: [], cr: [], f4: 0, f6: 0, r: 0, b: 0, legal: 0, cb: 0, clegal: 0, cr2: 0 }, wTaken = {}, wLost = {};
    for (const { m, st } of items) {
      const mine = sidesOf(m); if (mine.length !== 1) continue;
      const me = mine[0], op = me === "a" ? m.b : m.a, res = st.result;
      const out = res?.winner === me ? "w" : res?.winner ? "l" : null;
      if (m.toss?.won && !m.toss.none) { const won = m.toss.won === me; if (won) { toss.won++; if (out === "w") toss.wonW++; toss[m.toss.chose === "bat" ? "bat" : "bowl"]++; } else { toss.lost++; if (out === "w") toss.lostW++; } }
      const first = st.inns[0]?.bat === me;
      if (out && !st.test) mode[first ? "f" : "c"][out]++;
      const yr = m.scheduled_at ? new Date(m.scheduled_at).getFullYear() : null;
      if (yr) { const Y = years.get(yr) || years.set(yr, { w: 0, l: 0, o: 0 }).get(yr); Y[out || "o"]++; }
      if (op) { const O = opp.get(op.id) || opp.set(op.id, { t: op, p: 0, w: 0, l: 0 }).get(op.id); O.p++; if (out) O[out]++; }
      statInns(st).forEach((inn, i) => {
        if (inn.bat === me) {
          if (i === 0 && !st.test) sc.fr.push(inn.runs);
          sc.r += inn.runs; sc.legal += inn.legal || 0;
          for (const b of inn.batters) { sc.f4 += b.f4 || 0; sc.f6 += b.f6 || 0; if (b.out) wLost[b.out.k] = (wLost[b.out.k] || 0) + 1; }
        } else {
          sc.cr2 += inn.runs; sc.clegal += inn.legal || 0;
          for (const b of inn.batters) if (b.out) wTaken[b.out.k] = (wTaken[b.out.k] || 0) + 1;
        }
      });
    }
    return { toss, mode, years: [...years].sort((a, b) => a[0] - b[0]), opp: [...opp.values()].sort((a, b) => b.p - a.p).slice(0, 6), sc, wTaken, wLost };
  }, [items]);
  const pc = (w, l) => (w + l ? Math.round((w * 100) / (w + l)) : null);
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null ? "–" : N(v.toFixed(2)));
  const { toss, mode, sc } = D;
  const avg = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);
  const rrF = sc.legal ? (sc.r * 6) / sc.legal : null, rrA = sc.clegal ? (sc.cr2 * 6) / sc.clegal : null;
  const R4 = sc.f4 * 4, R6 = sc.f6 * 6, Ro = Math.max(0, sc.r - R4 - R6);
  const yMax = Math.max(1, ...D.years.map(([, y]) => y.w + y.l + y.o));
  const Stack = ({ obj, title }) => { const e = Object.entries(obj).sort((a, b) => b[1] - a[1]), t = e.reduce((s2, x) => s2 + x[1], 0); return t ? (
    <div className="card pd-c">
      <div className="pd-h">{title}<small className="muted">{N(t)}</small></div>
      <div className="pd-stack">{e.map(([k, n]) => <i key={k} className={"o-" + k} style={{ flex: n }} />)}</div>
      <div className="pd-leg">{e.map(([k, n]) => <div key={k}><i className={"o-" + k} /><span>{L(W_BN[k] || k, k)}</span><b>{N(Math.round((n * 100) / t))}%</b><small className="muted">{N(n)}</small></div>)}</div>
    </div>) : null; };
  if (items.length < 2) return null;
  return (
    <div className="pd">
      <h2 className="lc-ts-h">{L("আরও গভীরে", "In depth")}</h2>
      {(rrF != null || sc.fr.length > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("ব্যাটে-বলে গড়", "Scoring at a glance")}</div>
          <div className="pd-capg">
            <div><b>{f1(avg(sc.fr))}</b><small className="muted">{L("আগে ব্যাটে গড় সংগ্রহ", "Avg 1st-inns score")}</small></div>
            <div><b className="w">{f2(rrF)}</b><small className="muted">{L("রান রেট", "Run rate")}</small></div>
            <div><b className="l">{f2(rrA)}</b><small className="muted">{L("প্রতিপক্ষের রান রেট", "Conceded RR")}</small></div>
            <div><b>{sc.legal ? N(((sc.f4 + sc.f6) ? sc.legal / (sc.f4 + sc.f6) : 0).toFixed(1)) : "–"}</b><small className="muted">{L("বলে একটা বাউন্ডারি", "Balls per boundary")}</small></div>
          </div>
        </div>
      )}
      {(mode.f.w + mode.f.l > 0 && mode.c.w + mode.c.l > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("আগে ব্যাট বনাম রান তাড়া", "Setting vs chasing")}</div>
          {[[L("আগে ব্যাট করে", "Batting first"), mode.f], [L("রান তাড়া করে", "Chasing"), mode.c]].map(([l, x]) => (
            <div key={l} className="pd-row">
              <div className="pd-row-t"><span>{l}</span><small className="muted">{L(`জয় ${N(x.w)} · হার ${N(x.l)}`, `W ${x.w} · L ${x.l}`)}</small></div>
              <div className="pd-wl"><i className="w" style={{ flex: x.w || 0.001 }} /><i className="l" style={{ flex: x.l || 0.001 }} /><b>{N(pc(x.w, x.l))}%</b></div>
            </div>
          ))}
        </div>
      )}
      {toss.won + toss.lost >= 3 && (
        <div className="card pd-c">
          <div className="pd-h">{L("টস", "The toss")}</div>
          <div className="pd-rings">
            <div><div className="pd-ring sm" style={{ "--p": pc(toss.wonW, toss.won - toss.wonW) ?? 0 }}><b>{pc(toss.wonW, toss.won - toss.wonW) == null ? "–" : N(pc(toss.wonW, toss.won - toss.wonW)) + "%"}</b></div><small>{L("টস জিতলে জয়", "Win % after winning toss")}</small><small className="muted">{L(`${N(toss.won)} বার টস জিতেছে`, `won ${toss.won} tosses`)}</small></div>
            <div><div className="pd-ring sm gold" style={{ "--p": pc(toss.lostW, toss.lost - toss.lostW) ?? 0 }}><b>{pc(toss.lostW, toss.lost - toss.lostW) == null ? "–" : N(pc(toss.lostW, toss.lost - toss.lostW)) + "%"}</b></div><small>{L("টস হারলে জয়", "Win % after losing toss")}</small><small className="muted">{L(`টস জিতে ব্যাট ${N(toss.bat)}, বল ${N(toss.bowl)}`, `chose bat ${toss.bat}, bowl ${toss.bowl}`)}</small></div>
          </div>
        </div>
      )}
      {sc.r > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("রান কোথা থেকে", "Where the runs come from")}</div>
          <div className="pd-stack">{[[R6, "s6"], [R4, "s4"], [Ro, "sr"]].filter(([v]) => v).map(([v, c]) => <i key={c} className={c} style={{ flex: v }} />)}</div>
          <div className="pd-leg">{[[R6, "s6", L("ছক্কা থেকে", "From sixes")], [R4, "s4", L("চার থেকে", "From fours")], [Ro, "sr", L("দৌড়ে আর অতিরিক্ত", "Running & other")]].map(([v, c, l]) => <div key={c}><i className={c} /><span>{l}</span><b>{N(Math.round((v * 100) / sc.r))}%</b><small className="muted">{N(v)}</small></div>)}</div>
        </div>
      )}
      {D.years.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("বছর ধরে", "Year by year")}<span className="pd-key"><i className="r" />{L("জয়", "Won")}<i className="l" />{L("হার", "Lost")}</span></div>
          <div className="pd-years">{D.years.map(([yr, y]) => (
            <div key={yr} className="pd-yr">
              <div className="pd-yb stack" style={{ height: 130 }}><div className="pd-ys" style={{ height: `${((y.w + y.l + y.o) / yMax) * 100}%` }}>{y.o > 0 && <i className="o" style={{ flex: y.o }} />}{y.l > 0 && <i className="l" style={{ flex: y.l }} />}{y.w > 0 && <i className="w" style={{ flex: y.w }} />}</div></div>
              <small>{N(yr)}</small><small className="muted">{L(`${N(y.w)}-${N(y.l)}`, `${y.w}-${y.l}`)}</small>
            </div>
          ))}</div>
        </div>
      )}
      {D.opp.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("প্রতিপক্ষ ধরে", "Head to head")}</div>
          {D.opp.map((o) => (
            <button key={o.t.id} className="pd-opp h2h" onClick={() => lgo(`/local/team/${o.t.id}`)}>
              <Pic kind="team" id={o.t.id} name={o.t.name} size={28} />
              <span className="pd-opp-n"><b>{o.t.name}</b><small className="muted">{L(`${N(o.p)} ম্যাচ`, `${o.p} matches`)}</small></span>
              <span className="pd-wl mini"><i className="w" style={{ flex: o.w || 0.001 }} /><i className="l" style={{ flex: o.l || 0.001 }} /></span>
              <span className="pd-opp-v"><b>{N(o.w)}-{N(o.l)}</b><small className="muted">{L("জয়-হার", "W-L")}</small></span>
            </button>
          ))}
        </div>
      )}
      <Stack obj={D.wTaken} title={L("প্রতিপক্ষকে যেভাবে আউট", "How we took wickets")} />
      <Stack obj={D.wLost} title={L("আমাদের ব্যাটাররা যেভাবে আউট", "How our batters fell")} />
    </div>
  );
}

// ═════════ স্কোয়াড: দুই দলের একাদশ পাশাপাশি; অধিনায়ক, উইকেটরক্ষক আর এই ম্যাচে কী করেছেন ═════════
function MatchSquads({ m, st, nm }) {
  const { L } = useL();
  const info = useMemo(() => {
    const bat = new Set(), bowl = new Set(), stump = {};
    for (const inn of st.inns) {
      const fld = inn.bat === "a" ? "b" : "a";
      for (const b of inn.batters) { if (b.b > 0 || b.r > 0 || b.out) bat.add(b.id); if (b.out?.k === "stumped" && b.out.f) stump[fld] = b.out.f; }
      for (const w of inn.bowlers) if ((w.legal || 0) > 0 || w.r > 0 || w.w > 0) bowl.add(w.id);
    }
    return { bat, bowl, stump };
  }, [st]);
  const roles = m.settings?.roles || {};
  const keepers = useMemo(() => ({ a: keepersOf(m, st, "a"), b: keepersOf(m, st, "b") }), [m, st]);
  const role = (id, sd) => {
    const r = roles[sd] || {}, wk = keepers[sd].has(id);
    const what = wk ? L("উইকেটরক্ষক", "Wicketkeeper") : info.bat.has(id) && info.bowl.has(id) ? L("অলরাউন্ডার", "All-rounder") : info.bowl.has(id) ? L("বোলার", "Bowler") : info.bat.has(id) ? L("ব্যাটার", "Batter") : "";
    return [r.c === id && L("অধিনায়ক", "Captain"), what].filter(Boolean).join(" · ");
  };
  const A = m.xi?.a || [], B = m.xi?.b || [];
  const rows = Math.max(A.length, B.length);
  const cell = (id, sd) => id ? (
    <button className={"xsq-p " + sd} onClick={() => lgo(`/local/p/${id}`)}>
      <Pic kind="player" id={id} name={nm(id)} size={34} />
      <span className="xsq-n"><b>{nm(id)}</b>{role(id, sd) && <small>{role(id, sd)}</small>}</span>
    </button>
  ) : <span />;
  return (
    <div className="sec">
      <div className="card xsq">
        <div className="xsq-h">
          <span><Pic kind="team" id={m.a?.id} name={m.a?.name} size={24} /><b>{m.a?.name}</b></span>
          <span><b>{m.b?.name}</b><Pic kind="team" id={m.b?.id} name={m.b?.name} size={24} /></span>
        </div>
        <div className="xsq-lbl">{L("একাদশ", "Playing XI")}</div>
        {Array.from({ length: rows }, (_, i) => <div key={i} className="xsq-r">{cell(A[i], "a")}{cell(B[i], "b")}</div>)}
      </div>
    </div>
  );
}

// ═════════ ম্যাচসেরা: খেলা শেষে নিজে থেকে বাছাই (স্মার্ট ইমপ্যাক্ট), অ্যাডমিন চাইলে নিজে বাছতে পারেন ═════════
// settings.potmBy: "auto" = স্বয়ংক্রিয়, "manual" = অ্যাডমিনের বাছাই (potm ফাঁকা হলে "কেউ না")
function Potm({ m, st, balls, nm, canEdit, onSet, toast }) {
  const { L, N } = useL();
  const [edit, setEdit] = useState(false);
  const [why, setWhy] = useState(false);
  const done = m.status === "done";
  const by = m.settings?.potmBy || (m.potm ? "manual" : null);   // আগের ম্যাচে হাতে বাছা থাকলে সেটাই
  const auto = useMemo(() => { if (!done || !st) return null; try { return autoPotm(m, balls, st); } catch { return null; } }, [done, m, st, balls]);
  const id = by === "manual" ? m.potm : m.potm || auto?.id || null;
  const isAuto = by !== "manual";
  const save = async (pid, how, quiet) => {
    const settings = { ...(m.settings || {}), potmBy: how };
    const { error } = await sb.from("lc_matches").update({ potm: pid || null, settings }).eq("id", m.id);
    if (error) return quiet ? null : toast(L("বদলানো গেল না", "Couldn't save"));
    onSet({ potm: pid || null, settings }); setEdit(false);
    if (!quiet) toast(how === "auto" ? L("স্বয়ংক্রিয় ম্যাচসেরা ফিরল", "Back to the automatic pick") : L("ম্যাচসেরা ঠিক হলো", "Player of the match saved"));
  };
  // স্বয়ংক্রিয় বাছাই সেভ রাখা (ক্যারিয়ারে গোনার জন্য); বল ঠিক করলে নতুন হিসাবে বদলায়
  useEffect(() => { if (canEdit && done && isAuto && auto?.id && m.potm !== auto.id) save(auto.id, "auto", true); }, [canEdit, done, isAuto, auto?.id]);
  const parts = (pid) => {
    if (!pid || !st) return [[], []];
    const out = [], bw = [];
    for (const inn of st.inns) {
      const b = inn.batters.find((x) => x.id === pid);
      if (b && (b.b || b.r)) out.push(L(`${N(b.r)}${b.out ? "" : "*"} (${N(b.b)} বল)`, `${b.r}${b.out ? "" : "*"} (${b.b})`));
      const w = inn.bowlers.find((x) => x.id === pid);
      if (w && w.legal) bw.push(L(`${N(w.w)}/${N(w.r)} (${N(w.oversTxt)} ওভার)`, `${w.w}/${w.r} (${w.oversTxt} ov)`));
    }
    return [out, bw];
  };
  const line = (pid) => parts(pid).flat().join(" · ");
  const sideOf = (pid) => ((m.xi?.a || []).includes(pid) ? "a" : (m.xi?.b || []).includes(pid) ? "b" : null);
  const team = id ? (sideOf(id) === "a" ? m.a : sideOf(id) === "b" ? m.b : null) : null;
  const me = auto?.list.find((x) => x.id === id);
  const top = (auto?.list || []).slice(0, 5);
  const max = Math.max(1, ...top.map((x) => x.pts));
  const win = st?.result?.winner;
  if (!id && !canEdit) return null;
  return (
    <div className="sec">
      {id ? (
        <div className="lc-potm">
          <div className="lc-potm-top">
            <small>{L("ম্যাচসেরা", "Player of the match")}</small>
            <i className={"lc-potm-by" + (isAuto ? "" : " man")}>{isAuto ? L("স্বয়ংক্রিয়", "Auto") : L("অ্যাডমিনের বাছাই", "Admin's pick")}</i>
          </div>
          <div className="lc-potm-main">
            <span className="lc-potm-ph"><Pic kind="player" id={id} name={nm(id)} size={58} /></span>
            <span className="lc-potm-t">
              <button className="link" onClick={() => lgo(`/local/p/${id}`)}><b>{nm(id)}</b></button>
              {team?.name && <em>{team.name}</em>}
            </span>
            {canEdit && <button className="lc-potm-e" onClick={() => setEdit((x) => !x)} aria-expanded={edit}>{edit ? L("বন্ধ", "Close") : L("বদলান", "Change")}</button>}
          </div>
          {(() => {
            const [bt, bw] = parts(id);
            if (!bt.length && !bw.length && !me) return null;
            return (
              <div className="lc-potm-chips">
                {bt.map((t, i) => <span key={"b" + i}><small>{L("ব্যাটিং", "Bat")}</small>{t}</span>)}
                {bw.map((t, i) => <span key={"w" + i}><small>{L("বোলিং", "Bowl")}</small>{t}</span>)}
                {me && <span className="pts"><small>{L("ইমপ্যাক্ট", "Impact")}</small>{L(`${N(me.pts)} পয়েন্ট`, `${me.pts} pts`)}</span>}
              </div>
            );
          })()}
          {top.length > 1 && (
            <button className="lc-potm-why" onClick={() => setWhy((x) => !x)} aria-expanded={why}>
              <span>{why ? L("হিসাব লুকান", "Hide the numbers") : L("কীভাবে বাছা হলো?", "How was this decided?")}</span><i aria-hidden="true">{why ? "▴" : "▾"}</i>
            </button>
          )}
        </div>
      ) : canEdit && done && !edit ? <button className="btn ghost block" onClick={() => setEdit(true)}>{L("ম্যাচসেরা বাছুন", "Pick player of the match")}</button> : null}
      {edit && (
        <div className="lc-potm-ed">
          <label className="field lc-potm-sel"><span>{L("নিজে বাছুন", "Pick yourself")}</span>
            <select value={isAuto ? "" : m.potm || "none"} onChange={(e) => e.target.value && save(e.target.value === "none" ? null : e.target.value, "manual")}>
              <option value="">{L("— খেলোয়াড় বাছুন —", "— Choose a player —")}</option>
              {[["a", m.a], ["b", m.b]].map(([sd, t]) => <optgroup key={sd} label={t?.name || ""}>{(m.xi?.[sd] || []).map((pid) => <option key={pid} value={pid}>{nm(pid)}</option>)}</optgroup>)}
              <option value="none">{L("কাউকে দেওয়া হবে না", "No award")}</option>
            </select>
          </label>
          {!isAuto && auto?.id && <button className="btn ghost block" onClick={() => save(auto.id, "auto")}>{L(`স্বয়ংক্রিয় বাছাইয়ে ফেরান (${nm(auto.id)})`, `Use the automatic pick (${nm(auto.id)})`)}</button>}
        </div>
      )}
      {top.length > 1 && (
        <>
          {why && (
            <div className="card mv-card ix-im lc-potm-list">
              {top.map((x, k) => (
                <div key={x.id} className={"ix-im-r" + (x.id === auto.id ? " on" : "")}>
                  <span className="ix-im-k">{N(k + 1)}</span>
                  <Pic kind="player" id={x.id} name={nm(x.id)} size={30} />
                  <span className="ix-im-n"><b>{nm(x.id)}{x.side === win ? <i className="lc-potm-w">{L("জয়ী দল", "Winners")}</i> : null}</b>
                    <span className="ix-im-bar"><i className="bt" style={{ width: `${(Math.max(0, x.bat) * 100) / max}%` }} /><i className="bw" style={{ width: `${(Math.max(0, x.bowl) * 100) / max}%` }} /><i className="fd" style={{ width: `${(Math.max(0, x.field) * 100) / max}%` }} /></span>
                    <small className="muted">{[x.b ? L(`ব্যাটিং ${N(x.bat)}`, `Bat ${x.bat}`) : null, x.legal ? L(`বোলিং ${N(x.bowl)}`, `Bowl ${x.bowl}`) : null, x.field ? L(`ফিল্ডিং ${N(x.field)}`, `Field ${x.field}`) : null].filter(Boolean).join(" · ")}{" · "}{line(x.id)}</small>
                  </span>
                  <b className="ix-im-v">{N(x.pts)}</b>
                </div>
              ))}
              <div className="mv-key ix-im-key"><span><i className="bt" />{L("ব্যাটিং", "Batting")}</span><span><i className="bw" />{L("বোলিং", "Bowling")}</span><span><i className="fd" />{L("ফিল্ডিং", "Fielding")}</span></div>
              <ul className="lc-potm-how muted">
                <li>{L("প্রতিটা বল আলাদা করে মাপা হয়, শুধু মোট রান বা উইকেট নয়।", "Every ball is measured on its own, not just the totals.")}</li>
                <li>{L("রান তাড়ায় দরকারি রান রেট বেশি বা উইকেট কম থাকলে রানের দাম বেশি; ভালো বোলারের বিপক্ষে করা রানের দামও বেশি।", "Runs under chase pressure or off the tightest bowlers are worth more.")}</li>
                <li>{L("টপ অর্ডার বা থিতু হওয়া ব্যাটারকে আউট করলে, আর চাপের সময়ে উইকেট নিলে পয়েন্ট বেশি।", "Removing a top-order or set batter, or striking at a key moment, earns more.")}</li>
                <li>{L("ম্যাচের গড়ের চেয়ে দ্রুত রান তোলা বা কম রান দেওয়ায় বাড়তি পয়েন্ট, ধীরে খেললে কাটা যায়।", "Scoring faster or conceding less than the match average adds points; slow scoring costs some.")}</li>
                <li>{L("ম্যাচসেরা সাধারণত জয়ী দল থেকে; হারা দলের কেউ অনেক বেশি এগিয়ে থাকলে তিনিই পান।", "The award usually goes to the winning side, unless a player from the losing side is far ahead.")}</li>
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ═════════ সংক্ষেপ: লাইভ বাক্স, প্রতিটা ইনিংসের ছোট কার্ড, ম্যাচের মূল তথ্য ═════════
export function Summary({ m, st, nm }) {
  const { L, N } = useL();
  const live = m.status === "live" && st.cur && !st.cur.over;
  const inns = st.inns.filter((x) => x.legal || x.runs || x.batters.length);
  const ov = (l) => `${Math.floor(l / st.S.bpo)}${l % st.S.bpo ? "." + (l % st.S.bpo) : ""}`;
  const tm = (sd) => (sd === "a" ? m.a : m.b);
  // জুটি: বল ধরে থাকলে parts, না থাকলে উইকেট পতন থেকে
  const partsOf = (inn) => {
    if (inn.parts?.length) return inn.parts.map((p) => ({ runs: p.runs, balls: p.balls, a: p.a, b: p.b, wkt: p.wkt }));
    const out = []; let prev = 0;
    inn.fow.forEach((f, k) => { out.push({ runs: f.r - prev, wkt: k + 1 }); prev = f.r; });
    if (inn.runs > prev) out.push({ runs: inn.runs - prev, wkt: inn.fow.length + 1, open: true });
    return out;
  };
  const F = useMemo(() => {
    let best = null, six = 0, four = 0, ex = 0, ducks = 0, bigOver = null, hiBat = null, hiBowl = null, fifties = 0;
    st.inns.forEach((inn, i) => {
      for (const p of partsOf(inn)) if (!best || p.runs > best.runs) best = { ...p, inn };
      ex += inn.extrasTotal || 0;
      for (const b of inn.batters) {
        six += b.f6 || 0; four += b.f4 || 0;
        if (b.out && !b.r && b.b) ducks++;
        if (b.r >= 50) fifties++;
        if (!hiBat || b.r > hiBat.r || (b.r === hiBat.r && b.b < hiBat.b)) hiBat = { ...b, inn };
      }
      for (const w of inn.bowlers) if (!hiBowl || w.w > hiBowl.w || (w.w === hiBowl.w && w.r < hiBowl.r)) hiBowl = { ...w, inn };
      (inn.overTot || []).forEach((t, k) => { if ((inn.overs?.[k]?.length || 0) && (!bigOver || t > bigOver.t)) bigOver = { t, k, inn, i }; });
    });
    return { best, six, four, ex, ducks, bigOver, hiBat, hiBowl, fifties };
  }, [st]);
  const facts = [
    F.hiBat && F.hiBat.r > 0 && { k: L("সর্বোচ্চ রান", "Top score"), v: <>{N(F.hiBat.r)}{F.hiBat.out ? "" : "*"}<small> ({N(F.hiBat.b)})</small></>, s: nm(F.hiBat.id), id: F.hiBat.id },
    F.hiBowl && F.hiBowl.w > 0 && { k: L("সেরা বোলিং", "Best bowling"), v: `${N(F.hiBowl.w)}/${N(F.hiBowl.r)}`, s: nm(F.hiBowl.id), id: F.hiBowl.id },
    F.best && F.best.runs > 0 && { k: L("সর্বোচ্চ জুটি", "Top partnership"), v: <>{N(F.best.runs)}{F.best.balls ? <small> ({N(F.best.balls)})</small> : null}</>, s: F.best.a && F.best.b ? `${nm(F.best.a)} ও ${nm(F.best.b)}` : L(`${N(F.best.wkt)} নং উইকেটে, ${tm(F.best.inn.bat)?.name || ""}`, `${F.best.wkt} wkt, ${tm(F.best.inn.bat)?.name || ""}`) },
    F.bigOver && F.bigOver.t > 0 && !st.card && { k: L("সবচেয়ে দামি ওভার", "Costliest over"), v: N(F.bigOver.t), s: L(`${tm(F.bigOver.inn.bat)?.name || ""}, ${N(F.bigOver.k + 1)} নং ওভার`, `${tm(F.bigOver.inn.bat)?.name || ""}, over ${F.bigOver.k + 1}`) },
    F.four + F.six > 0 && { k: L("বাউন্ডারি", "Boundaries"), v: N(F.four + F.six), s: L(`চার ${N(F.four)} · ছক্কা ${N(F.six)}`, `${F.four}×4 · ${F.six}×6`) },
    F.ex > 0 && { k: L("অতিরিক্ত", "Extras"), v: N(F.ex), s: L("দুই দল মিলে", "Both sides") },
    F.ducks > 0 && { k: L("শূন্য রানে আউট", "Ducks"), v: N(F.ducks), s: L("জন ব্যাটার", "batters") },
  ].filter(Boolean);
  const maxR = Math.max(1, ...inns.map((x) => x.runs));
  return (
    <>
      {live && <LiveBox m={m} st={st} nm={nm} />}
      {inns.length > 1 && !st.test && (
        <div className="sec lc-race">
          {inns.slice(0, 2).map((inn) => (
            <div key={inn.i} className={"lc-race-r" + (st.result?.winner === inn.bat ? " win" : "")}>
              <span className="lc-race-t"><Pic kind="team" id={tm(inn.bat)?.id} name={tm(inn.bat)?.name} size={22} />{tm(inn.bat)?.name}</span>
              <span className="lc-race-bar"><i style={{ width: `${(inn.runs / maxR) * 100}%` }} /></span>
              <b>{N(inn.runs)}{inn.wkts < st.maxW ? `/${N(inn.wkts)}` : ""}</b>
            </div>
          ))}
        </div>
      )}
      <div className="sec lc-isums">
        {(live ? inns.filter((x) => x.i !== st.cur.i).reverse() : inns).map((inn) => {
          const bats = [...inn.batters].filter((b) => b.b || b.r || b.out).sort((p, q) => q.r - p.r || p.b - q.b).slice(0, 3);
          const bowls = [...inn.bowlers].filter((w) => w.legal || w.w || w.r).sort((p, q) => q.w - p.w || p.r - q.r).slice(0, 3);
          const now = live && inn.i === st.cur.i;
          return (
            <div key={inn.i} className={"card lc-isum" + (now ? " now" : "")}>
              <div className="lc-isum-h">
                <Pic kind="team" id={tm(inn.bat)?.id} name={tm(inn.bat)?.name} size={30} />
                <span className="lc-isum-n"><b>{tm(inn.bat)?.name}</b><small className="muted">{st.test ? L(`${N(Math.ceil(inn.i / 2))} নং ইনিংস`, `Innings ${Math.ceil(inn.i / 2)}`) : now ? L("এখন ব্যাট করছে", "Batting now") : L(`${N(inn.i)} নং ইনিংস`, `Innings ${inn.i}`)}</small></span>
                <span className="lc-isum-s"><b>{N(inn.runs)}{inn.wkts < st.maxW ? <em>/{N(inn.wkts)}</em> : null}</b>{inn.legal ? <small>{L(`${N(ov(inn.legal))} ওভার`, `${ov(inn.legal)} ov`)} · {L("রা.রে.", "RR")} {N(inn.rr.toFixed(2))}</small> : null}{inn.pp?.ov > 0 && inn.legal ? <small className="lc-isum-pp">{L(`পাওয়ারপ্লে ${N(inn.pp.r)}/${N(inn.pp.w)}`, `Powerplay ${inn.pp.r}/${inn.pp.w}`)}</small> : null}</span>
              </div>
              <div className="lc-isum-g">
                <div>
                  {bats.map((b) => (
                    <button key={b.id} className="lc-isum-p" onClick={() => lgo(`/local/p/${b.id}`)}>
                      <span>{nm(b.id)}</span><b>{N(b.r)}{b.out ? "" : "*"}{b.b ? <small> ({N(b.b)})</small> : null}</b>
                    </button>
                  ))}
                </div>
                <div>
                  {bowls.map((w) => (
                    <button key={w.id} className="lc-isum-p" onClick={() => lgo(`/local/p/${w.id}`)}>
                      <span>{nm(w.id)}</span><b>{N(w.w)}-{N(w.r)}{w.legal ? <small> ({N(w.oversTxt)})</small> : null}</b>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {facts.length > 0 && (
        <div className="sec">
          <h2 className="lc-ts-h">{L("ম্যাচের মূল তথ্য", "Match facts")}</h2>
          <div className="lc-facts">
            {facts.map((f, k) => (
              <button key={k} className="card lc-fact" style={{ animationDelay: `${k * 40}ms` }} onClick={() => f.id && lgo(`/local/p/${f.id}`)} disabled={!f.id}>
                <small className="muted">{f.k}</small><b>{f.v}</b><span>{f.s}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function LiveBox({ m, st, nm }) {
  const { L, N } = useL();
  const c = st.cur;
  const inn = st.inns[(c?.i || 1) - 1];
  const live = m.status === "live" && c && !c.over && inn;
  const S = st.S;
  // ওভার ধরে বলের সারি (শেষ দুই ওভার আগে), প্রতি ওভারে কত রান
  const overs = inn ? inn.overs.map((o, k) => ({ o, k, tot: inn.overTot?.[k] ?? 0 })).filter((x) => x.o.length).slice(-6).reverse() : [];
  const last5 = inn ? (() => {
    const done = inn.overs.length - (inn.legal % S.bpo ? 1 : 0);
    const from = Math.max(0, done - 5);
    const r = (inn.overTot || []).slice(from, done).reduce((x, y) => x + y, 0);
    const n = done - from;
    return n >= 2 ? { n, r, rr: r / n } : null;
  })() : null;
  // ব্যাটিং: এখন যাঁরা উইকেটে; শেষ হলে সর্বোচ্চ দুজন
  const batIds = live ? [c.striker, c.ns].filter(Boolean) : inn ? [...inn.batters].sort((p, q) => q.r - p.r).slice(0, 2).map((b) => b.id) : [];
  // বোলিং: এই ওভারের বোলার আর আগের ওভারের বোলার
  const lastBalls = [];
  const bowlIds = [];
  if (inn) {
    const cb = live ? c.bowler || c.lastBowler : null;
    if (cb) bowlIds.push(cb);
    for (const b of [...inn.bowlers].sort((p, q) => q.w - p.w || p.r - q.r)) if (bowlIds.length < 2 && !bowlIds.includes(b.id) && (live ? b.id === c.lastBowler || bowlIds.length < 2 : true)) bowlIds.push(b.id);
  }
  void lastBalls;
  const part = live && inn?.parts?.length ? inn.parts[inn.parts.length - 1] : null;
  if (!inn) return null;
  return (
    <div className="lc-livebox">
      <div className="lc-rrline">
        {L("রান রেট", "CRR")}: <b>{N(inn.rr.toFixed(2))}</b>
        {c?.need != null && c.ballsLeft ? <> · {L("দরকারি", "RRR")}: <b>{N(((c.need * S.bpo) / c.ballsLeft).toFixed(2))}</b></> : null}
        {last5 ? <> · {L(`শেষ ${N(last5.n)} ওভার`, `Last ${last5.n} ov`)}: <b>{N(last5.r)}</b> ({N(last5.rr.toFixed(2))})</> : null}
      </div>
      {live && <Projected st={st} />}
      {live && <LiveWin m={m} st={st} />}
      {overs.length > 0 && (
        <div className="lc-strip">
          {overs.map(({ o, k, tot }, j) => (
            <div key={k} className={"lc-strip-o" + (j === 0 && live && inn.legal % S.bpo ? " cur" : "")}>
              <div className="lc-strip-n"><b>{N(tot)}</b><small>{L("রান", "runs")}</small></div>
              <div className="lc-over">{o.map((x, q) => <i key={q} className={ballCls(x)}>{x === "0" ? "•" : x}</i>)}</div>
              <small className="lc-strip-k muted">{L(`${N(k + 1)} নং ওভার`, `Over ${k + 1}`)}</small>
            </div>
          ))}
        </div>
      )}
      <div className="lc-tbl lc-tbl-live">
        <div className="lc-tr th"><span>{L("ব্যাটিং", "Batting")}</span><span>{L("রান", "R")}</span><span>{L("বল", "B")}</span><span>{L("৪", "4s")}</span><span>{L("৬", "6s")}</span><span>{L("স্ট্রা. রে.", "SR")}</span></div>
        {batIds.map((id) => {
          const b = inn.batters.find((x) => x.id === id) || { r: 0, b: 0, f4: 0, f6: 0, sr: 0 };
          return (
            <div key={id} className="lc-tr">
              <span className="lc-pcell"><Pic kind="player" id={id} name={nm(id)} size={26} /><button className="link lc-pn" onClick={() => lgo(`/local/p/${id}`)}>{nm(id)}{live && id === c.striker ? "*" : ""}</button></span>
              <span><b>{N(b.r)}</b></span><span>{N(b.b)}</span><span>{N(b.f4)}</span><span>{N(b.f6)}</span><span>{N((b.sr || 0).toFixed(1))}</span>
            </div>
          );
        })}
        <div className="lc-tr th b7"><span>{L("বোলিং", "Bowling")}</span><span title="ওভার">{L("ও", "O")}</span><span title="মেডেন">{L("মে", "M")}</span><span title="রান">{L("রা", "R")}</span><span title="উইকেট">{L("উই", "W")}</span><span></span><span title="ইকোনমি">{L("ইকো", "Econ")}</span></div>
        {bowlIds.map((id) => {
          const b = inn.bowlers.find((x) => x.id === id);
          if (!b) return null;
          return (
            <div key={id} className="lc-tr b7">
              <span className="lc-pcell"><Pic kind="player" id={id} name={nm(id)} size={26} /><button className="link lc-pn" onClick={() => lgo(`/local/p/${id}`)}>{nm(id)}{live && id === (c.bowler || c.lastBowler) ? "*" : ""}</button></span>
              <span>{N(b.oversTxt)}</span><span>{N(b.md)}</span><span>{N(b.r)}</span><span><b>{N(b.w)}</b></span><span></span><span>{N(b.econ.toFixed(2))}</span>
            </div>
          );
        })}
      </div>
      {part && (part.runs || part.balls) ? (
        <div className="lc-rrline muted">{L("জুটি", "P'ship")}: <b>{N(part.runs)} {L("রান", "runs")}, {N(part.balls)} {L("বল", "balls")}</b>{part.balls ? ` (${L("রান রেট", "RR")} ${N(((part.runs * S.bpo) / part.balls).toFixed(2))})` : ""}</div>
      ) : null}
      {inn.fow.length > 0 && <div className="lc-rrline muted">{L("শেষ উইকেট", "Last wkt")}: <b>{nm(inn.fow[inn.fow.length - 1].id)}</b> · {N(inn.fow[inn.fow.length - 1].r)}/{N(inn.fow[inn.fow.length - 1].w)} ({N(inn.fow[inn.fow.length - 1].over)} {L("ওভার", "ov")})</div>}
    </div>
  );
}
export const ballCls = (x) => (/W/.test(x) ? "w" : /^6/.test(x) && !/wd|nb|b/.test(x) ? "six" : /^4/.test(x) && !/wd|nb|b/.test(x) ? "four" : /wd|nb/.test(x) ? "ex" : x === "0" ? "dot" : "");

export function outText(o, nm, lang) {
  if (!o) return lang === "bn" ? "অপরাজিত" : "not out";
  const clean = (x) => (x === "…" ? "" : x);
  const f = o.f ? clean(nm(o.f)) : "";
  const b = o.bowl ? nm(o.bowl) : "";
  if (lang !== "bn") {
    return o.k === "bowled" ? `b ${b}` : o.k === "caught" ? (o.f && o.f === o.bowl ? `c & b ${b}` : `c ${o.wk ? "†" : ""}${f} b ${b}`) : o.k === "lbw" ? `lbw b ${b}`
      : o.k === "stumped" ? `st ${f} b ${b}` : o.k === "runout" ? `run out${f ? ` (${f})` : ""}` : o.k === "hitwicket" ? `hit wicket b ${b}` : o.k;
  }
  return o.k === "bowled" ? `বো ${b}` : o.k === "caught" ? (o.f && o.f === o.bowl ? `কট অ্যান্ড বো ${b}` : `ক ${o.wk ? "†" : ""}${f} বো ${b}`) : o.k === "lbw" ? `এলবিডব্লিউ বো ${b}`
    : o.k === "stumped" ? `স্টা ${f} বো ${b}` : o.k === "runout" ? `রান আউট${f ? ` (${f})` : ""}` : o.k === "hitwicket" ? `হিট উইকেট বো ${b}` : W_BN[o.k] || o.k;
}

export function Scorecard({ m, st, nm }) {
  const { L, N, lang } = useL();
  const [k, setK] = useStick("sc:k:" + m.id, 0);
  const xi = (side) => m.xi?.[side] || [];
  const inn = st.inns[Math.min(k, st.inns.length - 1)];
  if (!inn) return null;
  const tm = (side) => (side === "a" ? m.a : m.b);
  const innLabel = (i) => (st.test ? L(`${["১ম", "২য়"][Math.ceil((i + 1) / 2) - 1] || ""} ইনিংস`, `${["1st", "2nd"][Math.ceil((i + 1) / 2) - 1] || ""} inns`) : null);
  const score = (x) => `${N(x.runs)}${x.wkts < st.maxW ? "/" + N(x.wkts) : ""}${x.endReason === "dec" ? "d" : ""}`;
  const batted = new Set(inn.batters.map((b) => b.id));
  const dnb = xi(inn.bat).filter((p) => !batted.has(p));
  const ex = inn.extras;
  const exParts = [[ex.wd, L("ওয়াইড", "wd")], [ex.nb, L("নো-বল", "nb")], [ex.b, L("বাই", "b")], [ex.lb, L("লেগ বাই", "lb")], [ex.pen, L("পেনাল্টি", "pen")]].filter(([v]) => v);
  const parts = inn.parts.filter((p) => p.runs || p.balls);
  const maxPart = Math.max(1, ...parts.map((p) => p.runs));
  const Bat = ({ b }) => {
    const notOut = !b.out && !b.retired;
    return (
      <div className={"sc-row" + (notOut ? " no" : "")}>
        <span className="sc-who">
          <button className="sc-nm" onClick={() => lgo(`/local/p/${b.id}`)}>{nm(b.id)}{notOut && <i>*</i>}</button>
          <small>{b.retired && !b.out ? L("রিটায়ার্ড হার্ট", "retired hurt") : outText(b.out, nm, lang)}</small>
        </span>
        <span className="sc-r">{N(b.r)}</span><span>{N(b.b)}</span><span>{N(b.f4)}</span><span>{N(b.f6)}</span><span className="sc-sr">{N(b.sr.toFixed(1))}</span>
      </div>
    );
  };
  return (
    <div className="sec sc">
      {st.inns.length > 1 && (
        <div className="sc-tabs" role="tablist">
          {st.inns.map((x, i) => (
            <button key={i} role="tab" aria-selected={i === k} className={i === k ? "on" : ""} onClick={() => setK(i)}>
              <span className="sc-tab-top"><Pic kind="team" id={tm(x.bat)?.id} name={tm(x.bat)?.name} size={24} /><b>{tm(x.bat)?.name}</b></span>
              <span className="sc-tab-s"><strong>{score(x)}</strong><small>{[innLabel(i), L(`${N(x.oversTxt)} ওভার`, `${x.oversTxt} ov`), L(`রান রেট ${N(x.rr.toFixed(2))}`, `RR ${x.rr.toFixed(2)}`)].filter(Boolean).join(" · ")}</small></span>
            </button>
          ))}
        </div>
      )}
      <div className={"card sc-card" + (st.inns.length > 1 ? " tabbed" : "")}>
        <div className="sc-head">
          <Pic kind="team" id={tm(inn.bat)?.id} name={tm(inn.bat)?.name} size={36} />
          <span className="sc-head-t"><b>{tm(inn.bat)?.name}</b>{innLabel(k) && <small>{innLabel(k)}</small>}</span>
          <span className="sc-head-s"><b>{score(inn)}</b><small>{L(`${N(inn.oversTxt)} ওভার · রান রেট ${N(inn.rr.toFixed(2))}`, `${inn.oversTxt} ov · RR ${inn.rr.toFixed(2)}`)}</small></span>
        </div>

        <div className="sc-h"><span>{L("ব্যাটিং", "Batting")}</span><span>{L("রান", "R")}</span><span>{L("বল", "B")}</span><span>{L("৪", "4s")}</span><span>{L("৬", "6s")}</span><span className="sc-sr">{L("স্ট্রা. রে.", "SR")}</span></div>
        {inn.batters.map((b) => <Bat key={b.id} b={b} />)}
        <div className="sc-ex">
          <span>{L("অতিরিক্ত", "Extras")}<small>{[...exParts.map(([v, l]) => `${l} ${N(v)}`), ex.other ? L(`হিসাবের বাইরে ${N(ex.other)}`, `unattributed ${ex.other}`) : null].filter(Boolean).join(" · ") || "—"}</small></span>
          <b>{N(inn.extrasTotal)}</b>
        </div>
        <div className="sc-tot"><span>{L("মোট", "Total")}</span><b>{score(inn)}</b><small>{L(`${N(inn.oversTxt)} ওভার`, `${inn.oversTxt} ov`)}</small></div>
        {dnb.length > 0 && <div className="sc-note"><span>{L("ব্যাট করেননি", "Did not bat")}</span><p>{dnb.map((p, i) => <button key={p} onClick={() => lgo(`/local/p/${p}`)}>{nm(p)}{i < dnb.length - 1 ? "," : ""}</button>)}</p></div>}

        {inn.fow.length > 0 && (
          <div className="sc-block">
            <div className="sc-bh">{L("উইকেট পতন", "Fall of wickets")}</div>
            <div className="sc-fow">{inn.fow.map((f, i) => (
              <span key={i}><b>{N(f.r)}-{N(f.w)}</b><small>{nm(f.id)}</small><em>{L(`${N(f.over)} ওভার`, `${f.over} ov`)}</em></span>
            ))}</div>
          </div>
        )}

        <div className="sc-h b"><span>{L("বোলিং", "Bowling")}</span><span title={L("ওভার", "Overs")}>{L("ও", "O")}</span><span title={L("মেডেন", "Maidens")}>{L("মে", "M")}</span><span title={L("রান", "Runs")}>{L("রা", "R")}</span><span title={L("উইকেট", "Wickets")}>{L("উই", "W")}</span><span>{L("ডট", "0s")}</span><span className="sc-sr" title={L("ইকোনমি", "Economy")}>{L("ইকো", "Econ")}</span></div>
        {inn.bowlers.map((b) => (
          <div key={b.id} className={"sc-row b" + (b.w >= 3 ? " hot" : "")}>
            <span className="sc-who"><button className="sc-nm" onClick={() => lgo(`/local/p/${b.id}`)}>{nm(b.id)}</button>{b.wd || b.nb ? <small>{[b.wd ? L(`ওয়াইড ${N(b.wd)}`, `${b.wd} wd`) : "", b.nb ? L(`নো-বল ${N(b.nb)}`, `${b.nb} nb`) : ""].filter(Boolean).join(" · ")}</small> : null}</span>
            <span>{N(b.oversTxt)}</span><span>{N(b.md)}</span><span>{N(b.r)}</span><span className="sc-r">{N(b.w)}</span><span>{N(b.dots)}</span><span className="sc-sr">{N(b.econ.toFixed(1))}</span>
          </div>
        ))}

        {parts.length > 0 && (
          <div className="sc-block">
            <div className="sc-bh">{L("জুটি", "Partnerships")}<span className="sc-pt-key"><i className="a" />{L("প্রথম ব্যাটার", "Batter 1")}<i className="b" />{L("দ্বিতীয় ব্যাটার", "Batter 2")}<i className="x" />{L("অতিরিক্ত", "Extras")}</span></div>
            {parts.map((p, i) => {
              const ra = p.ind?.[p.a] || { r: 0, b: 0 }, rb = p.ind?.[p.b] || { r: 0, b: 0 }, ex = p.ex || 0;
              const tot = Math.max(1, p.runs), unb = i === parts.length - 1 && inn.wkts < p.wkt;
              const ord = L(["১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম", "৯ম", "১০ম"][p.wkt - 1] || `${N(p.wkt)}তম`, `${p.wkt}${["st", "nd", "rd"][((p.wkt + 90) % 100 - 10) % 10 - 1] || "th"}`);
              return (
                <div key={i} className={"sc-pt" + (p.runs === maxPart && p.runs > 0 ? " top" : "")}>
                  <div className="sc-pt-h">
                    <span>{L(`${ord} উইকেট`, `${ord} wicket`)}{unb && <em>{L("অবিচ্ছিন্ন", "unbeaten")}</em>}</span>
                    <span className="sc-pt-t"><b>{N(p.runs)}</b><small>{L(`${N(p.balls)} বল`, `${p.balls} b`)}</small></span>
                  </div>
                  {p.ind ? (
                    <>
                      <div className="sc-pt-who">
                        <span className="a"><button className="sc-nm" onClick={() => lgo(`/local/p/${p.a}`)}>{nm(p.a)}</button><small>{N(ra.r)} <i>({N(ra.b)})</i></small></span>
                        {p.b && <span className="b"><small>{N(rb.r)} <i>({N(rb.b)})</i></small><button className="sc-nm" onClick={() => lgo(`/local/p/${p.b}`)}>{nm(p.b)}</button></span>}
                      </div>
                      <div className="sc-pt-track"><span className="sc-pt-bar" style={{ width: `${Math.max(6, (p.runs * 100) / maxPart)}%` }}>
                        {ra.r > 0 && <i className="a" style={{ flexGrow: ra.r }} title={`${nm(p.a)} ${ra.r}`} />}
                        {ex > 0 && <i className="x" style={{ flexGrow: ex }} title={L(`অতিরিক্ত ${N(ex)}`, `Extras ${ex}`)} />}
                        {rb.r > 0 && <i className="b" style={{ flexGrow: rb.r }} title={`${nm(p.b)} ${rb.r}`} />}
                        {!p.runs && <i className="z" />}
                      </span></div>
                      {p.runs > 0 && <div className="sc-pt-pc"><span>{N(Math.round((ra.r * 100) / tot))}%</span>{ex > 0 && <span className="x">{L(`অতিরিক্ত ${N(ex)}`, `extras ${ex}`)}</span>}<span>{N(Math.round((rb.r * 100) / tot))}%</span></div>}
                    </>
                  ) : (
                    <>
                      <div className="sc-pt-who"><span className="a">{nm(p.a)}</span>{p.b && <span className="b">{nm(p.b)}</span>}</div>
                      <div className="sc-pt-track"><span className="sc-pt-bar" style={{ width: `${Math.max(6, (p.runs * 100) / maxPart)}%` }}><i className="a" style={{ flexGrow: 1 }} /></span></div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function BallByBall({ st, m, balls, nm }) {
  const { L, N } = useL();
  const [ci, setCi] = useState(st.inns[st.inns.length - 1]?.i || 1);
  return (
    <div className="sec">
      {balls?.length > 0 && nm && (
        <div className="card lc-bbb">
          <div className="lc-inn-h"><b>{L("ধারাভাষ্য", "Commentary")}</b>
            {st.inns.length > 1 && <span className="lc-chips">{st.inns.map((x) => <button key={x.i} className={"chip" + (ci === x.i ? " on" : "")} onClick={() => setCi(x.i)}>{sideName(m, x.bat)}</button>)}</span>}</div>
          <Commentary m={m} st={st} balls={balls} nm={nm} i={ci} />
        </div>
      )}
      {[...st.inns].reverse().map((inn) => (
        <div key={inn.i} className="card lc-bbb">
          <div className="lc-inn-h"><b>{sideName(m, inn.bat)}</b><span>{N(inn.runs)}/{N(inn.wkts)}</span></div>
          {inn.overs.map((o, k) => ({ o, k })).reverse().map(({ o, k }) => (
            <div key={k} className="lc-bbb-r">
              <span className="muted">{L("ওভার", "Ov")} {N(k + 1)}</span>
              <div className="lc-over">{o.map((x, j) => <i key={j} className={ballCls(x)}>{x === "0" ? "•" : x}</i>)}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ═════════ নাম লিখে খেলা কখনের মানুষ খোঁজা (খেলোয়াড়/অ্যাডমিন/স্কোরার যোগ) ═════════
// বানানের ছোট ভুলেও আসে (সার্ভারে lc_search_users); একই নামের কয়েকজন হলে ছবি দেখে বাছা যায়।
// onName থাকলে তালিকার শেষে "শুধু নাম দিয়ে যোগ" (অ্যাপে নেই এমন খেলোয়াড়)
// নাম লিখলে তিন রকম ফল: খেলা কখনে নিবন্ধিত মানুষ, আগে থেকে থাকা খেলোয়াড় (একই নাম বা কাছাকাছি বানান; "এটাই কি সেই খেলোয়াড়?"), আর নতুন নামে যোগ
export function PersonPicker({ onPick, onName, onPlayer, team, placeholder, exclude = [], busy }) {
  const { L, N } = useL();
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [pl, setPl] = useState(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); setPl(null); return; }
    let a = true;
    const h = setTimeout(() => {
      lc.rpc("lc_search_users", { p_q: t }).then((r) => a && setRes(r || [])).catch(() => a && setRes([]));
      if (onPlayer) lc.rpc("lc_player_suggest", { p_q: t, p_team: team || null }).then((r) => a && setPl(r || [])).catch(() => a && setPl([]));
    }, 280);
    return () => { a = false; clearTimeout(h); };
  }, [q]);
  const list = (res || []).filter((x) => !exclude.includes(x.user_id) && !exclude.includes(x.player_id));
  const shownP = new Set(list.map((x) => x.player_id).filter(Boolean));
  const plist = (pl || []).filter((p) => !exclude.includes(p.id) && !shownP.has(p.id) && !(p.user_id && exclude.includes(p.user_id)));
  const dup = new Set(list.map((x) => x.name).filter((n, i, arr) => arr.indexOf(n) !== i));
  const reset = () => { setQ(""); setRes(null); setPl(null); };
  const pick = (x) => { reset(); onPick(x); };
  const when = (d) => (d ? new Date(d).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : "");
  return (
    <div className="lc-pp">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder || L("নাম লিখুন", "Type a name")} maxLength={60} disabled={busy} />
      {q.trim().length >= 2 && (
        <div className="lc-pp-list">
          {res === null ? <div className="lc-pp-row muted">{L("খুঁজছি…", "Searching…")}</div> : null}
          {plist.length > 0 && (
            <>
              <div className="lc-pp-sec">{L("এই নামে আগে থেকে আছেন। এটাই কি সেই খেলোয়াড়?", "Already in the app. Is it one of these?")}</div>
              {plist.map((p) => (
                <button key={p.id} type="button" className={"lc-pp-row lc-pp-old" + (p.mine ? " mine" : "")} onClick={() => { reset(); onPlayer(p); }}>
                  <Pic kind="player" id={p.id} name={p.name} size={36} />
                  <span className="lc-pp-n"><b>{p.name}{p.mine && <em className="lc-pp-tag">{L("এই দলের", "This team")}</em>}</b>
                    <small className="muted">{[(p.teams || []).slice(0, 2).join(", "), p.matches ? L(`${N(p.matches)} ম্যাচ`, `${p.matches} matches`) : L("এখনো ম্যাচ নেই", "no matches yet"), p.last ? L(`শেষ ${when(p.last)}`, `last ${when(p.last)}`) : ""].filter(Boolean).join(" · ")}</small></span>
                  <span className="lc-pp-yes">{L("ইনি", "This one")}</span>
                </button>
              ))}
            </>
          )}
          {dup.size > 0 && <div className="lc-pp-hint">{L("একই নামে একাধিক জন আছেন, ছবি দেখে বাছুন", "Several people share this name; pick by photo")}</div>}
          {list.length > 0 && plist.length > 0 && <div className="lc-pp-sec">{L("খেলা কখনে অ্যাকাউন্ট আছে", "On Khela Kokhon")}</div>}
          {list.map((x) => (
            <button key={x.user_id} type="button" className="lc-pp-row" onClick={() => pick(x)}>
              <UserAvatar src={x.avatar} name={x.name} size={dup.has(x.name) ? 40 : 32} />
              <span className="lc-pp-n"><b>{x.name}</b><small className="muted">{x.player_id ? L("খেলোয়াড় হিসেবে যুক্ত", "Registered player") : L("খেলা কখনে যুক্ত", "On Khela Kokhon")}</small></span>
            </button>
          ))}
          {res !== null && !list.length && !plist.length && <div className="lc-pp-row muted">{L("এই নামে কাউকে পাওয়া যায়নি", "No one with this name")}</div>}
          {onName && (
            <button type="button" className="lc-pp-row lc-pp-add" onClick={() => { const n = q.trim(); reset(); onName(n); }}>
              <span className="lc-pp-plus">+</span>
              <span className="lc-pp-n"><b>{plist.length ? L(`ওপরের কেউ নন, "${q.trim()}" নামে নতুন`, `None of these: add "${q.trim()}"`) : L(`"${q.trim()}" নামে যোগ করুন`, `Add "${q.trim()}"`)}</b><small className="muted">{L("নতুন খেলোয়াড়; পরে কারও অ্যাকাউন্ট বা আগের প্রোফাইলের সাথে মেলানো যাবে", "New player; can be linked later")}</small></span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ═════════ একই মানুষের দুটো প্রোফাইল: খুঁজে দেখানো আর জোড়া দেওয়া (ক্যারিয়ার সিঙ্ক) ═════════
// player দিলে শুধু তাঁর জোড়া, team দিলে দলের, কিছু না দিলে সব
export function DupePairs({ player, team, toast, onDone, title, compact }) {
  const { L, N } = useL();
  const [list, setList] = useState(null);
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => lc.rpc("lc_dupe_pairs", { p_player: player || null, p_team: team || null }).then((r) => setList((r || []).filter((x) => x.can_a || x.can_b))).catch(() => setList([]));
  useEffect(() => { load(); }, [player, team]);
  if (!list?.length) return null;
  async function merge(from, to) {
    setBusy(true);
    const r = await lc.rpc("lc_merge_player", { p_from: from.id, p_to: to.id }).catch(() => null);
    setBusy(false); setAsk(null);
    if (r?.ok) { toast(L(`${from.name}-এর সব ম্যাচ এখন ${to.name}-এর প্রোফাইলে`, "Merged")); load(); onDone?.(to.id, from.id); }
    else toast(L("জোড়া দেওয়া গেল না (অনুমতি নেই, বা প্রোফাইলটা কারও অ্যাকাউন্টের)", "Couldn't merge"), 3500);
  }
  async function skip(x) {
    const r = await lc.rpc("lc_dupe_skip", { p_a: x.a.id, p_b: x.b.id }).catch(() => null);
    if (r?.ok) { setList((l) => l.filter((y) => y !== x)); toast(L("ঠিক আছে, আলাদা মানুষ হিসেবেই থাকবেন", "Kept separate")); }
  }
  const Side = ({ p }) => (
    <button className="lc-dp-p" onClick={() => lgo(`/local/p/${p.id}`)}>
      <Pic kind="player" id={p.id} name={p.name} size={compact ? 44 : 52} />
      <b>{p.name}</b>
      <small className="muted">{(p.teams || []).slice(0, 2).join(", ") || L("দল নেই", "No team")}</small>
      <small><b>{N(p.matches || 0)}</b> {L("ম্যাচ", "matches")}{p.user_id ? <em className="lc-tag">{L("অ্যাপে আছেন", "On app")}</em> : null}</small>
    </button>
  );
  return (
    <div className="lc-dp">
      <h2 className="lc-ts-h">{title || L("একই খেলোয়াড় দুবার?", "Same player twice?")}</h2>
      <p className="muted lc-note">{L("নাম মেলে, কখনো একই ম্যাচে খেলেননি, আর একই দল বা একই সতীর্থদের সাথে খেলেছেন। একই মানুষ হলে জুড়ে দিন, দুই প্রোফাইলের সব ম্যাচ এক ক্যারিয়ারে চলে আসবে।", "Similar names, never in the same match, and shared teams or teammates. If it's one person, merge to combine their careers.")}</p>
      {list.map((x, k) => (
        <div key={x.a.id + x.b.id} className="card lc-dp-c" style={{ animationDelay: `${k * 50}ms` }}>
          <div className="lc-dp-row"><Side p={x.a} /><span className="lc-dp-eq">=?</span><Side p={x.b} /></div>
          <div className="lc-dp-ev">
            {x.teams > 0 && <span>{L(`একই দলে খেলেছেন`, "Same team")}</span>}
            {x.mates > 0 && <span>{L(`${N(x.mates)} জন একই সতীর্থ`, `${x.mates} shared teammates`)}</span>}
            <span>{L("কখনো একসাথে খেলেননি", "Never in the same match")}</span>
          </div>
          {ask === x ? (
            <div className="lc-dp-ask">
              <b>{L("কোন নামটা থাকবে?", "Which name stays?")}</b>
              <div className="lc-two">
                {x.can_b && <button className="btn" disabled={busy} onClick={() => merge(x.b, x.a)}>{x.a.name}</button>}
                {x.can_a && <button className="btn" disabled={busy} onClick={() => merge(x.a, x.b)}>{x.b.name}</button>}
              </div>
              <small className="muted">{L("অন্য প্রোফাইলের সব রান, উইকেট আর ম্যাচ এই নামে চলে আসবে। পরে আলাদা করা যাবে না।", "The other profile's matches move here. This can't be undone.")}</small>
              <button className="link" onClick={() => setAsk(null)}>{L("বাতিল", "Cancel")}</button>
            </div>
          ) : (
            <div className="lc-two lc-mt"><button className="btn ghost" onClick={() => skip(x)}>{L("আলাদা মানুষ", "Different people")}</button><button className="btn" onClick={() => setAsk(x)}>{L("একই মানুষ, জুড়ে দিন", "Same person, merge")}</button></div>
          )}
        </div>
      ))}
    </div>
  );
}

// ═════════ নিজে খুঁজে দুই প্রোফাইল মেলানো (খেলোয়াড়ের পাতা থেকে) ═════════
function MergeSheet({ id, toast, onClose, onDone }) {
  const { L, N } = useL();
  const [me, setMe] = useState(null);
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [pick, setPick] = useState(null);
  const [together, setTogether] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { lc.rpc("lc_player_brief", { p: id }).then((b) => { setMe(b); setQ(b?.name || ""); }).catch(() => setMe(false)); }, [id]);
  useEffect(() => {
    const t = q.trim(); if (t.length < 2) { setRes([]); return; }
    let a = true; setRes(null);
    const h = setTimeout(() => lc.rpc("lc_player_suggest", { p_q: t, p_team: null }).then((r) => a && setRes((r || []).filter((x) => x.id !== id))).catch(() => a && setRes([])), 300);
    return () => { a = false; clearTimeout(h); };
  }, [q, id]);
  // একই ম্যাচে দুজন থাকলে কখনোই একই মানুষ নন
  useEffect(() => {
    if (!pick) return; setTogether(null);
    Promise.all([lc.rpc("lc_player_matches", { p_player: id }), lc.rpc("lc_player_matches", { p_player: pick.id })])
      .then(([x, y]) => { const s = new Set((x || []).map((m) => m.id)); setTogether((y || []).some((m) => s.has(m.id))); }).catch(() => setTogether(false));
  }, [pick, id]);
  async function merge(from, to) {
    setBusy(true);
    const r = await lc.rpc("lc_merge_player", { p_from: from.id, p_to: to.id }).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast(L(`${from.name}-এর সব ম্যাচ এখন ${to.name}-এর প্রোফাইলে`, "Merged")); onDone(to.id, from.id); return; }
    toast(r?.error === "registered" ? L(`${from.name} অ্যাপে নিজের অ্যাকাউন্টে যুক্ত, তাই তাঁর নামটাই রাখতে হবে`, "That profile belongs to an account; keep that one instead")
      : r?.error === "forbidden" ? L("যে প্রোফাইলটা মুছে যাবে, তার দলের অ্যাডমিন হলে তবেই মেলানো যায়", "You need to be an admin of that player's team")
      : L("মেলানো গেল না", "Couldn't merge"), 4000);
  }
  const Side = ({ p }) => (
    <div className="lc-dp-p">
      <Pic kind="player" id={p.id} name={p.name} size={48} />
      <b>{p.name}</b>
      <small className="muted">{(p.teams || []).slice(0, 2).join(", ") || L("দল নেই", "No team")}</small>
      <small><b>{N(p.matches || 0)}</b> {L("ম্যাচ", "matches")}{p.user_id ? <em className="lc-tag">{L("অ্যাপে আছেন", "On app")}</em> : null}</small>
    </div>
  );
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet lc-merge" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div className="lc-merge-h"><b className="lc-merge-t">{L("একই খেলোয়াড়ের দুই প্রোফাইল মেলান", "Merge two profiles of one player")}</b><button className="lc-x" aria-label={L("বন্ধ", "Close")} onClick={onClose}>×</button></div>
        {!pick ? (
          <>
            <p className="muted lc-note">{L("একই মানুষের নামে দুটো প্রোফাইল হয়ে গেলে অন্যটা খুঁজে বের করুন। মেলালে দুই প্রোফাইলের সব রান, উইকেট আর ম্যাচ এক ক্যারিয়ারে চলে আসবে।", "If one person has two profiles, find the other one. Merging combines both careers.")}</p>
            <div className="lc-pp"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("অন্য প্রোফাইলের নাম লিখুন", "Type the other profile's name")} maxLength={60} autoFocus /></div>
            <div className="lc-pp-list lc-merge-l">
              {res === null ? <div className="lc-pp-row muted">{L("খুঁজছি…", "Searching…")}</div>
                : !res.length ? <div className="lc-pp-row muted">{q.trim().length < 2 ? L("অন্তত দুই অক্ষর লিখুন", "Type at least two letters") : L("এই নামে আর কাউকে পাওয়া গেল না। নামের অন্য বানানে চেষ্টা করুন।", "No one else found. Try another spelling.")}</div>
                : res.map((x) => (
                  <button key={x.id} type="button" className="lc-pp-row lc-pp-old" onClick={() => setPick(x)}>
                    <Pic kind="player" id={x.id} name={x.name} size={36} />
                    <span className="lc-pp-n"><b>{x.name}</b><small className="muted">{[(x.teams || []).slice(0, 2).join(", "), x.matches ? L(`${N(x.matches)} ম্যাচ`, `${x.matches} matches`) : L("এখনো ম্যাচ নেই", "no matches yet")].filter(Boolean).join(" · ")}</small></span>
                    <span className="lc-pp-yes">{L("বাছুন", "Pick")}</span>
                  </button>
                ))}
            </div>
          </>
        ) : (
          <>
            {me && <div className="card lc-dp-c lc-mt"><div className="lc-dp-row"><Side p={me} /><span className="lc-dp-eq">=?</span><Side p={pick} /></div></div>}
            {together === null ? <Loading /> : together ? (
              <p className="lc-merge-no">{L("এই দুজন একই ম্যাচে খেলেছেন, তাই একই মানুষ হতে পারেন না। মেলানো যাবে না।", "These two played in the same match, so they can't be the same person.")}</p>
            ) : (
              <div className="lc-dp-ask">
                <b>{L("কোন নামটা থাকবে?", "Which name stays?")}</b>
                <div className="lc-two">
                  {me && <button className="btn" disabled={busy} onClick={() => merge(pick, me)}>{me.name}</button>}
                  <button className="btn" disabled={busy || !me} onClick={() => merge(me, pick)}>{pick.name}</button>
                </div>
                <small className="muted">{L("অন্য প্রোফাইলের সব রান, উইকেট আর ম্যাচ এই নামে চলে আসবে, অন্যটা মুছে যাবে। পরে আলাদা করা যাবে না।", "The other profile's matches move here and it is removed. This can't be undone.")}</small>
              </div>
            )}
            <button className="btn ghost block lc-mt" onClick={() => setPick(null)}>{L("অন্য কাউকে খুঁজুন", "Pick someone else")}</button>
          </>
        )}
      </div>
    </div>
  );
}

// ═════════ সব সম্ভাব্য একই খেলোয়াড় (অ্যাডমিনের জন্য) ═════════
function SyncPage({ user, toast, goProfile }) {
  const { L } = useL();
  const [n, setN] = useState(0);
  return (
    <>
      <Back />
      <div className="sec">
        {!user ? <div className="card empty"><p>{L("দেখতে লগইন করুন", "Log in to see this")}</p><button className="btn" onClick={goProfile}>{L("লগইন", "Log in")}</button></div> : (
          <>
            <DupePairs key={n} toast={toast} title={L("খেলোয়াড় মেলানো", "Match players")} onDone={() => setN((x) => x + 1)} />
            <div className="card empty lc-dp-none">{L("আপনার দলগুলোতে মেলানোর মতো আর কোনো জোড়া নেই", "Nothing else to match in your teams")}</div>
          </>
        )}
      </div>
    </>
  );
}

// ═════════ অ্যাডমিন ও স্কোরার (নাম খুঁজে, বা ইমেইল দিয়ে) ═════════
export function AdminBox({ scope, id, toast, title }) {
  const { L } = useL();
  const [list, setList] = useState(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(scope === "team" ? "admin" : "scorer");
  const [open, setOpen] = useState(false);
  const [byEmail, setByEmail] = useState(false);
  const [qr, setQr] = useState(null);
  const { lang } = useL();
  const load = () => lc.rpc("lc_admin_list", { p_scope: scope, p_id: id }).then(setList).catch(() => setList([]));
  async function addUser(x) {
    const r = await lc.rpc("lc_add_admin_user", { p_scope: scope, p_id: id, p_user: x.user_id, p_role: role }).catch(() => null);
    if (r?.ok) { toast(L(`${x.name} এখন ${role === "admin" ? "অ্যাডমিন" : "স্কোরার"}`, `${x.name} added`)); load(); } else toast(L("যোগ করা গেল না", "Couldn't add"), 3000);
  }
  useEffect(() => { if (open) load(); }, [open]);
  async function add(e) {
    e.preventDefault();
    const r = await lc.rpc("lc_add_admin", { p_scope: scope, p_id: id, p_email: email, p_role: role }).catch(() => null);
    if (r?.ok) { setEmail(""); toast(L("যোগ হয়েছে", "Added")); load(); }
    else toast(r?.error === "nouser" ? L("এই ইমেইলে খেলা কখনে কোনো অ্যাকাউন্ট নেই। আগে তাঁকে সাইন আপ করতে বলুন।", "No account with this email. Ask them to sign up first.") : L("যোগ করা গেল না", "Couldn't add"), 4000);
  }
  // কিউআর আমন্ত্রণ: স্ক্যান করে লগইন করলেই স্কোরার/অ্যাডমিন (২৪ ঘণ্টা)
  async function invite() {
    const r = await lc.rpc("lc_make_invite", { p_scope: scope, p_id: id, p_role: role }).catch((e) => ({ error: missingDb(e) ? "db" : "x" }));
    if (r?.ok) setQr(r.token);
    else toast(r?.error === "db" ? L("কিউআর আমন্ত্রণ শিগগির চালু হবে", "QR invites are coming soon") : L("আমন্ত্রণ তৈরি করা গেল না", "Couldn't create the invite"), 3000);
  }
  async function remove(u) {
    const r = await lc.rpc("lc_remove_admin", { p_scope: scope, p_id: id, p_user: u }).catch(() => null);
    if (r?.ok) load(); else toast(r?.error === "last" ? L("শেষ অ্যাডমিনকে সরানো যায় না", "Can't remove the last admin") : L("সরানো গেল না", "Couldn't remove"), 3000);
  }
  return (
    <div className="card lc-admins">
      {qr && <QrSheet bn={lang === "bn"} toast={toast} onClose={() => setQr(null)} url={`${location.origin}/local/join/${qr}`} file="scorer-invite-qr.png"
        title={role === "admin" ? L("অ্যাডমিন হওয়ার আমন্ত্রণ", "Admin invite") : L("স্কোরার হওয়ার আমন্ত্রণ", "Scorer invite")} sub={title}
        note={L("স্ক্যান করে লগইন করলেই যুক্ত হবেন · ২৪ ঘণ্টা", "Scan and log in to join · valid 24 hours")}
        extra={<p className="muted lc-note qr-warn">{L("যাঁকে যুক্ত করতে চান শুধু তাঁকেই দেখান বা পাঠান। যিনি স্ক্যান করবেন তিনিই যুক্ত হবেন।", "Only show this to the person you want to add.")}</p>} />}
      <button className="lc-inn-h" onClick={() => setOpen((x) => !x)}><b>{title}</b><span className="muted">{open ? "−" : "+"}</span></button>
      {open && (
        <div className="lc-pad">
          {list === null ? <Loading /> : list.map((a) => (
            <div key={a.user_id} className="lc-adm-r">
              <span>{a.name || L("নাম নেই", "No name")}{a.me ? L(" (আপনি)", " (you)") : ""}</span>
              <small className="muted">{a.role === "admin" ? L("অ্যাডমিন", "Admin") : L("স্কোরার", "Scorer")}</small>
              {!a.me && <button className="link" onClick={() => remove(a.user_id)}>{L("সরান", "Remove")}</button>}
            </div>
          ))}
          <div className="lc-adm-add">
            <div className="seg">
              <button type="button" className={role === "admin" ? "on" : ""} onClick={() => setRole("admin")}>{L("অ্যাডমিন", "Admin")}</button>
              <button type="button" className={role === "scorer" ? "on" : ""} onClick={() => setRole("scorer")}>{L("স্কোরার", "Scorer")}</button>
            </div>
            {byEmail ? (
              <form onSubmit={add} className="lc-adm-add">
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={L("তাঁর ইমেইল (খেলা কখনের অ্যাকাউন্ট)", "Their email (Khela Kokhon account)")} />
                <button className="btn block">{L("যোগ করুন", "Add")}</button>
              </form>
            ) : (
              <PersonPicker onPick={addUser} exclude={(list || []).map((a) => a.user_id)} placeholder={role === "admin" ? L("অ্যাডমিন করতে নাম লিখুন", "Type a name to add an admin") : L("স্কোরার করতে নাম লিখুন", "Type a name to add a scorer")} />
            )}
            <button type="button" className="btn ghost block lc-adm-qr" onClick={invite}>{role === "admin" ? L("কিউআর দিয়ে অ্যাডমিন যোগ", "Add admin by QR") : L("কিউআর দিয়ে স্কোরার যোগ", "Add scorer by QR")}</button>
            <button type="button" className="link lc-adm-alt" onClick={() => setByEmail((x) => !x)}>{byEmail ? L("নাম দিয়ে খুঁজুন", "Search by name") : L("নামে না পেলে ইমেইল দিয়ে যোগ করুন", "Not found? Add by email")}</button>
            <small className="muted">{L("অ্যাডমিন সব বদলাতে পারেন; স্কোরার শুধু স্কোর তোলেন।", "Admins can change everything; scorers only score.")}</small>
          </div>
        </div>
      )}
    </div>
  );
}

// ═════════ দলের পাতা ═════════
function TeamPage({ id, user, goProfile, toast }) {
  const { L, N } = useL();
  const [t, setT] = useStick("team:" + id, null);
  const [mem, setMem] = useStick("team:mem:" + id, null);
  const [ms, setMs] = useStick("team:ms:" + id, null);
  const [can, setCan] = useState(false);
  const [merge, setMerge] = useState(null);
  const [tab, setTab] = useStick("team:tab:" + id, "stats");
  const [parent, setParent] = useState(null);
  const [rename, setRename] = useState(null);
  const load = () => {
    lc.team(id).then((x) => { setT(x || false); setParent(null); if (x?.parent_id) lc.team(x.parent_id).then(setParent).catch(() => {}); }).catch(() => setT(false));
    lc.members(id).then(setMem).catch(() => setMem([]));
  };
  const [kids, setKids] = useStick("team:kids:" + id, []);
  useEffect(() => {
    load();
    const own = lc.teamMatches([id]).catch(() => []);
    lc.children(id).then(async (k) => {
      setKids(k);
      const [a, b] = await Promise.all([own, k.length ? lc.teamMatches(k.map((x) => x.id)).catch(() => []) : []]);
      const seen = new Set(); setMs([...a, ...b].filter((m) => !seen.has(m.id) && seen.add(m.id)).sort((x, y) => new Date(y.scheduled_at || y.created_at) - new Date(x.scheduled_at || x.created_at)));
    });
  }, [id]);
  useEffect(() => { if (user) lc.can("team", id, "admin").then(setCan); }, [id, user?.id]);
  if (t === null) return <Loading />;
  if (!t) return <><Back /><div className="sec"><div className="card empty">{L("দলটি পাওয়া যায়নি", "Team not found")}</div></div></>;
  const isMember = user && mem?.some((p) => p.user_id === user.id);
  async function addPlayer(n) {
    try { const p = await lc.newPlayer(n); await lc.addMember(id, p.id); load(); }
    catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }
  // খেলা কখনে নিবন্ধিত কাউকে: তাঁর নিজের খেলোয়াড়-সারি (ক্যারিয়ার তাঁর প্রোফাইলে)
  async function addRegistered(x) {
    try { const p = await lc.rpc("lc_player_for_user", { p_user: x.user_id }); await lc.addMember(id, p.id).catch(() => {}); toast(L(`${x.name} দলে যুক্ত হলেন`, `${x.name} added`)); load(); }
    catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }
  async function join() {
    if (!user) return goProfile();
    const r = await lc.rpc("lc_join_team", { p_code: t.code }).catch(() => null);
    if (r?.ok) { toast(L("দলে যোগ দিয়েছেন", "Joined the team")); load(); } else toast(L("যোগ দেওয়া গেল না", "Couldn't join"), 3000);
  }
  async function doMerge(toId) {
    const r = await lc.rpc("lc_merge_player", { p_from: merge.id, p_to: toId }).catch(() => null);
    setMerge(null);
    if (r?.ok) { toast(L("জুড়ে দেওয়া হয়েছে; আগের সব রান-উইকেট এখন তাঁর প্রোফাইলে", "Linked")); load(); } else toast(L("জোড়া গেল না", "Couldn't link"), 3000);
  }
  const registered = (mem || []).filter((p) => p.user_id);
  const shareCode = () => {
    const txt = L(`"${t.name}" দলে যোগ দিতে খেলা কখন? অ্যাপে কোড দিন: ${t.code}\n${location.origin}/local/team/${t.id}`, `Join ${t.name} on Khela Kokhon with code ${t.code}`);
    if (navigator.share) navigator.share({ text: txt }).catch(() => {}); else navigator.clipboard?.writeText(txt).then(() => toast(L("কপি হয়েছে", "Copied")));
  };
  return (
    <>
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{L("দল", "Team")}</span></div>
      <div className="lc-hero2">
        {can ? <PicEdit kind="team" id={t.id} name={t.name} size={84} toast={toast} /> : <Pic kind="team" id={t.id} name={t.name} size={84} />}
        <div><h1>{t.name}</h1><small>{[t.place, mem ? L(`${N(mem.length)} জন খেলোয়াড়`, `${mem.length} players`) : null].filter(Boolean).join(" · ")}</small>
          {can && <button className="lc-name-e" onClick={() => setRename({ kind: "team", id: t.id, en: t.name_en || t.name, bn: t.name_bn || "" })}>{L("নাম বদলান", "Edit name")}</button>}
          <FollowBtn user={user} kind="team" id={t.id} goProfile={goProfile} toast={toast} small />
          <button className="lc-card-btn ghost lc-cmp-btn" onClick={() => lgo(`/local/compare?t=${t.id}`)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v16M16 4v16M3 9l5-5 5 5M11 15l5 5 5-5" /></svg>{L("অন্য দলের সাথে তুলনা", "Compare with a team")}</button></div>
      </div>
      {can && !t.name_bn && <BnNameBox kind="team" id={t.id} name={t.name} onDone={load} toast={toast} />}
      {(can || isMember) && (
        <div className="sec">
          <div className="card lc-codebox">
            <div><small className="muted">{L("দলের কোড", "Team code")}</small><b>{t.code}</b></div>
            <button className="btn ghost" onClick={shareCode}>{L("শেয়ার", "Share")}</button>
          </div>
          <p className="muted lc-note">{L("খেলোয়াড়েরা প্রোফাইলে \"খেলোয়াড় হিসেবে যুক্ত হোন\" চেপে এই কোড দিলেই দলে যোগ হবেন।", "Players join by entering this code in their profile.")}</p>
        </div>
      )}
      {!isMember && !can && user && <div className="sec"><button className="btn ghost block" onClick={join}>{L("এই দলে খেলোয়াড় হিসেবে যোগ দিন", "Join this team as a player")}</button></div>}
      <div className="mp-tabs afp-tabs" role="tablist">
        {[["stats", L("পরিসংখ্যান", "Stats")], ["matches", L("ম্যাচ", "Matches")], ["players", L("খেলোয়াড়", "Players")]].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {rename && <RenameSheet r={rename} onClose={() => setRename(null)} onDone={() => { setRename(null); load(); }} toast={toast} />}
      {kids.length > 0 && <div className="sec lc-kids"><span className="muted">{L("এই ক্লাবের দল", "Teams in this club")}</span>{kids.map((k) => <button key={k.id} className="chip" onClick={() => lgo(`/local/team/${k.id}`)}>{k.name}</button>)}</div>}
      {parent && <div className="sec lc-kids"><span className="muted">{L("ক্লাব", "Club")}</span><button className="chip" onClick={() => lgo(`/local/team/${parent.id}`)}>{parent.name}</button></div>}
      {tab === "stats" && <TeamStats team={t} ms={ms} fam={[id, ...kids.map((x) => x.id)]} />}
      {tab === "players" && <div className="sec">
        {mem === null ? <Loading /> : (
          <div className="card">
            {mem.length === 0 && <div className="empty">{L("এখনো কোনো খেলোয়াড় নেই", "No players yet")}</div>}
            {mem.map((p) => (
              <div key={p.id} className="lc-pl-r">
                <span className="lc-pcell">{can && !p.user_id ? <PicEdit kind="player" id={p.id} name={p.name} size={36} toast={toast} /> : <Pic kind="player" id={p.id} name={p.name} size={36} />}<button className="link lc-pn" onClick={() => lgo(`/local/p/${p.id}`)}>{p.name}</button></span>
                <span className="lc-pl-acts">
                  {p.user_id ? <small className="lc-tag">{L("অ্যাপে আছেন", "On app")}</small> : can && registered.length > 0 ? <button className="link" onClick={() => setMerge(p)}>{L("জুড়ুন", "Link")}</button> : null}
                  {can && <button className="lc-x" aria-label={L("দল থেকে সরান", "Remove")} onClick={async () => {
                    if (!confirm(L(`${p.name}-কে দল থেকে সরাবেন? তাঁর আগের রান-উইকেট থেকে যাবে।`, `Remove ${p.name} from the team?`))) return;
                    const { error } = await sb.from("lc_team_players").delete().eq("team_id", id).eq("player_id", p.id);
                    if (error) toast(L("সরানো গেল না", "Couldn't remove"), 3000); else load();
                  }}>×</button>}
                </span>
              </div>
            ))}
            {can && (
              <div className="lc-pad"><PersonPicker onPick={addRegistered} onName={addPlayer} team={id} onPlayer={async (x) => { try { await lc.addMember(id, x.id); toast(L(`${x.name} দলে যুক্ত হলেন`, `${x.name} added`)); load(); } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); } }} exclude={(mem || []).map((p) => p.id).concat((mem || []).map((p) => p.user_id).filter(Boolean))} placeholder={L("খেলোয়াড়ের নাম লিখুন", "Type a player's name")} /></div>
            )}
          </div>
        )}
      </div>}
      {tab === "players" && can && <div className="sec"><DupePairs team={id} toast={toast} compact onDone={() => load()} /></div>}
      {merge && (
        <div className="veil" onClick={() => setMerge(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <h3>{L(`"${merge.name}"-কে কার সাথে জুড়বেন?`, `Link "${merge.name}" to`)}</h3>
            <p className="muted lc-note">{L("হাতে লেখা নামের সব রান-উইকেট বেছে নেওয়া খেলোয়াড়ের প্রোফাইলে চলে যাবে।", "All stats move to the chosen player.")}</p>
            {registered.map((p) => <button key={p.id} className="btn ghost block lc-mb" onClick={() => doMerge(p.id)}>{p.name}</button>)}
          </div>
        </div>
      )}
      {tab === "matches" && <div className="sec">
        {ms === null ? <Loading /> : ms.length ? <div className="lc-list">{ms.map((m) => <MatchCard key={m.id} m={m} />)}</div> : <div className="card empty">{L("এখনো কোনো ম্যাচ নেই", "No matches yet")}</div>}
      </div>}
      {can && <div className="sec"><AdminBox scope="team" id={t.id} toast={toast} title={L("দলের অ্যাডমিন", "Team admins")} /></div>}
      {can && (
        <div className="sec">
          <DeleteButton label={L("দল মুছে ফেলুন", "Delete team")} confirmText={t.name}
            warn={L(`"${t.name}" দল, এর খেলোয়াড়ের তালিকা আর এই দলের সব ম্যাচ মুছে যাবে। খেলোয়াড়দের নিজেদের প্রোফাইল থাকবে। পরে আর ফেরানো যাবে না।`, `The team, its roster and all its matches will be deleted.`)}
            onYes={async () => {
              const r = await lc.rpc("lc_delete_team", { p_team: t.id }).catch(() => null);
              if (r?.ok) { toast(L("দল মুছে ফেলা হয়েছে", "Team deleted")); lgo("/local", true); }
              else toast(r?.error === "used" ? L(`এই দল অন্যের টুর্নামেন্টের ${N(r.n)}টি ম্যাচে আছে, সেগুলো মোছার অনুমতি আপনার নেই`, `This team is in ${r.n} match(es) you can't delete`) : L("মোছা গেল না", "Couldn't delete"), 4500);
            }} />
        </div>
      )}
    </>
  );
}

// ═════════ নিয়মের ফর্ম (নতুন ম্যাচ/টুর্নামেন্ট) ═════════
// সংখ্যার চিপ + "অন্য" (তালিকায় না থাকলে নিজে লিখে দেওয়া, যেমন ১৪ ওভার)
function NumChips({ value, opts, onPick, min = 1, max = 100, fmt }) {
  const { L, N } = useL();
  const isOther = value != null && !opts.includes(value);
  const [open, setOpen] = useState(isOther);
  const [txt, setTxt] = useState(isOther ? String(value) : "");
  const commit = (t) => { const n = parseInt(String(t).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)), 10); if (n >= min && n <= max) onPick(n); };
  return (
    <div className="lc-chips wrap">
      {opts.map((o) => <button type="button" key={o} className={"chip" + (value === o && !open ? " on" : "")} onClick={() => { setOpen(false); onPick(o); }}>{fmt ? fmt(o) : N(o)}</button>)}
      {open ? (
        <input className="lc-num" type="number" inputMode="numeric" min={min} max={max} autoFocus value={txt} placeholder={L("লিখুন", "Type")}
          onChange={(e) => { setTxt(e.target.value); commit(e.target.value); }} />
      ) : (
        <button type="button" className={"chip" + (isOther ? " on" : "")} onClick={() => setOpen(true)}>{isOther ? (fmt ? fmt(value) : N(value)) : L("অন্য…", "Other…")}</button>
      )}
    </div>
  );
}

export function RulesForm({ value, onChange }) {
  const { L, N } = useL();
  const v = { ...settingsOf({ settings: value }) };
  const set = (k, x) => onChange({ ...v, [k]: x });
  const test = v.format === "test";
  const Chips = ({ k, opts, fmt }) => (
    <div className="lc-chips wrap">{opts.map((o) => <button type="button" key={String(o)} className={"chip" + (v[k] === o ? " on" : "")} onClick={() => set(k, o)}>{fmt ? fmt(o) : N(o)}</button>)}</div>
  );
  return (
    <div className="lc-rules">
      <label className="lc-lbl">{L("ম্যাচের ধরন", "Match type")}</label>
      <div className="lc-seg3 two">
        <button type="button" className={!test ? "on" : ""} onClick={() => onChange({ ...v, format: "limited", overs: v.overs || 10, freeHit: true })}>{L("সীমিত ওভার", "Limited overs")}</button>
        <button type="button" className={test ? "on" : ""} onClick={() => onChange({ ...v, format: "test", days: v.days || 2, overs: 0, freeHit: false, maxBo: 0 })}>{L("টেস্ট (কয়েক দিনের)", "Test (multi-day)")}</button>
      </div>
      {test ? (
        <>
          <label className="lc-lbl">{L("কয় দিনের ম্যাচ", "Number of days")}</label>
          <NumChips value={v.days} opts={[1, 2, 3, 4, 5]} max={7} onPick={(n) => set("days", n)} fmt={(n) => L(`${N(n)} দিন`, `${n} day${n > 1 ? "s" : ""}`)} />
          <p className="muted lc-note">{L(`প্রতি দল দুই ইনিংস ব্যাট করবে, ওভারের সীমা নেই। ইনিংস ঘোষণা, দিনের খেলা শেষ আর ড্র স্কোরারের "আরও" থেকে। প্রথম ইনিংসে ${N(followOnMargin(v.days || 5))} রান এগিয়ে থাকলে ফলো-অন করানো যাবে।`, `Two innings each, no over limit. Follow-on at a ${followOnMargin(v.days || 5)}-run lead.`)}</p>
        </>
      ) : (
        <>
          <label className="lc-lbl">{L("ইনিংসপ্রতি ওভার", "Overs per innings")}</label>
          <NumChips value={v.overs} opts={[5, 6, 8, 10, 12, 15, 20, 25, 50]} max={100} onPick={(n) => set("overs", n)} />
        </>
      )}
      <label className="lc-lbl">{L("দলে খেলোয়াড়", "Players per side")}</label>
      <NumChips value={v.players} opts={[5, 6, 7, 8, 9, 10, 11]} min={2} max={20} onPick={(n) => set("players", n)} />
      <label className="lc-lbl">{L("বল", "Ball")}</label>
      <Chips k="ball" opts={["tape", "tennis", "leather"]} fmt={(o) => ({ tape: L("টেপ টেনিস", "Tape tennis"), tennis: L("টেনিস", "Tennis"), leather: L("চামড়ার বল", "Leather") })[o]} />
      <label className="lc-lbl">{L("ওভারে বল", "Balls per over")}</label>
      <NumChips value={v.bpo} opts={[4, 5, 6, 8]} min={1} max={12} onPick={(n) => set("bpo", n)} />
      <label className="lc-lbl">{L("ওয়াইডে রান", "Runs for a wide")}</label>
      <Chips k="wd" opts={[0, 1, 2]} />
      <label className="lc-lbl">{L("নো-বলে রান", "Runs for a no-ball")}</label>
      <Chips k="nb" opts={[0, 1, 2]} />
      {!test && (
        <>
          <label className="lc-lbl">{L("বোলারপ্রতি সর্বোচ্চ ওভার", "Max overs per bowler")}</label>
          <div className="lc-chips wrap">
            <button type="button" className={"chip" + (v.maxBo == null ? " on" : "")} onClick={() => set("maxBo", null)}>{L(`নিয়ম মতো (${N(v.overs ? Math.ceil(v.overs / 5) : 0)})`, `Standard (${v.overs ? Math.ceil(v.overs / 5) : 0})`)}</button>
            <button type="button" className={"chip" + (v.maxBo === 0 ? " on" : "")} onClick={() => set("maxBo", 0)}>{L("সীমা নেই", "No limit")}</button>
          </div>
          <NumChips value={v.maxBo > 0 ? v.maxBo : null} opts={[1, 2, 3, 4, 5, 10]} max={50} onPick={(n) => set("maxBo", n)} />
          <label className="lc-lbl">{L("পাওয়ারপ্লে (শুরুর ওভার)", "Powerplay overs")}</label>
          <div className="lc-chips wrap">
            <button type="button" className={"chip" + (v.pp == null ? " on" : "")} onClick={() => set("pp", null)}>{L(`নিয়ম মতো (${N(ppOvers(v))})`, `Standard (${ppOvers(v)})`)}</button>
            <button type="button" className={"chip" + (v.pp === 0 ? " on" : "")} onClick={() => set("pp", 0)}>{L("নেই", "None")}</button>
          </div>
          <NumChips value={v.pp > 0 ? v.pp : null} opts={[2, 3, 4, 6, 10]} max={Math.max(1, v.overs || 20)} onPick={(n) => set("pp", n)} />
          <label className="lc-sw"><input type="checkbox" checked={!!v.freeHit} onChange={(e) => set("freeHit", e.target.checked)} />{L("নো-বলের পরের বলে ফ্রি হিট", "Free hit after a no-ball")}</label>
        </>
      )}
      <label className="lc-sw"><input type="checkbox" checked={!!v.lastMan} onChange={(e) => set("lastMan", e.target.checked)} />{L("শেষ ব্যাটার একা খেলতে পারবেন", "Last batter can bat alone")}</label>
    </div>
  );
}

// ═════════ নতুন টুর্নামেন্ট ═════════
function NewTour({ user, goProfile, toast }) {
  const { L, N } = useL();
  const [f, setF] = useState({ name: "", place: "", starts_on: "", season: "" });
  const [rules, setRules] = useState({ overs: 10, players: 11, ball: "tape" });
  const [busy, setBusy] = useState(false);
  if (!user) return <><Back /><div className="sec"><NeedLogin goProfile={goProfile} /></div></>;
  async function save(e) {
    e.preventDefault();
    if (!f.name.trim()) return;
    setBusy(true);
    try {
      const row = { name: f.name.trim(), place: f.place.trim() || null, starts_on: f.starts_on || null, settings: rules };
      // মৌসুমের ঘর (কলাম না থাকলে মৌসুম ছাড়াই)
      let r = await sb.from("lc_tournaments").insert(f.season.trim() ? { ...row, season: f.season.trim() } : row).select("id").single();
      if (r.error && f.season.trim()) r = await sb.from("lc_tournaments").insert(row).select("id").single();
      const t = okr(r);
      lgo(`/local/t/${t.id}`, true);
    } catch { toast(L("টুর্নামেন্ট খোলা গেল না", "Couldn't create"), 3000); setBusy(false); }
  }
  return (
    <>
      <div className="lc-head"><Back /><div className="lc-head-t"><h1 className="lc-h1">{L("নতুন টুর্নামেন্ট", "New tournament")}</h1></div></div>
      <form className="sec" onSubmit={save}>
        <label className="field"><span>{L("টুর্নামেন্টের নাম", "Name")}</span><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} placeholder={L("যেমন: রাজাপুর প্রিমিয়ার লিগ ২০২৬", "e.g. Rajapur Premier League")} autoFocus /></label>
        <details className="card tf-det">
          <summary><span><b>{L("ম্যাচের নিয়ম", "Match rules")}</b><small className="muted">{(() => { const v = settingsOf({ settings: rules }); return v.format === "test" ? L("টেস্ট (কয়েক দিনের)", "Test match") : [L(`${N(v.overs)} ওভার`, `${v.overs} overs`), L(`দলে ${N(v.players)} জন`, `${v.players} a side`), ({ tape: L("টেপ টেনিস", "Tape ball"), tennis: L("টেনিস", "Tennis"), leather: L("চামড়ার বল", "Leather") })[v.ball] || v.ball].filter(Boolean).join(" · "); })()}</small></span><em>{L("বদলান", "Change")}</em></summary>
          <div className="tf-detb"><RulesForm value={rules} onChange={setRules} /></div>
        </details>
        <details className="card tf-det">
          <summary><span><b>{L("আরও তথ্য", "More details")}</b><small className="muted">{[f.season && L(`মৌসুম ${f.season}`, `Season ${f.season}`), f.place, f.starts_on].filter(Boolean).join(" · ") || L("মৌসুম, জায়গা, শুরুর তারিখ (ঐচ্ছিক)", "Season, place, start date (optional)")}</small></span><em>{L("যোগ করুন", "Add")}</em></summary>
          <div className="tf-detb">
            <label className="field"><span>{L("মৌসুম", "Season")}</span><input value={f.season} onChange={(e) => setF({ ...f, season: e.target.value })} maxLength={20} placeholder={L("যেমন: ১ বা ২০২৬", "e.g. 1 or 2026")} /></label>
            <label className="field"><span>{L("জায়গা", "Place")}</span><input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} maxLength={60} /></label>
            <label className="field"><span>{L("শুরুর তারিখ", "Start date")}</span><input type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
          </div>
        </details>
        <p className="muted lc-note">{L("খোলার পর দল যোগ করবেন, তারপর দলের সংখ্যা দেখে ফরম্যাট (লিগ, গ্রুপ, নকআউট) আর পুরো সূচি এক চাপে।", "Next: add teams, then pick a format and create the whole schedule in one tap.")}</p>
        <button className="btn block lc-mt" disabled={busy}>{busy ? "…" : L("টুর্নামেন্ট খুলুন", "Create tournament")}</button>
      </form>
    </>
  );
}

// ═════════ টুর্নামেন্টের পাতা ═════════
let PICKED_SEASON = null;   // ড্রপডাউন থেকে শেষ যে মৌসুম বাছা হয়েছে
function TourPage({ id, user, toast }) {
  const { L, N, lang } = useL();
  const [t, setT] = useStick("t:" + id, null);
  const [tqr, setTqr] = useState(false);
  const [auc, setAuc] = useState(null);
  useEffect(() => { sb.from("lc_auctions").select("id,status").eq("tournament_id", id).maybeSingle().then(({ data }) => setAuc(data || null), () => {}); }, [id]);
  const [teams, setTeams] = useStick("t:teams:" + id, null);
  const [ms, setMs] = useStick("t:ms:" + id, null);
  const [balls, setBalls] = useStick("t:balls:" + id, null);
  const [names, setNames] = useStick("t:names:" + id, {});
  const [can, setCan] = useState(false);
  const [tab, setTab] = useStick("t:tab:" + id, "matches");
  // হোমপেজের নিলামের জানালা থেকে এলে সরাসরি নিলাম ট্যাব (?tab=auction)
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("tab");
    if (q) { setTab(q); history.replaceState(history.state, "", location.pathname); }
  }, [id]);
  const [adding, setAdding] = useState(false);
  const [fix, setFix] = useState(null);
  const [fmtOpen, setFmtOpen] = useState(false);
  const [edOpen, setEdOpen] = useState(false);
  const [dateM, setDateM] = useState(null);
  const [dl, setDl] = useState(false);
  const [seasons, setSeasons] = useStick("t:seasons:" + id, []);
  const [newSeason, setNewSeason] = useState(false);
  const [rename, setRename] = useState(null);
  const [scope, setScope] = useStick("t:scope:" + id, PICKED_SEASON === id ? id : "all");     // পরিসংখ্যান: "all" (সব মৌসুম) বা কোনো মৌসুমের id
  const [other, setOther] = useStick("t:other:" + id, {});
  const [allMs, setAllMs] = useStick("t:all:" + id, null);    // সব মৌসুমের সব ম্যাচ      // অন্য মৌসুম/সব মৌসুমের হিসাব, scope ধরে জমা
  const load = () => {
    lc.tour(id).then((x) => setT(x || false)).catch(() => setT(false));
    lc.tourTeams(id).then(setTeams).catch(() => setTeams([]));
    lc.tourMatches(id).then(setMs).catch(() => setMs([]));
  };
  useEffect(() => { load(); const iv = setInterval(() => !document.hidden && lc.tourMatches(id).then(setMs).catch(() => {}), 20000); return () => clearInterval(iv); }, [id]);
  useEffect(() => { if (user) lc.can("tournament", id, "admin").then(setCan); }, [id, user?.id]);
  useEffect(() => { if (t) lc.seasons(t).then(setSeasons).catch(() => setSeasons([t])); }, [t?.id, t?.series]);
  // একাধিক মৌসুম থাকলে শুরুতে "সব মৌসুম"; ড্রপডাউন থেকে কোনো মৌসুম বাছলে সেটাই
  // শুরুতে "সব মৌসুম" (ড্রপডাউনে বাছা মৌসুম হলে সেটা); একটাই মৌসুম হলে সেই মৌসুম
  // ড্রপডাউন থেকে এই মৌসুম বাছা হলে সেটাই (ভাষা বদলে পাতা নতুন করে খুললেও আগের বাছাই থাকে)
  useEffect(() => { if (PICKED_SEASON === id) setScope(id); }, [id]);
  useEffect(() => {
    if (seasons.length === 1 && seasons[0].id === id) setScope(id);
  }, [id, seasons]);
  const allMode = scope === "all";
  // সব মৌসুমের ম্যাচ: টুর্নামেন্ট পেলেই সিরিজ ধরে একবারে (মৌসুমের তালিকার অপেক্ষা না করে)
  useEffect(() => {
    if (!t?.series) return;
    sb.from("lc_matches").select(M_SEL.replace("tour:lc_tournaments(", "tour:lc_tournaments!inner(")).eq("tour.series", t.series).eq("hidden", false).order("scheduled_at", { ascending: true, nullsFirst: false })
      .then(okr).then(setAllMs).catch(() => setAllMs((x) => x || []));
  }, [t?.series]);
  // অন্য মৌসুম বা সব মৌসুম মিলিয়ে: সেই ম্যাচগুলো আর বল আনা
  useEffect(() => {
    if (tab !== "stats" || scope === id || other[scope] || !seasons.length) return;
    const ids = scope === "all" ? seasons.map((x) => x.id) : [scope];
    (async () => {
      const ms2 = okr(await sb.from("lc_matches").select(M_SEL).in("tournament_id", ids).in("status", ["done"]));
      const bb = await lc.ballsOf(ms2);
      setOther((o) => ({ ...o, [scope]: ms2.map((m) => ({ m, st: compute(m, bb.filter((b) => b.match_id === m.id)) })) }));
      lc.players(ms2.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames((x) => ({ ...x, ...nameMap(ps) })));
    })().catch(() => setOther((o) => ({ ...o, [scope]: [] })));
  }, [tab, scope, seasons.length]);
  // টেবিল আর সেরাদের জন্য শেষ হওয়া ম্যাচের বল
  const done = (ms || []).filter((m) => m.status === "done" || m.status === "abandoned");
  useEffect(() => {
    if ((tab !== "table" && tab !== "stats" && tab !== "ko") || !ms) return;
    lc.ballsOf(done).then(setBalls).catch(() => setBalls([]));
    lc.players(done.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames((x) => ({ ...x, ...nameMap(ps) }))).catch(() => {});
  }, [tab, ms?.length, done.length]);
  const items = useMemo(() => balls ? done.map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) })) : null, [balls]);
  if (t === null) return <Loading />;
  if (!t) return <><Back /><div className="sec"><div className="card empty">{L("টুর্নামেন্টটি পাওয়া যায়নি", "Tournament not found")}</div></div></>;
  const tById = Object.fromEntries((teams || []).map((x) => [x.team.id, x.team]));
  // পয়েন্ট টেবিলে শুধু লিগ/গ্রুপ পর্বের ম্যাচ (ফাইনাল, সেমিফাইনাল ইত্যাদি নয়)
  const KO = KO_RE;
  const fmt = t.settings?.fmt || null;
  const hasKo = !!fmt && koSize(fmt, (teams || []).length) >= 2;
  const fmtLine = fmtShort(fmt, (teams || []).length, L, N);
  // অ্যাডমিনকে জানানো: নকআউটের ম্যাচ বানানো বাকি, বা টাই হওয়া নকআউট ম্যাচের জয়ী বেছে দেওয়া বাকি
  const koNext = (() => {
    if (!can || !hasKo || !ms || !teams || allMode) return null;
    const ids = teams.map((x) => x.team.id), grp = Object.fromEntries(teams.map((x) => [x.team.id, x.grp]));
    const tie = ms.find((m) => m.settings?.slot && (m.status === "done" || m.status === "abandoned") && !m.settings?.koWin && !(m.result || m.summary?.res)?.winner);
    if (tie) return { tie: true };
    if (fmt.type !== "ko" && !ms.some((m) => m.settings?.slot) && stageDone(fmt, ids, grp, ms)) return { first: true };
    const n = pendingKo(bracket(fmt, ids, grp, ms, null)).length;
    return n ? { n } : null;
  })();
  // দিন ধরে ম্যাচ ভাগ (আজ, কাল…)
  const dayOf = (iso) => (iso ? new Date(Date.parse(iso) + 6 * 3600e3).toISOString().slice(0, 10) : "");
  const today = dayOf(new Date().toISOString());
  const dayLabel = (k) => {
    if (!k) return L("তারিখ ঠিক হয়নি", "Date not set");
    const diff = Math.round((Date.parse(k) - Date.parse(today)) / 864e5);
    const d = new Date(k + "T06:00:00Z").toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" });
    return diff === 0 ? L(`আজ · ${d}`, `Today · ${d}`) : diff === 1 ? L(`কাল · ${d}`, `Tomorrow · ${d}`) : diff === -1 ? L(`গতকাল · ${d}`, `Yesterday · ${d}`) : d;
  };
  const hasDone = (ms || []).some((m) => m.status === "done" || m.status === "live");
  // সব দলের নামের শুরুর শব্দ এক হলে (Syndicate Kings, Syndicate Royals…) টেবিলে সেটা বাদ: Kings, Royals
  const first = (n) => (n || "").trim().split(/\s+/);
  const allNames = (teams || []).map((x) => first(x.team.name));
  const common = allNames.length > 1 && allNames.every((w) => w.length > 1 && w[0].toLowerCase() === allNames[0][0].toLowerCase()) ? allNames[0][0] : null;
  const shortT = (n) => (common ? first(n).slice(1).join(" ") : n);
  const table = items && teams ? pointsTable(teams.map((x) => x.team.id), items.filter(({ m }) => !KO.test(m.stage || "") && !m.settings?.slot)) : null;
  const share = () => {
    const txt = L(`${t.name}: লাইভ স্কোর আর টেবিল খেলা কখন? অ্যাপে। কোড ${t.code}\n${location.origin}/local/t/${t.id}`, `${t.name} live on Khela Kokhon. Code ${t.code}`);
    if (navigator.share) navigator.share({ text: txt }).catch(() => {}); else navigator.clipboard?.writeText(txt).then(() => toast(L("কপি হয়েছে", "Copied")));
  };
  return (
    <>
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{L("টুর্নামেন্ট", "Tournament")}</span></div>
      <div className="lc-hero2 tour">
        <button className="lc-hero-share lc-hero-qr" onClick={() => setTqr(true)} aria-label={L("কিউআর কোড", "QR code")}><svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" /></svg></button>
        <button className="lc-hero-share" onClick={share} aria-label={L("শেয়ার", "Share")}><svg viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg></button>
        {can ? <PicEdit kind="tour" id={t.id} name={t.name} size={84} toast={toast} /> : <Pic kind="tour" id={t.id} name={t.name} size={84} />}
        <div className="lc-hero2-t"><h1>{t.name}{can && <button className="lc-name-e" onClick={() => setRename({ kind: "tour", id: t.id, series: t.series, en: t.name_en || t.name, bn: t.name_bn || "" })}>{L("নাম বদলান", "Edit name")}</button>}</h1>
          {(seasons.length > 1 || can || t.season) && (
            <label className="lc-season">
              <select value={allMode ? "__all" : t.id} onChange={(e) => { const v = e.target.value; if (v === "__new") setNewSeason(true); else if (v === "__all") { PICKED_SEASON = null; setScope("all"); if (tab === "table" || tab === "teams") setTab("matches"); } else { PICKED_SEASON = v; if (v === t.id) setScope(t.id); else lgo(`/local/t/${v}`, true); } }}>
                {(seasons.length > 1 || allMode) && <option value="__all">{L("সব মৌসুম", "All seasons")}</option>}
                {(seasons.length ? seasons : [t]).map((x, k) => <option key={x.id} value={x.id}>{L(`মৌসুম ${sn(x.season, N) || N(k + 1)}`, `Season ${sn(x.season, N) || k + 1}`)}</option>)}
                {can && <option value="__new">{L("+ নতুন মৌসুম খুলুন", "+ New season")}</option>}
              </select>
            </label>
          )}
          <small>{[t.place, `${L("কোড", "Code")} ${t.code}`, (allMode ? allMs : ms) ? L(`${N((allMode ? allMs : ms).length)}টি ম্যাচ`, `${(allMode ? allMs : ms).length} matches`) : null].filter(Boolean).join(" · ")}</small></div>
      </div>
      {tqr && <QrSheet bn={lang === "bn"} toast={toast} onClose={() => setTqr(false)} url={`${location.origin}/local/t/${t.id}`} file={`tournament-${t.code}-qr.png`}
        title={t.name} sub={[t.place, L(`কোড ${t.code}`, `Code ${t.code}`)].filter(Boolean).join(" · ")} note={L("স্ক্যান করে লাইভ স্কোর, সূচি আর টেবিল দেখুন", "Scan for live scores, fixtures and table")} />}
      {rename && <RenameSheet r={rename} onClose={() => setRename(null)} onDone={() => { setRename(null); load(); }} toast={toast} />}
      {newSeason && <NewSeasonSheet t={t} n={seasons.length || 1} onClose={() => setNewSeason(false)} toast={toast} />}
      {can && <div className="lc-actions tf-acts3"><button className="btn" onClick={() => setFix({})}>{L("+ ম্যাচ", "+ Match")}</button><button className="btn ghost" onClick={() => setFmtOpen(true)}>{L("ফরম্যাট ও সূচি", "Format & fixtures")}</button>{(ms || []).some(unplayed) && <button className="btn ghost" onClick={() => setEdOpen(true)}>{L("সূচি সম্পাদনা", "Edit schedule")}</button>}</div>}
      {fmt && <p className="tf-line muted">{fmtLine}</p>}
      {dateM && <DateSheet m={dateM} onClose={() => setDateM(null)} onDone={() => { setDateM(null); lc.tourMatches(id).then(setMs).catch(() => {}); }} toast={toast} />}
      {edOpen && teams && <ScheduleEditor t={t} teams={teams} ms={ms || []} onClose={() => setEdOpen(false)} onDone={() => { setEdOpen(false); load(); }} toast={toast} />}
      {fmtOpen && teams && <FormatSheet t={t} teams={teams} ms={ms || []} onClose={() => setFmtOpen(false)} onDone={() => { setFmtOpen(false); load(); }} toast={toast} />}
      <div className="mp-tabs afp-tabs" role="tablist">
        {[["matches", L("ম্যাচ", "Matches")], !allMode && fmt?.type !== "ko" && ["table", fmt?.type === "groups" ? L("গ্রুপ", "Groups") : L("টেবিল", "Table")], !allMode && hasKo && ["ko", L("নকআউট", "Knockout")], (hasDone || seasons.length > 1 || allMode) && ["stats", L("পরিসংখ্যান", "Stats")], !allMode && ["teams", L("দল", "Teams")], (hasDone || seasons.length > 1 || allMode) && ["honours", L("রোল অব অনার", "Roll of honour")], seasons.length > 1 && ["seasons", L("মৌসুম তুলনা", "Seasons")], (can || auc) && ["auction", L("নিলাম", "Auction")]].filter(Boolean).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {!hasDone && seasons.length <= 1 && !allMode && ms && (tab === "stats" || tab === "honours") && <TabReset set={setTab} />}
      {tab === "matches" && (
        <div className="sec">
          {allMode ? (allMs === null || !seasons.length ? <Loading /> : <div className="lc-list">{seasons.slice().reverse().flatMap((x) => allMs.filter((m) => m.tournament_id === x.id).map((m) => <MatchCard key={m.id} m={m} inTour season={seasons.length > 1 ? sn(x.season, N) : null} />))}</div>)
            : ms === null ? <Loading /> : ms.length ? <>
              <button className="tf-dl" disabled={dl} onClick={async () => { setDl(true); try { const { downloadSchedule } = await import("./schedulePoster.js"); await downloadSchedule({ ...t, season: seasons.length > 1 ? t.season : null }, ms, lang, fmtLine); } catch (e) { console.error(e); toast(L("ছবি বানানো গেল না", "Couldn't create the image"), 3000); } setDl(false); }}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
                <span><b>{dl ? L("ছবি তৈরি হচ্ছে…", "Creating image…") : L("পুরো সূচির ছবি ডাউনলোড", "Download full schedule")}</b><small>{L("ফেসবুক-মেসেঞ্জারে শেয়ারের মতো এক পাতার ছবি", "One image, ready to share")}</small></span>
              </button>
              {koNext && <button className="tf-next" onClick={() => setTab("ko")}><b>{koNext.tie ? L("নকআউটের একটা ম্যাচ টাই বা পরিত্যক্ত", "A knockout match was tied or abandoned") : koNext.first ? (fmt.type === "groups" ? L("গ্রুপ পর্ব শেষ!", "Group stage done!") : L("লিগ পর্ব শেষ!", "League stage done!")) : L(`পরের পর্বের ${N(koNext.n)}টি ম্যাচ বানানো যাবে`, `${koNext.n} knockout matches ready to create`)}</b><small>{koNext.tie ? L("কে পরের পর্বে যাবে, বেছে দিন ›", "Pick who goes through ›") : L("নকআউট ট্যাবে গিয়ে এক চাপে ম্যাচ বানান ›", "Create them in one tap on the Knockout tab ›")}</small></button>}
              {(() => { const out = []; let last = null; for (const m of ms) { const k = dayOf(m.scheduled_at); if (k !== last) { out.push(<h3 key={"d" + k} className={"tf-day" + (k === today ? " now" : "")}>{dayLabel(k)}</h3>); last = k; } out.push(<MatchCard key={m.id} m={m} inTour onDate={can ? setDateM : null} />); } return <div className="lc-list tf-days">{out}</div>; })()}</>
            : can ? <TourSetup t={t} teams={teams} fmt={fmt} onReload={load} onFormat={() => setFmtOpen(true)} onFixture={() => setFix({})} toast={toast} />
            : <div className="card empty">{L("এখনো কোনো ম্যাচ নেই", "No matches yet")}</div>}
        </div>
      )}
      {tab === "ko" && hasKo && !allMode && (
        <div className="sec">{!teams || !ms || (fmt.type !== "ko" && !items) ? <Loading /> : <Bracket t={t} teams={teams} ms={ms} items={items} can={can} onDone={load} toast={toast} />}</div>
      )}
      {tab === "table" && fmt && (
        <div className="sec">{!items || !teams ? <Loading /> : <FmtTables fmt={fmt} teams={teams} items={items} shortT={shortT} />}</div>
      )}
      {tab === "table" && !fmt && (
        <div className="sec">
          {!table ? <Loading /> : (
            <div className="card lc-tbl">
              <div className="lc-tr th pt"><span>{L("দল", "Team")}</span><span>{L("ম্যাচ", "P")}</span><span>{L("জয়", "W")}</span><span>{L("হার", "L")}</span><span>{L("পয়েন্ট", "Pts")}</span><span title={L("নেট রান রেট", "Net run rate")}>{L("এনআরআর", "NRR")}</span></div>
              {table.map((r, k) => (
                <div key={r.id} className="lc-tr pt"><span className="lc-pcell"><small className="muted lc-rk">{N(k + 1)}</small><Pic kind="team" id={r.id} name={shortT(tById[r.id]?.name)} size={24} /><button className="link lc-pn" title={tById[r.id]?.name} onClick={() => lgo(`/local/team/${r.id}`)}>{shortT(tById[r.id]?.name)}</button></span><span>{N(r.p)}</span><span>{N(r.w)}</span><span>{N(r.l)}</span><span><b>{N(r.pts)}</b></span><span>{N((r.nrr >= 0 ? "+" : "") + r.nrr.toFixed(2))}</span></div>
              ))}
            </div>
          )}
        </div>
      )}
      {tab === "stats" && (
        <div className="sec">
          {seasons.length > 0 && (
            <div className="lc-scope">
              <button className={"chip" + (scope === "all" ? " on" : "")} onClick={() => setScope("all")}>{L("সব মৌসুম মিলিয়ে", "All seasons")}</button>
              <label className={"lc-scope-sel" + (scope !== "all" ? " on" : "")}>
                <select value={scope === "all" ? "" : scope} onChange={(e) => setScope(e.target.value)}>
                  {scope === "all" && <option value="" disabled>{L("মৌসুম বাছুন", "Pick season")}</option>}
                  {seasons.map((x, k) => <option key={x.id} value={x.id}>{L(`মৌসুম ${sn(x.season, N) || N(k + 1)}`, `Season ${sn(x.season, N) || k + 1}`)}</option>)}
                </select>
              </label>
            </div>
          )}
          {(() => { const its = scope === id ? items : other[scope] || null; return <><Leaderboard key={scope} items={its} names={names} />{its?.length > 0 && <h2 className="lc-ts-h">{L("সামগ্রিক পরিসংখ্যান", "Tournament overview")}</h2>}<TourSummary items={its} names={names} />{its?.length > 1 && <TourBestXI items={its} names={names} tour={t.name} toast={toast} />}{its?.length > 1 && <Records items={its} names={names} />}</>; })()}
        </div>
      )}
      {tab === "honours" && <Honours seasons={seasons.length ? seasons : [t]} />}
      {tab === "seasons" && seasons.length > 1 && <Suspense fallback={<Loading />}><SeasonCompare seasons={seasons} /></Suspense>}
      {tab === "auction" && <div className="sec"><Suspense fallback={<Loading />}><Auction t={t} can={can} user={user} toast={toast} /></Suspense></div>}
      {tab === "teams" && (
        <div className="sec">
          {teams === null ? <Loading /> : (
            <div className="card">
              {teams.map(({ team }) => (
                <div key={team.id} className="lc-pl-r">
                  <button className="lc-pcell lc-pl-go" onClick={() => lgo(`/local/team/${team.id}`)}><Pic kind="team" id={team.id} name={team.name} size={36} />{team.name}</button>
                  <span className="lc-pl-acts"><small className="muted">{[fmt?.type === "groups" && teams.find((x) => x.team.id === team.id)?.grp ? L(`গ্রুপ ${({ A: "এ", B: "বি", C: "সি", D: "ডি", E: "ই", F: "এফ", G: "জি", H: "এইচ" })[teams.find((x) => x.team.id === team.id).grp] || ""}`, `Group ${teams.find((x) => x.team.id === team.id).grp}`) : null, team.place].filter(Boolean).join(" · ")}</small>
                    {can && <button className="lc-x" aria-label={L("টুর্নামেন্ট থেকে সরান", "Remove")} onClick={async () => {
                      if (!confirm(L(`${team.name}-কে টুর্নামেন্ট থেকে সরাবেন? দলটা থেকে যাবে, শুধু এই টুর্নামেন্টের তালিকা থেকে বাদ যাবে।`, `Remove ${team.name} from the tournament?`))) return;
                      const { error } = await sb.from("lc_tournament_teams").delete().eq("tournament_id", id).eq("team_id", team.id);
                      if (error) toast(L("সরানো গেল না", "Couldn't remove"), 3000); else load();
                    }}>×</button>}
                  </span>
                </div>
              ))}
              {!teams.length && <div className="empty">{L("এখনো কোনো দল নেই", "No teams yet")}</div>}
            </div>
          )}
          {can && (adding ? <AddTourTeam tid={id} keep have={(teams || []).map((x) => x.team.id)} onDone={load} toast={toast} /> : <button className="btn ghost block lc-mt" onClick={() => setAdding(true)}>{L("দল যোগ করুন", "Add team")}</button>)}
        </div>
      )}
      {fix && <AddFixture t={t} teams={(teams || []).map((x) => x.team)} onClose={() => setFix(null)} onDone={() => { setFix(null); load(); }} onTeams={() => lc.tourTeams(id).then(setTeams).catch(() => {})} toast={toast} />}
      {can && <div className="sec"><AdminBox scope="tournament" id={t.id} toast={toast} title={L("টুর্নামেন্টের অ্যাডমিন ও স্কোরার", "Tournament admins & scorers")} /></div>}
      {can && (
        <div className="sec">
          {seasons.length > 1 && (() => {
            const k = seasons.findIndex((x) => x.id === t.id), lbl = sn(t.season, N) || N(k + 1), lblE = t.season || k + 1;
            const rest = seasons.filter((x) => x.id !== t.id);
            return <DeleteButton label={L(`এই মৌসুম মুছে ফেলুন (মৌসুম ${lbl})`, `Delete this season (Season ${lblE})`)} confirmText={t.name}
              warn={L(`শুধু মৌসুম ${lbl} আর এর সব ম্যাচ ও স্কোর মুছে যাবে (${N((ms || []).length)}টি ম্যাচ)। অন্য ${N(rest.length)}টি মৌসুম, দল আর খেলোয়াড় থেকে যাবে। পরে আর ফেরানো যাবে না।`, `Only Season ${lblE} and its ${(ms || []).length} matches will be deleted. Other seasons, teams and players stay.`)}
              onYes={async () => {
                const { error } = await sb.from("lc_tournaments").delete().eq("id", t.id);
                if (error) return toast(L("মোছা গেল না", "Couldn't delete"), 3000);
                toast(L(`মৌসুম ${lbl} মুছে ফেলা হয়েছে`, `Season ${lblE} deleted`));
                PICKED_SEASON = null;
                lgo(`/local/t/${rest[rest.length - 1].id}`, true);
              }} />;
          })()}
          <div className={seasons.length > 1 ? "lc-mt" : ""}>
          <DeleteButton label={seasons.length > 1 ? L(`সব মৌসুমসহ পুরো টুর্নামেন্ট মুছুন`, "Delete the whole tournament (all seasons)") : L("টুর্নামেন্ট মুছে ফেলুন", "Delete tournament")} confirmText={t.name}
            warn={seasons.length > 1 ? L(`"${t.name}"-এর ${N(seasons.length)}টি মৌসুমই, সব ম্যাচ ও স্কোরসহ মুছে যাবে। দলগুলো থেকে যাবে। পরে আর ফেরানো যাবে না।`, `All ${seasons.length} seasons of "${t.name}" and their matches will be deleted permanently. Teams stay.`) : L(`"${t.name}" আর এর সব ম্যাচ ও স্কোর মুছে যাবে (${N((ms || []).length)}টি ম্যাচ)। দলগুলো থেকে যাবে। পরে আর ফেরানো যাবে না।`, `"${t.name}" and all its matches will be deleted permanently. Teams stay.`)}
            onYes={async () => {
              const { error } = seasons.length > 1 && t.series ? await sb.from("lc_tournaments").delete().eq("series", t.series) : await sb.from("lc_tournaments").delete().eq("id", t.id);
              if (error) return toast(L("মোছা গেল না", "Couldn't delete"), 3000);
              toast(L("টুর্নামেন্ট মুছে ফেলা হয়েছে", "Tournament deleted"));
              PICKED_SEASON = null;
              lgo("/local/tournaments", true);
            }} />
          </div>
        </div>
      )}
    </>
  );
}

// ═════════ নতুন টুর্নামেন্ট গোছানোর ধাপ: দল → ফরম্যাট → সূচি ═════════
function TourSetup({ t, teams, fmt, onReload, onFormat, onFixture, toast }) {
  const { L, N } = useL();
  const n = (teams || []).length;
  const step = n < 2 ? 1 : !fmt ? 2 : 3;
  const St = ({ k, title, sub, children }) => (
    <div className={"tf-step" + (step === k ? " on" : step > k ? " done" : "")}>
      <div className="tf-step-h"><i>{step > k ? "✓" : N(k)}</i><div><b>{title}</b>{sub && <small className="muted">{sub}</small>}</div>{k === 2 && step > 2 && <button className="link tf-chg" onClick={onFormat}>{L("বদলান", "Change")}</button>}</div>
      {step === k && children && <div className="tf-step-b">{children}</div>}
    </div>
  );
  return (
    <div className="card lc-pad tf-setup">
      <h3 className="tf-setup-h">{L("টুর্নামেন্ট গুছিয়ে নিন", "Set up your tournament")}</h3>
      <p className="muted lc-note">{L("তিনটা ধাপ। শেষ হলে সূচি তৈরি হয়ে যাবে, তারপর ম্যাচে চাপলেই স্কোরিং।", "Three steps, then your fixtures are ready to score.")}</p>
      <St k={1} title={L("দল যোগ করুন", "Add teams")} sub={n ? L(`${N(n)}টি দল যোগ হয়েছে`, `${n} teams added`) : L("অন্তত দুটো দল লাগবে", "At least two teams")}>
        {n > 0 && <div className="tf-tchips">{teams.map(({ team }) => <span key={team.id} className="chip on tf-tchip">{team.name}</span>)}</div>}
        <AddTourTeam tid={t.id} keep have={(teams || []).map((x) => x.team.id)} onDone={onReload} toast={toast} />
      </St>
      {step > 1 && n > 0 && step !== 1 && (
        <div className="tf-more"><details><summary>{L("আরও দল যোগ করুন", "Add more teams")}</summary><div className="tf-tchips">{teams.map(({ team }) => <span key={team.id} className="chip on tf-tchip">{team.name}</span>)}</div><AddTourTeam tid={t.id} keep have={(teams || []).map((x) => x.team.id)} onDone={onReload} toast={toast} /></details></div>
      )}
      <St k={2} title={L("ফরম্যাট বাছুন", "Pick a format")} sub={fmt ? (fmt.type === "league" ? L("লিগ", "League") : fmt.type === "groups" ? L(`${N(fmt.groups || 2)} গ্রুপ + নকআউট`, `${fmt.groups || 2} groups + knockout`) : L("সরাসরি নকআউট", "Straight knockout")) : L("লিগ, গ্রুপ + নকআউট, নাকি সরাসরি নকআউট", "League, groups or knockout")}>
        <button className="btn block" onClick={onFormat}>{L("ফরম্যাট বাছুন", "Choose format")}</button>
        <button className="btn ghost block lc-mt" onClick={onFixture}>{L("ফরম্যাট ছাড়া, ম্যাচ হাতে যোগ করব", "Skip, add matches by hand")}</button>
      </St>
      <St k={3} title={L("সূচি বানান", "Create fixtures")} sub={L("এক চাপে সব ম্যাচ, চাইলে তারিখসহ", "All matches in one tap, with dates if you like")}>
        <button className="btn block" onClick={onFormat}>{L("সূচি বানান", "Create fixtures")}</button>
        <button className="btn ghost block lc-mt" onClick={onFixture}>{L("একটা ম্যাচ হাতে যোগ করুন", "Add one match by hand")}</button>
      </St>
    </div>
  );
}

function TabReset({ set }) { useEffect(() => { set("matches"); }, []); return null; }

function AddTourTeam({ tid, onDone, toast, keep, have = [] }) {
  const { L, N } = useL();
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(null);
  useEffect(() => { srchData().then((d) => setAll(d.teams)).catch(() => setAll([])); }, []);
  // লেখার সঙ্গে সঙ্গে পুরোনো দলের মিল (বাংলা/ইংরেজি নাম, দলের কোড হুবহু), এই টুর্নামেন্টে থাকা দল বাদ
  const sug = useMemo(() => {
    const q = v.trim();
    if (!q || !all) return [];
    const Q = q.toUpperCase(), skip = new Set(have);
    return all.filter((x) => !skip.has(x.id)).map((x) => [x, x.code && x.code.toUpperCase() === Q ? -1 : lcScore(q, [x.name, x.name_bn, x.short])])
      .filter(([, sc]) => sc != null).sort((x, y) => x[1] - y[1]).slice(0, 5).map(([x, sc]) => ({ ...x, exact: sc <= 0 }));
  }, [v, all, have.join()]);
  async function join(team) {
    setBusy(true);
    try {
      okr(await sb.from("lc_tournament_teams").insert({ tournament_id: tid, team_id: team.id }));
      setV(""); setBusy(false);
      toast(L(`${team.name_bn || team.name} যোগ হলো`, `${team.name} added`));
      onDone();
    } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); setBusy(false); }
  }
  async function create() {
    if (!v.trim()) return;
    setBusy(true);
    try { const team = await lc.newTeam(v); SRCH = null; await join(team); }
    catch { toast(L("দল তৈরি করা গেল না", "Couldn't create the team"), 3000); setBusy(false); }
  }
  // এন্টার: হুবহু মিলে গেলে সেই পুরোনো দল, নইলে নতুন দল
  const submit = (e) => { e.preventDefault(); if (busy || !v.trim()) return; const ex = sug.find((x) => x.exact); if (ex) join(ex); else create(); };
  const q = v.trim();
  return (
    <form className={keep ? "tf-addt" : "card lc-pad lc-mt"} onSubmit={submit}>
      <label className="field"><input value={v} onChange={(e) => setV(e.target.value)} placeholder={L("দলের নাম বা কোড লিখুন", "Team name or code")} maxLength={60} autoFocus={!keep} autoComplete="off" /></label>
      {q && sug.length > 0 && (
        <div className="tf-sug">
          <small className="muted">{L("আগে থেকে আছে, চাইলে এখান থেকে নিন", "Already on the site, tap to add")}</small>
          {sug.map((x) => (
            <button type="button" key={x.id} className={"tf-sugr" + (x.exact ? " ex" : "")} disabled={busy} onClick={() => join(x)}>
              <Pic kind="team" id={x.id} name={x.name} size={30} />
              <span><b>{L(x.name_bn || x.name, x.name)}</b><small className="muted">{[x.name_bn && x.name !== x.name_bn ? L(x.name, x.name_bn) : null, x.place, x.code].filter(Boolean).join(" · ")}</small></span>
              <em>{L("নিন", "Add")}</em>
            </button>
          ))}
        </div>
      )}
      {q && (
        <button type="button" className={"btn block" + (sug.some((x) => x.exact) ? " ghost" : "")} disabled={busy} onClick={create}>
          {busy ? "…" : sug.length ? L(`না, "${q}" নামে নতুন দল তৈরি করুন`, `No, create a new team "${q}"`) : L(`"${q}" নামে নতুন দল তৈরি করুন`, `Create new team "${q}"`)}
        </button>
      )}
      {!q && <p className="muted lc-note">{L("নাম লিখলেই সাইটে আগে থেকে থাকা মিলে যাওয়া দল দেখাবে। না মিললে নতুন দল তৈরি হবে।", "Matching teams already on the site show up as you type; otherwise a new team is created.")}</p>}
    </form>
  );
}

// টুর্নামেন্টের দল বাছাই: নাম লিখলে মিলে যাওয়া দল (অল্প দল হলে সরাসরি দেখায়)
function TourTeamPick({ label, teams, value, onChange, exclude }) {
  const { L } = useL();
  const [v, setV] = useState("");
  const cur = teams.find((x) => x.id === value);
  if (cur) return (
    <div className="field lc-tpick"><span>{label}</span>
      <div className="lc-tpick-done"><Pic kind="team" id={cur.id} name={cur.name} size={28} /><b>{cur.name}</b><button type="button" className="link" onClick={() => onChange("")}>{L("বদলান", "Change")}</button></div>
    </div>
  );
  const opts = teams.filter((x) => x.id !== exclude);
  const q = v.trim().toLowerCase();
  const few = opts.length <= 6;
  const hits = !q ? (few ? opts : []) : findTeams(v, opts, 6);
  return (
    <div className="field lc-tpick"><span>{label}</span>
      {!few && <input value={v} onChange={(e) => setV(e.target.value)} placeholder={L("দলের নাম লিখুন", "Type a team name")} autoComplete="off"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (hits.length === 1) onChange(hits[0].id); } }} />}
      {hits.length > 0 && <div className="lc-tsug">{hits.map((t) => <button key={t.id} type="button" className="lc-tsug-r" onClick={() => { onChange(t.id); setV(""); }}><Pic kind="team" id={t.id} name={t.name} size={28} /><span>{L(t.name_bn || t.name, t.name)}</span></button>)}</div>}
      {q && !hits.length && <small className="muted">{L("এই নামে টুর্নামেন্টে কোনো দল নেই", "No team in this tournament by that name")}</small>}
    </div>
  );
}

function AddFixture({ t, teams, onClose, onDone, onTeams, toast }) {
  const { L } = useL();
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const [stage, setStage] = useState(""); const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (!a || !b || a === b) return toast(L("দুটো আলাদা দল বাছুন", "Pick two different teams"), 2500);
    setBusy(true);
    try {
      okr(await sb.from("lc_matches").insert({ tournament_id: t.id, team_a: a, team_b: b, stage: stage.trim() || null, scheduled_at: at ? new Date(at).toISOString() : null, settings: rulesOf(t) }));
      onDone();
    } catch { toast(L("ম্যাচ যোগ করা গেল না", "Couldn't add the match"), 3000); setBusy(false); }
  }
  return (
    <div className="veil" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="grab" />
        <h3>{L("ম্যাচ যোগ করুন", "Add a match")}</h3>
        {teams.length < 2 ? <><p className="muted">{L(`ম্যাচের জন্য অন্তত দুটো দল লাগবে। এখন আছে ${teams.length ? "একটা" : "একটাও না"}। এখানেই যোগ করুন:`, `A match needs two teams. Add them here:`)}</p>{teams.map((x) => <span key={x.id} className="chip on tf-tchip">{x.name}</span>)}<AddTourTeam tid={t.id} keep have={teams.map((x) => x.id)} onDone={onTeams} toast={toast} /></> : (
          <>
            <TourTeamPick label={L("প্রথম দল", "Team 1")} teams={teams} value={a} onChange={setA} exclude={b} />
            <TourTeamPick label={L("দ্বিতীয় দল", "Team 2")} teams={teams} value={b} onChange={setB} exclude={a} />
            <label className="field"><span>{L("পর্ব (ঐচ্ছিক)", "Stage (optional)")}</span><input value={stage} onChange={(e) => setStage(e.target.value)} placeholder={L("যেমন: গ্রুপ পর্ব, সেমিফাইনাল, ফাইনাল", "e.g. Group, Semi-final, Final")} maxLength={40} /></label>
            <div className="lc-chips lc-stage-q">{[L("গ্রুপ পর্ব", "Group"), L("কোয়ার্টার ফাইনাল", "Quarter-final"), L("সেমিফাইনাল", "Semi-final"), L("ফাইনাল", "Final")].map((x) => <button type="button" key={x} className={"chip" + (stage === x ? " on" : "")} onClick={() => setStage(stage === x ? "" : x)}>{x}</button>)}</div>
            <p className="muted lc-note">{L("\"ফাইনাল\" লিখলে সেই ম্যাচের ফল থেকে রোল অব অনারে চ্যাম্পিয়ন আর রানার্স আপ উঠবে; সেমিফাইনাল-ফাইনাল পয়েন্ট টেবিলে গোনা হয় না।", "A \"Final\" fills the roll of honour; knockouts aren't counted in the table.")}</p>
            <label className="field"><span>{L("তারিখ ও সময় (ঐচ্ছিক)", "Date & time (optional)")}</span><input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
            <button className="btn block" disabled={busy}>{busy ? "…" : L("যোগ করুন", "Add")}</button>
          </>
        )}
      </form>
    </div>
  );
}

// ═════════ খেলোয়াড়ের পাতা (ক্যারিয়ার, দল ধরে ছাঁকনি) ═════════
function PlayerPage({ id, user, toast }) {
  const { L, N } = useL();
  const [p, setP] = useStick("p:" + id, null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [ms, setMs] = useStick("p:ms:" + id, null);
  const [balls, setBalls] = useStick("p:balls:" + id, null);
  const [teamF, setTeamF] = useStick("p:f:" + id, "all");
  const [fm, setFm] = useStick("p:fmt:" + id, "all");
  const [card, setCard] = useState(null);   // ক্যারিয়ার কার্ডের শিট: { story, url, blob }
  const [dl, setDl] = useState(false);       // সব পরিসংখ্যান ডাউনলোডের শিট
  const [honor, setHonor] = useState(null);   // সম্মাননা শিট: "potm" বা "fifty"
  const [dlBusy, setDlBusy] = useState("");
  const photoOf = useImgs("player", [id]);
  const [rename, setRename] = useState(null);
  useEffect(() => {
    lc.players([id]).then(([x]) => setP(x || false)).catch(() => setP(false));
    lc.rpc("lc_player_matches", { p_player: id }).then(async (r) => {
      const ids = (r || []).map((m) => m.id);
      const full = ids.length ? okr(await sb.from("lc_matches").select(M_SEL).in("id", ids)) : [];
      setMs(full.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      setBalls(await lc.ballsOf(full));
    }).catch(() => { setMs([]); setBalls([]); });
  }, [id]);
  const items = useMemo(() => ms && balls ? ms.filter((m) => m.status !== "scheduled").map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) })) : null, [ms, balls]);
  if (p === null) return <Loading />;
  if (!p) return <><Back /><div className="sec"><div className="card empty">{L("খেলোয়াড় পাওয়া যায়নি", "Player not found")}</div></div></>;
  // খেলোয়াড় কোন ম্যাচে কোন দলের হয়ে
  const teamOf = (m) => ((m.xi?.a || []).includes(id) ? m.a : m.b);
  const teams = items ? [...new Map(items.map(({ m }) => teamOf(m)).filter(Boolean).map((t) => [t.id, t])).values()] : [];
  // টুর্নামেন্টের ক্যারিয়ার (সব মৌসুম, সব দল মিলিয়ে), যেমন SPL
  const serOf = (m) => m.tour && (m.tour.series || m.tour.id);
  const tours = items ? [...new Map(items.filter(({ m }) => m.tour).map(({ m }) => [serOf(m), { id: "t:" + serOf(m), name: tourShort(m.tour, L("bn", "en")), full: m.tour.name }])).values()] : [];
  // অধিনায়ক ছিলেন যে ম্যাচগুলোয় (ম্যাচে বলা থাকলে)
  const capOf = (m) => { const sd = (m.xi?.a || []).includes(id) ? "a" : "b"; return m.settings?.roles?.[sd]?.c === id; };
  const nCap = items ? items.filter(({ m }) => capOf(m)).length : 0;
  const chips = [...(nCap ? [{ id: "cap", name: L("অধিনায়ক হিসেবে", "As captain"), full: L(`অধিনায়ক হিসেবে ${N(nCap)} ম্যাচ`, `Captain in ${nCap} matches`), cap: true }] : []), ...tours, ...teams];
  const inT = (m) => teamF === "all" || (teamF === "cap" ? capOf(m) : teamF.startsWith("t:") ? "t:" + serOf(m) === teamF : teamOf(m)?.id === teamF);
  const tMs = items ? items.filter(({ m }) => inT(m)).map(({ m }) => m) : [];
  const fmOn = fm !== "all" && tMs.some((m) => fmtOf(m) === fm) ? fm : "all";   // দলের ছাঁকনিতে ওই ফরম্যাট না থাকলে সব
  const inF = (m) => inT(m) && (fmOn === "all" || fmtOf(m) === fmOn);
  const shown = items ? items.filter(({ m }) => inF(m)) : null;
  const s = shown ? playerStats(id, shown) : null;
  const nPotm = shown ? shown.filter(({ m }) => m.potm === id).length : 0;
  // খেললে দলের ফল: জয়, হার, টাই, ড্র, ফল নেই (পরিত্যক্ত)
  const wl = shown ? shown.reduce((o, { m, st }) => {
    const my = (m.xi?.a || []).includes(id) ? "a" : "b", r = m.summary?.res || st.result;
    if (m.status === "abandoned" || (!r?.winner && !r?.tie && !r?.draw)) o.nr++; else if (r.tie) o.t++; else if (r.draw) o.d++; else if (r.winner === my) o.w++; else o.l++;
    return o;
  }, { w: 0, l: 0, t: 0, d: 0, nr: 0 }) : null;
  // ফর্ম: শেষ ১০ ইনিংস (পুরোনো থেকে নতুন), আউটের ধরন
  const form = shown ? (() => {
    const bat = [], outs = {};
    for (const { st } of [...shown].reverse()) for (const inn of statInns(st)) {
      const b = inn.batters.find((x) => x.id === id);
      if (b && (b.b > 0 || b.out || b.r > 0)) { bat.push({ r: b.r, no: !b.out }); if (b.out) outs[b.out.k] = (outs[b.out.k] || 0) + 1; }
    }
    const last = bat.slice(-10);
    return { bat: last, max: Math.max(10, ...last.map((x) => x.r)), outs: Object.entries(outs).sort((a, b) => b[1] - a[1]) };
  })() : null;
  // সব পরিসংখ্যান ডাউনলোড: PDF রিপোর্ট বা CSV (এক্সেল), এখনকার ছাঁকনি মেনে
  async function download(kind) {
    if (!shown?.length || dlBusy) return;
    setDlBusy(kind);
    try {
      const ids = new Set();
      for (const { st } of shown) for (const inn of st.inns) for (const b of inn.batters) { if (b.out?.f) ids.add(b.out.f); if (b.out?.bowl) ids.add(b.out.bowl); }
      const names = nameMap(await lc.players([...ids]).catch(() => []));
      const scope = [teamF === "all" ? L("মোট ক্যারিয়ার", "Career") : chips.find((c) => c.id === teamF)?.full || chips.find((c) => c.id === teamF)?.name, fmOn !== "all" ? ({ 10: L("১০ ওভার পর্যন্ত", "Up to 10 ov"), 15: L("১১–১৫ ওভার", "11–15 ov"), 20: L("১৬–২০ ওভার", "16–20 ov"), long: L("২০+ ওভার", "20+ ov"), test: L("টেস্ট", "Test") })[fmOn] : null].filter(Boolean).join(" · ");
      const R = await import("./playerReport.js");
      const lang = L("bn", "en");
      if (kind === "pdf") await R.downloadPlayerPdf({ id, p, shown, names, scope, lang, photo: photoOf(id) });
      else R.downloadPlayerCsv({ id, p, shown, names, lang });
      toast?.(L("ডাউনলোড হয়েছে", "Downloaded"));
    } catch (e) { console.error(e); toast?.(L("ডাউনলোড করা গেল না, আবার চেষ্টা করুন", "Couldn't download, try again")); }
    setDlBusy("");
  }
  // ক্যারিয়ার কার্ড: এখনকার ছাঁকনি (দল/টুর্নামেন্ট/ফরম্যাট) মেনে
  async function openCard(story) {
    if (!s) return;
    const scope = [teamF === "all" ? L("মোট ক্যারিয়ার", "Career") : chips.find((c) => c.id === teamF)?.name, fmOn !== "all" ? ({ 10: L("১০ ওভার পর্যন্ত", "Up to 10 ov"), 15: L("১১–১৫ ওভার", "11–15 ov"), 20: L("১৬–২০ ওভার", "16–20 ov"), long: L("২০+ ওভার", "20+ ov"), test: L("টেস্ট", "Test") })[fmOn] : null].filter(Boolean).join(" · ");
    const o1 = (v) => (v == null ? "–" : N(v.toFixed(1)));
    const blob = await makePlayerCard({
      bn: L(true, false), story, name: p.name, photo: photoOf(id), potm: nPotm ? N(nPotm) : 0, scope,
      sub: teams.filter((t) => shown.some(({ m }) => teamOf(m)?.id === t.id)).map((t) => t.name).slice(0, 3).join(" · "),
      tiles: [[N(s.matches), L("ম্যাচ", "Matches")], [N(s.bat.r), L("রান", "Runs")], [N(s.bowl.w), L("উইকেট", "Wickets")]],
      grid: [[`${N(s.bat.hs)}${s.bat.hsNo ? "*" : ""}`, L("সর্বোচ্চ", "Best")], [o1(s.bat.avg), L("গড়", "Average")], [o1(s.bat.sr), L("স্ট্রাইক রেট", "Strike rate")], [N(s.bat.f6), L("ছক্কা", "Sixes")],
        [s.bowl.best ? `${N(s.bowl.best.w)}/${N(s.bowl.best.r)}` : "–", L("সেরা বোলিং", "Best bowling")], [s.bowl.econ == null ? "–" : N(s.bowl.econ.toFixed(2)), L("ইকোনমি", "Economy")], [N(s.bat.f50 + s.bat.f100), L("পঞ্চাশ+", "50s")], [N(s.field.ct + s.field.st + s.field.ro), L("ফিল্ডিং আউট", "Dismissals")]],
      form: (form?.bat || []).map((f) => ({ ...f, v: N(f.r) })),
    });
    if (blob) setCard((c) => { if (c?.url) URL.revokeObjectURL(c.url); return { story, blob, url: URL.createObjectURL(blob) }; });
  }
  const f1 = (x) => (x == null ? "–" : N(x.toFixed(1)));
  const f2 = (x) => (x == null ? "–" : N(x.toFixed(2)));
  return (
    <>
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{L("খেলোয়াড়", "Player")}</span></div>
      <div className="lc-hero2 player">
        {user && (p.user_id ? p.user_id === user.id : true) ? <PicEdit kind="player" id={p.id} name={p.name} size={88} toast={toast} /> : <Pic kind="player" id={p.id} name={p.name} size={88} />}
        <div><h1>{p.name}{user && (p.user_id === user.id || p.created_by === user.id) && <button className="lc-name-e" onClick={() => setRename({ kind: "player", id: p.id, en: p.name_en || p.name, bn: p.name_bn || "" })}>{L("নাম বদলান", "Edit name")}</button>}</h1><small>{[teams.map((t) => t.name).join(", "), s ? L(`${N(s.matches)} ম্যাচ`, `${s.matches} matches`) : null].filter(Boolean).join(" · ")}</small>
          {rename && <RenameSheet r={rename} onClose={() => setRename(null)} onDone={() => { setRename(null); lc.players([id]).then(([x]) => setP(x || false)); }} toast={toast} />}
          {nPotm > 0 && <button className="lc-tag lc-tag-l lc-tag-potm" onClick={() => setHonor("potm")} aria-haspopup="dialog">{L(`ম্যাচসেরা ${N(nPotm)} বার`, `Player of the match ×${nPotm}`)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>}
          {s && s.bat.f50 + s.bat.f100 > 0 && <button className="lc-tag lc-tag-l lc-tag-potm lc-tag-50" onClick={() => setHonor("fifty")} aria-haspopup="dialog">{L(`৫০+ রান ${N(s.bat.f50 + s.bat.f100)} বার`, `50+ ×${s.bat.f50 + s.bat.f100}`)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>}
          {s && s.bowl.w3 + s.bowl.w5 > 0 && <button className="lc-tag lc-tag-l lc-tag-potm lc-tag-wk" onClick={() => setHonor("wkts")} aria-haspopup="dialog">{L(`৩+ উইকেট ${N(s.bowl.w3 + s.bowl.w5)} বার`, `3+ wkts ×${s.bowl.w3 + s.bowl.w5}`)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>}
          {honor && <HonorSheet kind={honor} id={id} name={p.name} items={shown} onClose={() => setHonor(null)} />}
          {p.user_id && <span className="lc-tag lc-tag-l">{L("খেলা কখনে যুক্ত", "On Khela Kokhon")}</span>}
          {s && s.matches > 0 && <button className="lc-card-btn" onClick={() => openCard(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>{L("ক্যারিয়ার শেয়ার", "Share career")}</button>}
          {s && s.matches > 0 && <button className="lc-card-btn ghost" onClick={() => setDl(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 19h14" /></svg>{L("সব পরিসংখ্যান", "All stats")}</button>}
          {s && s.matches > 0 && <button className="lc-card-btn ghost" onClick={() => lgo(`/local/compare?p=${id}`)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v16M16 4v16M3 9l5-5 5 5M11 15l5 5 5-5" /></svg>{L("তুলনা করুন", "Compare")}</button>}
          {user && <button className="lc-card-btn ghost" onClick={() => setMergeOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v5a5 5 0 0 0 5 5 5 5 0 0 1 5 5v1M17 4v5a5 5 0 0 1-5 5M4 7l3-3 3 3M14 7l3-3 3 3" /></svg>{L("অন্য প্রোফাইলের সঙ্গে মেলান", "Merge with a profile")}</button>}</div>
      </div>
      {dl && (
        <div className="veil" onClick={() => setDl(false)}>
          <div className="sheet lc-dl-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <h3 className="lc-claim-h">{L("সব পরিসংখ্যান ডাউনলোড", "Download all stats")}</h3>
            <p className="muted lc-note">{L("এখন যে ছাঁকনি বাছা আছে (দল, টুর্নামেন্ট, ফরম্যাট), সেই অনুযায়ী।", "Follows the filters you have selected (team, tournament, format).")}</p>
            <button className="lc-dl-opt" disabled={!!dlBusy} onClick={() => download("pdf")}>
              <span className="lc-dl-ic pdf">PDF</span>
              <span><b>{dlBusy === "pdf" ? L("তৈরি হচ্ছে…", "Preparing…") : L("পূর্ণ রিপোর্ট", "Full report")}</b><small className="muted">{L("ব্যাটিং, বোলিং, ফিল্ডিং; ফরম্যাট, টুর্নামেন্ট, দল, বছর, প্রতিপক্ষ, মাঠ, পজিশন ধরে; আর প্রতিটা ম্যাচের হিসাব", "Batting, bowling, fielding; by format, tournament, team, year, opponent, ground, position; and every match")}</small></span>
            </button>
            <button className="lc-dl-opt" disabled={!!dlBusy} onClick={() => download("csv")}>
              <span className="lc-dl-ic csv">CSV</span>
              <span><b>{dlBusy === "csv" ? L("তৈরি হচ্ছে…", "Preparing…") : L("এক্সেল ফাইল", "Spreadsheet")}</b><small className="muted">{L("প্রতিটা ম্যাচের ব্যাটিং, বোলিং আর ফিল্ডিং, এক্সেল বা গুগল শিটে খোলা যায়", "Every match's batting, bowling and fielding, opens in Excel or Google Sheets")}</small></span>
            </button>
          </div>
        </div>
      )}
      {card && (
        <div className="veil" onClick={() => setCard(null)}>
          <div className="sheet lc-card-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <div className="seg"><button type="button" className={card.story ? "on" : ""} onClick={() => openCard(true)}>{L("স্টোরি", "Story")}</button><button type="button" className={!card.story ? "on" : ""} onClick={() => openCard(false)}>{L("পোস্ট", "Post")}</button></div>
            <img className={"lc-card-prev" + (card.story ? " story" : "")} src={card.url} alt="" />
            <button className="btn block" onClick={() => shareImage(card.blob, `khelakokhon-${id.slice(0, 8)}.png`, "khelakokhon.com", toast, L(true, false))}>{L("শেয়ার করুন", "Share")}</button>
            <p className="muted lc-note">{L("ফেসবুক বা ইনস্টাগ্রাম বেছে নিন। স্টোরি ফোনের পুরো পর্দার মাপে, পোস্ট ফিডের মাপে।", "Pick Facebook or Instagram. Story fills the phone screen; Post fits the feed.")}</p>
          </div>
        </div>
      )}
      {!items ? <Loading /> : (
        <>
          {chips.length > 1 && (
            <div className="lc-chips sec">
              <button className={"chip" + (teamF === "all" ? " on" : "")} onClick={() => setTeamF("all")}>{L("মোট", "All")}</button>
              {chips.map((t) => <button key={t.id} title={t.full} className={"chip" + (teamF === t.id ? " on" : "") + (t.cap ? " cap" : "")} onClick={() => setTeamF(t.id)}>{t.cap && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l4.5 3L12 5l4.5 7L21 9l-2 10H5L3 9Z" /></svg>}{t.name}</button>)}
            </div>
          )}
          <div className="sec lc-fmt-w"><FmtChips ms={tMs} v={fmOn} set={setFm} /></div>
          <div className="sec">
            <div className="card lc-stats">
              <div className="lc-st-h">{L("ব্যাটিং", "Batting")} <small className="muted">· {N(s.matches)} {L("ম্যাচ", "matches")}</small></div>
              <div className="lc-st-g">
                {[[L("রান", "Runs"), N(s.bat.r)], [L("ইনিংস", "Inns"), N(s.bat.inns)], [L("গড়", "Avg"), f1(s.bat.avg)], [L("স্ট্রাইক রেট", "SR"), f1(s.bat.sr)],
                  [L("সর্বোচ্চ", "HS"), `${N(s.bat.hs)}${s.bat.hsNo ? "*" : ""}`], [L("বল", "Balls"), N(s.bat.b)], [L("চার", "4s"), N(s.bat.f4)], [L("ছক্কা", "6s"), N(s.bat.f6)],
                  [L("ডট বল", "Dots"), N(s.bat.dots)], [L("৩০/৫০/১০০", "30/50/100"), `${N(s.bat.f30)}/${N(s.bat.f50)}/${N(s.bat.f100)}`], [L("অপরাজিত", "Not out"), N(s.bat.no)], [L("শূন্য", "Ducks"), N(s.bat.ducks)]]
                  .filter(([k]) => !(k === L("ডট বল", "Dots") && !s.bat.dots)).map(([k, v]) => k === L("৩০/৫০/১০০", "30/50/100") && s.bat.f50 + s.bat.f100 > 0
                    ? <button key={k} className="lc-st-tap" onClick={() => setHonor("fifty")}><b>{v}</b><small className="muted">{k} ›</small></button>
                    : <div key={k}><b>{v}</b><small className="muted">{k}</small></div>)}
              </div>
            </div>
            {form && form.bat.length > 0 && (
              <div className="card lc-stats lc-mt">
                <div className="lc-st-h">{L("সাম্প্রতিক ফর্ম", "Recent form")} <small className="muted">· {L(`শেষ ${N(form.bat.length)} ইনিংস`, `last ${form.bat.length} innings`)}</small></div>
                <div className="lc-form">
                  {form.bat.map((x, k) => (
                    <div key={k} className="lc-form-c" title={`${x.r}`}>
                      <span className="lc-form-v">{N(x.r)}{x.no ? "*" : ""}</span>
                      <i className={x.r >= 50 ? "hi" : x.r >= 30 ? "mid" : x.r === 0 && !x.no ? "zero" : ""} style={{ height: `${Math.max(4, (x.r / form.max) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                {form.outs.length > 0 && (
                  <div className="lc-outs">
                    <small className="muted">{L("যেভাবে আউট হয়েছেন", "How out")}</small>
                    <div className="lc-outs-bar">{form.outs.map(([k, n]) => <i key={k} className={"o-" + k} style={{ flex: n }} />)}</div>
                    <div className="lc-outs-l">{form.outs.map(([k, n]) => <span key={k}><i className={"o-" + k} />{L(W_BN[k] || k, k)} {N(n)}</span>)}</div>
                  </div>
                )}
              </div>
            )}
            <div className="card lc-stats lc-mt">
              <div className="lc-st-h">{L("বোলিং", "Bowling")}</div>
              <div className="lc-st-g">
                {[[L("উইকেট", "Wkts"), N(s.bowl.w)], [L("বোলিং গড়", "Bowling avg"), f1(s.bowl.avg)], [L("ইকোনমি", "Economy"), f2(s.bowl.econ)], [L("স্ট্রাইক রেট", "Strike rate"), f1(s.bowl.sr)],
                  [L("সেরা", "Best"), s.bowl.best ? `${N(s.bowl.best.w)}/${N(s.bowl.best.r)}` : "–"], [L("ওভার", "Overs"), N(`${Math.floor(s.bowl.legal / 6)}${s.bowl.legal % 6 ? "." + (s.bowl.legal % 6) : ""}`)], [L("রান দিয়েছেন", "Runs"), N(s.bowl.r)], [L("ইনিংস", "Innings"), N(s.bowl.inns)],
                  [L("মেডেন", "Maidens"), N(s.bowl.md)], ...(s.bowl.dots ? [[L("ডট বল", "Dots"), N(s.bowl.dots)], [L("ডট %", "Dot %"), s.bowl.dotPct == null ? "–" : N(Math.round(s.bowl.dotPct))]] : []),
                  [L("ওয়াইড", "Wides"), N(s.bowl.wd)], [L("নো-বল", "No-balls"), N(s.bowl.nb)], [L("৩ উইকেট", "3W"), N(s.bowl.w3)], [L("৫ উইকেট", "5W"), N(s.bowl.w5)]]
                  .map(([k, v]) => (k === L("৩ উইকেট", "3W") || k === L("৫ উইকেট", "5W")) && s.bowl.w3 + s.bowl.w5 > 0
                    ? <button key={k} className="lc-st-tap" onClick={() => setHonor("wkts")}><b>{v}</b><small className="muted">{k} ›</small></button>
                    : <div key={k}><b>{v}</b><small className="muted">{k}</small></div>)}
              </div>
            </div>
            <div className="card lc-stats lc-mt">
              <div className="lc-st-h">{L("ফিল্ডিং", "Fielding")}</div>
              <div className="lc-st-sub">{L("মাঠে ফিল্ডার হিসেবে", "In the field")}</div>
              <div className="lc-st-g three">{[[L("ক্যাচ", "Catches"), s.field.ct - s.field.ctwk], [L("রান আউট", "Run outs"), s.field.ro], [L("মোট", "Total"), s.field.ct - s.field.ctwk + s.field.ro]].map(([k, v]) => <div key={k}><b>{N(v)}</b><small className="muted">{k}</small></div>)}</div>
              {(s.field.wkm > 0 || s.field.st > 0) && (
                <>
                  <div className="lc-st-sub wk">{L("উইকেটকিপার হিসেবে", "As wicketkeeper")} <small className="muted">· {L(`${N(s.field.wkm)} ম্যাচে`, `${s.field.wkm} matches`)}</small></div>
                  <div className="lc-st-g three">{[[L("ক্যাচ", "Catches"), s.field.ctwk], [L("স্টাম্পিং", "Stumpings"), s.field.st], [L("মোট আউট", "Dismissals"), s.field.ctwk + s.field.st]].map(([k, v]) => <div key={k}><b>{N(v)}</b><small className="muted">{k}</small></div>)}</div>
                </>
              )}
            </div>
            {wl && s.matches > 0 && (
              <div className="card lc-wl lc-mt">
                <div className="lc-st-h">{teamF === "cap" ? L("অধিনায়ক হিসেবে ফল", "Results as captain") : L("খেললে দলের ফল", "Team results")} <small className="muted">· {N(s.matches)} {L("ম্যাচ", "matches")}</small></div>
                <div className="lc-wl-g">
                  <div className="w"><b>{N(wl.w)}</b><small>{L("জয়", "Won")}</small></div>
                  <div className="l"><b>{N(wl.l)}</b><small>{L("হার", "Lost")}</small></div>
                  {wl.t + wl.d > 0 && <div><b>{N(wl.t + wl.d)}</b><small>{L("টাই/ড্র", "Tie/Draw")}</small></div>}
                  {wl.nr > 0 && <div><b>{N(wl.nr)}</b><small>{L("ফল নেই", "No result")}</small></div>}
                  <div className="p"><b>{wl.w + wl.l ? N(Math.round((wl.w * 100) / (wl.w + wl.l))) + "%" : "–"}</b><small>{L("জয়ের হার", "Win %")}</small></div>
                </div>
                {wl.w + wl.l > 0 && <div className="lc-wl-bar"><i className="w" style={{ flex: wl.w || 0.001 }} /><i className="l" style={{ flex: wl.l || 0.001 }} /></div>}
              </div>
          )}
            <PlayerDeep id={id} shown={shown} teamOf={teamOf} />
            <PlayerExtra id={id} shown={shown} balls={balls} />
            <PlayerMatchups id={id} shown={shown} balls={balls} />
          </div>
          {mergeOpen && <MergeSheet id={id} toast={toast} onClose={() => setMergeOpen(false)} onDone={(to, from) => { setMergeOpen(false); if (from === id) lgo(`/local/p/${to}`); else location.reload(); }} />}
          {user && <div className="sec"><DupePairs player={id} toast={toast} compact title={L("এটা কি আরেকটা প্রোফাইলেরও মানুষ?", "Same person as another profile?")} onDone={(to, from) => { if (from === id) lgo(`/local/p/${to}`); else location.reload(); }} /></div>}
          <div className="sec">
            <div className="sec-h"><h2>{L("ম্যাচ", "Matches")}</h2></div>
            {ms.length ? <div className="lc-list">{ms.filter(inF).map((m) => <MatchCard key={m.id} m={m} />)}</div> : <div className="card empty">{L("এখনো কোনো ম্যাচ খেলেননি", "No matches yet")}</div>}
          </div>
        </>
      )}
    </>
  );
}

// ═════════ প্রোফাইলে: খেলোয়াড় হিসেবে যুক্ত হওয়া আর দলের কোড ═════════
export function LocalProfileCard({ user, toast }) {
  const { L } = useL();
  const [mine, setMine] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [cand, setCand] = useState([]);
  const load = () => lc.mine().then(setMine).catch(() => setMine(false));
  useEffect(() => { if (user && !DEMO) { load(); lc.rpc("lc_claim_candidates").then((r) => setCand(r || [])).catch(() => {}); } }, [user?.id]);
  if (!user || DEMO || mine === false) return null;
  if (mine === null) return null;
  const me = mine.player;
  async function become() {
    setBusy(true);
    try { await lc.rpc("lc_me_player", { p_name: null }); await load(); toast(L("খেলোয়াড় হিসেবে যুক্ত হয়েছেন", "You're now a player")); } catch { toast(L("হলো না, আবার চেষ্টা করুন", "Try again"), 3000); }
    setBusy(false);
  }
  async function join(e) {
    e.preventDefault();
    if (code.trim().length < 4) return;
    setBusy(true);
    const r = await lc.rpc("lc_join_team", { p_code: code }).catch(() => null);
    setBusy(false);
    if (r?.ok) { setCode(""); toast(L(`"${r.team.name}" দলে যোগ দিয়েছেন`, `Joined ${r.team.name}`)); load(); }
    else toast(L("এই কোডে কোনো দল পাওয়া যায়নি", "No team with this code"), 3000);
  }
  return (
    <div className="sec">
      <div className="sec-h"><h2>{L("লোকাল ক্রিকেট", "Local cricket")}</h2><button className="link" onClick={() => lgo("/local")}>{L("খুলুন", "Open")} →</button></div>
      {cand.length > 0 && (
        <div className="card lc-pad lc-mb">
          <b>{L("আপনিই কি এই খেলোয়াড়?", "Is this you?")}</b>
          <p className="muted lc-note">{L("আপনার নামে খেলোয়াড় যুক্ত করা হয়েছে। আপনি হলে আগের সব হিসাব আপনার প্রোফাইলে চলে আসবে।", "A player with your name was added.")}</p>
          <ClaimList list={cand} toast={toast} compact onDone={() => { setCand([]); load(); }} />
        </div>
      )}
      <div className="card lc-pad">
        {!me ? (
          <>
            <p className="lc-note">{L("পাড়া-মহল্লার ম্যাচ খেলেন? খেলোয়াড় হিসেবে যুক্ত হলে আপনার সব ম্যাচের রান, উইকেট আর ক্যাচ এক জায়গায় জমা থাকবে।", "Play local cricket? Join as a player to keep all your stats in one place.")}</p>
            <button className="btn block" disabled={busy} onClick={become}>{L("খেলোয়াড় হিসেবে যুক্ত হোন", "Join as a player")}</button>
          </>
        ) : (
          <>
            <div className="lc-pl-r"><span>{L("খেলোয়াড় হিসেবে যুক্ত", "Joined as a player")}</span><button className="link" onClick={() => lgo(`/local/p/${me.id}`)}>{L("আমার পরিসংখ্যান", "My stats")} →</button></div>
            {mine.my_teams?.length > 0 && <div className="lc-chips">{mine.my_teams.map((t) => <button key={t.id} className="chip" onClick={() => lgo(`/local/team/${t.id}`)}>{t.name}</button>)}</div>}
            <form className="lc-inline" onSubmit={join}>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={L("দলের কোড দিয়ে যোগ দিন", "Join a team with its code")} maxLength={8} autoCapitalize="characters" />
              <button className="btn" disabled={busy}>{L("যোগ", "Join")}</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

// ═════════ সব টুর্নামেন্ট (ক্রিকেটের নিচের মেনু: টুর্নামেন্ট) ═════════
function TourList({ user, goProfile }) {
  const { L, N, lang } = useL();
  const [list, setList] = useStick("tours:list", null);
  const [cnt, setCnt] = useStick("tours:cnt", {});
  const [q, setQ] = useState("");
  const [kind, setKind] = useState(() => { try { return localStorage.getItem("kk_lc_tl") || "tour"; } catch { return "tour"; } });
  useEffect(() => {
    lc.tours().then(async (r) => {
      setList(r);
      const ms = await lc.tourCounts(r.map((t) => t.id)).catch(() => []);
      const c = {};
      for (const m of ms) { const x = (c[m.tournament_id] ||= { all: 0, live: 0 }); x.all++; if (m.status === "live") x.live++; }
      setCnt(c);
    }).catch(() => setList([]));
  }, []);
  const k = q.trim().toLowerCase();
  // একই টুর্নামেন্টের কয়েক মৌসুম হলে শুধু সর্বশেষটা (পাশে "মৌসুম N")
  const latest = []; const seen = new Set();   // তালিকা নতুন থেকে পুরোনো, তাই প্রথমটাই সর্বশেষ মৌসুম
  for (const t of list || []) { const k = t.series || t.id; if (!seen.has(k)) { seen.add(k); latest.push(t); } }
  // সব মৌসুম মিলিয়ে ম্যাচ (মোট বা লাইভ)
  const tot = (t, k) => (list || []).filter((x) => (x.series || x.id) === (t.series || t.id)).reduce((n, x) => n + (cnt[x.id]?.[k] || 0), 0);
  const nSeasons = (t) => (list || []).filter((x) => (x.series || x.id) === (t.series || t.id)).length;
  const shown = latest.filter((t) => !k || t.name.toLowerCase().includes(k) || (t.place || "").toLowerCase().includes(k) || t.code.toLowerCase() === k);
  const live = shown.filter((t) => tot(t, "live")), rest = shown.filter((t) => !tot(t, "live"));
  const row = (t) => (
    <button key={t.id} className="card lc-tl" onClick={() => lgo(`/local/t/${t.id}`)}>
      <Pic kind="tour" id={t.id} name={t.name} size={44} />
      <span className="lc-tl-t"><b>{t.name}</b><small className="muted">{[nSeasons(t) > 1 ? L(`${N(nSeasons(t))} মৌসুম`, `${nSeasons(t)} seasons`) : null, t.place, nSeasons(t) === 1 && t.starts_on && new Date(t.starts_on).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric" }), tot(t, "all") ? L(`${N(tot(t, "all"))}টি ম্যাচ`, `${tot(t, "all")} matches`) : null].filter(Boolean).join(" · ")}</small></span>
      {tot(t, "live") ? <span className="lc-live">{L("লাইভ", "LIVE")}</span> : <span className="muted">›</span>}
    </button>
  );
  return (
    <>
      <div className="lc-head"><div className="lc-head-t"><h1 className="lc-h1">{kind === "club" ? L("ক্লাব ও দল", "Clubs & teams") : L("টুর্নামেন্ট", "Tournaments")}</h1></div>
        {kind === "tour" && <button className="btn lc-head-btn" onClick={() => (user ? lgo("/local/new-tournament") : goProfile())}>+ {L("নতুন", "New")}</button>}</div>
      <div className="sec"><div className="lc-seg3 two">{[["tour", L("টুর্নামেন্ট", "Tournaments")], ["club", L("ক্লাব ও দল", "Clubs & teams")]].map(([k2, l]) => <button key={k2} className={kind === k2 ? "on" : ""} onClick={() => { setKind(k2); try { localStorage.setItem("kk_lc_tl", k2); } catch { /* ignore */ } }}>{l}</button>)}</div></div>
      {kind === "club" ? <ClubList /> : <>
      <div className="sec"><button className="card lc-rank-cta" onClick={() => lgo("/local/stats")}><TrophyIcon /><span><b>{L("র‍্যাংকিং", "Rankings")}</b><small className="muted">{L("সব ম্যাচ মিলিয়ে সেরা ব্যাটার, বোলার, ফিল্ডার", "Best batters, bowlers, fielders")}</small></span><i>›</i></button>
        <button className="card lc-rank-cta cmp-cta" onClick={() => lgo("/local/compare")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v16M16 4v16M3 9l5-5 5 5M11 15l5 5 5-5" /></svg><span><b>{L("তুলনা", "Compare")}</b><small className="muted">{L("খেলোয়াড় বনাম খেলোয়াড়, দল বনাম দল", "Player vs player, team vs team")}</small></span><i>›</i></button></div>
      <div className="sec"><label className="field lc-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("নাম, জায়গা বা কোড দিয়ে খুঁজুন", "Search by name, place or code")} /></label></div>
      {list === null ? <Loading /> : !shown.length ? (
        <div className="sec"><div className="card empty">{k ? L("এমন কোনো টুর্নামেন্ট পাওয়া যায়নি", "No tournament found") : L("এখনো কোনো টুর্নামেন্ট খোলা হয়নি। আপনার এলাকার টুর্নামেন্টটা প্রথম খুলুন!", "No tournaments yet.")}</div></div>
      ) : (
        <>
          {live.length > 0 && <div className="sec"><div className="sec-h"><h2>{L("এখন খেলা চলছে", "Live now")}</h2></div><div className="lc-list">{live.map(row)}</div></div>}
          {rest.length > 0 && <div className="sec">{live.length > 0 && <div className="sec-h"><h2>{L("সব টুর্নামেন্ট", "All tournaments")}</h2></div>}<div className="lc-list">{rest.map(row)}</div></div>}
        </>
      )}
      </>}
    </>
  );
}

// ═════════ ক্লাব ও দল: বেশি ম্যাচ খেলা দল আগে; চাপলে দলের পাতা (পরিসংখ্যান) ═════════
function ClubList() {
  const { L, N } = useL();
  const [d, setD] = useStick("clubs", null);
  const [q, setQ] = useState("");
  useEffect(() => {
    Promise.all([
      sb.from("lc_teams").select("id,name,name_bn,place").eq("hidden", false).limit(3000).then(okr),
      sb.from("lc_matches").select("team_a,team_b,status,summary,tournament_id").eq("hidden", false).eq("status", "done").limit(10000).then(okr),
    ]).then(([teams, ms]) => {
      const st = {};
      for (const m of ms) for (const [id, side] of [[m.team_a, "a"], [m.team_b, "b"]]) {
        const x = (st[id] ||= { p: 0, w: 0, l: 0, fr: 0 });
        x.p++; if (!m.tournament_id) x.fr++;
        const w = m.summary?.res?.winner;
        if (w === side) x.w++; else if (w) x.l++;
      }
      setD(teams.map((t) => ({ ...t, ...(st[t.id] || { p: 0, w: 0, l: 0, fr: 0 }) })).sort((a, b) => b.p - a.p || a.name.localeCompare(b.name)));
    }).catch(() => setD([]));
  }, []);
  const k = q.trim().toLowerCase();
  const shown = (d || []).filter((t) => !k || t.name.toLowerCase().includes(k) || (t.place || "").toLowerCase().includes(k));
  return (
    <>
      <div className="sec"><label className="field lc-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("ক্লাব বা দলের নাম খুঁজুন", "Search clubs or teams")} /></label></div>
      <div className="sec">
        {d === null ? <Loading /> : !shown.length ? <div className="card empty">{L("কোনো দল পাওয়া যায়নি", "No team found")}</div> : (
          <div className="card lc-rows">{shown.map((t) => (
            <button key={t.id} className="lc-tl lc-tl-r" onClick={() => lgo(`/local/team/${t.id}`)}>
              <Pic kind="team" id={t.id} name={t.name} size={44} />
              <span className="lc-tl-t"><b>{t.name}</b><small className="muted">{[t.place, t.p ? L(`${N(t.p)} ম্যাচ`, `${t.p} matches`) : L("এখনো ম্যাচ নেই", "No matches yet"), t.p ? L(`জয় ${N(t.w)} · হার ${N(t.l)}`, `W ${t.w} · L ${t.l}`) : null].filter(Boolean).join(" · ")}</small></span>
              {t.p >= 3 && <span className={"lc-tl-pct" + (t.w ? "" : " zero")}>{N(Math.round((t.w * 100) / Math.max(1, t.w + t.l)))}%</span>}
            </button>
          ))}</div>
        )}
      </div>
    </>
  );
}

// ═════════ স্কোর করুন (ক্রিকেটের নিচের মেনু): নতুন ম্যাচ আর আমার ম্যাচ ═════════
function ScoreHub({ user, goProfile }) {
  const { L } = useL();
  const [mine, setMine] = useState(null);
  useEffect(() => { if (user) lc.mine().then(setMine).catch(() => setMine({})); }, [user?.id]);
  if (!user) return (
    <>
      <div className="lc-head"><div className="lc-head-t"><h1 className="lc-h1">{L("স্কোর করুন", "Score")}</h1></div></div>
      <div className="sec"><NeedLogin goProfile={goProfile} text={L("মাঠ থেকে বল-বাই-বল স্কোর তুলতে লগইন করুন। খেলা কখনের সাধারণ অ্যাকাউন্টই যথেষ্ট।", "Log in to score matches ball by ball.")} /></div>
    </>
  );
  const ms = mine?.matches || [];
  const now = ms.filter((m) => m.status === "live"), next = ms.filter((m) => m.status === "scheduled"), done = ms.filter((m) => m.status === "done").slice(0, 5);
  // tour/teams নাম: lc_mine-এ শুধু id, তাই কার্ডের জন্য পুরো ম্যাচ আনা
  return (
    <>
      <div className="lc-head"><div className="lc-head-t"><h1 className="lc-h1">{L("স্কোর করুন", "Score")}</h1></div></div>
      <div className="sec">
        <button className="card lc-big" onClick={() => lgo("/local/new")}>
          <span className="lc-big-ic">+</span>
          <span><b>{L("নতুন ম্যাচ শুরু করুন", "Start a new match")}</b><small className="muted">{L("দুই দল বেছে কয়েক ধাপে খেলা শুরু", "Pick two teams and start in a few steps")}</small></span>
        </button>
        <button className="card lc-big lc-mt" onClick={() => lgo("/local/new-tournament")}>
          <span className="lc-big-ic t"><TrophyIcon /></span>
          <span><b>{L("টুর্নামেন্ট খুলুন", "Create a tournament")}</b><small className="muted">{L("দল, সূচি, পয়েন্ট টেবিল আর সেরাদের তালিকা", "Teams, fixtures, table and leaders")}</small></span>
        </button>
      </div>
      {mine === null ? <Loading /> : (
        <>
          {now.length > 0 && <MyMatches title={L("চলছে: স্কোর তুলুন", "Live: keep scoring")} ids={now.map((m) => m.id)} to="score" />}
          {next.length > 0 && <MyMatches title={L("সূচিতে আছে", "Scheduled")} ids={next.map((m) => m.id)} />}
          {done.length > 0 && <MyMatches title={L("সম্প্রতি শেষ", "Recently finished")} ids={done.map((m) => m.id)} />}
          {mine.tournaments?.length > 0 && (
            <div className="sec"><div className="sec-h"><h2>{L("আমার টুর্নামেন্ট", "My tournaments")}</h2></div>
              <div className="lc-chips wrap">{mine.tournaments.map((t) => <button key={t.id} className="chip" onClick={() => lgo(`/local/t/${t.id}`)}>{t.name}</button>)}</div></div>
          )}
          {!ms.length && !mine.tournaments?.length && <div className="sec"><p className="muted lc-note">{L("আপনি যেসব ম্যাচ খুলবেন বা যেখানে আপনাকে স্কোরার করা হবে, সেগুলো এখানে থাকবে।", "Matches you create or score will appear here.")}</p></div>}
        </>
      )}
    </>
  );
}
function MyMatches({ title, ids, to }) {
  const [ms, setMs] = useState(null);
  useEffect(() => { sb.from("lc_matches").select(M_SEL).in("id", ids).order("updated_at", { ascending: false }).then(okr).then(setMs).catch(() => setMs([])); }, [ids.join(",")]);
  return (
    <div className="sec">
      <div className="sec-h"><h2>{title}</h2></div>
      {ms === null ? <Loading /> : <div className="lc-list">{ms.map((m) => to ? (
        <div key={m.id} className="lc-mc-wrap"><MatchCard m={m} /><button className="btn block lc-mc-go" onClick={() => lgo(`/local/m/${m.id}/score`)}>{"স্কোর তুলুন"}</button></div>
      ) : <MatchCard key={m.id} m={m} />)}</div>}
    </div>
  );
}

// ═════════ "আপনিই কি এই খেলোয়াড়?" (নাম লিখে যোগ করা খেলোয়াড়ের সাথে আমার নাম মিললে) ═════════
export function ClaimList({ list, toast, onDone, compact }) {
  const { L, N } = useL();
  const [left, setLeft] = useState(list);
  const [busy, setBusy] = useState(null);
  const done = (id) => { const rest = left.filter((x) => x.id !== id); setLeft(rest); if (!rest.length) onDone?.(); };
  async function yes(x) {
    setBusy(x.id);
    const r = await lc.rpc("lc_claim", { p_player: x.id }).catch(() => null);
    setBusy(null);
    if (r?.ok) { toast(L("আপনার প্রোফাইলে যুক্ত হলো, আগের সব রান-উইকেটসহ", "Linked to your profile with all stats"), 3500); done(x.id); }
    else toast(L("হলো না, আবার চেষ্টা করুন", "Couldn't link, try again"), 3000);
  }
  async function no(x) { lc.rpc("lc_claim_skip", { p_player: x.id }).catch(() => {}); done(x.id); }
  return (
    <div className={"lc-claims" + (compact ? " compact" : "")}>
      {left.map((x) => (
        <div key={x.id} className="lc-claim">
          <div className="lc-claim-t">
            <b>{x.name}</b>
            <small className="muted">{[x.teams?.length ? L(`${x.teams.join(", ")} দলে`, `in ${x.teams.join(", ")}`) : null, x.matches ? L(`${N(x.matches)}টি ম্যাচ খেলেছেন`, `${x.matches} matches`) : null].filter(Boolean).join(" · ")}</small>
          </div>
          <div className="lc-two">
            <button className="btn ghost" disabled={busy === x.id} onClick={() => no(x)}>{L("না, আমি নই", "Not me")}</button>
            <button className="btn" disabled={busy === x.id} onClick={() => yes(x)}>{busy === x.id ? "…" : L("হ্যাঁ, আমিই", "Yes, it's me")}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
export function ClaimSheet({ list, toast, onClose }) {
  const { L } = useL();
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <h3 className="lc-claim-h">{list.length > 1 ? L("আপনিই কি এই খেলোয়াড়দের একজন?", "Is one of these you?") : L("আপনিই কি এই খেলোয়াড়?", "Is this you?")}</h3>
        <p className="muted lc-note">{L("লোকাল ক্রিকেটে আপনার নামে খেলোয়াড় যুক্ত করা হয়েছে। আপনি হলে \"হ্যাঁ\" চাপুন, তাঁর সব রান, উইকেট আর ক্যাচ আপনার প্রোফাইলে চলে আসবে।", "A local cricket player with your name was added. If it's you, their stats will move to your profile.")}</p>
        <ClaimList list={list} toast={toast} onDone={onClose} />
        <button className="btn ghost block lc-mt" onClick={onClose}>{L("পরে দেখব", "Later")}</button>
      </div>
    </div>
  );
}

// ═════════ মুছে ফেলা (নিশ্চিত হয়ে): টুর্নামেন্টে নাম লিখে নিশ্চিত করতে হয় ═════════
function DeleteButton({ label, warn, onYes, confirmText }) {
  const { L } = useL();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = !confirmText || typed.trim() === confirmText.trim();
  return (
    <>
      <button className="btn ghost block lc-danger" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <div className="veil" onClick={() => !busy && setOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="grab" />
            <h3 className="lc-claim-h">{label}?</h3>
            <p className="muted lc-note">{warn}</p>
            {confirmText && (
              <label className="field"><span>{L("নিশ্চিত করতে নামটা হুবহু লিখুন:", "Type the name to confirm:")} <b>{confirmText}</b></span>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></label>
            )}
            <div className="lc-two">
              <button className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>{L("না, থাক", "Cancel")}</button>
              <button className="btn lc-del-btn" disabled={!ok || busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); setOpen(false); }}>{busy ? "…" : L("হ্যাঁ, মুছে ফেলুন", "Delete")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}


// ═════════ টুর্নামেন্টের খুঁটিনাটি: মোট হিসাব আর রেকর্ড ═════════
function TourSummary({ items, names }) {
  const { L, N, lang } = useL();
  const S = useMemo(() => {
    if (!items?.length) return null;
    const o = { m: 0, runs: 0, wk: 0, f4: 0, f6: 0, legal: 0, ex: 0, f50: 0, ducks: 0, batFirst: 0, chase: 0, ties: 0, inns: [], hs: null, bb: null, winR: null, winW: null };
    for (const { m, st } of items) {
      if (!st?.inns?.length) continue;
      o.m++;
      const tn = (side) => (side === "a" ? m.a : m.b)?.name || "";
      const maxW = Math.max(1, (m.settings?.players || 11) - 1);
      st.inns.slice(0, 2).forEach((inn, i) => {
        o.runs += inn.runs; o.wk += inn.wkts; o.legal += inn.legal || 0; o.ex += ["wd", "nb", "b", "lb", "pen"].reduce((t, k) => t + (inn.extras?.[k] || 0), 0);
        o.inns.push({ team: tn(inn.bat), vs: tn(inn.bat === "a" ? "b" : "a"), r: inn.runs, w: inn.wkts, ov: inn.oversTxt, m: m.id, out: inn.wkts >= maxW, chaseWon: i === 1 && st.result?.winner === inn.bat });
        for (const b of inn.batters) {
          o.f4 += b.f4 || 0; o.f6 += b.f6 || 0;
          if (b.r >= 50) o.f50++;
          if (b.r === 0 && b.out) o.ducks++;
          if (!o.hs || b.r > o.hs.r || (b.r === o.hs.r && b.b < o.hs.b)) o.hs = { id: b.id, r: b.r, b: b.b, no: !b.out, m: m.id, vs: tn(inn.bat === "a" ? "b" : "a") };
        }
        for (const w of inn.bowlers) if (w.w && (!o.bb || w.w > o.bb.w || (w.w === o.bb.w && w.r < o.bb.r))) o.bb = { id: w.id, w: w.w, r: w.r, ov: w.oversTxt, m: m.id, vs: tn(inn.bat) };
      });
      const res = st.result;
      if (res?.tie) o.ties++;
      else if (res?.winner) {
        const first = st.inns[0]?.bat;
        if (res.winner === first) o.batFirst++; else o.chase++;
        const w = { team: tn(res.winner), vs: tn(res.winner === "a" ? "b" : "a"), margin: res.margin, m: m.id };
        if (res.by === "runs" && (!o.winR || res.margin > o.winR.margin)) o.winR = w;
        if (res.by === "wkts" && (!o.winW || res.margin > o.winW.margin)) o.winW = w;
      }
    }
    const done = o.inns.filter((x) => !x.chaseWon);
    o.high = [...o.inns].sort((a, b) => b.r - a.r)[0];
    o.low = [...done].sort((a, b) => a.r - b.r)[0];
    return o;
  }, [items]);
  if (!S || !S.m) return null;
  const rr = S.legal ? (S.runs * 6) / S.legal : 0;
  const tiles = [[N(S.m), L("ম্যাচ", "Matches")], [N(S.runs), L("রান", "Runs")], [N(S.wk), L("উইকেট", "Wickets")], [N(S.f6), L("ছক্কা", "Sixes")], [N(S.f4), L("চার", "Fours")],
    [N(rr.toFixed(2)), L("গড় রান রেট", "Run rate")], [N(S.f50), L("পঞ্চাশোর্ধ্ব ইনিংস", "50+ scores")], [N(S.ex), L("অতিরিক্ত রান", "Extras")], [N(S.ducks), L("শূন্য রানে আউট", "Ducks")]];
  const recs = [
    S.high && [L("দলের সর্বোচ্চ সংগ্রহ", "Highest total"), `${N(S.high.r)}/${N(S.high.w)}`, L(`${S.high.team} · বিপক্ষে ${S.high.vs} · ${N(S.high.ov)} ওভার`, `${S.high.team} v ${S.high.vs} · ${S.high.ov} ov`), S.high.m],
    S.low && [L("দলের সর্বনিম্ন সংগ্রহ", "Lowest total"), `${N(S.low.r)}/${N(S.low.w)}`, L(`${S.low.team} · বিপক্ষে ${S.low.vs} · ${N(S.low.ov)} ওভার`, `${S.low.team} v ${S.low.vs} · ${S.low.ov} ov`), S.low.m],
    S.hs && [L("ব্যক্তিগত সর্বোচ্চ", "Highest individual score"), `${N(S.hs.r)}${S.hs.no ? "*" : ""}`, L(`${names[S.hs.id] || ""} · ${N(S.hs.b)} বলে · বিপক্ষে ${S.hs.vs}`, `${names[S.hs.id] || ""} · ${S.hs.b} balls v ${S.hs.vs}`), S.hs.m, S.hs.id],
    S.bb && [L("এক ইনিংসে সেরা বোলিং", "Best bowling figures"), `${N(S.bb.w)}/${N(S.bb.r)}`, L(`${names[S.bb.id] || ""} · ${N(S.bb.ov)} ওভারে · বিপক্ষে ${S.bb.vs}`, `${names[S.bb.id] || ""} · ${S.bb.ov} ov v ${S.bb.vs}`), S.bb.m, S.bb.id],
    S.winR && [L("সবচেয়ে বড় জয় (রানে)", "Biggest win (runs)"), L(`${N(S.winR.margin)} রান`, `${S.winR.margin} runs`), L(`${S.winR.team} · বিপক্ষে ${S.winR.vs}`, `${S.winR.team} v ${S.winR.vs}`), S.winR.m],
    S.winW && [L("সবচেয়ে বড় জয় (উইকেটে)", "Biggest win (wickets)"), L(`${N(S.winW.margin)} উইকেট`, `${S.winW.margin} wkts`), L(`${S.winW.team} · বিপক্ষে ${S.winW.vs}`, `${S.winW.team} v ${S.winW.vs}`), S.winW.m],
  ].filter(Boolean);
  const dec = S.batFirst + S.chase;
  void lang;
  return (
    <div className="lc-ts">
      <div className="card lc-ts-g">{tiles.map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}</div>
      {dec > 0 && (
        <div className="card lc-ts-bar">
          <div className="lc-ts-bh"><span><i className="dot a" />{L("আগে ব্যাট করে জয়", "Won batting first")}: <b>{N(S.batFirst)}</b></span><span><i className="dot b" />{L("তাড়া করে জয়", "Won chasing")}: <b>{N(S.chase)}</b></span></div>
          <div className="lc-ts-track"><i style={{ width: `${(S.batFirst * 100) / dec}%` }} /></div>
        </div>
      )}
      <div className="card lc-ts-rec">
        <div className="lc-lb-h"><b>{L("রেকর্ড", "Records")}</b></div>
        {recs.map(([l, v, sub, mid, pid]) => (
          <button key={l} className="lc-ts-r" onClick={() => lgo(pid ? `/local/p/${pid}` : `/local/m/${mid}`)}>
            {pid ? <Pic kind="player" id={pid} name={names[pid]} size={36} /> : <i className="lc-ts-ic" aria-hidden="true">{/জয়|win/i.test(l) ? <svg viewBox="0 0 24 24"><path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3M17 6h2.5a2.5 2.5 0 0 1-2.6 3M12 13v4M8.5 20h7" /></svg> : <svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V5M19 20v-6" /></svg>}</i>}
            <span className="lc-lb-n"><small className="muted">{l}</small><b>{sub}</b></span>
            <span className="lc-lb-v">{v}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ═════════ নাম বদলানো: আসল (ইংরেজি) নাম আর বাংলা নাম ═════════
// বাংলা নাম না থাকলে দলের পাতাতেই সরাসরি যোগ করার ঘর (খোঁজে বাংলায় লিখলেও মিলবে)
function BnNameBox({ kind, id, name, onDone, toast }) {
  const { L } = useL();
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [hide, setHide] = useState(() => { try { return sessionStorage.getItem("kk_bn_skip:" + id) === "1"; } catch { return false; } });
  if (hide) return null;
  async function save(e) {
    e.preventDefault();
    const x = v.trim();
    if (!x) return;
    if (!/[ঀ-৿]/.test(x)) return toast(L("বাংলা অক্ষরে লিখুন", "Please type it in Bangla"), 2500);
    setBusy(true);
    const { error } = await sb.from(kind === "team" ? "lc_teams" : "lc_players").update({ name_bn: x.slice(0, 60) }).eq("id", id);
    setBusy(false);
    if (error) return toast(L("রাখা গেল না", "Couldn't save"), 3000);
    TEAMS = null; SRCH = null;
    toast(L("বাংলা নাম যোগ হলো", "Bangla name saved")); onDone();
  }
  return (
    <div className="sec">
      <form className="card lc-pad lc-bnbox" onSubmit={save}>
        <div className="lc-bnbox-h"><b>{L("বাংলা নাম যোগ করুন", "Add a Bangla name")}</b>
          <button type="button" className="link muted" onClick={() => { setHide(true); try { sessionStorage.setItem("kk_bn_skip:" + id, "1"); } catch { /* ignore */ } }}>{L("পরে", "Later")}</button></div>
        <p className="muted lc-note">{L(`"${name}"-এর বাংলা নাম দিলে অ্যাপ বাংলায় থাকলে সেটাই দেখাবে, আর বাংলায় লিখে খুঁজলেও দলটা পাওয়া যাবে।`, `With a Bangla name, the team shows in Bangla and is found when people search in Bangla.`)}</p>
        <div className="lc-inline"><input value={v} onChange={(e) => setV(e.target.value)} placeholder={L("যেমন: খোকসা একাদশ", "e.g. খোকসা একাদশ")} maxLength={60} lang="bn" />
          <button className="btn" disabled={busy || !v.trim()}>{busy ? "…" : L("রাখুন", "Save")}</button></div>
      </form>
    </div>
  );
}
function RenameSheet({ r, onClose, onDone, toast }) {
  const { L } = useL();
  const [en, setEn] = useState(r.en);
  const [bnN, setBn] = useState(r.bn);
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (!en.trim()) return;
    setBusy(true);
    const { error } = await sb.from(r.kind === "team" ? "lc_teams" : r.kind === "tour" ? "lc_tournaments" : "lc_players").update({ name: en.trim().slice(0, 60), name_bn: bnN.trim().slice(0, 60) || null }).eq(r.series ? "series" : "id", r.series || r.id);
    setBusy(false);
    if (error) return toast(L("বদলানো গেল না", "Couldn't save"), 3000);
    toast(L("নাম বদলানো হয়েছে", "Name saved")); onDone();
  }
  return (
    <div className="veil" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="grab" />
        <h3 className="lc-claim-h">{r.kind === "team" ? L("দলের নাম", "Team name") : r.kind === "tour" ? L("টুর্নামেন্টের নাম", "Tournament name") : L("খেলোয়াড়ের নাম", "Player name")}</h3>
        <label className="field"><span>{L("বাংলায়", "In Bangla")}</span><input value={bnN} onChange={(e) => setBn(e.target.value)} placeholder={L("যেমন: ফরহাদ বিন ইসলাম শাওন", "e.g. ফরহাদ বিন ইসলাম শাওন")} maxLength={60} /></label>
        <label className="field"><span>{L("ইংরেজিতে", "In English")}</span><input value={en} onChange={(e) => setEn(e.target.value)} maxLength={60} /></label>
        <p className="muted lc-note">{L("অ্যাপ বাংলায় থাকলে বাংলা নাম, ইংরেজিতে থাকলে ইংরেজি নাম দেখাবে। খোঁজে দুটোই কাজ করে।", "Bangla name shows in Bangla, English name in English. Search works with both.")}</p>
        <button className="btn block" disabled={busy}>{busy ? "…" : L("রাখুন", "Save")}</button>
      </form>
    </div>
  );
}

// ═════════ রোল অব অনার: প্রতি মৌসুমের চ্যাম্পিয়ন আর রানার্স আপ (ফাইনালের ফল থেকে) ═════════
// "ফাইনাল", "Final", "Grand Final", "ফাইনাল ম্যাচ"… কিন্তু সেমি/কোয়ার্টার ফাইনাল নয়
// ═════════ প্রোফাইলের সম্মাননা শিট: ম্যাচসেরা বা ৫০+ ইনিংস, ট্যাগ চাপলে ═════════
// kind = "potm": যে ম্যাচগুলোয় ম্যাচসেরা; "fifty": ৫০ বা বেশি রানের প্রতিটা ইনিংস; "wkts": ৩ বা বেশি উইকেটের প্রতিটা স্পেল
function HonorSheet({ kind, id, name, items, onClose }) {
  const { L, N } = useL();
  const lang = L("bn", "en");
  const fifty = kind === "fifty", wk = kind === "wkts";
  const rows = useMemo(() => {
    const out = [];
    for (const { m, st } of items) {
      const my = (m.xi?.a || []).includes(id) ? "a" : "b", op = my === "a" ? m.b : m.a;
      const r = m.summary?.res || st.result;
      const res = r?.tie ? "t" : r?.draw ? "d" : r?.winner ? (r.winner === my ? "w" : "l") : "n";
      const base = { m, op, res, date: m.scheduled_at || m.created_at, potm: m.potm === id };
      const bat = [], bowl = []; let ct = 0;
      for (const inn of statInns(st)) {
        if (wk) {
          const w = inn.bowlers.find((x) => x.id === id);
          if (w && w.w >= 3) out.push({ ...base, key: m.id + ":" + out.length, sp: { w: w.w, r: w.r, ov: w.oversTxt, md: w.md, dots: w.dots || 0, econ: w.econ, legal: w.legal },
            vic: inn.batters.filter((x) => x.out?.bowl === id && BOWLER_W.has(x.out.k)).map((x) => ({ id: x.id, r: x.r })) });
        }
        const b = inn.batters.find((x) => x.id === id);
        if (b && (b.b || b.r || b.out)) bat.push({ r: b.r, b: b.b, no: !b.out, f4: b.f4 || 0, f6: b.f6 || 0 });
        const w = inn.bowlers.find((x) => x.id === id);
        if (w && (w.legal || w.wd || w.nb)) bowl.push({ w: w.w, r: w.r, ov: w.oversTxt });
        for (const x of inn.batters) if (x.out?.f === id && ["caught", "stumped", "runout"].includes(x.out.k)) ct++;
      }
      if (fifty) { for (const b of bat) if (b.r >= 50) out.push({ ...base, key: m.id + ":" + out.length, inn: b, bowl }); }
      else if (!wk && m.potm === id) out.push({ ...base, key: m.id, bat, bowl, ct });
    }
    return out;
  }, [items, id, fifty, wk]);
  const [vn, setVn] = useState({});                  // উইকেট পাওয়া ব্যাটারদের নাম
  useEffect(() => {
    if (!wk) return;
    const ids = [...new Set(rows.flatMap((x) => x.vic.map((v) => v.id)))];
    if (ids.length) lc.players(ids).then((l) => setVn(Object.fromEntries((l || []).map((x) => [x.id, L(x.name_bn || x.name, x.name_en || x.name)])))).catch(() => {});
  }, [wk, rows]);
  const [n, setN] = useState(0);                     // সংখ্যাটা ০ থেকে গুনে ওঠে
  useEffect(() => {
    const total = rows.length;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setN(total); return; }
    let k = 0; const t = setInterval(() => { k++; setN(k); if (k >= total) clearInterval(t); }, Math.max(60, Math.min(160, 900 / total)));
    return () => clearInterval(t);
  }, [rows.length]);
  useEffect(() => { const f = (e) => e.key === "Escape" && onClose(); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [onClose]);
  const won = rows.filter((x) => x.res === "w").length;
  const sum = wk ? (() => {
    const R = rows.reduce((o, x) => { o.w += x.sp.w; o.r += x.sp.r; o.legal += x.sp.legal; if (x.sp.w >= 5) o.f5++; if (!o.best || x.sp.w > o.best.w || (x.sp.w === o.best.w && x.sp.r < o.best.r)) o.best = x.sp; return o; }, { w: 0, r: 0, legal: 0, f5: 0, best: null });
    return [[N(R.w), L("মোট উইকেট", "wickets")], [`${N(R.best.w)}/${N(R.best.r)}`, L("সেরা", "best")], R.f5 ? [N(R.f5), L("বার ৫ উইকেট", "five-fors")] : R.legal ? [N(((R.r * 6) / R.legal).toFixed(1)), L("ইকোনমি", "economy")] : null,
      [`${N(won)}/${N(rows.length)}`, L("বার দল জিতেছে", "team won")]].filter(Boolean);
  })() : fifty ? (() => {
    const R = rows.reduce((o, x) => { o.r += x.inn.r; o.b += x.inn.b; o.f6 += x.inn.f6; if (x.inn.r >= 100) o.c++; if (x.inn.no) o.no++; if (x.inn.r > o.hs || (x.inn.r === o.hs && x.inn.no)) { o.hs = x.inn.r; o.hsNo = x.inn.no; } return o; }, { r: 0, b: 0, f6: 0, c: 0, no: 0, hs: 0, hsNo: false });
    return [[N(R.r), L("মোট রান", "runs")], [`${N(R.hs)}${R.hsNo ? "*" : ""}`, L("সর্বোচ্চ", "best")], R.c ? [N(R.c), L("সেঞ্চুরি", R.c > 1 ? "hundreds" : "hundred")] : null,
      R.b ? [N(((R.r * 100) / R.b).toFixed(0)), L("স্ট্রাইক রেট", "strike rate")] : null, R.no ? [N(R.no), L("অপরাজিত", "not out")] : null, [`${N(won)}/${N(rows.length)}`, L("বার দল জিতেছে", "team won")]].filter(Boolean).slice(0, 4);
  })() : (() => {
    const R = rows.reduce((o, x) => { for (const b of x.bat) o.r += b.r; for (const w of x.bowl) o.w += w.w; o.ct += x.ct; return o; }, { r: 0, w: 0, ct: 0 });
    return [R.r ? [N(R.r), L("রান", "runs")] : null, R.w ? [N(R.w), L("উইকেট", "wkts")] : null, R.ct ? [N(R.ct), L("ফিল্ডিং আউট", "dismissals")] : null, [`${N(won)}/${N(rows.length)}`, L("ম্যাচে দল জিতেছে", "team won")]].filter(Boolean);
  })();
  const resTxt = { w: L("জয়", "Won"), l: L("হার", "Lost"), t: L("টাই", "Tied"), d: L("ড্র", "Drawn"), n: L("ফল নেই", "No result") };
  const title = wk ? L("৩+ উইকেটের ইনিংস", "3+ wicket hauls") : fifty ? L("৫০+ রানের ইনিংস", "50+ scores") : L("ম্যাচসেরার ম্যাচগুলো", "Player of the match awards");
  return createPortal(
    <div className="veil potm-veil" onClick={onClose}>
      <div className={"sheet potm-sheet" + (fifty ? " fifty" : wk ? " wk" : "")} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="potm-hero">
          <span className="potm-rays" aria-hidden="true" />
          <span className="potm-medal"><Pic kind="player" id={id} name={name} size={76} /><i aria-hidden="true">{wk
            ? <svg viewBox="0 0 24 24" className="potm-ball"><circle cx="12" cy="12" r="9" /><path d="M8 4.5c2.5 4.5 2.5 10.5 0 15M16 4.5c-2.5 4.5-2.5 10.5 0 15" /></svg>
            : fifty
            ? <b className="potm-50">{L("৫০", "50")}</b>
            : <svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z" /></svg>}</i></span>
          <b className="potm-n">{N(n)}<small>{wk ? L("বার ৩+ উইকেট", n === 1 ? "three-plus haul" : "three-plus hauls") : fifty ? L("বার ৫০+ রান", n === 1 ? "fifty-plus score" : "fifty-plus scores") : L("বার ম্যাচসেরা", n === 1 ? "Player of the match" : "Player of the match awards")}</small></b>
          <span className="potm-nm">{name}</span>
          <div className="potm-sum">{sum.map(([v, k]) => <span key={k}><b>{v}</b>{k}</span>)}</div>
          <button className="potm-x" onClick={onClose} aria-label={L("বন্ধ করুন", "Close")}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        <div className="potm-list">
          {rows.map((x, k) => (
            <button key={x.key} className="potm-row" style={{ animationDelay: `${0.25 + Math.min(k, 12) * 0.07}s` }} onClick={() => { onClose(); lgo(`/local/m/${x.m.id}`); }}>
              <span className="potm-date">{x.date ? new Date(x.date).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "2-digit" }) : ""}</span>
              {wk && <span className={"potm-big" + (x.sp.w >= 5 ? " ton" : "")}>{N(x.sp.w)}/{N(x.sp.r)}<small>{L(`${N(x.sp.ov)} ওভার`, `${x.sp.ov} ov`)}</small></span>}
              {fifty && <span className={"potm-big" + (x.inn.r >= 100 ? " ton" : "")}>{N(x.inn.r)}{x.inn.no ? "*" : ""}<small>{L(`${N(x.inn.b)} বল`, `${x.inn.b} b`)}</small></span>}
              <span className="potm-mid">
                <b>{L(`বিপক্ষে ${x.op?.name || ""}`, `vs ${x.op?.name || ""}`)}</b>
                <small className="muted">{[x.m.tour ? tourShort(x.m.tour, lang) : L("ফ্রেন্ডলি", "Friendly"), x.m.stage && stageName(x.m.stage, lang)].filter(Boolean).join(" · ")}</small>
                <span className="potm-chips">
                  {wk ? <>
                    <em className="bowl">{L(`ইকোনমি ${N(x.sp.econ.toFixed(1))}`, `Econ ${x.sp.econ.toFixed(1)}`)}</em>
                    {x.sp.md > 0 && <em className="bowl">{L(`মেডেন ${N(x.sp.md)}`, `${x.sp.md} maiden${x.sp.md > 1 ? "s" : ""}`)}</em>}
                    {x.sp.dots > 0 && <em className="bowl">{L(`ডট ${N(x.sp.dots)}`, `${x.sp.dots} dots`)}</em>}
                    {x.potm && <em className="fld">★ {L("ম্যাচসেরা", "POTM")}</em>}
                  </> : fifty ? <>
                    {x.inn.f4 + x.inn.f6 > 0 && <em className="bat">{L(`৪×${N(x.inn.f4)} ৬×${N(x.inn.f6)}`, `4s ${x.inn.f4} · 6s ${x.inn.f6}`)}</em>}
                    {x.inn.b > 0 && <em className="bat">{L(`স্ট্রাইক রেট ${N(Math.round((x.inn.r * 100) / x.inn.b))}`, `SR ${Math.round((x.inn.r * 100) / x.inn.b)}`)}</em>}
                    {x.bowl.map((w, j) => <em key={"w" + j} className="bowl">{N(w.w)}/{N(w.r)} <small>({N(w.ov)})</small></em>)}
                    {x.potm && <em className="fld">★ {L("ম্যাচসেরা", "POTM")}</em>}
                  </> : <>
                    {x.bat.map((b, j) => <em key={"b" + j} className="bat">{N(b.r)}{b.no ? "*" : ""} <small>({N(b.b)})</small></em>)}
                    {x.bowl.map((w, j) => <em key={"w" + j} className="bowl">{N(w.w)}/{N(w.r)} <small>({N(w.ov)})</small></em>)}
                    {x.ct > 0 && <em className="fld">{L(`ফিল্ডিংয়ে ${N(x.ct)} আউট`, `${x.ct} dismissal${x.ct > 1 ? "s" : ""}`)}</em>}
                  </>}
                </span>
                {wk && x.vic.length > 0 && <small className="potm-vic">{L("শিকার", "Victims")}: {x.vic.map((v) => `${vn[v.id] || "…"} (${N(v.r)})`).join(", ")}</small>}
              </span>
              <span className={"potm-res " + x.res}>{resTxt[x.res]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

export const FINAL_RE = { test: (x) => /final|ফাইনাল/i.test(x) && !/semi|quarter|pre|সেমি|কোয়ার্টার|প্রি/i.test(x) };
const TrophyBig = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b0" /><stop offset=".45" stopColor="#f7c948" /><stop offset="1" stopColor="#b7791f" /></linearGradient></defs>
    <path d="M18 8h28v12c0 9-6 16-14 16S18 29 18 20V8Z" fill="url(#hg)" />
    <path d="M18 12H9a8 8 0 0 0 9 10M46 12h9a8 8 0 0 1-9 10" fill="none" stroke="url(#hg)" strokeWidth="4" strokeLinecap="round" />
    <path d="M28 36h8v8h-8zM20 50h24l-3-6H23z" fill="url(#hg)" /><rect x="17" y="50" width="30" height="7" rx="2" fill="url(#hg)" />
    <path d="M27 14l2 4 4 .6-3 3 .7 4-3.7-2-3.6 2 .7-4-3-3 4-.6z" fill="#fff" opacity=".85" />
  </svg>
);
function Honours({ seasons }) {
  const { L, N, lang } = useL();
  const [ms, setMs] = useStick("hon:" + seasons.map((x) => x.id).join(), null);
  const [names, setNames] = useStick("hon:names:" + seasons.map((x) => x.id).join(), {});
  const ids = seasons.map((x) => x.id);
  useEffect(() => {
    sb.from("lc_matches").select(M_SEL).in("tournament_id", ids).eq("hidden", false).then(okr).then(async (r) => {
      setMs(r);
      const pot = r.map((m) => m.potm).filter(Boolean);
      if (pot.length) lc.players(pot).then((ps) => setNames(nameMap(ps))).catch(() => {});
    }).catch(() => setMs([]));
  }, [ids.join()]);
  if (!ms) return <div className="sec"><Loading /></div>;
  const rows = seasons.map((x, k) => {
    const fin = ms.filter((m) => m.tournament_id === x.id && FINAL_RE.test((m.stage || "").trim()) && m.status === "done").pop();
    const w = fin?.summary?.res?.winner;
    const champ = fin && w ? (w === "a" ? fin.a : fin.b) : null, runner = fin && w ? (w === "a" ? fin.b : fin.a) : null;
    const res = fin?.summary?.res ? resultText(fin.summary.res, (sd) => (sd === "a" ? fin.a : fin.b)?.name || "", lang) : "";
    const sc = (sd) => { const v = fin?.summary?.[sd]; return v ? `${N(v.r)}/${N(v.w)}` : ""; };
    return { x, label: sn(x.season, N) || N(k + 1), fin, champ, runner, res, sc };
  }).reverse();
  const titles = {};
  for (const r of rows) if (r.champ) (titles[r.champ.id] ||= { t: r.champ, n: 0 }).n++;
  const tally = Object.values(titles).sort((a, b) => b.n - a.n);
  return (
    <div className="sec lc-hon">
      <div className="lc-hon-hero">
        <span className="lc-hon-trophy"><TrophyBig /></span>
        <div><h2>{L("রোল অব অনার", "Roll of honour")}</h2><p>{L("প্রতি মৌসুমের চ্যাম্পিয়ন আর রানার্স আপ", "Champions and runners-up, season by season")}</p></div>
      </div>
      {tally.length > 0 && (
        <div className="lc-hon-tally">{tally.map(({ t, n }) => (
          <button key={t.id} onClick={() => lgo(`/local/team/${t.id}`)}><Pic kind="team" id={t.id} name={t.name} size={26} /><b>{t.name}</b><span>{Array.from({ length: n }).map((_, i) => <i key={i} />)}{N(n)}</span></button>
        ))}</div>
      )}
      {rows.map((r) => (
        <div key={r.x.id} className={"lc-hon-card" + (r.champ ? "" : " pending")}>
          <div className="lc-hon-season"><small>{L("মৌসুম", "Season")}</small><b>{r.label}</b></div>
          {r.champ ? (
            <>
              <button className="lc-hon-champ" onClick={() => lgo(`/local/team/${r.champ.id}`)}>
                <span className="lc-hon-ring gold"><Pic kind="team" id={r.champ.id} name={r.champ.name} size={64} /><em><TrophyBig /></em></span>
                <span className="lc-hon-t"><small>{L("চ্যাম্পিয়ন", "Champions")}</small><b>{r.champ.name}</b></span>
              </button>
              <button className="lc-hon-run" onClick={() => lgo(`/local/team/${r.runner.id}`)}>
                <span className="lc-hon-ring silver"><Pic kind="team" id={r.runner.id} name={r.runner.name} size={40} /></span>
                <span className="lc-hon-t"><small>{L("রানার্স আপ", "Runners-up")}</small><b>{r.runner.name}</b></span>
              </button>
              <button className="lc-hon-final" onClick={() => lgo(`/local/m/${r.fin.id}`)}>
                <span>{L("ফাইনাল", "Final")} · {r.fin.a?.name} {r.sc("a")} {L("বনাম", "v")} {r.fin.b?.name} {r.sc("b")}</span>
                <b>{r.res}</b>
                {r.fin.potm && names[r.fin.potm] && <span>{L("ফাইনালের সেরা", "Player of the final")}: {names[r.fin.potm]}</span>}
              </button>
            </>
          ) : (
            <div className="lc-hon-wait"><b>{L("ফাইনাল এখনো হয়নি বা যোগ হয়নি", "Final not played or not added yet")}</b><span>{L("ফাইনাল শেষ হলে এখানে চ্যাম্পিয়ন উঠবে", "The champion appears here after the final")}</span></div>
          )}
        </div>
      ))}
    </div>
  );
}

// ═════════ দলের পরিসংখ্যান: দলের রেকর্ড আর এই দলের হয়ে খেলোয়াড়দের র‍্যাংকিং ═════════
// ── ফরম্যাট: লোকাল ক্রিকেটে ১০, ১২–১৫, ১৬–২০ ওভারের ম্যাচই বেশি; ওভার ধরে ভাগ ──
export const fmtOf = (m) => { const st = m.settings || {}; if (st.format === "test") return "test"; const o = +st.overs || 0; return !o ? null : o <= 10 ? "10" : o <= 15 ? "15" : o <= 20 ? "20" : "long"; };
const FMT_ORDER = ["10", "15", "20", "long", "test"];
export function FmtChips({ ms, v, set }) {
  const { L } = useL();
  const have = FMT_ORDER.filter((k) => ms.some((m) => fmtOf(m) === k));
  if (have.length < 2) return null;
  const lbl = { 10: L("১০ ওভার পর্যন্ত", "Up to 10 ov"), 15: L("১১–১৫ ওভার", "11–15 ov"), 20: L("১৬–২০ ওভার", "16–20 ov"), long: L("২০ ওভারের বেশি", "20+ ov"), test: L("টেস্ট", "Test") };
  return (
    <div className="lc-chips lc-fmt">
      <button className={"chip" + (v === "all" ? " on" : "")} onClick={() => set("all")}>{L("সব ফরম্যাট", "All formats")}</button>
      {have.map((k) => <button key={k} className={"chip" + (v === k ? " on" : "")} onClick={() => set(k)}>{lbl[k]}</button>)}
    </div>
  );
}
function TeamStats({ team, ms, fam }) {
  const { L, N } = useL();
  const [f, setF] = useStick("ts:f:" + team.id, "all");          // all | fr (ফ্রেন্ডলি) | t:<series>
  const [fm, setFm] = useStick("ts:fmt:" + team.id, "all");
  const [balls, setBalls] = useStick("ts:balls:" + team.id, null);
  const [names, setNames] = useStick("ts:names:" + team.id, {});
  const done = useMemo(() => (ms || []).filter((m) => m.status === "done"), [ms]);
  useEffect(() => {
    if (!ms) return;
    lc.ballsOf(done).then(setBalls).catch(() => setBalls([]));
    lc.players(done.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames(nameMap(ps))).catch(() => {});
  }, [ms]);
  const ser = (m) => m.tour && (m.tour.series || m.tour.id);
  const tours = [...new Map(done.filter((m) => m.tour).map((m) => [ser(m), m.tour])).entries()];
  const inT = (m) => f === "all" || (f === "fr" ? !m.tour : f === "tour" ? !!m.tour : "t:" + ser(m) === f);
  const tMs = done.filter(inT);
  const fmOn = fm !== "all" && tMs.some((m) => fmtOf(m) === fm) ? fm : "all";
  const inF = (m) => inT(m) && (fmOn === "all" || fmtOf(m) === fmOn);
  const items = useMemo(() => (balls ? done.filter(inF).map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) })) : null), [balls, f, fmOn]);
  // এই দলের হয়ে যাঁরা খেলেছেন
  // ক্লাব আর তার দলগুলো একসাথে: যে দিক(গুলো) পরিবারের, সেই খেলোয়াড়েরা
  const F = useMemo(() => new Set(fam || [team.id]), [fam?.join(), team.id]);
  const sidesOf = (m) => ["a", "b"].filter((sd) => F.has(sd === "a" ? m.team_a : m.team_b));
  const only = useMemo(() => new Set((items || []).flatMap(({ m }) => sidesOf(m).flatMap((sd) => m.xi?.[sd] || []))), [items, F]);
  const rec = useMemo(() => {
    if (!items) return null;
    const o = { inner: 0, p: 0, w: 0, l: 0, t: 0, nr: 0, form: [], high: null, low: null, winR: null, winW: null };
    for (const { m, st } of [...items].sort((a, b) => new Date(a.m.scheduled_at || a.m.created_at) - new Date(b.m.scheduled_at || b.m.created_at))) {
      const mine = sidesOf(m);
      if (mine.length === 2) { o.inner++; continue; }   // ক্লাবের ভেতরের ম্যাচ (দুই দলই ক্লাবের): জয়-হারে ধরা হয় না
      const me = mine[0] || (m.team_a === team.id ? "a" : "b"), opp = me === "a" ? m.b : m.a;
      const res = st.result;
      o.p++;
      if (res?.tie) { o.t++; o.form.push("T"); }
      else if (!res?.winner) { o.nr++; o.form.push("N"); }
      else if (res.winner === me) {
        o.w++; o.form.push("W");
        const w = { margin: res.margin, vs: opp?.name, m: m.id };
        if (res.by === "runs" && (!o.winR || res.margin > o.winR.margin)) o.winR = w;
        if (res.by === "wkts" && (!o.winW || res.margin > o.winW.margin)) o.winW = w;
      } else { o.l++; o.form.push("L"); }
      st.inns.slice(0, 2).forEach((inn, i) => {
        if (inn.bat !== me) return;
        const x = { r: inn.runs, w: inn.wkts, ov: inn.oversTxt, vs: opp?.name, m: m.id };
        if (!o.high || x.r > o.high.r) o.high = x;
        const chaseWon = i === 1 && res?.winner === me;
        if (!chaseWon && (!o.low || x.r < o.low.r)) o.low = x;
      });
    }
    return o;
  }, [items]);
  if (!ms || !balls) return <div className="sec"><Loading /></div>;
  if (!done.length) return <div className="sec"><div className="card empty">{L("শেষ হওয়া ম্যাচ থেকে পরিসংখ্যান তৈরি হবে", "Stats appear after finished matches")}</div></div>;
  const pct = rec && rec.p - rec.nr ? Math.round((rec.w * 100) / (rec.p - rec.nr)) : 0;
  const rows = rec ? [
    rec.high && [L("সর্বোচ্চ সংগ্রহ", "Highest total"), `${N(rec.high.r)}/${N(rec.high.w)}`, L(`বিপক্ষে ${rec.high.vs} · ${N(rec.high.ov)} ওভার`, `v ${rec.high.vs} · ${rec.high.ov} ov`), rec.high.m],
    rec.low && [L("সর্বনিম্ন সংগ্রহ", "Lowest total"), `${N(rec.low.r)}/${N(rec.low.w)}`, L(`বিপক্ষে ${rec.low.vs} · ${N(rec.low.ov)} ওভার`, `v ${rec.low.vs} · ${rec.low.ov} ov`), rec.low.m],
    rec.winR && [L("সবচেয়ে বড় জয় (রানে)", "Biggest win (runs)"), L(`${N(rec.winR.margin)} রান`, `${rec.winR.margin} runs`), L(`বিপক্ষে ${rec.winR.vs}`, `v ${rec.winR.vs}`), rec.winR.m],
    rec.winW && [L("সবচেয়ে বড় জয় (উইকেটে)", "Biggest win (wickets)"), L(`${N(rec.winW.margin)} উইকেট`, `${rec.winW.margin} wkts`), L(`বিপক্ষে ${rec.winW.vs}`, `v ${rec.winW.vs}`), rec.winW.m],
  ].filter(Boolean) : [];
  const chips = [["all", L("সব ম্যাচ", "All")], ...(tours.length && done.some((m) => !m.tour) ? [["fr", L("ফ্রেন্ডলি", "Friendlies")]] : []), ...(tours.length && done.some((m) => !m.tour) ? [["tour", L("টুর্নামেন্ট", "Tournaments")]] : [])];
  return (
    <div className="sec">
      {tours.length > 0 && <div className="lc-kids lc-mb"><span className="muted">{L("টুর্নামেন্ট", "Tournaments")}</span>{tours.map(([k, t]) => <button key={k} className="chip lc-go" onClick={() => lgo(`/local/t/${t.id}`)}>{tourShort(t, L("bn", "en"))}<i aria-hidden="true">›</i></button>)}</div>}
      {chips.length > 1 && <div className="lc-chips lc-mb">{chips.map(([k, l]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => setF(k)}>{l}</button>)}</div>}
      <FmtChips ms={tMs} v={fmOn} set={setFm} />
      {rec && rec.p + rec.inner > 0 && (
        <div className="lc-ts">
          <div className="card lc-tm-rec">
            <div className="lc-tm-wl">
              <div><b>{N(rec.p)}</b><small>{L("ম্যাচ", "Played")}</small></div>
              <div className="w"><b>{N(rec.w)}</b><small>{L("জয়", "Won")}</small></div>
              <div className="l"><b>{N(rec.l)}</b><small>{L("হার", "Lost")}</small></div>
              {rec.t + rec.nr > 0 && <div><b>{N(rec.t + rec.nr)}</b><small>{L("টাই/ফল নেই", "Tie/NR")}</small></div>}
            </div>
            <div className="lc-tm-pct"><span>{L("জয়ের হার", "Win rate")}</span><b>{N(pct)}%</b></div>
            <div className="lc-ts-track"><i style={{ width: `${pct}%` }} /></div>
            {rec.inner > 0 && <p className="muted lc-note lc-tm-inner">{L(`এর বাইরে ক্লাবের ভেতরের ${N(rec.inner)}টা ম্যাচ (দুই দলই ক্লাবের, যেমন এসপিএল), সেগুলো জয়-হারে ধরা হয়নি; খেলোয়াড়দের হিসাবে আছে।`, `Plus ${rec.inner} intra-club matches (not in W/L; included in player stats).`)}</p>}
            <div className="lc-tm-form"><span className="muted">{L("শেষ ম্যাচগুলো", "Recent form")}</span>{rec.form.slice(-10).map((x, k) => <i key={k} className={"f-" + x} title={x === "W" ? L("জয়", "Won") : x === "L" ? L("হার", "Lost") : x === "T" ? L("টাই", "Tied") : L("ফল নেই", "No result")}>{x === "W" ? <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : x === "L" ? <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg> : <svg viewBox="0 0 24 24"><path d="M7 12h10" /></svg>}</i>)}</div>
          </div>
          {rows.length > 0 && (
            <div className="card lc-ts-rec">
              <div className="lc-lb-h"><b>{L("দলের রেকর্ড", "Team records")}</b></div>
              {rows.map(([l, v, sub, mid]) => (
                <button key={l} className="lc-ts-r" onClick={() => lgo(`/local/m/${mid}`)}>
                  <i className="lc-ts-ic" aria-hidden="true">{/জয়|win/i.test(l) ? <svg viewBox="0 0 24 24"><path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3M17 6h2.5a2.5 2.5 0 0 1-2.6 3M12 13v4M8.5 20h7" /></svg> : <svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V5M19 20v-6" /></svg>}</i>
                  <span className="lc-lb-n"><small className="muted">{l}</small><b>{sub}</b></span>
                  <span className="lc-lb-v">{v}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {items && <TeamDeep items={items} sidesOf={sidesOf} team={team} />}
      <h2 className="lc-ts-h">{L(`${team.name}-এর হয়ে সেরা`, `Best for ${team.name}`)}</h2>
      <Leaderboard key={f} items={items} names={names} only={only} />
    </div>
  );
}

// ═════════ র‍্যাংকিং: সেরা তিনজন মঞ্চে (পোডিয়াম), পাশে পুরো তালিকা ═════════
const MEDAL = ["gold", "silver", "bronze"];
export function Leaderboard({ items, names, only }) {
  const { L, N } = useL();
  const R = useMemo(() => {
    if (!items) return null;
    const r = rankings(items);
    if (!only) return r;
    return { players: r.players, cats: r.cats.map((c) => ({ ...c, list: c.list.filter((x) => only.has(x.id)) })).filter((c) => c.list.length) };
  }, [items, only]);
  const [grp, setGrp] = useStick("lb:g:" + location.pathname, "all");
  const [key, setKey] = useStick("lb:k:" + location.pathname, null);
  const ids = R ? [...R.players.keys()] : [];
  useImgs("player", ids);
  if (!R) return <Loading />;
  if (!R.cats.length) return <div className="card empty">{L("শেষ হওয়া ম্যাচ থেকে র‍্যাংকিং তৈরি হবে", "Rankings appear after finished matches")}</div>;
  const groups = [["all", L("সামগ্রিক", "Overall")], ["bat", L("ব্যাটিং", "Batting")], ["bowl", L("বোলিং", "Bowling")], ["field", L("ফিল্ডিং", "Fielding")]].filter(([g]) => R.cats.some((c) => c.group === g));
  const g0 = groups.some(([g]) => g === grp) ? grp : groups[0][0];
  const cats = R.cats.filter((c) => c.group === g0);
  const cat = cats.find((c) => c.key === key) || cats[0];
  const f1 = (x) => (x == null ? "–" : N(x.toFixed(1))), f2 = (x) => (x == null ? "–" : N(x.toFixed(2)));
  const val = (r) => cat.key === "f50fast" || cat.key === "f100fast" ? L(`${N(r.v)} বল`, `${r.v} b`) : cat.key === "dotpct" ? N(Math.round(r.v)) + "%" : cat.key === "hs" ? `${N(r.v)}${r.sub.no ? "*" : ""}` : cat.key === "bb" ? `${N(r.v)}/${N(r.sub.r)}` : cat.dec != null ? N(r.v.toFixed(cat.dec)) + (cat.key === "bpct" ? "%" : "") : N(r.v);
  const sub = (r) => {
    const x = r.sub || {};
    switch (cat.key) {
      case "mvp": return L(`${N(x.r)} রান · ${N(x.w)} উইকেট`, `${x.r} runs · ${x.w} wkts`);
      case "runs": return L(`${N(x.inns)} ইনিংস · গড় ${f1(x.avg)} · স্ট্রাইক রেট ${f1(x.sr)}`, `${x.inns} inns · avg ${f1(x.avg)} · SR ${f1(x.sr)}`);
      case "hs": return L(`${N(x.b)} বলে`, `${x.b} balls`);
      case "avg": return L(`${N(x.inns)} ইনিংস · ${N(x.r)} রান`, `${x.inns} inns · ${x.r} runs`);
      case "sr": return L(`${N(x.r)} রান · ${N(x.b)} বল`, `${x.r} runs · ${x.b} balls`);
      case "f6": case "f4": return L(`${N(x.r)} রান · ${N(x.inns)} ইনিংস`, `${x.r} runs · ${x.inns} inns`);
      case "f50": return L(`পঞ্চাশ ${N(x.f50)} · সেঞ্চুরি ${N(x.f100)}`, `50s ${x.f50} · 100s ${x.f100}`);
      case "bpct": return L(`${N(x.r)} রান`, `${x.r} runs`);
      case "wkts": return L(`${N(x.o)} ওভার · ইকোনমি ${f2(x.econ)}`, `${x.o} ov · econ ${f2(x.econ)}`);
      case "bb": return L(`${N(x.o)} ওভারে`, `${x.o} overs`);
      case "econ": return L(`${N(x.o)} ওভার · ${N(x.w)} উইকেট`, `${x.o} ov · ${x.w} wkts`);
      case "bavg": return L(`${N(x.w)} উইকেট · ${N(x.o)} ওভার`, `${x.w} wkts · ${x.o} ov`);
      case "dots": return L(`${N(x.o)} ওভার · ${N(Math.round(x.pct))}% ডট`, `${x.o} ov · ${Math.round(x.pct)}% dots`);
      case "md": return L(`${N(x.o)} ওভার`, `${x.o} overs`);
      case "ct": case "st": case "ro": return L(`${N(x.m)} ম্যাচ`, `${x.m} matches`);
      case "potm": return L(`${N(x.m)} ম্যাচে`, `in ${x.m} matches`);
      case "mat": return L(`${N(x.r)} রান · ${N(x.w)} উইকেট`, `${x.r} runs · ${x.w} wkts`);
      case "f30": return L(`${N(x.inns)} ইনিংস · ${N(x.r)} রান`, `${x.inns} inns · ${x.r} runs`);
      case "w3": case "bsr": return L(`${N(x.w)} উইকেট · ${N(x.o)} ওভার`, `${x.w} wkts · ${x.o} ov`);
      case "won": return L(`${N(x.m)} ম্যাচ · হার ${N(x.l)} · জয়ের হার ${N(x.m ? Math.round(((r.v) * 100) / Math.max(1, r.v + x.l)) : 0)}%`, `${x.m} matches · lost ${x.l} · win ${x.m ? Math.round((r.v * 100) / Math.max(1, r.v + x.l)) : 0}%`);
      case "wk": return L(`ক্যাচ ${N(x.ct)} · স্টাম্পিং ${N(x.st)} · ${N(x.m)} ম্যাচে কিপিং`, `ct ${x.ct} · st ${x.st} · kept in ${x.m}`);
      case "f50fast": case "f100fast": return L(`${N(x.r)}${x.no ? "*" : ""} রানের ইনিংসে`, `in an innings of ${x.r}${x.no ? "*" : ""}`);
      case "bpb": return L(`চার ${N(x.f4)} · ছক্কা ${N(x.f6)} · ${N(x.b)} বল`, `${x.f4}×4 · ${x.f6}×6 · ${x.b} balls`);
      case "no": case "ducks": return L(`${N(x.inns)} ইনিংস · ${N(x.r)} রান`, `${x.inns} inns · ${x.r} runs`);
      case "spell": return L(`${N(x.o)} ওভারে ${N(x.w)}/${N(x.r)}`, `${x.w}/${x.r} in ${x.o} ov`);
      case "dotpct": return L(`${N(x.d)} ডট · ${N(x.o)} ওভার`, `${x.d} dots · ${x.o} ov`);
      case "w5": return L(`${N(x.w)} উইকেট · ${N(x.o)} ওভার`, `${x.w} wkts · ${x.o} ov`);
      case "ex": return L(`ওয়াইড ${N(x.wd)} · নো-বল ${N(x.nb)} · ${N(x.o)} ওভার`, `wd ${x.wd} · nb ${x.nb} · ${x.o} ov`);
      case "dis": return L(`ক্যাচ ${N(x.ct)} · স্টাম্পিং ${N(x.st)} · রান আউট ${N(x.ro)}`, `ct ${x.ct} · st ${x.st} · ro ${x.ro}`);
      default: return "";
    }
  };
  const team = (id) => (only ? null : R.players.get(id)?.team);
  const nm = (id) => names[id] || "…";
  const top3 = cat.list.slice(0, 3);
  return (
    <div className="lc-lb">
      <div className="lc-lb-groups">{groups.map(([g, l]) => <button key={g} className={g === g0 ? "on" : ""} onClick={() => { setGrp(g); setKey(null); }}>{l}</button>)}</div>
      <div className="lc-chips">{cats.map((c) => <button key={c.key} className={"chip" + (c === cat ? " on" : "")} onClick={() => setKey(c.key)}>{L(c.bn, c.en)}</button>)}</div>
      {cat.hint && <p className="muted lc-note lc-lb-hint">{L(cat.hint.bn, cat.hint.en)}</p>}
      <div className="lc-lb-wrap">
        <div className="lc-podium" key={cat.key}>
          {[1, 0, 2].map((k) => {
            const r = top3[k];
            if (!r) return <div key={k} className="lc-pod empty" />;
            return (
              <div key={k} role="button" tabIndex={0} className={"lc-pod p" + (k + 1)} onClick={() => lgo(`/local/p/${r.id}`)} style={{ animationDelay: `${[0.15, 0, 0.3][k]}s` }}>
                <span className={"lc-pod-ph " + MEDAL[k]}><Pic kind="player" id={r.id} name={nm(r.id)} size={k === 0 ? 76 : 60} /><i>{N(k + 1)}</i></span>
                <b className="lc-pod-n">{nm(r.id)}</b>
                <small className="lc-pod-t">{team(r.id)?.name || ""}</small>
                <span className="lc-pod-v">{val(r)}</span>
                <span className={"lc-pod-base " + MEDAL[k]}>{N(k + 1)}</span>
              </div>
            );
          })}
        </div>
        <div className="card lc-lb-list">
          <div className="lc-lb-h"><b>{L(cat.bn, cat.en)}</b><small className="muted">{L(`${N(cat.list.length)} জন`, `${cat.list.length}`)}</small></div>
          {cat.list.map((r, k) => (
            <button key={r.id + ":" + k} className={"lc-lb-r" + (k < 3 ? " top " + MEDAL[k] : "")} onClick={() => lgo(`/local/p/${r.id}`)}>
              <span className="lc-lb-k">{N(k + 1)}</span>
              <Pic kind="player" id={r.id} name={nm(r.id)} size={36} />
              <span className="lc-lb-n"><b>{nm(r.id)}</b><small className="muted">{[team(r.id)?.name, sub(r)].filter(Boolean).join(" · ")}</small></span>
              <span className="lc-lb-v">{val(r)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ═════════ সব লোকাল ক্রিকেটের সেরা (অ্যাপের সব শেষ হওয়া ম্যাচ মিলিয়ে) ═════════
function StatsPage() {
  const { L } = useL();
  const [items, setItems] = useStick("stats:items", null);
  const [names, setNames] = useStick("stats:names", {});
  useEffect(() => {
    (async () => {
      const ms = okr(await sb.from("lc_matches").select(M_SEL).eq("status", "done").eq("hidden", false).order("updated_at", { ascending: false }).limit(300));
      const bb = await lc.ballsOf(ms);
      setItems(ms.map((m) => ({ m, st: compute(m, bb.filter((b) => b.match_id === m.id)) })));
      lc.players(ms.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames(nameMap(ps)));
    })().catch(() => setItems([]));
  }, []);
  return (
    <>
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{L("র‍্যাংকিং", "Rankings")}</span></div>
      <div className="sec"><h1 className="lc-h1">{L("লোকাল ক্রিকেটের সেরা", "Local cricket's best")}</h1><p className="muted lc-note">{L("অ্যাপে স্কোর করা সব ম্যাচ মিলিয়ে", "Across all matches scored on the app")}</p></div>
      <div className="sec"><Leaderboard items={items} names={names} /></div>
      {items?.length > 0 && <div className="sec"><Records items={items} names={names} /></div>}
    </>
  );
}

// ═════════ রেকর্ড বই: দলের সর্বোচ্চ-সর্বনিম্ন সংগ্রহ, বড় জয়, সেরা জুটি, ছক্কা ═════════
export function Records({ items, names = {} }) {
  const { L, N } = useL();
  const [k, setK] = useStick("rec:k:" + location.pathname, "hi");
  const R = useMemo(() => {
    if (!items?.length) return null;
    const inns = [], wins = [], parts = [], agg = [];
    for (const { m, st } of items) {
      const tm = (sd) => (sd === "a" ? m.a : m.b);
      let tot = 0;
      for (const inn of statInns(st)) {
        if (!inn.legal && !inn.runs) continue;
        tot += inn.runs;
        inns.push({ m, t: tm(inn.bat), op: tm(inn.bat === "a" ? "b" : "a"), r: inn.runs, w: inn.wkts, o: inn.oversTxt, all: inn.endReason === "allout", f6: inn.f6 || 0, f4: inn.f4 || 0, ex: inn.extrasTotal || 0, i: inn.i });
        for (const p of inn.parts || []) if (p.a && p.b && p.runs) parts.push({ m, t: tm(inn.bat), a: p.a, b: p.b, r: p.runs, balls: p.balls, wkt: p.wkt });
      }
      if (tot) agg.push({ m, r: tot, w: statInns(st).reduce((x, i) => x + i.wkts, 0) });
      const res = m.summary?.res || st.result;
      if (res?.winner && (res.by === "runs" || res.by === "wkts")) wins.push({ m, t: tm(res.winner), op: tm(res.winner === "a" ? "b" : "a"), by: res.by, v: res.margin, balls: res.balls });
    }
    const t5 = (a, f, asc) => [...a].sort((x, y) => (asc ? f(x) - f(y) : f(y) - f(x))).slice(0, 10);
    return {
      hi: t5(inns, (x) => x.r),
      lo: t5(inns.filter((x) => x.all), (x) => x.r, true),
      wr: t5(wins.filter((x) => x.by === "runs"), (x) => x.v),
      ww: t5(wins.filter((x) => x.by === "wkts"), (x) => x.v * 1000 + (x.balls || 0)),
      pt: t5(parts, (x) => x.r),
      s6: t5(inns.filter((x) => x.f6), (x) => x.f6),
      ag: t5(agg, (x) => x.r),
      ex: t5(inns.filter((x) => x.ex), (x) => x.ex),
    };
  }, [items]);
  if (!R) return null;
  const when = (m) => (m.scheduled_at || m.created_at ? new Date(m.scheduled_at || m.created_at).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" }) : "");
  const nm = (id) => names[id] || "…";
  const TABS = [
    ["hi", L("সর্বোচ্চ সংগ্রহ", "Highest totals"), (x) => <>{N(x.r)}/{N(x.w)}</>, (x) => L(`${N(x.o)} ওভার · বিপক্ষে ${x.op?.name || ""}`, `${x.o} ov · v ${x.op?.name || ""}`), (x) => x.t],
    ["lo", L("সর্বনিম্ন (অলআউট)", "Lowest all-out"), (x) => N(x.r), (x) => L(`${N(x.o)} ওভার · বিপক্ষে ${x.op?.name || ""}`, `${x.o} ov · v ${x.op?.name || ""}`), (x) => x.t],
    ["wr", L("বড় জয় (রানে)", "Biggest wins (runs)"), (x) => L(`${N(x.v)} রান`, `${x.v} runs`), (x) => L(`বিপক্ষে ${x.op?.name || ""}`, `v ${x.op?.name || ""}`), (x) => x.t],
    ["ww", L("বড় জয় (উইকেটে)", "Biggest wins (wickets)"), (x) => L(`${N(x.v)} উইকেট`, `${x.v} wkts`), (x) => L(`বিপক্ষে ${x.op?.name || ""}${x.balls ? ` · ${N(x.balls)} বল বাকি` : ""}`, `v ${x.op?.name || ""}${x.balls ? ` · ${x.balls} balls left` : ""}`), (x) => x.t],
    ["pt", L("সর্বোচ্চ জুটি", "Highest partnerships"), (x) => N(x.r), (x) => L(`${nm(x.a)} ও ${nm(x.b)} · ${N(x.balls)} বল · ${N(x.wkt)} নং উইকেট`, `${nm(x.a)} & ${nm(x.b)} · ${x.balls} b · ${x.wkt} wkt`), (x) => x.t],
    ["s6", L("এক ইনিংসে বেশি ছক্কা", "Most sixes in an innings"), (x) => N(x.f6), (x) => L(`${N(x.r)}/${N(x.w)} · বিপক্ষে ${x.op?.name || ""}`, `${x.r}/${x.w} · v ${x.op?.name || ""}`), (x) => x.t],
    ["ag", L("ম্যাচে মোট রান", "Highest match aggregate"), (x) => N(x.r), (x) => L(`${N(x.w)} উইকেট · ${x.m.a?.name} বনাম ${x.m.b?.name}`, `${x.w} wkts · ${x.m.a?.name} v ${x.m.b?.name}`), () => null],
    ["ex", L("এক ইনিংসে বেশি অতিরিক্ত", "Most extras in an innings"), (x) => N(x.ex), (x) => L(`পেয়েছে ${x.t?.name || ""} · বিপক্ষে ${x.op?.name || ""}`, `to ${x.t?.name || ""} · v ${x.op?.name || ""}`), () => null],
  ].filter(([key]) => R[key].length);
  if (!TABS.length) return null;
  const tab = TABS.find((x) => x[0] === k) || TABS[0];
  const [, , val, sub, team] = tab;
  return (
    <div className="lc-rec">
      <h2 className="lc-ts-h">{L("রেকর্ড বই", "Record book")}</h2>
      <div className="lc-chips">{TABS.map(([key, l]) => <button key={key} className={"chip" + (key === tab[0] ? " on" : "")} onClick={() => setK(key)}>{l}</button>)}</div>
      <div className="card lc-rec-l" key={tab[0]}>
        {R[tab[0]].map((x, j) => {
          const t = team(x);
          return (
            <button key={j} className="lc-rec-r" style={{ animationDelay: `${j * 30}ms` }} onClick={() => lgo(`/local/m/${x.m.id}`)}>
              <span className={"lc-rec-k" + (j === 0 ? " g" : "")}>{N(j + 1)}</span>
              {t ? <Pic kind="team" id={t.id} name={t.name} size={30} /> : null}
              <span className="lc-rec-n"><b>{t ? t.name : `${x.m.a?.name} ${L("বনাম", "v")} ${x.m.b?.name}`}</b><small className="muted">{sub(x)}{when(x.m) ? ` · ${when(x.m)}` : ""}</small></span>
              <span className="lc-rec-v">{val(x)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ═════════ নতুন মৌসুম ═════════
function NewSeasonSheet({ t, n, onClose, toast }) {
  const { L, N } = useL();
  const [name, setName] = useState(String(n + 1));
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const r = await lc.rpc("lc_new_season", { p_from: t.id, p_season: name.trim(), p_copy_teams: copy }).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast(L("নতুন মৌসুম খোলা হয়েছে", "New season created")); onClose(); lgo(`/local/t/${r.id}`); }
    else toast(L("মৌসুম খোলা গেল না", "Couldn't create the season"), 3000);
  }
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <h3 className="lc-claim-h">{L(`${t.name}: নতুন মৌসুম`, `${t.name}: new season`)}</h3>
        <p className="muted lc-note">{L("নাম, নিয়ম আর লোগো আগের মৌসুম থেকে আসবে। ম্যাচ আর পয়েন্ট টেবিল শুরু হবে শূন্য থেকে; খেলোয়াড়দের ক্যারিয়ারে সব মৌসুমের হিসাব থাকবে।", "Name, rules and logo carry over; matches and table start fresh.")}</p>
        <label className="field"><span>{L("মৌসুমের নাম", "Season name")}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder={L("যেমন: ৩ বা ২০২৬", "e.g. 3 or 2026")} /></label>
        <label className="lc-sw"><input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />{L("আগের মৌসুমের দলগুলোও রাখুন", "Keep the same teams")}</label>
        <button className="btn block lc-mt" disabled={busy || !name.trim()} onClick={save}>{busy ? "…" : L(`মৌসুম ${name || N(n + 1)} খুলুন`, `Create season ${name || n + 1}`)}</button>
      </div>
    </div>
  );
}

// ═════════ খোঁজ: ক্লাব, টুর্নামেন্ট (SPL-এর মতো ছোট নামেও), খেলোয়াড় ═════════
// দল খোঁজা (নতুন ম্যাচ, টুর্নামেন্টের ম্যাচ): সাইটের সব দল একবার এনে রাখা
let TEAMS = null;
export const teamsData = () => (TEAMS ||= sb.from("lc_teams").select("id,name,name_bn,short,code,place").eq("hidden", false).limit(3000).then(okr).catch((e) => { TEAMS = null; throw e; }));
// লেখার সঙ্গে মেলানো: বাংলা/ইংরেজি নাম (উচ্চারণ ধরে), সংক্ষেপ, কোড হুবহু; prefer-এর দল সমান মিলে আগে
export function findTeams(q, list, max = 6, prefer = null) {
  q = (q || "").trim();
  if (!q) return [];
  const Q = q.toUpperCase();
  // উচ্চারণ-আন্দাজে XI, 11, একাদশ, Team, FC-র মতো সাধারণ শব্দ বাদ (নইলে সব দলই মেলে)
  const GEN = /(^|\s)(xi|11|১১|একাদশ|team|টিম|fc|cc|club|ক্লাব)(?=\s|$)/gi;
  const score = (x) => {
    if (x.code && x.code.toUpperCase() === Q) return -1;
    const full = [x.name, x.name_bn, x.short];
    const sc = lcScore(q, full);
    if (sc == null || sc <= 3) return sc;
    const core = full.filter(Boolean).map((n) => n.replace(GEN, " ").trim()).filter((n) => n.length >= 2);
    return core.length ? lcScore(q, core) : null;
  };
  const all = list.map((x) => [x, score(x)]).filter(([, sc]) => sc != null);
  // লেখায় সত্যিকারের মিল (০-৩) থাকলে উচ্চারণ-আন্দাজের (৪+) দূরের মিল বাদ
  const text = all.some(([, sc]) => sc <= 3);
  const best = Math.min(...all.map(([, sc]) => sc));
  return all.filter(([, sc]) => (text ? sc <= 3 : sc <= best + 0.5))
    .sort((a, b) => a[1] - b[1] || (prefer ? (prefer.has(b[0].id) - prefer.has(a[0].id)) : 0) || a[0].name.localeCompare(b[0].name))
    .slice(0, max).map(([x, sc]) => ({ ...x, exact: sc <= 0 }));
}
let SRCH = null;
export const srchData = () => (SRCH ||= Promise.all([
  sb.from("lc_teams").select("id,name,name_bn,short,code,place").eq("hidden", false).limit(2000).then(okr),
  sb.from("lc_tournaments").select("id,name,name_bn,season,series,place,created_at").eq("hidden", false).order("created_at", { ascending: false }).limit(1000).then(okr),
  sb.from("lc_players").select("id,name,name_bn").limit(5000).then(okr),
  sb.from("lc_team_players").select("player_id,team_id").limit(20000).then(okr),
]).then(([teams, tours, players, tp]) => {
  const tName = Object.fromEntries(teams.map((t) => [t.id, t.name]));
  const of = {};
  for (const r of tp) (of[r.player_id] ||= []).push(tName[r.team_id]);
  const seen = new Set();
  const series = tours.filter((t) => { const k = t.series || t.id; if (seen.has(k)) return false; seen.add(k); return true; });
  const n = (s) => tours.filter((t) => (t.series || t.id) === (s.series || s.id)).length;
  return { teams, tours: series.map((t) => ({ ...t, seasons: n(t) })), players: players.map((p) => ({ ...p, teams: (of[p.id] || []).filter(Boolean) })) };
}).catch((e) => { SRCH = null; throw e; }));

// বাংলায় লেখা নাম, খেলোয়াড়ের নাম ইংরেজিতে: স্বরবর্ণ বাদ দিয়ে ব্যঞ্জনের কাঠামো মেলানো (তন্ময় → tnm ↔ Tonmoy → tnm)
const skel = (x) => x.replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
// দুটো শব্দে বড়জোর একটা অক্ষরের তফাত (বদল, বাড়তি বা কম)
const lev1 = (a, b) => {
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.slice(i) === b.slice(i + 1);
};
function bnMatch(q, names, bnSound, soundOf) {
  if (!/[ঀ-৿]/.test(q) || !bnSound) return null;
  const qs = q.trim().split(/\s+/).map((w) => skel(bnSound(w))).filter((w) => w.length >= 2);
  if (!qs.length) return null;
  let best = null;
  for (const n of names) {
    const ws = (n || "").toLowerCase().split(/\s+/).map((w) => skel(soundOf(w)));
    let worst = 0;
    for (const x of qs) {
      let b = null;
      for (const w of ws) {
        if (w === x) b = Math.min(b ?? 9, 5);
        else if (x.length >= 3 && w.startsWith(x)) b = Math.min(b ?? 9, 5.5);
        else if (w.length >= 3 && Math.abs(w.length - x.length) <= 1 && lev1(w, x)) b = Math.min(b ?? 9, 6);
      }
      if (b == null) { worst = null; break; }
      worst = Math.max(worst, b);
    }
    if (worst != null) best = Math.min(best ?? 99, worst);
  }
  return best;
}
// ইংরেজিতে লেখা, নাম বাংলায় (rony → রনি, sakib → সাকিব): বাংলা নামের উচ্চারণ ইংরেজির সঙ্গে মেলানো
function enMatch(q, names) {
  if (/[ঀ-৿]/.test(q)) return null;
  const qs = q.trim().toLowerCase().split(/\s+/).filter((w) => w.length >= 2).map((w) => soundOf(w));
  if (!qs.length) return null;
  let best = null;
  for (const n of names) {
    if (!n || !/[ঀ-৿]/.test(n)) continue;
    const ws = n.trim().split(/\s+/).map((w) => bnSound(w));
    let worst = 0;
    for (const x of qs) {
      let b = null;
      for (const w of ws) {
        if (w === x) b = Math.min(b ?? 9, 5);
        else if (x.length >= 2 && w.startsWith(x)) b = Math.min(b ?? 9, 5.3);
        else if (skel(w) === skel(x) && skel(x).length >= 2) b = Math.min(b ?? 9, 5.6);
        else if (x.length >= 3 && skel(w).startsWith(skel(x)) && skel(x).length >= 2) b = Math.min(b ?? 9, 5.8);
        else if (w.length >= 3 && Math.abs(w.length - x.length) <= 1 && lev1(w, x)) b = Math.min(b ?? 9, 6);
      }
      if (b == null) { worst = null; break; }
      worst = Math.max(worst, b);
    }
    if (worst != null) best = Math.min(best ?? 99, worst);
  }
  return best;
}
// লোকাল ক্রিকেটের যেকোনো খোঁজ: বাংলা বা ইংরেজি, যে নামেই লেখা হোক (কম = ভালো মিল, না মিললে null)
export const lcScore = (q, names) => {
  const ns = [...new Set(names.filter(Boolean))];
  return nameScore(q, ns) ?? bnMatch(q, ns, bnSound, soundOf) ?? enMatch(q, ns);
};
export const lcNames = (x) => [x.name, x.name_en, x.name_bn];
export function LocalSearch({ q }) {
  const { L, N } = useL();
  const [d, setD] = useState(null);
  useEffect(() => { srchData().then(setD).catch(() => setD(false)); }, []);
  const res = useMemo(() => {
    if (!d || q.trim().length < 2) return null;
    const Q = q.trim().toUpperCase();
    const pick = (list, names, max) => list.map((x) => [x, x.code && x.code.toUpperCase() === Q ? 0 : lcScore(q, names(x))]).filter(([, s]) => s != null).sort((a, b) => a[1] - b[1]).slice(0, max).map(([x]) => x);
    return {
      tours: pick(d.tours, (t) => [...lcNames(t), tourShort(t), tourShort(t, "bn")], 5),
      teams: pick(d.teams, (t) => [...lcNames(t), t.short], 6),
      players: pick(d.players, lcNames, 10),
    };
  }, [d, q]);
  if (!res || (!res.tours.length && !res.teams.length && !res.players.length)) return null;
  // খোঁজের পাতার ইতিহাস-ধাপের জায়গায় নতুন পাতা (পেছনে গেলে আগের পাতায়)
  const go = (path) => lgo(path, !!history.state?.sheet);
  return (
    <>
      {res.tours.length > 0 && <>
        <div className="lg-h">{L("ক্রিকেট টুর্নামেন্ট", "Cricket tournaments")}</div>
        <div className="card">{res.tours.map((t) => (
          <button key={t.id} className="s-row" onClick={() => go(`/local/t/${t.id}`)}>
            <Pic kind="tour" id={t.id} name={t.name} size={32} />
            <span className="s-txt"><b>{t.name}</b><small className="muted">{[tourShort(t, L("bn", "en")) !== t.name ? tourShort(t, L("bn", "en")) : null, t.seasons > 1 ? L(`${N(t.seasons)} মৌসুম`, `${t.seasons} seasons`) : null, t.place].filter(Boolean).join(" · ")}</small></span>
          </button>
        ))}</div>
      </>}
      {res.teams.length > 0 && <>
        <div className="lg-h">{L("ক্রিকেট দল ও ক্লাব", "Cricket teams & clubs")}</div>
        <div className="card">{res.teams.map((t) => (
          <button key={t.id} className="s-row" onClick={() => go(`/local/team/${t.id}`)}>
            <Pic kind="team" id={t.id} name={t.name} size={32} />
            <span className="s-txt"><b>{t.name}</b>{t.place && <small className="muted">{t.place}</small>}</span>
          </button>
        ))}</div>
      </>}
      {res.players.length > 0 && <>
        <div className="lg-h">{L("ক্রিকেট খেলোয়াড়", "Cricket players")}</div>
        <div className="card">{res.players.map((p) => (
          <button key={p.id} className="s-row" onClick={() => go(`/local/p/${p.id}`)}>
            <Pic kind="player" id={p.id} name={p.name} size={36} />
            <span className="s-txt"><b>{p.name}</b>{p.teams.length > 0 && <small className="muted">{p.teams.join(", ")}</small>}</span>
          </button>
        ))}</div>
      </>}
    </>
  );
}
