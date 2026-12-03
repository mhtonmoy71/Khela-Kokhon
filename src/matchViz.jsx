// ═══════════════════════════════════════════════════════════════
//  ম্যাচের ভিজুয়াল: ওয়ার্ম, ম্যানহাটান, ওয়াগন হুইল, রানের ধরন, জুটি
//  বল ধরে হিসাব থাকলেই দেখায় (অন্য অ্যাপ থেকে আনা স্কোরকার্ডে নয়)
//  ওয়াগন হুইল: স্কোরার চাইলে প্রতি রানের পর মাঠে শট কোন দিকে গেল ছোঁয়েন (ball.data.sh = [x, y], -১..১, ওপরে বোলার)
// ═══════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { useL, Pic } from "./Local.jsx";

const COL = { a: "#0f9d68", b: "#e0a526" };
const nice = (v) => { const s = [5, 10, 20, 25, 50, 100, 150, 200, 250, 300, 400, 500]; return s.find((x) => x >= v) || Math.ceil(v / 100) * 100; };

// মাঠের আটটা অঞ্চল (ডানহাতি ব্যাটার ধরে; ওপরে বোলার, ডানে অফ সাইড)
export const ZONES = [
  ["স্ট্রেইট", "Straight"], ["কাভার", "Cover"], ["পয়েন্ট", "Point"], ["থার্ড ম্যান", "Third man"], ["উইকেটের পেছনে", "Behind"], ["ফাইন লেগ", "Fine leg"], ["স্কয়ার লেগ", "Square leg"], ["মিড উইকেট", "Mid-wicket"],
];
export const zoneOf = ([x, y]) => { const a = (Math.atan2(x, -y) * 180) / Math.PI; return Math.floor((((a + 22.5) % 360) + 360) % 360 / 45) % 8; };
// ০ = সোজা ওপরে, তারপর ঘড়ির কাঁটার দিকে ৪৫ ডিগ্রি করে
const ZONE_ORDER = [0, 1, 2, 3, 4, 5, 6, 7];

