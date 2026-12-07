// ═══════════════════════════════════════════════════════════════
//  তুলনা: খেলোয়াড় বনাম খেলোয়াড় (২–৩ জন), দল বনাম দল, আর টুর্নামেন্টের মৌসুম বনাম মৌসুম
//  ঠিকানা: /local/compare?p=ID,ID[,ID]  ·  /local/compare?t=ID,ID
// ═══════════════════════════════════════════════════════════════
import { Fragment, useEffect, useMemo, useState } from "react";
import { sb, Loading } from "./App.jsx";
import { compute, playerStats, keepersOf, isKeeperCatch, statInns } from "./cricket.js";
import { lc, okr, M_SEL, Pic, useL, useImgs, lgo, Back, srchData, fmtOf, FmtChips, tourShort, nameMap, MatchCard, sn, FINAL_RE, lcScore, lcNames } from "./Local.jsx";
import { makeCompareCard, shareImage } from "./localCard.js";

const COL = ["#10b981", "#f5b733", "#6366f1"];
// জেতা/হারা অংশের সারির নামের শেষে " W"/" L" (আলাদা চেনার জন্য); দেখানোর সময় বাদ
const bare = (l) => l.replace(/ [WL]$/, "");
const COL2 = ["#34d399", "#fcd34d", "#a5b4fc"];

// ── URL থেকে আর URL-এ ──
const readQ = () => { const q = new URLSearchParams(location.search); return { p: (q.get("p") || "").split(",").filter(Boolean).slice(0, 3), t: (q.get("t") || "").split(",").filter(Boolean).slice(0, 2), mode: q.get("t") ? "t" : "p" }; };
const writeQ = (mode, ids) => { const u = `/local/compare${ids.length ? `?${mode}=${ids.join(",")}` : mode === "t" ? "?t=" : ""}`; history.replaceState(history.state, "", u); };

// ── একজন খেলোয়াড়ের সব ম্যাচ আর বল ──
const PCACHE = new Map();
function loadPlayer(id) {
  if (!PCACHE.has(id)) PCACHE.set(id, (async () => {
    const [p] = await lc.players([id]);
    const r = await lc.rpc("lc_player_matches", { p_player: id });
    const ids = (r || []).map((m) => m.id);
    const full = ids.length ? okr(await sb.from("lc_matches").select(M_SEL).in("id", ids)) : [];
    const balls = await lc.ballsOf(full);
    const items = full.filter((m) => m.status !== "scheduled").map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) }));
    return { p, items };
  })().catch((e) => { PCACHE.delete(id); throw e; }));
  return PCACHE.get(id);
}

// ── একজনের হিসাব (ছাঁকা ম্যাচ থেকে) ──
function metrics(id, items) {
  const s = playerStats(id, items);
  const sideOf = (m) => ((m.xi?.a || []).includes(id) ? "a" : "b");
  let w = 0, l = 0, potm = 0, cap = 0, inns20 = 0, kd = 0;
  const win = { m: 0, r: 0, tr: 0, wk: 0, tw: 0, bm: 0, outs: 0, b: 0 }, loss = { r: 0, outs: 0, b: 0, tr: 0, wk: 0, tw: 0 };   // জেতা ম্যাচে: নিজের রান আর দলের রান, নিজের উইকেট আর দলের উইকেট
  const years = {};
  for (const { m, st } of items) {
    const sd = sideOf(m), r = m.summary?.res || st.result;
    const won = m.status !== "abandoned" && r?.winner === sd;
    if (m.status !== "abandoned" && r?.winner) { if (r.winner === sd) w++; else l++; }
    if (won) win.m++;
    const lost = m.status !== "abandoned" && r?.winner && r.winner !== sd;
    if (m.potm === id) potm++;
    if (m.settings?.roles?.[sd]?.c === id) cap++;
    const yr = m.scheduled_at ? new Date(m.scheduled_at).getFullYear() : null;
    const Y = yr && (years[yr] ||= { r: 0, w: 0, m: 0 });
    if (Y) Y.m++;
    const K = { a: keepersOf(m, st, "a"), b: keepersOf(m, st, "b") };
    for (const inn of statInns(st)) {
      const b = inn.batters.find((x) => x.id === id);
      if (b && (b.b > 0 || b.r > 0 || b.out)) { if (b.r >= 20) inns20++; if (Y) Y.r += b.r; }
      if (lost && inn.bat === sd) { loss.tr += inn.runs; if (b) { loss.r += b.r; loss.b += b.b; if (b.out) loss.outs++; } }
      if (lost && inn.bat !== sd) { loss.tw += inn.wkts; for (const x of inn.batters) if (x.out?.bowl === id && x.out.k !== "runout") loss.wk++; }
      if (won) {
        if (inn.bat === sd) { win.tr += inn.runs; if (b) { win.r += b.r; win.b += b.b; if (b.out) win.outs++; if (b.b > 0 || b.r > 0 || b.out) win.bm++; } }
        else { win.tw += inn.wkts; for (const x of inn.batters) if (x.out?.bowl === id && x.out.k !== "runout") win.wk++; }
      }
      for (const x of inn.batters) {
        if (x.out?.bowl === id && x.out.k !== "runout" && Y) Y.w++;
        if (x.out?.f === id && (x.out.k === "stumped" || isKeeperCatch(x.out, K[inn.bat === "a" ? "b" : "a"]))) kd++;
      }
    }
  }
  const M = s.matches || 0;
  // জেতা আর হারা ম্যাচ আলাদা করে পুরো হিসাব
  const resOf = ({ m, st }) => { const r = m.summary?.res || st.result; return m.status === "abandoned" || !r?.winner ? null : r.winner === sideOf(m) ? "w" : "l"; };
  const sW = playerStats(id, items.filter((x) => resOf(x) === "w")), sL = playerStats(id, items.filter((x) => resOf(x) === "l"));
  return { s, M, w, l, potm, cap, kd, winPct: w + l ? (w * 100) / (w + l) : null, cons: s.bat.inns ? (inns20 * 100) / s.bat.inns : null,
    rpm: M ? s.bat.r / M : null, wpm: M ? s.bowl.w / M : null, fpm: M ? (s.field.ct + s.field.st + s.field.ro) / M : null, years,
    sW, sL, lossM: l, winM: win.m, winShare: win.tr ? (win.r * 100) / win.tr : null, winRuns: win.bm ? win.r / win.bm : null, winAvg: win.outs ? win.r / win.outs : null, winSR: win.b ? (win.r * 100) / win.b : null, lossAvg: loss.outs ? loss.r / loss.outs : null, lossShare: loss.tr ? (loss.r * 100) / loss.tr : null, lossWkShare: loss.tw ? (loss.wk * 100) / loss.tw : null, winWkShare: win.tw ? (win.wk * 100) / win.tw : null, winWk: win.m ? win.wk / win.m : null };
}

