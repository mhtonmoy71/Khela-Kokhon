// ═══════════════════════════════════════════════════════════════
//  ম্যাচের গভীর হিসাবের দেখানো অংশ: জয়ের সম্ভাবনা, সম্ভাব্য স্কোর,
//  ধাপ ধরে তুলনা, মোড় ঘোরানো মুহূর্ত, ইমপ্যাক্ট
// ═══════════════════════════════════════════════════════════════
import { smartImpact } from "./potm.js";
import { useMemo } from "react";
import { useL, Pic, lgo } from "./Local.jsx";
import { winSeries, projections, phasesOf, turningPoints, impactOf, chaseProb } from "./cricketInsights.js";

const COL = { a: "#0f9d68", b: "#e0a526" };
const pct = (p) => Math.round(p * 100);

export const useWin = (m, st, balls) => useMemo(() => {
  try { return winSeries(m, st, balls); } catch { return null; }
}, [m?.id, st, balls]);

// ── জয়ের সম্ভাবনার চার্ট (রান তাড়ার প্রতিটা বলে) ──
export function WinProb({ m, st, win }) {
  const { L, N } = useL();
  if (!win || win.pts.length < 2) return null;
  const chase = st.inns[1].bat, def = chase === "a" ? "b" : "a";
  const tn = (s) => (s === "a" ? m.a : m.b)?.name || "";
  const last = win.pts[win.pts.length - 1];
  const W = 320, H = 150, pl = 26, pr = 8, pt = 10, pb = 20;
  const X = (l) => pl + ((W - pl - pr) * l) / win.maxBalls, Y = (p) => pt + (H - pt - pb) * (1 - p);
  const line = win.pts.map((x, k) => `${k ? "L" : "M"}${X(x.legal).toFixed(1)} ${Y(x.p).toFixed(1)}`).join(" ");
  const endX = X(last.legal).toFixed(1);
  const mid = Y(0.5);
  const oStep = win.maxBalls / win.bpo > 12 ? 5 : win.maxBalls / win.bpo > 6 ? 2 : 1;
  const oTicks = []; for (let o = 0; o <= win.maxBalls / win.bpo; o += oStep) oTicks.push(o);
  const over = m.status !== "live" || st.cur?.over;
  return (
    <div className="card mv-card ix-wp">
      <h3 className="ix-h">{L("জয়ের সম্ভাবনা", "Win probability")}</h3>
      <div className="ix-wp-now">
        <span style={{ color: COL[chase] }}><b>{N(pct(last.p))}%</b><small>{tn(chase)}</small></span>
        <span style={{ color: COL[def] }}><b>{N(100 - pct(last.p))}%</b><small>{tn(def)}</small></span>
      </div>
      <div className="ix-wp-bar"><i style={{ width: `${last.p * 100}%`, background: COL[chase] }} /><i style={{ width: `${(1 - last.p) * 100}%`, background: COL[def] }} /></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mv-svg" role="img" aria-label={L("জয়ের সম্ভাবনার চার্ট", "Win probability chart")}>
        <defs>
          <clipPath id={"wpA" + m.id}><rect x="0" y="0" width={W} height={mid} /></clipPath>
          <clipPath id={"wpB" + m.id}><rect x="0" y={mid} width={W} height={H} /></clipPath>
        </defs>
        {[0, 0.5, 1].map((p) => <g key={p}><line x1={pl} x2={W - pr} y1={Y(p)} y2={Y(p)} className="mv-grid" strokeDasharray={p === 0.5 ? "3 3" : null} /><text x={pl - 4} y={Y(p) + 3} textAnchor="end" className="mv-ax">{N(p * 100)}</text></g>)}
        {oTicks.map((o) => <text key={o} x={X(o * win.bpo)} y={H - 6} textAnchor="middle" className="mv-ax">{N(o)}</text>)}
        <path d={`${line} L${endX} ${mid} L${X(0)} ${mid} Z`} fill={COL[chase]} opacity=".18" clipPath={`url(#wpA${m.id})`} />
        <path d={`${line} L${endX} ${mid} L${X(0)} ${mid} Z`} fill={COL[def]} opacity=".18" clipPath={`url(#wpB${m.id})`} />
        <path d={line} fill="none" stroke="var(--text)" strokeWidth="1.8" strokeLinejoin="round" className="mv-line" />
        {win.pts.filter((x) => x.w).map((x, k) => <circle key={k} cx={X(x.legal)} cy={Y(x.p)} r="3.2" fill="#e5484d" stroke="var(--card)" strokeWidth="1.2" />)}
      </svg>
      <p className="mv-note muted">{over
        ? L(`ওপরে = ${tn(chase)} এগিয়ে, নিচে = ${tn(def)} এগিয়ে। লাল বিন্দু = উইকেট।`, `Above = ${tn(chase)} ahead, below = ${tn(def)}. Red dots = wickets.`)
        : L("প্রতি বলে বদলায়: দরকারি রান, বাকি বল আর হাতে থাকা উইকেট মিলিয়ে হিসাব। লাল বিন্দু = উইকেট।", "Updates every ball from runs needed, balls and wickets left. Red dots = wickets.")}</p>
    </div>
  );
}