// মাঠের ছবি (স্কোরিং আর দেখানো দুই জায়গাতেই)
export function Field({ children, onTap, size = 300, labels = true }) {
  const { L } = useL();
  const tap = (e) => {
    if (!onTap) return;
    const r = e.currentTarget.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    onTap([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  };
  return (
    <svg viewBox="-110 -110 220 220" width="100%" style={{ maxWidth: size, display: "block", margin: "0 auto", touchAction: "manipulation", cursor: onTap ? "crosshair" : "default" }} onClick={tap} className="mv-field">
      <defs><radialGradient id="mvg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#3fae6a" /><stop offset="100%" stopColor="#1f7a45" /></radialGradient></defs>
      <circle r="104" fill="url(#mvg)" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" />
      <circle r="58" fill="none" stroke="#fff" strokeOpacity=".35" strokeDasharray="3 4" />
      {[0, 45, 90, 135].map((a) => <line key={a} x1={-104 * Math.sin((a * Math.PI) / 180 + Math.PI / 8)} y1={-104 * Math.cos((a * Math.PI) / 180 + Math.PI / 8)} x2={104 * Math.sin((a * Math.PI) / 180 + Math.PI / 8)} y2={104 * Math.cos((a * Math.PI) / 180 + Math.PI / 8)} stroke="#fff" strokeOpacity=".08" />)}
      <rect x="-4" y="-17" width="8" height="30" rx="1.5" fill="#d8c48f" opacity=".9" />
      {labels && <>
        <text y="-92" textAnchor="middle" className="mv-fl">{L("বোলার", "Bowler")}</text>
        {labels !== "min" && <><text x="-80" y="4" textAnchor="middle" className="mv-fl">{L("লেগ", "Leg")}</text>
        <text x="80" y="4" textAnchor="middle" className="mv-fl">{L("অফ", "Off")}</text></>}
      </>}
      {children}
      <circle r="2.6" fill="#fff" />
    </svg>
  );
}

// ওয়াগন হুইল: রেখা + অঞ্চল ধরে রান
export function Wagon({ shots, title }) {
  const { L, N } = useL();
  const [z, setZ] = useState(null);
  const tot = shots.reduce((s, x) => s + x.r, 0) || 1;
  const byZ = ZONE_ORDER.map((k) => shots.filter((x) => zoneOf(x.sh) === k).reduce((s, x) => s + x.r, 0));
  const show = z == null ? shots : shots.filter((x) => zoneOf(x.sh) === z);
  const col = (r) => (r >= 6 ? "#c084fc" : r >= 4 ? "#fde047" : r >= 2 ? "#7dd3fc" : "#ffffff");
  return (
    <div className="mv-ww">
      {title}
      <Field labels="min">
        {byZ.map((v, k) => {
          if (!v) return null;
          const a = ((k * 45 - 22.5) * Math.PI) / 180, b = ((k * 45 + 22.5) * Math.PI) / 180, R = 104;
          return <path key={k} d={`M0 0 L${R * Math.sin(a)} ${-R * Math.cos(a)} A${R} ${R} 0 0 1 ${R * Math.sin(b)} ${-R * Math.cos(b)} Z`} fill="#000" opacity={z === k ? 0.18 : 0.04 + (0.16 * v) / tot} onClick={() => setZ(z === k ? null : k)} style={{ cursor: "pointer" }} />;
        })}
        {show.map((x, k) => <line key={k} x1="0" y1="0" x2={x.sh[0] * 100} y2={x.sh[1] * 100} stroke={col(x.r)} strokeWidth={x.r >= 4 ? 1.8 : 1.1} strokeLinecap="round" opacity=".95" className="mv-ray" style={{ animationDelay: `${Math.min(k, 60) * 18}ms` }} />)}
        {byZ.map((v, k) => {
          if (!v) return null;
          const a = (k * 45 * Math.PI) / 180;
          return <text key={"t" + k} x={82 * Math.sin(a)} y={-82 * Math.cos(a) + 4} textAnchor="middle" className="mv-zv">{N(v)}</text>;
        })}
      </Field>
      <div className="mv-key"><span><i style={{ background: "#fff" }} />১</span><span><i style={{ background: "#7dd3fc" }} />{L("২-৩", "2-3")}</span><span><i style={{ background: "#fde047" }} />৪</span><span><i style={{ background: "#c084fc" }} />৬</span></div>
      <div className="mv-zones">
        {ZONE_ORDER.map((k) => byZ[k] ? <button key={k} className={z === k ? "on" : ""} onClick={() => setZ(z === k ? null : k)}><span>{L(...ZONES[k])}</span><b>{N(byZ[k])}</b><small>{N(Math.round((byZ[k] * 100) / tot))}%</small></button> : null)}
      </div>
    </div>
  );
}

// বল থেকে শটের তালিকা
export function shotsOf(balls, filter = () => true) {
  return (balls || []).filter((b) => b.data?.t === "b" && Array.isArray(b.data.sh) && (b.data.r || 0) > 0 && filter(b.data)).map((b) => ({ sh: b.data.sh, r: b.data.r, bat: b.data.bat, i: b.data.i || 1 }));
}

// ═════ পুরো ম্যাচের ভিজুয়াল প্যানেল ═════
export function MatchViz({ m, st, balls, nm }) {
  const { L, N } = useL();
  const inns = st.inns.filter((x) => x.i <= 2 || !st.test).filter((x) => x.legal || x.runs);
  const side = (s) => (s === "a" ? m.a : m.b);
  const [wi, setWi] = useState(inns[inns.length - 1]?.i || 1);
  const [wb, setWb] = useState(null);
  const shotsAll = useMemo(() => shotsOf(balls), [balls]);
  const worm = inns.map((x) => {
    let c = 0; const pts = [[0, 0]];
    (x.overTot || []).forEach((r, k) => { c += r; pts.push([k + 1, c]); });
    // শেষ অসম্পূর্ণ ওভার ভগ্নাংশে
    if (x.legal % st.S.bpo && pts.length > 1) pts[pts.length - 1][0] = (x.legal / st.S.bpo);
    const wk = (x.overs || []).flatMap((o, k) => o.filter((b) => /W/.test(b)).map(() => k + 1));
    return { x, pts, wk };
  });
  const maxO = Math.max(1, st.S.overs || 0, ...worm.map((w) => w.pts[w.pts.length - 1][0]));
  const maxR = nice(Math.max(10, ...worm.map((w) => w.pts[w.pts.length - 1][1])));
  const W = 320, H = 170, pl = 30, pb = 22, pt = 10, pr = 8;
  const X = (o) => pl + ((W - pl - pr) * o) / maxO, Y = (r) => pt + (H - pt - pb) * (1 - r / maxR);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxR * f));
  const oTicks = []; const step = maxO > 30 ? 10 : maxO > 12 ? 5 : maxO > 6 ? 2 : 1; for (let o = 0; o <= maxO; o += step) oTicks.push(o);
  // ম্যানহাটান
  const maxOv = Math.max(4, ...inns.flatMap((x) => x.overTot || []));
  const nOv = Math.max(...inns.map((x) => (x.overTot || []).length), 1);
  // রানের ধরন
  const mix = inns.map((x) => {
    const c = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 6: 0, ex: 0 };
    for (const b of balls || []) {
      const d = b.data; if (d?.t !== "b" || (d.i || 1) !== x.i) continue;
      if (d.x === "wd" || d.x === "b" || d.x === "lb") { c.ex++; continue; }
      const r = d.r || 0; if (r === 4 || r === 6) c[r]++; else if (r >= 0 && r <= 3) c[r]++; else c[3]++;
    }
    return { x, c, n: Object.values(c).reduce((s, v) => s + v, 0) || 1 };
  });
  // জুটি
  const parts = inns.map((x) => ({ x, ps: (x.parts || []).filter((p) => p.runs || p.balls) }));
  const maxP = Math.max(10, ...parts.flatMap((p) => p.ps.map((q) => q.runs)));
  // ওয়াগন হুইলের ব্যাটার
  const wShots = shotsAll.filter((s) => s.i === wi && (!wb || s.bat === wb));
  const wBats = [...new Set(shotsAll.filter((s) => s.i === wi).map((s) => s.bat))];
  if (!inns.length) return null;
  return (
    <>
      <h2 className="lc-ts-h">{L("ম্যাচের গতিপথ", "How the match unfolded")}</h2>
      <div className="card mv-card">
        <div className="pd-h">{L("ওয়ার্ম: ওভার ধরে মোট রান", "Worm: runs by over")}<span className="mv-leg">{worm.map((w) => <span key={w.x.i}><i style={{ background: COL[w.x.bat] }} />{side(w.x.bat)?.name}</span>)}</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mv-svg">
          {ticks.map((t) => <g key={t}><line x1={pl} x2={W - pr} y1={Y(t)} y2={Y(t)} className="mv-grid" /><text x={pl - 5} y={Y(t) + 3} textAnchor="end" className="mv-ax">{N(t)}</text></g>)}
          {oTicks.map((o) => <text key={o} x={X(o)} y={H - 6} textAnchor="middle" className="mv-ax">{N(o)}</text>)}
          {worm.map((w) => {
            const d = w.pts.map(([o, r], k) => `${k ? "L" : "M"}${X(o).toFixed(1)} ${Y(r).toFixed(1)}`).join(" ");
            return (
              <g key={w.x.i}>
                <path d={`${d} L${X(w.pts[w.pts.length - 1][0])} ${Y(0)} L${X(0)} ${Y(0)} Z`} fill={COL[w.x.bat]} opacity=".08" />
                <path d={d} fill="none" stroke={COL[w.x.bat]} strokeWidth="2.4" strokeLinejoin="round" className="mv-line" />
                {w.wk.map((o, k) => { const p = w.pts[Math.min(o, w.pts.length - 1)]; return <circle key={k} cx={X(p[0])} cy={Y(p[1])} r="3.6" fill="#e5484d" stroke="#fff" strokeWidth="1.2" />; })}
              </g>
            );
          })}
        </svg>
        <p className="muted mv-note">{L("লাল বিন্দু = সেই ওভারে উইকেট", "Red dot = wicket in that over")}</p>
      </div>

      <div className="card mv-card">
        <div className="pd-h">{L("ম্যানহাটান: প্রতি ওভারে রান", "Manhattan: runs per over")}</div>
        <div className="mv-man" style={{ "--n": nOv }}>
          {Array.from({ length: nOv }).map((_, k) => (
            <div key={k} className="mv-man-o">
              <div className="mv-man-b">
                {inns.map((x) => {
                  const r = x.overTot?.[k]; if (r == null) return <span key={x.i} />;
                  const w = (x.overs?.[k] || []).filter((b) => /W/.test(b)).length;
                  return <span key={x.i} title={`${r}`} style={{ height: `${(r * 100) / maxOv}%`, background: COL[x.bat], animationDelay: `${k * 25}ms` }}>{w > 0 && <em>{w > 1 ? N(w) : ""}</em>}</span>;
                })}
              </div>
              <small>{k + 1 === 1 || (k + 1) % (nOv > 20 ? 5 : nOv > 10 ? 2 : 1) === 0 ? N(k + 1) : ""}</small>
            </div>
          ))}
        </div>
        <p className="muted mv-note">{L("লাল দাগ = উইকেট। সর্বোচ্চ এক ওভারে ", "Red mark = wicket. Best over: ")}<b>{N(Math.max(...inns.flatMap((x) => x.overTot || [0])))}</b>{L(" রান", " runs")}</p>
      </div>

      {shotsAll.length > 0 && (
        <div className="card mv-card">
          <div className="pd-h">{L("ওয়াগন হুইল", "Wagon wheel")}<small className="muted">{L("অঞ্চলে ছুঁলে আলাদা করে দেখায়", "tap a zone to filter")}</small></div>
          <div className="lc-chips mv-chips">
            {inns.map((x) => <button key={x.i} className={"chip" + (wi === x.i ? " on" : "")} onClick={() => { setWi(x.i); setWb(null); }}>{side(x.bat)?.name}</button>)}
          </div>
          {wBats.length > 1 && <div className="lc-chips mv-chips"><button className={"chip" + (!wb ? " on" : "")} onClick={() => setWb(null)}>{L("সবাই", "All")}</button>{wBats.map((p) => <button key={p} className={"chip" + (wb === p ? " on" : "")} onClick={() => setWb(p)}>{nm(p)}</button>)}</div>}
          {wShots.length ? <Wagon key={wi + (wb || "")} shots={wShots} /> : <p className="muted mv-note">{L("এই ইনিংসে শটের দিক রাখা হয়নি", "No shot directions recorded")}</p>}
        </div>
      )}

      <div className="card mv-card">
        <div className="pd-h">{L("রান যেভাবে এসেছে", "Scoring mix")}<small className="muted">{L("প্রতি ১০০ বলে", "per 100 balls")}</small></div>
        {mix.map(({ x, c, n }) => (
          <div key={x.i} className="mv-mix">
            <div className="mv-mix-h"><Pic kind="team" id={x.bat === "a" ? m.team_a : m.team_b} name={side(x.bat)?.name} size={22} /><b>{side(x.bat)?.name}</b><small className="muted">{L(`ডট ${N(Math.round((c[0] * 100) / n))}%`, `Dots ${Math.round((c[0] * 100) / n)}%`)}</small></div>
            <div className="mv-mix-bar">
              {[["0", "d"], ["1", "s1"], ["2", "s2"], ["3", "s3"], ["4", "f4"], ["6", "f6"], ["ex", "ex"]].map(([k, cl]) => c[k] ? <i key={k} className={cl} style={{ flex: c[k] }}>{(c[k] * 100) / n >= 7 ? N(c[k]) : ""}</i> : null)}
            </div>
          </div>
        ))}
        <div className="mv-key mv-key2">{[["d", L("ডট", "Dot")], ["s1", "১"], ["s2", "২"], ["s3", "৩"], ["f4", "৪"], ["f6", "৬"], ["ex", L("অতিরিক্ত", "Extras")]].map(([c, l]) => <span key={c}><i className={c} />{l}</span>)}</div>
      </div>

      {parts.some((p) => p.ps.length) && (
        <div className="card mv-card">
          <div className="pd-h">{L("জুটি", "Partnerships")}</div>
          {parts.map(({ x, ps }) => ps.length ? (
            <div key={x.i} className="mv-parts">
              <small className="muted mv-parts-h">{side(x.bat)?.name}</small>
              {ps.map((p, k) => {
                return (
                  <div key={k} className="mv-part">
                    <span className="mv-part-n">{nm(p.a)}{p.b ? <> <em>&amp;</em> {nm(p.b)}</> : null}</span>
                    <div className="mv-part-bar"><i style={{ width: `${(p.runs * 100) / maxP}%`, background: COL[x.bat], animationDelay: `${k * 60}ms` }} /></div>
                    <b>{N(p.runs)}<small> ({N(p.balls)})</small></b>
                  </div>
                );
              })}
            </div>
          ) : null)}
        </div>
      )}
    </>
  );
}