// তুলনার সারিগুলো: [লেবেল, মান, দেখানো, কম ভালো?]
function rowsFor(L, N) {
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null ? "–" : N(v.toFixed(2))), n = (v) => N(v ?? 0);
  const ov = (l) => N(`${Math.floor(l / 6)}${l % 6 ? "." + (l % 6) : ""}`);
  return [
    [L("সামগ্রিক", "Overall"), [
      [L("ম্যাচ", "Matches"), (x) => x.M, n],
      [L("জয়", "Wins"), (x) => x.w, n],
      [L("জয়ের হার", "Win %"), (x) => x.winPct, (v) => (v == null ? "–" : N(Math.round(v)) + "%")],
      [L("ম্যাচসেরা", "Player of the match"), (x) => x.potm, n],
      [L("অধিনায়ক হিসেবে ম্যাচ", "Matches as captain"), (x) => x.cap, n],
    ]],
    ...[["W", L("জেতা ম্যাচে", "In matches won"), "sW", "winM", "winShare", "winWkShare"], ["L", L("হারা ম্যাচে", "In defeats"), "sL", "lossM", "lossShare", "lossWkShare"]].map(([k, title, sk, mk, rs, ws]) => [title, [
      [L("ম্যাচ", "Matches") + " " + k, (x) => x[mk], n, false, "n"],
      [L("ব্যাটিং ইনিংস", "Innings") + " " + k, (x) => x[sk].bat.inns, n, false, "n"],
      [L("রান", "Runs") + " " + k, (x) => x[sk].bat.r, n],
      [L("অপরাজিত", "Not outs") + " " + k, (x) => x[sk].bat.no, n],
      [L("ব্যাটিং গড়", "Batting average") + " " + k, (x) => x[sk].bat.avg, f1],
      [L("স্ট্রাইক রেট", "Strike rate") + " " + k, (x) => x[sk].bat.sr, f1],
      [L("প্রতি ইনিংসে রান", "Runs per innings") + " " + k, (x) => (x[sk].bat.inns ? x[sk].bat.r / x[sk].bat.inns : null), f1],
      [L("সর্বোচ্চ", "Highest") + " " + k, (x) => x[sk].bat.hs, (v, x) => `${N(v)}${x[sk].bat.hsNo ? "*" : ""}`],
      [L("৫০+ ইনিংস", "50+ scores") + " " + k, (x) => x[sk].bat.f50 + x[sk].bat.f100, n],
      [L("চার / ছক্কা", "Fours / sixes") + " " + k, (x) => x[sk].bat.f4 + x[sk].bat.f6, (v, x) => `${N(x[sk].bat.f4)} / ${N(x[sk].bat.f6)}`],
      [L("দলের রানের ভাগ", "Share of team runs") + " " + k, (x) => x[rs], (v) => (v == null ? "–" : N(v.toFixed(1)) + "%")],
      [L("বোলিং ইনিংস", "Bowling innings") + " " + k, (x) => x[sk].bowl.inns, n, false, "n"],
      [L("উইকেট", "Wickets") + " " + k, (x) => x[sk].bowl.w, n],
      [L("বোলিং গড়", "Bowling average") + " " + k, (x) => x[sk].bowl.avg, f1, true],
      [L("ইকোনমি", "Economy") + " " + k, (x) => x[sk].bowl.econ, f2, true],
      [L("সেরা বোলিং", "Best bowling") + " " + k, (x) => (x[sk].bowl.best ? x[sk].bowl.best.w * 1000 - x[sk].bowl.best.r : null), (v, x) => (x[sk].bowl.best ? `${N(x[sk].bowl.best.w)}/${N(x[sk].bowl.best.r)}` : "–")],
      [L("দলের উইকেটের ভাগ", "Share of team wickets") + " " + k, (x) => x[ws], (v) => (v == null ? "–" : N(v.toFixed(1)) + "%")],
      [L("ক্যাচ", "Catches") + " " + k, (x) => x[sk].field.ct, n],
    ]]),
    [L("ব্যাটিং", "Batting"), [
      [L("রান", "Runs"), (x) => x.s.bat.r, n],
      [L("ব্যাটিং গড়", "Average"), (x) => x.s.bat.avg, f1],
      [L("স্ট্রাইক রেট", "Strike rate"), (x) => x.s.bat.sr, f1],
      [L("প্রতি ম্যাচে রান", "Runs per match"), (x) => x.rpm, f1],
      [L("সর্বোচ্চ", "Highest"), (x) => x.s.bat.hs, (v, x) => `${N(v)}${x.s.bat.hsNo ? "*" : ""}`],
      [L("৫০+ ইনিংস", "50+ scores"), (x) => x.s.bat.f50 + x.s.bat.f100, n],
      [L("৩০+ ইনিংস", "30+ scores"), (x) => x.s.bat.f30 + x.s.bat.f50 + x.s.bat.f100, n],
      [L("২০+ রানের ইনিংস", "Innings of 20+"), (x) => x.cons, (v) => (v == null ? "–" : N(Math.round(v)) + "%")],
      [L("চার", "Fours"), (x) => x.s.bat.f4, n],
      [L("ছক্কা", "Sixes"), (x) => x.s.bat.f6, n],
      [L("শূন্য", "Ducks"), (x) => x.s.bat.ducks, n, true],
    ]],
    [L("বোলিং", "Bowling"), [
      [L("উইকেট", "Wickets"), (x) => x.s.bowl.w, n],
      [L("ওভার", "Overs"), (x) => x.s.bowl.legal, ov],
      [L("বোলিং গড়", "Average"), (x) => x.s.bowl.avg, f1, true],
      [L("ইকোনমি", "Economy"), (x) => x.s.bowl.econ, f2, true],
      [L("স্ট্রাইক রেট", "Strike rate"), (x) => x.s.bowl.sr, f1, true],
      [L("প্রতি ম্যাচে উইকেট", "Wickets per match"), (x) => x.wpm, f2],
      [L("সেরা বোলিং", "Best bowling"), (x) => (x.s.bowl.best ? x.s.bowl.best.w * 1000 - x.s.bowl.best.r : null), (v, x) => (x.s.bowl.best ? `${N(x.s.bowl.best.w)}/${N(x.s.bowl.best.r)}` : "–")],
      [L("৩+ উইকেট", "3+ wicket hauls"), (x) => x.s.bowl.w3 + x.s.bowl.w5, n],
    ]],
    [L("ফিল্ডিং", "Fielding"), [
      [L("ক্যাচ (ফিল্ডার)", "Catches (fielder)"), (x) => x.s.field.ct - x.s.field.ctwk, n],
      [L("রান আউট", "Run outs"), (x) => x.s.field.ro, n],
      [L("কিপার হিসেবে আউট", "Keeping dismissals"), (x) => x.kd, n],
    ]],
  ];
}

// ══════════════ পাতা ══════════════
export default function ComparePage({ toast }) {
  const { L } = useL();
  const [q, setQ] = useState(readQ);
  const setMode = (mode) => { const ids = mode === "t" ? q.t : q.p; writeQ(mode, ids); setQ({ ...q, mode }); };
  return (
    <>
      <div className="lc-topbar"><Back /><span className="lc-topbar-t">{L("তুলনা", "Compare")}</span></div>
      <div className="sec">
        <div className="cmp-hero">
          <h1>{L("মুখোমুখি", "Head to head")}</h1>
          <p>{L("খেলোয়াড় বা দল পাশাপাশি রেখে দেখুন কে কোথায় এগিয়ে", "Put players or teams side by side and see who leads where")}</p>
          <div className="seg cmp-seg"><button className={q.mode === "p" ? "on" : ""} onClick={() => setMode("p")}>{L("খেলোয়াড়", "Players")}</button><button className={q.mode === "t" ? "on" : ""} onClick={() => setMode("t")}>{L("দল", "Teams")}</button></div>
        </div>
      </div>
      {q.mode === "p" ? <ComparePlayers ids={q.p} setIds={(ids) => { writeQ("p", ids); setQ({ ...q, p: ids }); }} toast={toast} />
        : <CompareTeams ids={q.t} setIds={(ids) => { writeQ("t", ids); setQ({ ...q, t: ids }); }} />}
    </>
  );
}