// ── লাইভ: ছোট জয়ের সম্ভাবনার দাগ (রান তাড়ার সময়) ──
export function LiveWin({ m, st }) {
  const { L, N } = useL();
  const c = st.cur, inn = st.inns[1];
  if (!inn || c?.i !== 2 || c.need == null || st.test || !(inn.maxOv > 0)) return null;
  const p = chaseProb({ need: c.need, legal: inn.legal, wkts: inn.wkts, maxOv: inn.maxOv, maxW: inn.maxW || st.maxW, bpo: st.S.bpo, first: (inn.target || st.inns[0].runs + 1) - 1 });
  const chase = inn.bat, def = chase === "a" ? "b" : "a";
  const tn = (s) => (s === "a" ? m.a : m.b)?.name || "";
  return (
    <div className="ix-lw">
      <div className="ix-lw-t"><span style={{ color: COL[chase] }}>{tn(chase)} <b>{N(pct(p))}%</b></span><small className="muted">{L("জয়ের সম্ভাবনা", "Win probability")}</small><span style={{ color: COL[def] }}><b>{N(100 - pct(p))}%</b> {tn(def)}</span></div>
      <div className="ix-wp-bar"><i style={{ width: `${p * 100}%`, background: COL[chase] }} /><i style={{ width: `${(1 - p) * 100}%`, background: COL[def] }} /></div>
    </div>
  );
}

// ── লাইভ: প্রথম ইনিংসের সম্ভাব্য স্কোর ──
export function Projected({ st }) {
  const { L, N } = useL();
  const c = st.cur;
  if (!c || c.i !== 1 || st.test || c.over) return null;
  const inn = st.inns[0];
  const pr = inn && projections(inn, st.S, c);
  if (!pr || inn.legal < st.S.bpo) return null;
  return (
    <div className="ix-proj">
      <small className="muted">{L("সম্ভাব্য স্কোর", "Projected score")}</small>
      <span><b>{N(pr.now)}</b><em>{L(`এই গতিতে (${N(pr.crr.toFixed(1))})`, `at ${pr.crr.toFixed(1)}`)}</em></span>
      {pr.rows.map((x) => <span key={x.rr}><b>{N(x.v)}</b><em>{L(`ওভারে ${N(x.rr)} করে`, `at ${x.rr}/ov`)}</em></span>)}
    </div>
  );
}

