// ═══════════════════════════════════════════════════════════════
//  লাইভ স্ট্রিমের স্কোর ওভারলে: /local/m/:id/overlay
//  ওবিএস, স্ট্রিমল্যাবস বা মোবাইলের স্ট্রিমিং অ্যাপে "ব্রাউজার সোর্স" হিসেবে বসালে ভিডিওর ওপরে টিভির মতো স্কোর বার।
//  পটভূমি স্বচ্ছ; স্কোরার বল দিলেই কয়েক সেকেন্ডে বদলায়; চার, ছক্কা, উইকেটে বড় ঘোষণা।
//  ঠিকানায় বদলানো যায়: ?lang=en (ইংরেজি) · ?pos=top (ওপরে) · ?scale=1.3 (বড়/ছোট) · ?bg=green (সবুজ পর্দা, ক্রোমা কি-র জন্য)
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "./App.jsx";
import { compute, bnNum, resultText } from "./cricket.js";
import { fxOf } from "./lcFx.js";
import "./overlay.css";

const Q = new URLSearchParams(location.search);
const LANG = Q.get("lang") === "en" ? "en" : "bn";
const bn = LANG === "bn";
const L = (b, e) => (bn ? b : e);
const N = (n) => bnNum(n, LANG);
const M_SEL = "*, a:lc_teams!lc_matches_team_a_fkey(id,name,name_bn,short), b:lc_teams!lc_matches_team_b_fkey(id,name,name_bn,short)";   // Local.jsx-এর M_SEL-এর মতো
const tName = (t) => (bn ? t?.name_bn || t?.name : t?.name) || "";
const tShort = (t) => t?.short || (t?.name || "").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
const bcls = (x) => (/W/.test(x) ? "w" : /^6/.test(x) && !/wd|nb|b/.test(x) ? "six" : /^4/.test(x) && !/wd|nb|b/.test(x) ? "four" : /wd|nb/.test(x) ? "ex" : x === "0" ? "dot" : "");

async function loadMatch(id) {
  // টেবিলের সম্পর্কের নাম না মিললে দলের নাম আলাদা করে আনা
  let r = await sb.from("lc_matches").select(M_SEL).eq("id", id).maybeSingle();
  if (r.error) {
    r = await sb.from("lc_matches").select("*").eq("id", id).maybeSingle();
    if (r.data) {
      const { data: ts } = await sb.from("lc_teams").select("id,name,name_bn,short").in("id", [r.data.team_a, r.data.team_b]);
      r.data.a = ts?.find((t) => t.id === r.data.team_a); r.data.b = ts?.find((t) => t.id === r.data.team_b);
    }
  }
  return r.data || null;
}