// স্কোর তোলার সময়: শট কোন দিকে (ঐচ্ছিক)
export function ShotPicker({ r, onPick, onSkip, onOff }) {
  const { L, N } = useL();
  const [p, setP] = useState(null);
  return (
    <div className="mv-shot">
      <b>{L(`${N(r)} রান: শট কোন দিকে গেল?`, `${r} run${r > 1 ? "s" : ""}: where did it go?`)}</b>
      <p className="muted lc-note">{L("মাঠের যেখানে বল গেছে সেখানে ছুঁয়ে দিন।", "Tap where the ball went.")}</p>
      <Field onTap={(x) => { setP(x); setTimeout(() => onPick(x), 180); }} size={280}>
        {p && <><line x1="0" y1="0" x2={p[0] * 100} y2={p[1] * 100} stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" /><circle cx={p[0] * 100} cy={p[1] * 100} r="5" fill="#fde047" /></>}
      </Field>
      {p && <p className="mv-zone-now">{L(...ZONES[zoneOf(p)])}</p>}
      <div className="lc-two lc-mt"><button className="btn ghost" onClick={onSkip}>{L("এই বলে বাদ দিন", "Skip this one")}</button><button className="btn ghost" onClick={onOff}>{L("ওয়াগন হুইল বন্ধ", "Turn off")}</button></div>
    </div>
  );
}