// ── ধাপ ধরে দুই দলের তুলনা ──
export function Phases({ m, st, balls }) {
  const { L, N } = useL();
  const P = useMemo(() => { try { return phasesOf(st, balls); } catch { return null; } }, [st, balls]);
  if (!P) return null;
  const sides = st.inns.filter((x) => x.i <= 2).map((x) => x.bat);
  if (sides.length < 1) return null;
  const nameOf = { pp: L("পাওয়ারপ্লে", "Powerplay"), mid: L("মাঝের ওভার", "Middle overs"), death: L("শেষের ওভার", "Death overs") };
  const tn = (s) => (s === "a" ? m.a : m.b)?.name || "";
  return (
    <div className="card mv-card ix-ph">
      <h3 className="ix-h">{L("ধাপ ধরে তুলনা", "Phase by phase")}</h3>
      <div className="mv-leg">{sides.map((s) => <span key={s}><i style={{ background: COL[s] }} />{tn(s)}</span>)}</div>
      {P.rows.map((ph) => {
        const max = Math.max(1, ...sides.map((s) => ph.side[s]?.r || 0));
        return (
          <div key={ph.k} className="ix-ph-r">
            <div className="ix-ph-n"><b>{nameOf[ph.k]}</b><small className="muted">{L(`${N(ph.from + 1)}–${N(ph.to)} ওভার`, `Overs ${ph.from + 1}–${ph.to}`)}</small></div>
            {sides.map((s) => {
              const x = ph.side[s];
              if (!x || !x.balls) return <div key={s} className="ix-ph-b muted"><small>{L("এখনো খেলা হয়নি", "Not yet")}</small></div>;
              return (
                <div key={s} className="ix-ph-b">
                  <span className="ix-ph-bar"><i style={{ width: `${(x.r * 100) / max}%`, background: COL[s] }} /></span>
                  <span className="ix-ph-v"><b>{N(x.r)}/{N(x.w)}</b><small className="muted">{L(`রান রেট ${N(x.rr.toFixed(1))}`, `RR ${x.rr.toFixed(1)}`)}{P.hasBalls && x.b4 + x.b6 ? L(` · ৪×${N(x.b4)} ৬×${N(x.b6)}`, ` · 4s ${x.b4} 6s ${x.b6}`) : ""}</small></span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// ── মোড় ঘোরানো মুহূর্ত ──
export function Turning({ m, st, balls, nm, win }) {
  const { L, N } = useL();
  const T = useMemo(() => { try { return turningPoints(st, balls, win); } catch { return []; } }, [st, balls, win]);
  if (!T.length) return null;
  const tn = (s) => (s === "a" ? m.a : m.b)?.name || "";
  const item = (x) => {
    if (x.kind === "over") return [L("সবচেয়ে বড় ওভার", "Biggest over"), L(`${N(x.over)} নং ওভারে ${tn(x.side)} তুলল ${N(x.r)} রান${x.bowl ? `, বোলার ${nm(x.bowl)}` : ""}`, `${tn(x.side)} took ${x.r} off over ${x.over}${x.bowl ? ` (${nm(x.bowl)})` : ""}`), "over"];
    if (x.kind === "collapse") return [L("উইকেটের ধস", "Collapse"), L(`${tn(x.side)} ${N(x.from)} রান থেকে ${N(x.to)} রানের মধ্যে ${N(x.n)} উইকেট হারায়`, `${tn(x.side)} lost ${x.n} wickets between ${x.from} and ${x.to}`), "col"];
    if (x.kind === "part") return [L("সবচেয়ে বড় জুটি", "Biggest partnership"), L(`${nm(x.a)} আর ${nm(x.b)}: ${N(x.runs)} রান, ${N(x.balls)} বলে`, `${nm(x.a)} & ${nm(x.b)}: ${x.runs} off ${x.balls}`), "part"];
    if (x.kind === "swing") return [L("ম্যাচের মোড়", "Momentum swing"), L(`${N(x.over)} নং ওভারে ${tn(x.side)}-এর জয়ের সম্ভাবনা ${N(pct(x.from))}% থেকে ${N(pct(x.to))}%`, `Over ${x.over}: ${tn(x.side)} went from ${pct(x.from)}% to ${pct(x.to)}%`), x.d > 0 ? "up" : "down"];
    return null;
  };
  return (
    <div className="card mv-card ix-tp">
      <h3 className="ix-h">{L("মোড় ঘোরানো মুহূর্ত", "Key moments")}</h3>
      {T.map((x, k) => { const it = item(x); if (!it) return null; return (
        <div key={k} className={"ix-tp-r " + it[2]}><i /><span><b>{it[0]}</b><small>{it[1]}</small></span></div>
      ); })}
    </div>
  );
}

// ── ইমপ্যাক্ট পয়েন্ট ──
export function Impact({ m, st, nm, balls }) {
  const { L, N } = useL();
  const list = useMemo(() => { try { return (smartImpact(m, balls, st)?.list || impactOf(st)).slice(0, 6); } catch { return []; } }, [m, st, balls]);
  if (list.length < 2) return null;
  const max = Math.max(1, ...list.map((x) => x.pts));
  return (
    <div className="card mv-card ix-im">
      <h3 className="ix-h">{L("ইমপ্যাক্ট পয়েন্ট", "Impact points")}</h3>
      {list.map((x, k) => (
        <button key={x.id} className="ix-im-r" onClick={() => lgo(`/local/p/${x.id}`)}>
          <span className="ix-im-k">{N(k + 1)}</span>
          <Pic kind="player" id={x.id} name={nm(x.id)} size={30} />
          <span className="ix-im-n"><b>{nm(x.id)}</b>
            <span className="ix-im-bar"><i className="bt" style={{ width: `${(Math.max(0, x.bat) * 100) / max}%` }} /><i className="bw" style={{ width: `${(Math.max(0, x.bowl) * 100) / max}%` }} /><i className="fd" style={{ width: `${(Math.max(0, x.field) * 100) / max}%` }} /></span>
            <small className="muted">{[x.b ? L(`${N(x.r)} রান (${N(x.b)})`, `${x.r} (${x.b})`) : null, x.legal ? L(`${N(x.w)}/${N(x.rc)}`, `${x.w}/${x.rc}`) : null].filter(Boolean).join(" · ")}</small>
          </span>
          <b className="ix-im-v">{N(x.pts)}</b>
        </button>
      ))}
      <div className="mv-key ix-im-key"><span><i className="bt" />{L("ব্যাটিং", "Batting")}</span><span><i className="bw" />{L("বোলিং", "Bowling")}</span><span><i className="fd" />{L("ফিল্ডিং", "Fielding")}</span></div>
      <p className="mv-note muted">{L("প্রতিটা বল আলাদা করে মাপা: চাপের মুখে আর ভালো বোলারের বিপক্ষে রানের দাম বেশি; ভালো ব্যাটারকে বা জরুরি সময়ে আউট করলে উইকেটের দাম বেশি; সঙ্গে ম্যাচের গড়ের চেয়ে দ্রুত রান তোলা বা কম রান দেওয়া, ক্যাচ আর রান আউট।", "Every ball is weighed: runs under pressure or off a tight bowler count more; dismissing a set or top-order batter at a key moment counts more; plus scoring faster or conceding less than the match average, catches and run outs.")}</p>
    </div>
  );
}

// ম্যাচসেরার পরামর্শ: ইমপ্যাক্টে সবার ওপরে যিনি
export const topImpact = (st) => { try { return impactOf(st)[0] || null; } catch { return null; } };