// ── খোঁজ করে বাছা (খেলোয়াড় বা দল) ──
function Picker({ kind, exclude, onPick, onClose }) {
  const { L } = useL();
  const [d, setD] = useState(null);
  const [v, setV] = useState("");
  useEffect(() => { srchData().then(setD).catch(() => setD(false)); }, []);
  const list = useMemo(() => {
    if (!d) return [];
    const s = v.trim();
    if (!s) return [];
    const src = kind === "t" ? d.teams : d.players;
    // বাংলা বা ইংরেজি যে নামেই লেখা: আগে হুবহু মিল, পরে উচ্চারণে কাছাকাছি
    return src.filter((x) => !exclude.includes(x.id)).map((x) => [x, (x.name || "").toLowerCase().includes(s.toLowerCase()) || (x.name_en || "").toLowerCase().includes(s.toLowerCase()) || (x.name_bn || "").includes(s) ? 0.5 : lcScore(s, kind === "t" ? [...lcNames(x), x.short] : lcNames(x))])
      .filter(([, sc]) => sc != null).sort((a, b) => a[1] - b[1]).slice(0, 30).map(([x]) => x);
  }, [d, v, kind, exclude.join()]);
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet cmp-pick" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3 className="lc-claim-h">{kind === "t" ? L("দল বাছুন", "Pick a team") : L("খেলোয়াড় বাছুন", "Pick a player")}</h3>
        <label className="field"><input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={kind === "t" ? L("দলের নাম লিখুন", "Type a team name") : L("খেলোয়াড়ের নাম লিখুন", "Type a player's name")} /></label>
        {d === null ? <Loading /> : (
          <div className="cmp-pick-l">
            {list.map((x) => (
              <button key={x.id} className="s-row" onClick={() => onPick(x.id)}>
                <Pic kind={kind === "t" ? "team" : "player"} id={x.id} name={x.name} size={34} />
                <span className="s-txt"><b>{x.name}</b>{kind === "p" && x.teams?.length > 0 && <small className="muted">{x.teams.slice(0, 3).join(", ")}</small>}{kind === "t" && x.place && <small className="muted">{x.place}</small>}</span>
              </button>
            ))}
            {!v.trim() && <p className="muted lc-note">{L("নামের কয়েকটা অক্ষর লিখলেই তালিকা আসবে", "Start typing a name")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

// ══════════════ খেলোয়াড় বনাম খেলোয়াড় ══════════════
function ComparePlayers({ ids, setIds, toast }) {
  const { L, N } = useL();
  const [data, setData] = useState({});
  const [pick, setPick] = useState(false);
  const [tourF, setTourF] = useState("all");
  const [teamF, setTeamF] = useState("all");   // কোন দলের হয়ে (যেমন ক্রিকেট সিন্ডিকেট): সবাই যে দলে খেলেছেন
  const [fm, setFm] = useState("all");
  const photo = useImgs("player", ids);
  useEffect(() => {
    for (const id of ids) if (!data[id]) loadPlayer(id).then((x) => setData((d) => ({ ...d, [id]: x }))).catch(() => setData((d) => ({ ...d, [id]: false })));
  }, [ids.join()]);
  const ready = ids.length >= 1 && ids.every((id) => data[id]);
  // সবার খেলা টুর্নামেন্ট (সব মৌসুম মিলিয়ে)
  const ser = (m) => m.tour && (m.tour.series || m.tour.id);
  const tours = useMemo(() => {
    if (!ready || ids.length < 2) return [];
    const sets = ids.map((id) => new Map(data[id].items.filter(({ m }) => m.tour).map(({ m }) => [ser(m), m.tour])));
    return [...sets[0]].filter(([k]) => sets.every((S) => S.has(k)));
  }, [ready, ids.join(), data]);
  const sideTeam = (m, id) => ((m.xi?.a || []).includes(id) ? m.a : (m.xi?.b || []).includes(id) ? m.b : null);
  // সবাই যে যে দলের হয়ে খেলেছেন (ম্যাচ বেশি যে দলে, সেটা আগে)
  const teams = useMemo(() => {
    if (!ready || ids.length < 2) return [];
    const maps = ids.map((id) => { const M = new Map(); for (const { m } of data[id].items) { const t = sideTeam(m, id); if (t?.id) { const e = M.get(t.id) || M.set(t.id, { t, n: 0 }).get(t.id); e.n++; } } return M; });
    // যেকোনো একজন যে দলে খেলেছেন, সবই (একজন না খেললে তাঁর দিকে শূন্য); সবাই খেলেছেন এমন দল আগে, তারপর বেশি ম্যাচ
    const all = new Map();
    for (const M of maps) for (const e of M.values()) { const a = all.get(e.t.id) || all.set(e.t.id, { t: e.t, n: 0, k: 0 }).get(e.t.id); a.n += e.n; a.k++; }
    return [...all.values()].sort((a, b) => b.k - a.k || b.n - a.n);
  }, [ready, ids.join(), data]);
  const inT = (m, id) => (tourF === "all" || (tourF === "fr" ? !m.tour : ser(m) === tourF)) && (teamF === "all" || sideTeam(m, id)?.id === teamF);
  const allMs = ready ? ids.flatMap((id) => data[id].items.filter(({ m }) => inT(m, id)).map(({ m }) => m)) : [];
  const fmOn = fm !== "all" && allMs.some((m) => fmtOf(m) === fm) ? fm : "all";
  const itemsOf = (id) => data[id].items.filter(({ m }) => inT(m, id) && (fmOn === "all" || fmtOf(m) === fmOn));
  const X = useMemo(() => (ready ? ids.map((id) => ({ id, p: data[id].p, ...metrics(id, itemsOf(id)) })) : []), [ready, ids.join(), data, tourF, teamF, fmOn]);
  const scope = [teamF !== "all" ? (teams.find((e) => e.t.id === teamF)?.t.name || "") : null, tourF === "all" ? (teamF !== "all" ? null : L("সব ম্যাচ", "All matches")) : tourF === "fr" ? L("ফ্রেন্ডলি", "Friendlies") : tourShort(tours.find(([k]) => k === tourF)?.[1], L("bn", "en")), fmOn !== "all" ? ({ 10: L("১০ ওভার পর্যন্ত", "Up to 10 ov"), 15: L("১১–১৫ ওভার", "11–15 ov"), 20: L("১৬–২০ ওভার", "16–20 ov"), long: L("২০+ ওভার", "20+ ov"), test: L("টেস্ট", "Test") })[fmOn] : null].filter(Boolean).join(" · ");
  const R = rowsFor(L, N);
  const nm = (x) => x.p?.name || "…";

  async function share() {
    try {
      const flat = R.flatMap(([, rows]) => rows);
      const keys = [L("ম্যাচ", "Matches"), L("রান", "Runs"), L("ব্যাটিং গড়", "Average"), L("স্ট্রাইক রেট", "Strike rate"), L("উইকেট", "Wickets"), L("ইকোনমি", "Economy"), L("জয়ের হার", "Win %"), L("ম্যাচসেরা", "Player of the match")];
      const rows = keys.map((k) => flat.find((r) => r[0] === k)).filter(Boolean).map(([l, get, fmt, low]) => { const vs = X.slice(0, 2).map((x) => get(x)); return { l, a: fmt(vs[0], X[0]), b: fmt(vs[1], X[1]), va: vs[0], vb: vs[1], low }; });
      const blob = await makeCompareCard({ bn: L(true, false), a: { name: nm(X[0]), photo: photo(X[0].id) }, b: { name: nm(X[1]), photo: photo(X[1].id) }, scope, rows });
      await shareImage(blob, "khelakokhon-compare.png", "khelakokhon.com", toast, L(true, false));
    } catch { toast?.(L("ছবি বানানো গেল না", "Couldn't make the image")); }
  }

  return (
    <>
      {/* মুখোমুখি মাথা */}
      <div className="sec">
        <div className={"cmp-vs n" + Math.max(2, ids.length)}>
          {ids.map((id, k) => {
            const x = data[id];
            return (
              <Fragment key={id}>
                {k > 0 && <span className="cmp-vs-x">{L("বনাম", "vs")}</span>}
                <div className="cmp-who" style={{ "--c": COL[k] }}>
                  <button className="cmp-x" aria-label="remove" onClick={() => setIds(ids.filter((y) => y !== id))}>×</button>
                  <button className="cmp-who-b" onClick={() => lgo(`/local/p/${id}`)}>
                    <span className="cmp-ring"><Pic kind="player" id={id} name={x?.p?.name} size={ids.length > 2 ? 62 : 78} /></span>
                    <b>{x?.p?.name || "…"}</b>
                    <small className="muted">{x === false ? L("লোড হয়নি", "Failed") : x ? L(`${N(metrics(id, x.items).M)} ম্যাচ`, `${metrics(id, x.items).M} matches`) : ""}</small>
                  </button>
                </div>
              </Fragment>
            );
          })}
          {ids.length < 3 && (
            <>
              {ids.length > 0 && <span className="cmp-vs-x">{L("বনাম", "vs")}</span>}
              <button className="cmp-add" onClick={() => setPick(true)}><span>+</span><small>{ids.length ? L("আরেকজন যোগ করুন", "Add another") : L("খেলোয়াড় বাছুন", "Pick a player")}</small></button>
            </>
          )}
        </div>
      </div>
      {pick && <Picker kind="p" exclude={ids} onClose={() => setPick(false)} onPick={(id) => { setPick(false); setIds([...ids, id]); }} />}
      {ids.length >= 2 && !ready && <div className="sec"><Loading /></div>}
      {ids.length >= 2 && ready && (
        <>
          <div className="sec cmp-filters">
            {teams.length > 0 && (
              <div className="lc-chips cmp-teamf">
                <button className={"chip" + (teamF === "all" ? " on" : "")} onClick={() => setTeamF("all")}>{L("সব দল", "All teams")}</button>
                {teams.map((e) => <button key={e.t.id} className={"chip" + (teamF === e.t.id ? " on" : "")} onClick={() => setTeamF(e.t.id)}><Pic kind="team" id={e.t.id} name={e.t.name} size={18} />{e.t.name}</button>)}
              </div>
            )}
            {tours.length > 0 && (
              <div className="lc-chips">
                <button className={"chip" + (tourF === "all" ? " on" : "")} onClick={() => setTourF("all")}>{L("সব ম্যাচ", "All matches")}</button>
                {tours.map(([k, t]) => <button key={k} className={"chip" + (tourF === k ? " on" : "")} onClick={() => setTourF(k)}>{tourShort(t, L("bn", "en"))}</button>)}
                <button className={"chip" + (tourF === "fr" ? " on" : "")} onClick={() => setTourF("fr")}>{L("ফ্রেন্ডলি", "Friendlies")}</button>
              </div>
            )}
            <FmtChips ms={allMs} v={fmOn} set={setFm} />
          </div>
          <Verdict X={X} R={R} />
          {X.length === 2 && <div className="sec"><button className="btn block cmp-share" onClick={share}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>{L("তুলনার ছবি শেয়ার করুন", "Share this comparison")}</button></div>}
          <Radar X={X} />
          {R.map(([title, rows]) => <MetricCard key={title} title={title} rows={rows} X={X} />)}
          <YearLines X={X} />
          <Pairs X={X} ids={ids} data={data} inF={(m, id) => inT(m, id) && (fmOn === "all" || fmtOf(m) === fmOn)} />
          <p className="sec muted lc-note">{L(`হিসাব: ${scope}। বিভিন্ন জনের ম্যাচ সংখ্যা আলাদা হলে মোটের চেয়ে গড়, স্ট্রাইক রেট আর প্রতি ম্যাচের হিসাব বেশি ন্যায্য।`, `Scope: ${scope}. When match counts differ, averages and per-match numbers are fairer than totals.`)}</p>
        </>
      )}
      {ids.length < 2 && (
        <div className="sec"><div className="card cmp-empty">
          <div className="cmp-empty-ic">⚔</div>
          <b>{L("দুজন বা তিনজন খেলোয়াড় বাছুন", "Pick two or three players")}</b>
          <p className="muted">{L("রান, গড়, স্ট্রাইক রেট, উইকেট, ইকোনমি, ফিল্ডিং, জয়ের হার, বছর ধরে ধারা, আর একে অপরের বিপক্ষে কে কাকে আউট করেছেন, সব পাশাপাশি।", "Runs, averages, strike rates, wickets, economy, fielding, win rate, year by year, and who dismissed whom, side by side.")}</p>
        </div></div>
      )}
    </>
  );
}

// ── এক নজরে রায়: কে কোথায় এগিয়ে ──
function Verdict({ X, R }) {
  const { L, N } = useL();
  if (X.length < 2) return null;
  const keys = [[L("ব্যাটিং গড়", "Average"), 1], [L("স্ট্রাইক রেট", "Strike rate"), 1], [L("প্রতি ম্যাচে উইকেট", "Wickets per match"), 2], [L("ইকোনমি", "Economy"), 2], [L("২০+ রানের ইনিংস", "Innings of 20+"), 1], [L("ব্যাটিং গড়", "Batting average") + " W", 1], [L("দলের রানের ভাগ", "Share of team runs") + " W", 1], [L("জয়ের হার", "Win %"), 0]];
  const all = R.flatMap(([, rows]) => rows);
  const lines = [];
  const score = X.map(() => 0);
  for (const [k] of keys) {
    const r = all.find((x) => x[0] === k); if (!r) continue;
    const [label, get, fmt, low] = r;
    const vs = X.map((x) => get(x));
    if (vs.some((v) => v == null)) continue;
    const best = low ? Math.min(...vs) : Math.max(...vs);
    const i = vs.indexOf(best);
    if (vs.filter((v) => v === best).length > 1) continue;
    score[i]++;
    lines.push({ i, label: / W$/.test(label) ? (L("জয়ে ", "In wins: ") + bare(label)) : label, txt: vs.map((v, j) => fmt(v, X[j])).join(L(" বনাম ", " vs ")) });
  }
  const top = Math.max(...score), lead = score.filter((v) => v === top).length === 1 ? score.indexOf(top) : -1;
  return (
    <div className="sec">
      <div className="card cmp-verdict">
        <div className="cmp-verdict-h">
          {lead >= 0 ? <><span className="cmp-dot" style={{ background: COL[lead] }} /><b>{L(`মূল ${N(lines.length)}টা মাপকাঠির ${N(top)}টায় এগিয়ে ${X[lead].p?.name}`, `${X[lead].p?.name} leads ${top} of ${lines.length} key measures`)}</b></> : <b>{L("সমানে সমান লড়াই", "Too close to call")}</b>}
        </div>
        <div className="cmp-verdict-l">
          {lines.map((x) => (
            <div key={x.label}><span className="cmp-dot" style={{ background: COL[x.i] }} /><span>{x.label}</span><b>{X[x.i].p?.name}</b><small className="muted">{x.txt}</small></div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── সারি ধরে মুখোমুখি বার ──
function MetricCard({ title, rows, X }) {
  const vis = rows.filter(([, get]) => X.some((x) => { const v = get(x); return v != null && v !== 0; }));
  if (!vis.length) return null;
  return (
    <div className="sec">
      <div className="card cmp-card">
        <div className="cmp-card-h">{title}</div>
        {vis.map(([label, get, fmt, low, neutral]) => {
          const vs = X.map((x) => get(x));
          const ok = vs.filter((v) => v != null);
          const best = ok.length ? (low ? Math.min(...ok) : Math.max(...ok)) : null;
          const tie = neutral === "n" || ok.filter((v) => v === best).length > 1;
          const w = (v) => (v == null || best == null ? 0 : low ? (v === 0 ? 100 : Math.max(6, (best / v) * 100)) : best <= 0 ? 0 : Math.max(4, (v / best) * 100));
          return (
            <div key={label} className={"cmp-row n" + X.length}>
              <div className="cmp-row-l">{bare(label)}</div>
              {X.map((x, i) => (
                <div key={x.id} className={"cmp-cell" + (!tie && vs[i] === best ? " lead" : "")} style={{ "--c": COL[i] }}>
                  <b>{fmt(vs[i], x)}</b>
                  <div className="cmp-bar"><i style={{ width: `${w(vs[i])}%` }} /></div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── রেডার: সাতটা দিকে কে কতটা ──
function Radar({ X }) {
  const { L } = useL();
  const axes = [[L("ব্যাটিং গড়", "Bat avg"), (x) => x.s.bat.avg], [L("স্ট্রাইক রেট", "Strike rate"), (x) => x.s.bat.sr], [L("ধারাবাহিকতা", "Consistency"), (x) => x.cons],
    [L("উইকেট/ম্যাচ", "Wkts/match"), (x) => x.wpm], [L("ইকোনমি", "Economy"), (x) => x.s.bowl.econ, true], [L("ফিল্ডিং", "Fielding"), (x) => x.fpm], [L("জয়ের হার", "Win %"), (x) => x.winPct]];
  const S = 300, C = S / 2, Rr = 104;
  const pt = (i, f) => { const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2; return [C + Math.cos(a) * Rr * f, C + Math.sin(a) * Rr * f]; };
  const norm = axes.map(([, get, low]) => { const vs = X.map((x) => get(x)); const ok = vs.filter((v) => v != null && v > 0); const best = ok.length ? (low ? Math.min(...ok) : Math.max(...ok)) : null; return vs.map((v) => (v == null || !best || v <= 0 ? 0.04 : low ? Math.max(0.08, best / v) : Math.max(0.04, v / best))); });
  return (
    <div className="sec">
      <div className="card cmp-card">
        <div className="cmp-card-h">{L("কে কোন দিকে শক্ত", "Strengths at a glance")}</div>
        <svg className="cmp-radar" viewBox={`-46 -14 ${S + 92} ${S + 28}`}>
          {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={axes.map((_, i) => pt(i, f).join(",")).join(" ")} className="cmp-grid" />)}
          {axes.map((_, i) => <line key={i} x1={C} y1={C} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} className="cmp-grid" />)}
          {X.map((x, j) => <polygon key={x.id} points={axes.map((_, i) => pt(i, norm[i][j]).join(",")).join(" ")} style={{ fill: COL[j], stroke: COL[j], "--d": `${j * 0.15}s` }} className="cmp-poly" />)}
          {X.map((x, j) => axes.map((_, i) => { const [px, py] = pt(i, norm[i][j]); return <circle key={x.id + i} cx={px} cy={py} r="3.2" fill={COL[j]} />; }))}
          {axes.map(([l], i) => { const [px, py] = pt(i, 1.2); return <text key={l} x={px} y={py} className="cmp-ax" textAnchor={Math.abs(px - C) < 8 ? "middle" : px > C ? "start" : "end"} dominantBaseline="middle">{l}</text>; })}
        </svg>
        <div className="cmp-legend">{X.map((x, j) => <span key={x.id}><i style={{ background: COL[j] }} />{x.p?.name}</span>)}</div>
        <p className="muted lc-note">{L("প্রতিটা দিকে যিনি সবচেয়ে ভালো তিনি পুরো বাইরে; অন্যরা তাঁর তুলনায়। ইকোনমিতে কম মানেই ভালো।", "On each axis the best is at the edge; others relative to them. Lower economy is better.")}</p>
      </div>
    </div>
  );
}

// ── বছর ধরে রানের রেখা ──
function YearLines({ X }) {
  const { L, N } = useL();
  const [what, setWhat] = useState("r");
  const years = [...new Set(X.flatMap((x) => Object.keys(x.years)))].map(Number).sort();
  if (years.length < 2) return null;
  const W = 330, H = 190, P = { l: 30, r: 14, t: 16, b: 28 };
  const max = Math.max(1, ...X.flatMap((x) => years.map((y) => x.years[y]?.[what] || 0)));
  const xp = (i) => P.l + (i * (W - P.l - P.r)) / (years.length - 1), yp = (v) => H - P.b - (v / max) * (H - P.t - P.b);
  return (
    <div className="sec">
      <div className="card cmp-card">
        <div className="cmp-card-h">{L("বছর ধরে", "Year by year")}
          <span className="seg cmp-mini"><button className={what === "r" ? "on" : ""} onClick={() => setWhat("r")}>{L("রান", "Runs")}</button><button className={what === "w" ? "on" : ""} onClick={() => setWhat("w")}>{L("উইকেট", "Wickets")}</button></span>
        </div>
        <svg className="cmp-lines" viewBox={`0 0 ${W} ${H}`} key={what}>
          {[0, 0.5, 1].map((f) => <g key={f}><line x1={P.l} x2={W - P.r} y1={yp(max * f)} y2={yp(max * f)} className="cmp-grid" /><text x={P.l - 6} y={yp(max * f)} className="cmp-ax sm" textAnchor="end" dominantBaseline="middle">{N(Math.round(max * f))}</text></g>)}
          {years.map((y, i) => <text key={y} x={xp(i)} y={H - 8} className="cmp-ax sm" textAnchor="middle">{N(y)}</text>)}
          {X.map((x, j) => {
            const pts = years.map((y, i) => [xp(i), yp(x.years[y]?.[what] || 0)]);
            return (
              <g key={x.id}>
                <polyline points={pts.map((p) => p.join(",")).join(" ")} className="cmp-line" style={{ stroke: COL[j], "--d": `${j * 0.2}s` }} />
                {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r="4" fill="var(--card)" stroke={COL[j]} strokeWidth="2.5" />)}
              </g>
            );
          })}
        </svg>
        <div className="cmp-legend">{X.map((x, j) => <span key={x.id}><i style={{ background: COL[j] }} />{x.p?.name}</span>)}</div>
      </div>
    </div>
  );
}

// ── একসাথে আর বিপক্ষে: একই দলে কেমন, মুখোমুখি হলে কে কাকে আউট করেছেন ──
function Pairs({ X, ids, data, inF }) {
  const { L, N } = useL();
  const pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([i, j]);
  const P = pairs.map(([i, j]) => {
    const A = ids[i], B = ids[j];
    const mine = new Map(data[A].items.filter(({ m }) => inF(m, A)).map((x) => [x.m.id, x]));
    const both = data[B].items.filter(({ m }) => inF(m, B) && mine.has(m.id));
    const o = { i, j, same: 0, sw: 0, sl: 0, opp: 0, aw: 0, bw: 0, aOutB: 0, bOutA: 0, aRuns: 0, bRuns: 0, aWk: 0, bWk: 0 };
    for (const { m, st } of both) {
      const sa = (m.xi?.a || []).includes(A) ? "a" : "b", sb2 = (m.xi?.a || []).includes(B) ? "a" : "b";
      const r = m.summary?.res || st.result, win = m.status !== "abandoned" ? r?.winner : null;
      if (sa === sb2) { o.same++; if (win === sa) o.sw++; else if (win) o.sl++; continue; }
      o.opp++; if (win === sa) o.aw++; else if (win === sb2) o.bw++;
      for (const inn of statInns(st)) for (const b of inn.batters) {
        if (b.id === A) o.aRuns += b.r; if (b.id === B) o.bRuns += b.r;
        if (b.out?.bowl === A && b.out.k !== "runout") o.aWk++; if (b.out?.bowl === B && b.out.k !== "runout") o.bWk++;
        if (b.id === B && b.out?.bowl === A) o.aOutB++; if (b.id === A && b.out?.bowl === B) o.bOutA++;
      }
    }
    return o;
  }).filter((o) => o.same || o.opp);
  if (!P.length) return null;
  return (
    <div className="sec">
      <div className="card cmp-card">
        <div className="cmp-card-h">{L("একসাথে আর মুখোমুখি", "Together and against")}</div>
        {P.map((o) => {
          const a = X[o.i], b = X[o.j];
          return (
            <div key={o.i + "-" + o.j} className="cmp-pair">
              <div className="cmp-pair-h"><span style={{ color: COL[o.i] }}>{a.p?.name}</span><small className="muted">{L("ও", "&")}</small><span style={{ color: COL[o.j] }}>{b.p?.name}</span></div>
              {o.same > 0 && (
                <div className="cmp-pair-b">
                  <div className="cmp-pair-ic">🤝</div>
                  <div><b>{L(`একই দলে ${N(o.same)} ম্যাচ`, `${o.same} matches on the same side`)}</b><small className="muted">{L(`জয় ${N(o.sw)} · হার ${N(o.sl)}${o.sw + o.sl ? ` · জয়ের হার ${N(Math.round((o.sw * 100) / (o.sw + o.sl)))}%` : ""}`, `won ${o.sw} · lost ${o.sl}${o.sw + o.sl ? ` · ${Math.round((o.sw * 100) / (o.sw + o.sl))}% wins` : ""}`)}</small></div>
                </div>
              )}
              {o.opp > 0 && (
                <div className="cmp-pair-b">
                  <div className="cmp-pair-ic">⚔</div>
                  <div style={{ flex: 1 }}>
                    <b>{L(`মুখোমুখি ${N(o.opp)} ম্যাচ`, `${o.opp} matches against each other`)}</b>
                    <div className="cmp-h2h">
                      <div style={{ "--c": COL[o.i] }}><b>{N(o.aw)}</b><small>{L("জয়", "wins")}</small></div>
                      <div className="cmp-h2h-bar"><i style={{ flex: o.aw || 0.001, background: COL[o.i] }} /><i style={{ flex: o.bw || 0.001, background: COL[o.j] }} /></div>
                      <div style={{ "--c": COL[o.j] }}><b>{N(o.bw)}</b><small>{L("জয়", "wins")}</small></div>
                    </div>
                    <div className="cmp-h2h-g">
                      <span>{L(`রান ${N(o.aRuns)}`, `${o.aRuns} runs`)}</span><small className="muted">{L("এসব ম্যাচে", "in these")}</small><span>{L(`রান ${N(o.bRuns)}`, `${o.bRuns} runs`)}</span>
                      <span>{L(`উইকেট ${N(o.aWk)}`, `${o.aWk} wkts`)}</span><small className="muted" /><span>{L(`উইকেট ${N(o.bWk)}`, `${o.bWk} wkts`)}</span>
                    </div>
                    {(o.aOutB > 0 || o.bOutA > 0) && <p className="cmp-duel">{o.aOutB > 0 && <span>{L(`${a.p?.name} আউট করেছেন ${b.p?.name}-কে ${N(o.aOutB)} বার`, `${a.p?.name} dismissed ${b.p?.name} ${o.aOutB}×`)}</span>}{o.bOutA > 0 && <span>{L(`${b.p?.name} আউট করেছেন ${a.p?.name}-কে ${N(o.bOutA)} বার`, `${b.p?.name} dismissed ${a.p?.name} ${o.bOutA}×`)}</span>}</p>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ══════════════ দল বনাম দল ══════════════
function CompareTeams({ ids, setIds }) {
  const { L, N } = useL();
  const [pick, setPick] = useState(false);
  const [teams, setTeams] = useState({});
  const [ms, setMs] = useState(null);
  const [balls, setBalls] = useState(null);
  const [names, setNames] = useState({});
  useEffect(() => {
    if (!ids.length) return;
    sb.from("lc_teams").select("id,name,name_bn,place").in("id", ids).then(okr).then((r) => setTeams(Object.fromEntries(r.map((t) => [t.id, t])))).catch(() => {});
    if (ids.length < 2) return;
    setMs(null); setBalls(null);
    lc.teamMatches(ids).then(async (r) => {
      const done = r.filter((m) => m.status === "done" || m.status === "abandoned");
      setMs(done);
      setBalls(await lc.ballsOf(done));
      lc.players(done.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames(nameMap(ps))).catch(() => {});
    }).catch(() => { setMs([]); setBalls([]); });
  }, [ids.join()]);
  const items = useMemo(() => (ms && balls ? ms.map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) })) : null), [ms, balls]);
  const T = useMemo(() => {
    if (!items || ids.length < 2) return null;
    const one = (tid) => {
      const o = { p: 0, w: 0, l: 0, t: 0, fr: [], r: 0, legal: 0, cr: 0, clegal: 0, f6: 0, f4: 0, hi: null };
      for (const { m, st } of items) {
        const sd = m.team_a === tid ? "a" : m.team_b === tid ? "b" : null; if (!sd) continue;
        const r = m.summary?.res || st.result; o.p++;
        if (m.status === "abandoned" || !r) { /* ফল নেই */ } else if (r.tie || r.draw) o.t++; else if (r.winner === sd) o.w++; else if (r.winner) o.l++;
        statInns(st).forEach((inn, i) => {
          if (inn.bat === sd) { if (i === 0 && !st.test) o.fr.push(inn.runs); o.r += inn.runs; o.legal += inn.legal || 0; for (const b of inn.batters) { o.f6 += b.f6 || 0; o.f4 += b.f4 || 0; } if (!o.hi || inn.runs > o.hi) o.hi = inn.runs; }
          else { o.cr += inn.runs; o.clegal += inn.legal || 0; }
        });
      }
      return { ...o, winPct: o.w + o.l ? (o.w * 100) / (o.w + o.l) : null, avg1: o.fr.length ? o.fr.reduce((a, b) => a + b, 0) / o.fr.length : null, rr: o.legal ? (o.r * 6) / o.legal : null, crr: o.clegal ? (o.cr * 6) / o.clegal : null, spm: o.p ? o.f6 / o.p : null };
    };
    const h2h = items.filter(({ m }) => ids.includes(m.team_a) && ids.includes(m.team_b)).sort((a, b) => new Date(a.m.scheduled_at) - new Date(b.m.scheduled_at));
    const H = { a: 0, b: 0, t: 0, nr: 0, last: [] };
    for (const { m, st } of h2h) {
      const r = m.summary?.res || st.result;
      const winT = r?.winner ? (r.winner === "a" ? m.team_a : m.team_b) : null;
      if (m.status === "abandoned" || !r) H.nr++; else if (!winT) H.t++; else if (winT === ids[0]) H.a++; else H.b++;
      H.last.push(winT === ids[0] ? 0 : winT === ids[1] ? 1 : -1);
    }
    // মুখোমুখি ম্যাচে দুই দলের সেরা
    const best = ids.map((tid) => {
      const P = new Map();
      for (const { m, st } of h2h) {
        const sd = m.team_a === tid ? "a" : "b";
        for (const inn of statInns(st)) {
          if (inn.bat === sd) for (const b of inn.batters) { const x = P.get(b.id) || P.set(b.id, { id: b.id, r: 0, w: 0 }).get(b.id); x.r += b.r; }
          else for (const w of inn.bowlers) { const x = P.get(w.id) || P.set(w.id, { id: w.id, r: 0, w: 0 }).get(w.id); x.w += w.w; }
        }
      }
      const arr = [...P.values()];
      return { bat: arr.sort((a, b) => b.r - a.r)[0], bowl: [...arr].sort((a, b) => b.w - a.w)[0] };
    });
    return { A: one(ids[0]), B: one(ids[1]), h2h, H, best };
  }, [items, ids.join()]);
  const tn = (id) => teams[id]?.name || "…";
  const f1 = (v) => (v == null ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null ? "–" : N(v.toFixed(2)));
  const rows = T ? [
    [L("ম্যাচ", "Matches"), T.A.p, T.B.p, (v) => N(v)],
    [L("জয়", "Wins"), T.A.w, T.B.w, (v) => N(v)],
    [L("জয়ের হার", "Win %"), T.A.winPct, T.B.winPct, (v) => (v == null ? "–" : N(Math.round(v)) + "%")],
    [L("আগে ব্যাটে গড় সংগ্রহ", "Avg 1st-innings score"), T.A.avg1, T.B.avg1, f1],
    [L("রান রেট", "Run rate"), T.A.rr, T.B.rr, f2],
    [L("প্রতিপক্ষের রান রেট", "Conceded run rate"), T.A.crr, T.B.crr, f2, true],
    [L("প্রতি ম্যাচে ছক্কা", "Sixes per match"), T.A.spm, T.B.spm, f1],
    [L("সর্বোচ্চ সংগ্রহ", "Highest total"), T.A.hi, T.B.hi, (v) => (v == null ? "–" : N(v))],
  ] : [];
  return (
    <>
      <div className="sec">
        <div className="cmp-vs n2">
          {[0, 1].map((k) => {
            const id = ids[k];
            return (
              <Fragment key={k}>
                {k > 0 && <span className="cmp-vs-x">{L("বনাম", "vs")}</span>}
                {id ? (
                  <div className="cmp-who" style={{ "--c": COL[k] }}>
                    <button className="cmp-x" aria-label="remove" onClick={() => setIds(ids.filter((y) => y !== id))}>×</button>
                    <button className="cmp-who-b" onClick={() => lgo(`/local/team/${id}`)}>
                      <span className="cmp-ring sq"><Pic kind="team" id={id} name={tn(id)} size={78} /></span>
                      <b>{tn(id)}</b>
                      <small className="muted">{T ? L(`${N(k ? T.B.p : T.A.p)} ম্যাচ`, `${k ? T.B.p : T.A.p} matches`) : ""}</small>
                    </button>
                  </div>
                ) : <button className="cmp-add" onClick={() => setPick(true)}><span>+</span><small>{L("দল বাছুন", "Pick a team")}</small></button>}
              </Fragment>
            );
          })}
        </div>
      </div>
      {pick && <Picker kind="t" exclude={ids} onClose={() => setPick(false)} onPick={(id) => { setPick(false); setIds([...ids, id].slice(0, 2)); }} />}
      {ids.length === 2 && !T && <div className="sec"><Loading /></div>}
      {T && (
        <>
          <div className="sec">
            <div className="card cmp-h2h-big">
              <div className="cmp-card-h">{L("মুখোমুখি লড়াই", "Head to head")}<small className="muted">{L(`${N(T.h2h.length)} ম্যাচ`, `${T.h2h.length} matches`)}</small></div>
              {T.h2h.length ? (
                <>
                  <div className="cmp-score">
                    <div style={{ "--c": COL[0] }}><b>{N(T.H.a)}</b><small>{tn(ids[0])}</small></div>
                    <div className="cmp-score-m">{T.H.t + T.H.nr > 0 && <small className="muted">{L(`টাই/ফল নেই ${N(T.H.t + T.H.nr)}`, `tie/NR ${T.H.t + T.H.nr}`)}</small>}</div>
                    <div style={{ "--c": COL[1] }}><b>{N(T.H.b)}</b><small>{tn(ids[1])}</small></div>
                  </div>
                  <div className="cmp-h2h-bar big"><i style={{ flex: T.H.a || 0.001, background: COL[0] }} /><i style={{ flex: T.H.t + T.H.nr || 0.001, background: "#94a3b8" }} /><i style={{ flex: T.H.b || 0.001, background: COL[1] }} /></div>
                  <div className="cmp-last"><small className="muted">{L("শেষ ম্যাচগুলো", "Latest")}</small>{T.H.last.slice(-8).map((x, k) => <i key={k} style={{ background: x < 0 ? "#94a3b8" : COL[x] }} title={x < 0 ? "—" : tn(ids[x])}>{x < 0 ? "–" : <Pic kind="team" id={ids[x]} name={tn(ids[x])} size={20} />}</i>)}</div>
                  <div className="cmp-best">
                    {T.best.map((b, k) => (
                      <div key={k} style={{ "--c": COL[k] }}>
                        {b.bat?.r > 0 && <button onClick={() => lgo(`/local/p/${b.bat.id}`)}><Pic kind="player" id={b.bat.id} name={names[b.bat.id]} size={30} /><span><b>{names[b.bat.id] || "…"}</b><small className="muted">{L(`সবচেয়ে বেশি রান · ${N(b.bat.r)}`, `Most runs · ${b.bat.r}`)}</small></span></button>}
                        {b.bowl?.w > 0 && <button onClick={() => lgo(`/local/p/${b.bowl.id}`)}><Pic kind="player" id={b.bowl.id} name={names[b.bowl.id]} size={30} /><span><b>{names[b.bowl.id] || "…"}</b><small className="muted">{L(`সবচেয়ে বেশি উইকেট · ${N(b.bowl.w)}`, `Most wickets · ${b.bowl.w}`)}</small></span></button>}
                      </div>
                    ))}
                  </div>
                </>
              ) : <p className="muted lc-note">{L("এই দুই দল এখনো মুখোমুখি হয়নি। নিচে দুই দলের নিজেদের সব ম্যাচের তুলনা।", "These teams haven't met yet. Below, each team's record across all its matches.")}</p>}
            </div>
          </div>
          <div className="sec">
            <div className="card cmp-card">
              <div className="cmp-card-h">{L("সব ম্যাচ মিলিয়ে", "Across all their matches")}</div>
              {rows.filter(([, a, b]) => a != null || b != null).map(([l, a, b, fmt, low]) => {
                const ok = [a, b].filter((v) => v != null), best = ok.length ? (low ? Math.min(...ok) : Math.max(...ok)) : null;
                const w = (v) => (v == null || best == null ? 0 : low ? Math.max(6, (best / v) * 100) : best <= 0 ? 0 : Math.max(4, (v / best) * 100));
                const tie = a === b;
                return (
                  <div key={l} className="cmp-row n2">
                    <div className="cmp-row-l">{l}</div>
                    {[a, b].map((v, i) => <div key={i} className={"cmp-cell" + (!tie && v === best ? " lead" : "")} style={{ "--c": COL[i] }}><b>{fmt(v)}</b><div className="cmp-bar"><i style={{ width: `${w(v)}%` }} /></div></div>)}
                  </div>
                );
              })}
            </div>
          </div>
          {T.h2h.length > 0 && (
            <div className="sec">
              <div className="sec-h"><h2>{L("মুখোমুখি ম্যাচগুলো", "Their matches")}</h2></div>
              <div className="lc-list">{[...T.h2h].reverse().slice(0, 8).map(({ m }) => <MatchCard key={m.id} m={m} />)}</div>
            </div>
          )}
        </>
      )}
      {ids.length < 2 && (
        <div className="sec"><div className="card cmp-empty">
          <div className="cmp-empty-ic">🏏</div>
          <b>{L("দুটো দল বাছুন", "Pick two teams")}</b>
          <p className="muted">{L("মুখোমুখি জয়-হার, শেষ ম্যাচগুলোর ধারা, দুই দলের সেরা খেলোয়াড়, আর গড় সংগ্রহ, রান রেট, ছক্কার তুলনা।", "Head-to-head wins, recent run, best performers, and scoring compared.")}</p>
        </div></div>
      )}
    </>
  );
}

// ══════════════ মৌসুম বনাম মৌসুম (টুর্নামেন্টের পাতায়) ══════════════
export function SeasonCompare({ seasons }) {
  const { L, N } = useL();
  const [ms, setMs] = useState(null);
  const [balls, setBalls] = useState(null);
  const [names, setNames] = useState({});
  const ids = seasons.map((x) => x.id);
  useEffect(() => {
    sb.from("lc_matches").select(M_SEL).in("tournament_id", ids).in("status", ["done", "abandoned"]).then(okr).then(async (r) => {
      setMs(r); setBalls(await lc.ballsOf(r));
      lc.players(r.flatMap((m) => [...(m.xi?.a || []), ...(m.xi?.b || [])])).then((ps) => setNames(nameMap(ps))).catch(() => {});
    }).catch(() => { setMs([]); setBalls([]); });
  }, [ids.join()]);
  const S = useMemo(() => {
    if (!ms || !balls) return null;
    return seasons.map((x, k) => {
      const list = ms.filter((m) => m.tournament_id === x.id).map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) }));
      const o = { label: sn(x.season, N) || N(k + 1), m: list.length, r: 0, f4: 0, f6: 0, legal: 0, wk: 0, fr: [], hi: null, top: null, hs: null, bb: null, champ: null };
      const P = new Map();
      for (const { m, st } of list) {
        statInns(st).forEach((inn, i) => {
          o.r += inn.runs; o.legal += inn.legal || 0; o.wk += inn.wkts;
          if (i === 0) o.fr.push(inn.runs);
          const team = inn.bat === "a" ? m.a : m.b;
          if (!o.hi || inn.runs > o.hi.r) o.hi = { r: inn.runs, w: inn.wkts, t: team };
          for (const b of inn.batters) { o.f4 += b.f4 || 0; o.f6 += b.f6 || 0; const p = P.get(b.id) || P.set(b.id, { id: b.id, r: 0, w: 0 }).get(b.id); p.r += b.r; if (!o.hs || b.r > o.hs.r) o.hs = { id: b.id, r: b.r, no: !b.out }; }
          for (const w of inn.bowlers) { const p = P.get(w.id) || P.set(w.id, { id: w.id, r: 0, w: 0 }).get(w.id); p.w += w.w; if (!o.bb || w.w > o.bb.w || (w.w === o.bb.w && w.r < o.bb.r)) o.bb = { id: w.id, w: w.w, r: w.r }; }
        });
        if (FINAL_RE.test((m.stage || "").trim()) && m.summary?.res?.winner) o.champ = m.summary.res.winner === "a" ? m.a : m.b;
      }
      const arr = [...P.values()];
      o.topBat = arr.sort((a, b) => b.r - a.r)[0]; o.topBowl = [...arr].sort((a, b) => b.w - a.w)[0];
      o.rr = o.legal ? (o.r * 6) / o.legal : null; o.avg1 = o.fr.length ? o.fr.reduce((a, b) => a + b, 0) / o.fr.length : null;
      o.spm = o.m ? o.f6 / o.m : null; o.rpm = o.m ? o.r / o.m : null;
      return o;
    });
  }, [ms, balls]);
  if (!S) return <div className="sec"><Loading /></div>;
  const nm = (id) => names[id] || "…";
  const num = [
    [L("ম্যাচ", "Matches"), (o) => o.m, (v) => N(v)],
    [L("মোট রান", "Total runs"), (o) => o.r, (v) => N(v)],
    [L("ম্যাচপ্রতি রান", "Runs per match"), (o) => o.rpm, (v) => (v == null ? "–" : N(Math.round(v)))],
    [L("রান রেট", "Run rate"), (o) => o.rr, (v) => (v == null ? "–" : N(v.toFixed(2)))],
    [L("আগে ব্যাটে গড় সংগ্রহ", "Avg 1st-innings"), (o) => o.avg1, (v) => (v == null ? "–" : N(v.toFixed(1)))],
    [L("ছক্কা", "Sixes"), (o) => o.f6, (v) => N(v)],
    [L("ম্যাচপ্রতি ছক্কা", "Sixes per match"), (o) => o.spm, (v) => (v == null ? "–" : N(v.toFixed(1)))],
    [L("চার", "Fours"), (o) => o.f4, (v) => N(v)],
    [L("উইকেট", "Wickets"), (o) => o.wk, (v) => N(v)],
  ];
  const cols = S.length;
  return (
    <div className="sec">
      <div className="card cmp-card cmp-seasons">
        <div className="cmp-card-h">{L("মৌসুম বনাম মৌসুম", "Season vs season")}</div>
        <div className="cmp-srow head" style={{ "--n": cols }}><span />{S.map((o, i) => <b key={i} style={{ "--c": COL[i % 3] }}>{L(`মৌসুম ${o.label}`, `Season ${o.label}`)}</b>)}</div>
        {S.some((o) => o.champ) && <div className="cmp-srow champ" style={{ "--n": cols }}><span>{L("চ্যাম্পিয়ন", "Champion")}</span>{S.map((o, i) => <div key={i}>{o.champ ? <><Pic kind="team" id={o.champ.id} name={o.champ.name} size={26} /><b>{o.champ.name}</b></> : "–"}</div>)}</div>}
        {num.map(([l, get, fmt]) => {
          const vs = S.map(get), mx = Math.max(1, ...vs.filter((v) => v != null));
          return (
            <div key={l} className="cmp-srow" style={{ "--n": cols }}>
              <span>{l}</span>
              {vs.map((v, i) => <div key={i} className={v != null && v === mx && vs.filter((x) => x === mx).length === 1 ? "lead" : ""} style={{ "--c": COL[i % 3] }}><b>{fmt(v)}</b><div className="cmp-bar"><i style={{ width: `${v == null ? 0 : Math.max(4, (v / mx) * 100)}%` }} /></div></div>)}
            </div>
          );
        })}
        {[[L("সর্বোচ্চ দলীয় সংগ্রহ", "Highest total"), (o) => (o.hi ? <><b>{N(o.hi.r)}/{N(o.hi.w)}</b><small className="muted">{o.hi.t?.name}</small></> : "–")],
          [L("সেরা ইনিংস", "Best innings"), (o) => (o.hs ? <><b>{N(o.hs.r)}{o.hs.no ? "*" : ""}</b><small className="muted">{nm(o.hs.id)}</small></> : "–")],
          [L("সেরা বোলিং", "Best bowling"), (o) => (o.bb ? <><b>{N(o.bb.w)}/{N(o.bb.r)}</b><small className="muted">{nm(o.bb.id)}</small></> : "–")],
          [L("সবচেয়ে বেশি রান", "Most runs"), (o) => (o.topBat?.r ? <><b>{N(o.topBat.r)}</b><small className="muted">{nm(o.topBat.id)}</small></> : "–")],
          [L("সবচেয়ে বেশি উইকেট", "Most wickets"), (o) => (o.topBowl?.w ? <><b>{N(o.topBowl.w)}</b><small className="muted">{nm(o.topBowl.id)}</small></> : "–")]].map(([l, f]) => (
          <div key={l} className="cmp-srow txt" style={{ "--n": cols }}><span>{l}</span>{S.map((o, i) => <div key={i}>{f(o)}</div>)}</div>
        ))}
      </div>
    </div>
  );
}