export default function LocalOverlay({ id }) {
  const [m, setM] = useState(null);
  const [balls, setBalls] = useState(null);
  const [names, setNames] = useState({});
  const [pop, setPop] = useState(null);   // {k, t, s}
  const last = useRef(null);
  const timer = useRef(0);

  // পুরো পাতা স্বচ্ছ (অ্যাপের পটভূমি বাদ)
  useEffect(() => {
    const st = document.createElement("style");
    st.textContent = `html,body,#root{background:${Q.get("bg") === "green" ? "#00b140" : "transparent"} !important;min-height:0 !important}body{overflow:hidden}`;
    document.head.appendChild(st);
    document.title = L("স্কোর ওভারলে · খেলা কখন?", "Score overlay · Khela Kokhon");
    return () => st.remove();
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const [mm, bb] = await Promise.all([m ? Promise.resolve(m) : loadMatch(id), sb.from("lc_balls").select("seq,data").eq("match_id", id).order("seq").then((r) => r.data || [])]);
        if (!alive) return;
        const top = bb[bb.length - 1];
        if (last.current != null && top && top.seq > last.current) {
          const k = fxOf(top.data);
          if (k === "four" || k === "six" || k === "out") setPop({ k, d: top.data, at: Date.now() });
        }
        last.current = top?.seq ?? 0;
        setBalls(bb);
        if (!m && mm) setM(mm);
      } catch { /* পরের বার আবার */ }
    };
    tick();
    const iv = setInterval(tick, 3000);
    // ম্যাচের অবস্থা (শেষ হলো কি না) মাঝে মাঝে নতুন করে
    const iv2 = setInterval(() => loadMatch(id).then((x) => alive && x && setM(x)).catch(() => {}), 30000);
    return () => { alive = false; clearInterval(iv); clearInterval(iv2); };
  }, [id, !!m]);

  // নাম
  useEffect(() => {
    if (!m || !balls) return;
    const ids = new Set([...(m.xi?.a || []), ...(m.xi?.b || [])]);
    for (const b of balls) { const d = b.data; if (d) { if (d.bat) ids.add(d.bat); if (d.ns) ids.add(d.ns); if (d.bowl) ids.add(d.bowl); } }
    const miss = [...ids].filter((x) => x && !names[x]);
    if (!miss.length) return;
    sb.from("lc_players").select("id,name,name_bn").in("id", miss.slice(0, 200)).then(({ data }) => {
      if (data?.length) setNames((o) => ({ ...o, ...Object.fromEntries(data.map((p) => [p.id, (bn ? p.name_bn || p.name : p.name) || ""])) }));
    });
  }, [m, balls]);

  // ঘোষণা ৪.৫ সেকেন্ড পর সরে যায়
  useEffect(() => {
    if (!pop) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPop(null), 4500);
    return () => clearTimeout(timer.current);
  }, [pop?.at]);

  const st = useMemo(() => (m && balls ? compute(m, balls) : null), [m, balls]);
  const nm = (pid) => names[pid] || "";
  const scale = Math.min(2.5, Math.max(0.5, parseFloat(Q.get("scale")) || 1));
  const pos = Q.get("pos") === "top" ? "top" : "bottom";
  if (!m || !st) return <div className="ov-root" />;

  const c = st.cur;
  const inn = st.inns[(c?.i || st.inns.length || 1) - 1] || st.inns[st.inns.length - 1];
  const side = inn?.bat;
  const batT = side === "b" ? m.b : m.a, bowlT = side === "b" ? m.a : m.b;
  const live = m.status === "live" && c && !c.over;
  const bat = (pid) => inn?.batters.find((b) => b.id === pid);
  const bwl = (pid) => inn?.bowlers.find((b) => b.id === pid);
  const batIds = live ? [c.striker, c.ns].filter(Boolean) : [];
  const bowlerId = live ? c.bowler || c.lastBowler : null;
  const bw = bowlerId ? bwl(bowlerId) : null;
  // এই ওভারের বল (ওভার শেষ হলে আগের ওভার)
  const ov = inn ? (inn.overs[inn.overs.length - 1]?.length ? inn.overs[inn.overs.length - 1] : inn.overs[inn.overs.length - 2] || []) : [];
  const other = st.inns.filter((x) => x.i <= 2 && x.i !== inn?.i).map((x) => x);
  const status = st.result
    ? null
    : c?.need != null ? L(`জিততে দরকার ${N(c.need)} রান, ${N(c.ballsLeft)} বলে`, `Need ${c.need} from ${c.ballsLeft} balls`)
    : other.length && inn?.i === 1 ? null
    : live && inn ? L(`রান রেট ${N(inn.rr.toFixed(2))}`, `Run rate ${inn.rr.toFixed(2)}`) : null;
  const res = st.result ? resultText(st.result, (x) => tName(x === "a" ? m.a : m.b), LANG) : m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত", "Match abandoned") : null;

  const popTxt = pop && (pop.k === "six" ? L("ছক্কা!", "SIX!") : pop.k === "four" ? L("চার!", "FOUR!") : L("আউট!", "WICKET!"));
  const popWho = pop && (pop.k === "out" ? nm(pop.d.w?.out || pop.d.bat) : nm(pop.d.bat));
  const popSub = pop && (() => {
    if (pop.k !== "out") { const b = bat(pop.d.bat); return b ? `${N(b.r)} (${N(b.b)})` : ""; }
    const b = bat(pop.d.w?.out || pop.d.bat); return b ? `${N(b.r)} (${N(b.b)})` : "";
  })();

  return (
    <div className={`ov-root ov-${pos}`} style={{ "--ov-s": scale }}>
      <div className="ov-wrap">
        {pop && <div key={pop.at} className={`ov-pop ${pop.k}`}><b>{popTxt}</b>{popWho && <span>{popWho}{popSub ? <em>{popSub}</em> : null}</span>}</div>}
        <div className="ov-bar">
          <div className="ov-team">
            <span className="ov-badge">{tShort(batT)}</span>
            <span className="ov-vs">{L("বনাম", "v")} {tShort(bowlT)}</span>
          </div>
          <div className="ov-score">
            <b>{N(inn?.runs ?? 0)}<i>-{N(inn?.wkts ?? 0)}</i></b>
            <small>{N(inn?.oversTxt || "0")}{st.S.overs ? <> / {N(st.S.overs)}</> : null} {L("ওভার", "ov")}</small>
          </div>
          {batIds.length > 0 && (
            <div className="ov-bats">
              {batIds.map((pid) => { const b = bat(pid); return (
                <div key={pid} className={"ov-bat" + (pid === c.striker ? " on" : "")}><span>{nm(pid)}{pid === c.striker ? "*" : ""}</span><b>{N(b?.r ?? 0)}<small> ({N(b?.b ?? 0)})</small></b></div>
              ); })}
            </div>
          )}
          {bw && (
            <div className="ov-bowl"><span>{nm(bowlerId)}</span><b>{N(bw.w)}-{N(bw.r)}<small> ({N(bw.oversTxt)})</small></b></div>
          )}
          {live && ov.length > 0 && (
            <div className="ov-balls">{ov.map((x, i) => <i key={i} className={bcls(x)}>{N(x)}</i>)}</div>
          )}
        </div>
        {(status || res) && <div className="ov-strip">{res || status}<span className="ov-brand">{L("খেলা কখন?", "Khela Kokhon")}</span></div>}
        {!status && !res && <div className="ov-strip ov-strip-min"><span>{tName(batT)}</span><span className="ov-brand">{L("খেলা কখন?", "Khela Kokhon")}</span></div>}
      </div>
    </div>
  );
}
