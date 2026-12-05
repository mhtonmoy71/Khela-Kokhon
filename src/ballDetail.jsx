// ═══════════════════════════════════════════════════════════════
//  বলের পূর্ণ বিবরণ (ঐচ্ছিক, আন্তর্জাতিক স্কোরিংয়ের ধাঁচে)
//  · পিচ ম্যাপ: বল কোথায় পড়ল (pm = [x, d]; x = স্টাম্প থেকে আড়াআড়ি মিটার, ডানে ধনাত্মক; d = ব্যাটারের স্টাম্প থেকে মিটার)
//  · ব্যাটে কেমন লাগল (q), শটের ধরন (st), শটের দিক (sh), হাতছাড়া সুযোগ (drop), মন্তব্য (note)
//  · ব্যাটার ডানহাতি না বাঁহাতি, বোলারের ধরন: ম্যাচের settings.hand / settings.bs-এ একবারই
//  ছবি: পিচ ম্যাপ, লেংথ আর লাইন ধরে হিসাব, শট ধরে রান, ব্যাটিংয়ে নিয়ন্ত্রণ, পেস বনাম স্পিন
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from "react";
import { useL, lc, nameMap, lgo, Pic } from "./Local.jsx";
import { Field, ZONES, zoneOf, Wagon } from "./matchViz.jsx";
import { ppOvers, settingsOf, statInns, BOWLER_W } from "./cricket.js";

export const Q = [
  ["mid", "ঠিকঠাক", "Middled"], ["edge", "এজ", "Edged"], ["beat", "বিট", "Beaten"], ["miss", "ফসকেছে", "Missed"], ["pad", "প্যাডে", "Hit pad"], ["left", "ছেড়ে দিয়েছে", "Left"],
];
export const SHOTS = [
  ["def", "ডিফেন্স", "Defence"], ["drive", "ড্রাইভ", "Drive"], ["cut", "কাট", "Cut"], ["pull", "পুল", "Pull"], ["hook", "হুক", "Hook"], ["flick", "ফ্লিক", "Flick"],
  ["glance", "গ্ল্যান্স", "Glance"], ["sweep", "সুইপ", "Sweep"], ["rsweep", "রিভার্স সুইপ", "Reverse sweep"], ["loft", "লফটেড", "Lofted"], ["scoop", "স্কুপ", "Scoop"], ["push", "পুশ/নাজ", "Push"],
];
export const BSTYLE = [
  ["rf", "ডানহাতি পেস", "Right-arm pace", "pace"], ["lf", "বাঁহাতি পেস", "Left-arm pace", "pace"], ["rm", "ডানহাতি মিডিয়াম", "Right-arm medium", "pace"],
  ["lm", "বাঁহাতি মিডিয়াম", "Left-arm medium", "pace"], ["ob", "অফ স্পিন", "Off spin", "spin"], ["lb", "লেগ স্পিন", "Leg spin", "spin"],
  ["sla", "বাঁহাতি অর্থোডক্স", "Left-arm orthodox", "spin"], ["lwk", "চায়নাম্যান", "Left-arm wrist", "spin"],
];
export const isSpin = (k) => BSTYLE.find((b) => b[0] === k)?.[3] === "spin";
const DROPS = [["catch", "ক্যাচ ফসকেছে", "Dropped catch"], ["runout", "রান আউট মিস", "Missed run out"], ["stump", "স্টাম্পিং মিস", "Missed stumping"]];

// লেংথ (মিটার, ব্যাটারের স্টাম্প থেকে)
export const LENGTHS = [
  [0, 2, "ইয়র্কার", "Yorker"], [2, 5, "ফুল", "Full"], [5, 7.5, "গুড লেংথ", "Good length"], [7.5, 9.5, "শর্ট অব গুড", "Back of length"], [9.5, 99, "শর্ট", "Short"],
];
export const lenOf = (pm) => LENGTHS.findIndex(([a, b]) => pm[1] >= a && pm[1] < b);
// লাইন (ডানহাতির জন্য অফ ডানে; বাঁহাতির জন্য উল্টো)
export const LINES = [["লেগের বাইরে", "Down leg"], ["স্টাম্পে", "On the stumps"], ["অফ স্টাম্পের বাইরে", "Outside off"], ["অনেক বাইরে", "Wide outside off"]];
export const lineOf = (pm, hand) => { const x = hand === "L" ? -pm[0] : pm[0]; return x < -0.14 ? 0 : x <= 0.14 ? 1 : x <= 0.5 ? 2 : 3; };

// পিচের ছবি: নিচে ব্যাটারের স্টাম্প, ওপরে বোলারের দিক (মাঠের ছবির মতোই, ব্যাটারের চোখে)
const PX = 50, PY = 15, D = 13;   // মিটারে এক ঘর = ৫০ (আড়াআড়ি), ১৫ (লম্বালম্বি); ১৩ মিটার পর্যন্ত
const toXY = ([x, d]) => [x * PX, (D - d) * PY];
export function Pitch({ onTap, dots = [], hand, size = 170, mark }) {
  const { L } = useL();
  const tap = (e) => {
    if (!onTap) return;
    const r = e.currentTarget.getBoundingClientRect();
    const vx = -80 + ((e.clientX - r.left) / r.width) * 160, vy = -8 + ((e.clientY - r.top) / r.height) * (D * PY + 30);
    const x = Math.max(-1.5, Math.min(1.5, vx / PX)), d = Math.max(0, Math.min(D, D - vy / PY));
    onTap([Math.round(x * 100) / 100, Math.round(d * 10) / 10]);
  };
  const off = hand === "L" ? -1 : 1;
  return (
    <svg viewBox={`-80 -8 160 ${D * PY + 30}`} width="100%" style={{ maxWidth: size, display: "block", margin: "0 auto", touchAction: "manipulation", cursor: onTap ? "crosshair" : "default" }} onClick={tap} className="bd-pitch">
      <defs><linearGradient id="bdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9b27a" /><stop offset="1" stopColor="#e3cf98" /></linearGradient></defs>
      <rect x="-80" y="-8" width="160" height={D * PY + 30} fill="#2f8f55" />
      <rect x={-1.52 * PX} y="-8" width={3.04 * PX} height={D * PY + 30} fill="url(#bdg)" />
      {LENGTHS.map(([a, b, bn, en], k) => {
        const y1 = (D - Math.min(b, D)) * PY, y2 = (D - a) * PY;
        return (
          <g key={k}>
            <rect x={-1.52 * PX} y={y1} width={3.04 * PX} height={y2 - y1} fill={k % 2 ? "#000" : "#fff"} opacity=".06" />
            <text x={-1.52 * PX + 3} y={(y1 + y2) / 2 + 3} className="bd-ll">{L(bn, en)}</text>
          </g>
        );
      })}
      {/* পপিং ক্রিজ আর স্টাম্প */}
      <line x1={-1.52 * PX} x2={1.52 * PX} y1={(D - 1.22) * PY} y2={(D - 1.22) * PY} stroke="#fff" strokeWidth="1.2" opacity=".85" />
      <line x1={-1.32 * PX} x2={1.32 * PX} y1={D * PY} y2={D * PY} stroke="#fff" strokeWidth="1" opacity=".7" />
      <rect x={-0.115 * PX} y={D * PY - 6} width={0.23 * PX} height="7" rx="1" fill="#fff" />
      <text x={off * 62} y={D * PY + 18} textAnchor="middle" className="bd-side">{L("অফ", "Off")}</text>
      <text x={-off * 62} y={D * PY + 18} textAnchor="middle" className="bd-side">{L("লেগ", "Leg")}</text>
      {dots.map((p, k) => { const [x, y] = toXY(p.pm); return <circle key={k} cx={x} cy={y} r={p.w ? 4.2 : 3.2} fill={p.c} stroke={p.w ? "#fff" : "rgba(0,0,0,.35)"} strokeWidth={p.w ? 1.4 : 0.6} className="bd-dot" style={{ animationDelay: `${Math.min(k, 80) * 10}ms` }} />; })}
      {mark && (() => { const [x, y] = toXY(mark); return <g><circle cx={x} cy={y} r="9" fill="#fde047" opacity=".35" /><circle cx={x} cy={y} r="4.5" fill="#fde047" stroke="#111" strokeWidth="1" /></g>; })()}
    </svg>
  );
}

// ═════ স্কোর তোলার সময়: শেষ বলের বিবরণ ═════
export function BallDetail({ d, label, nm, hand, setHand, bstyle, setBstyle, fielders, onSave, onSkip, onOff }) {
  const { L, N } = useL();
  const [pm, setPm] = useState(d.pm || null);
  const [q, setQ] = useState(d.q || null);
  const [shot, setShot] = useState(d.st || null);
  const [sh, setSh] = useState(d.sh || null);
  const [drop, setDrop] = useState(d.drop || null);
  const [note, setNote] = useState(d.note || "");
  const [more, setMore] = useState(!!(d.drop || d.note));
  const batRuns = d.x === "wd" ? 0 : d.x === "b" || d.x === "lb" ? 0 : d.r || 0;
  const needDir = batRuns > 0 || (d.w && d.w.k === "caught");
  const noShot = q === "left" || d.x === "wd";
  const save = () => {
    const p = {};
    if (pm) p.pm = pm; if (q) p.q = q; if (shot && !noShot) p.st = shot; if (sh) p.sh = sh;
    if (drop?.k) p.drop = drop; if (note.trim()) p.note = note.trim().slice(0, 140);
    onSave(p);
  };
  const Chips = ({ opts, v, set, cls = "" }) => <div className={"bd-chips " + cls}>{opts.map(([k, bn, en]) => <button key={k} type="button" className={v === k ? "on" : ""} onClick={() => set(v === k ? null : k)}>{L(bn, en)}</button>)}</div>;
  return (
    <div className="bd">
      <div className="bd-h">
        <i className="bd-ball">{label}</i>
        <span><b>{L("বলের বিবরণ", "Ball details")}</b><small className="muted">{nm(d.bat)} · {L(`বোলার ${nm(d.bowl)}`, `bowler ${nm(d.bowl)}`)}</small></span>
        <button className="link" onClick={onSkip}>{L("বাদ", "Skip")}</button>
      </div>
      {(!hand || !bstyle) && (
        <div className="bd-once">
          {!hand && <div><small className="muted">{L(`${nm(d.bat)} কোন হাতে ব্যাট করেন? (একবারই জিজ্ঞেস)`, `${nm(d.bat)} bats`)}</small>
            <div className="bd-chips"><button type="button" onClick={() => setHand("R")}>{L("ডানহাতি", "Right-handed")}</button><button type="button" onClick={() => setHand("L")}>{L("বাঁহাতি", "Left-handed")}</button></div></div>}
          {!bstyle && <div><small className="muted">{L(`${nm(d.bowl)}-এর বলের ধরন`, `${nm(d.bowl)} bowls`)}</small>
            <div className="bd-chips scroll">{BSTYLE.map(([k, bn, en]) => <button key={k} type="button" onClick={() => setBstyle(k)}>{L(bn, en)}</button>)}</div></div>}
        </div>
      )}
      <div className="bd-grid">
        <div className="bd-pcol">
          <small className="muted">{L("বল কোথায় পড়ল", "Where it pitched")}</small>
          <Pitch onTap={setPm} hand={hand} mark={pm} size={150} />
          <small className="bd-now">{pm ? `${L(...LENGTHS[lenOf(pm)].slice(2))} · ${L(...LINES[lineOf(pm, hand)])}` : L("পিচে ছুঁয়ে দিন", "Tap the pitch")}</small>
        </div>
        <div className="bd-qcol">
          <small className="muted">{L("ব্যাটে কেমন লাগল", "Contact")}</small>
          <Chips opts={Q} v={q} set={setQ} cls="col" />
        </div>
      </div>
      {!noShot && <><small className="muted bd-lbl">{L("শটের ধরন", "Shot")}</small><Chips opts={SHOTS} v={shot} set={setShot} /></>}
      {needDir && (
        <>
          <small className="muted bd-lbl">{L("শট কোন দিকে গেল", "Where it went")}{sh ? ` · ${L(...ZONES[zoneOf(sh)])}` : ""}</small>
          <Field onTap={setSh} size={200} labels="min">
            {sh && <><line x1="0" y1="0" x2={sh[0] * 100} y2={sh[1] * 100} stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" /><circle cx={sh[0] * 100} cy={sh[1] * 100} r="5" fill="#fde047" /></>}
          </Field>
        </>
      )}
      {!more ? <button className="link bd-more" onClick={() => setMore(true)}>{L("+ হাতছাড়া সুযোগ, মন্তব্য", "+ Missed chance, note")}</button> : (
        <>
          <small className="muted bd-lbl">{L("হাতছাড়া সুযোগ", "Missed chance")}</small>
          <Chips opts={DROPS} v={drop?.k} set={(k) => setDrop(k ? { k, f: drop?.f || null } : null)} />
          {drop?.k && <div className="bd-chips scroll">{fielders.map((p) => <button key={p} type="button" className={drop.f === p ? "on" : ""} onClick={() => setDrop({ ...drop, f: drop.f === p ? null : p })}>{nm(p)}</button>)}</div>}
          <input className="bd-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={L("মন্তব্য (ঐচ্ছিক), যেমন: দারুণ ক্যাচ লং অনে", "Note (optional)")} />
        </>
      )}
      <div className="lc-two lc-mt"><button className="btn ghost" onClick={onSkip}>{L("বাদ দিন", "Skip")}</button><button className="btn" onClick={save}>{L("সেভ", "Save")}</button></div>
      <button className="link bd-off" onClick={onOff}>{L("বলের বিবরণ নেওয়া বন্ধ করুন", "Stop taking ball details")}</button>
      {void N}
    </div>
  );
}

// ═════ ম্যাচ পাতায়: বিবরণ থেকে বিশ্লেষণ ═════
const dotCol = (d) => (d.w ? "#ff4d5e" : d.x === "wd" || d.x === "nb" ? "#60a5fa" : (d.r || 0) >= 6 && !d.run ? "#c084fc" : (d.r || 0) >= 4 && !d.run ? "#fde047" : (d.r || 0) > 0 || d.xr ? "#ffffff" : "#6b7280");
export function hasDetail(balls) { return (balls || []).some((b) => b.data?.t === "b" && (b.data.pm || b.data.q || b.data.st)); }

export function DetailViz({ m, st, balls, nm }) {
  const { L, N } = useL();
  const inns = st.inns.filter((x) => x.legal);
  const [ii, setIi] = useState(inns[inns.length - 1]?.i || 1);
  const [bw, setBw] = useState(null);
  const hands = m.settings?.hand || {}, bs = m.settings?.bs || {};
  const all = useMemo(() => (balls || []).map((b) => b.data).filter((d) => d?.t === "b"), [balls]);
  const mine = all.filter((d) => (d.i || 1) === ii);
  const view = mine.filter((d) => !bw || d.bowl === bw);
  const bowlers = [...new Set(mine.filter((d) => d.pm).map((d) => d.bowl))];
  const pmB = view.filter((d) => d.pm);
  // লেংথ ধরে
  const len = LENGTHS.map((_, k) => {
    const xs = pmB.filter((d) => lenOf(d.pm) === k && d.x !== "wd");
    return { n: xs.length, r: xs.reduce((s, d) => s + (d.r || 0) + (d.x === "nb" ? 1 : 0), 0), w: xs.filter((d) => d.w && d.w.k !== "runout").length, dot: xs.filter((d) => !(d.r || d.xr) && !d.x).length };
  });
  const lenMax = Math.max(1, ...len.map((x) => x.n));
  // শট ধরে (ব্যাটিং দল)
  const shots = SHOTS.map(([k, bn, en]) => {
    const xs = view.filter((d) => d.st === k);
    return { k, t: L(bn, en), n: xs.length, r: xs.reduce((s, d) => s + (d.x === "b" || d.x === "lb" ? 0 : d.r || 0), 0), w: xs.filter((d) => d.w).length, f: xs.filter((d) => (d.r === 4 || d.r === 6) && !d.run).length };
  }).filter((x) => x.n).sort((a, b) => b.r - a.r || b.n - a.n);
  // নিয়ন্ত্রণ: ব্যাটারপ্রতি
  const qs = view.filter((d) => d.q && d.q !== "left");
  const ctrl = (xs) => { const c = xs.filter((d) => d.q === "mid").length; return xs.length ? Math.round((c * 100) / xs.length) : null; };
  const batters = [...new Set(qs.map((d) => d.bat))].map((id) => { const xs = qs.filter((d) => d.bat === id); return { id, n: xs.length, c: ctrl(xs), e: xs.filter((d) => d.q === "edge").length, b: xs.filter((d) => d.q === "beat" || d.q === "miss").length }; }).sort((a, b) => b.n - a.n);
  // পেস বনাম স্পিন
  const pvs = ["pace", "spin"].map((t) => {
    const xs = mine.filter((d) => bs[d.bowl] && (t === "spin") === isSpin(bs[d.bowl]));
    const legal = xs.filter((d) => d.x !== "wd" && d.x !== "nb").length;
    const r = xs.reduce((s, d) => s + (d.x === "b" || d.x === "lb" ? 0 : (d.r || 0)) + (d.x === "wd" ? (st.S.wd ?? 1) + (d.xr || 0) : d.x === "nb" ? (st.S.nb ?? 1) : 0), 0);
    return { t, legal, r, w: xs.filter((d) => d.w && !["runout", "retiredout", "obstruct", "timedout"].includes(d.w.k)).length };
  });
  const drops = all.filter((d) => d.drop?.k);
  const tm = (s) => (s === "a" ? m.a : m.b);
  const ov = (l) => `${Math.floor(l / st.S.bpo)}${l % st.S.bpo ? "." + (l % st.S.bpo) : ""}`;
  return (
    <div className="sec bd-viz">
      <h2 className="lc-ts-h">{L("বল ধরে বিশ্লেষণ", "Ball analysis")}</h2>
      {inns.length > 1 && <div className="lc-chips wrap">{inns.map((x) => <button key={x.i} className={"chip" + (ii === x.i ? " on" : "")} onClick={() => { setIi(x.i); setBw(null); }}>{tm(x.bat)?.name}</button>)}</div>}
      {pmB.length > 0 && (
        <div className="card bd-card">
          <div className="bd-card-h"><b>{L("পিচ ম্যাপ", "Pitch map")}</b><small className="muted">{L(`${N(pmB.length)} বল`, `${pmB.length} balls`)}</small></div>
          {bowlers.length > 1 && <div className="bd-chips scroll"><button className={!bw ? "on" : ""} onClick={() => setBw(null)}>{L("সব বোলার", "All")}</button>{bowlers.map((b) => <button key={b} className={bw === b ? "on" : ""} onClick={() => setBw(bw === b ? null : b)}>{nm(b)}</button>)}</div>}
          <div className="bd-pm">
            <Pitch dots={pmB.map((d) => ({ pm: d.pm, c: dotCol(d), w: !!d.w }))} size={190} />
            <div className="bd-len">
              {len.map((x, k) => (
                <div key={k} className="bd-len-r">
                  <span>{L(...LENGTHS[k].slice(2))}</span>
                  <i><em style={{ width: `${(x.n * 100) / lenMax}%` }} /></i>
                  <small>{N(x.n)} {L("বল", "b")} · {N(x.r)} {L("রান", "r")}{x.w ? <b> · {N(x.w)} {L("উই", "w")}</b> : null}</small>
                </div>
              ))}
              <div className="bd-key"><span><i style={{ background: "#6b7280" }} />{L("ডট", "Dot")}</span><span><i style={{ background: "#fff" }} />{L("রান", "Runs")}</span><span><i style={{ background: "#fde047" }} />৪</span><span><i style={{ background: "#c084fc" }} />৬</span><span><i style={{ background: "#ff4d5e" }} />{L("উইকেট", "Wkt")}</span><span><i style={{ background: "#60a5fa" }} />{L("অতিরিক্ত", "Extra")}</span></div>
            </div>
          </div>
        </div>
      )}
      {batters.length > 0 && (
        <div className="card bd-card">
          <div className="bd-card-h"><b>{L("ব্যাটিংয়ে নিয়ন্ত্রণ", "Batting control")}</b><small className="muted">{L("ঠিকঠাক ব্যাটে লাগার হার", "Share of middled balls")}</small></div>
          {batters.map((x) => (
            <div key={x.id} className="bd-ctrl">
              <span>{nm(x.id)}{hands[x.id] === "L" ? <em className="bd-hand">{L("বাঁহাতি", "LHB")}</em> : null}</span>
              <i><em style={{ width: `${x.c}%` }} className={x.c >= 75 ? "hi" : x.c < 55 ? "lo" : ""} /></i>
              <b>{N(x.c)}%</b>
              <small className="muted">{L(`এজ ${N(x.e)} · বিট ${N(x.b)}`, `${x.e} edges · ${x.b} beaten`)}</small>
            </div>
          ))}
        </div>
      )}
      {shots.length > 0 && (
        <div className="card bd-card">
          <div className="bd-card-h"><b>{L("শট ধরে রান", "Runs by shot")}</b></div>
          <div className="bd-shots">
            {shots.map((x) => (
              <div key={x.k} className="bd-shot"><span>{x.t}</span><b>{N(x.r)}</b><small className="muted">{L(`${N(x.n)} বল${x.f ? ` · বাউন্ডারি ${N(x.f)}` : ""}${x.w ? ` · আউট ${N(x.w)}` : ""}`, `${x.n} b${x.f ? ` · ${x.f} bdry` : ""}${x.w ? ` · ${x.w} out` : ""}`)}</small></div>
            ))}
          </div>
        </div>
      )}
      {pvs.every((x) => x.legal) && (
        <div className="card bd-card">
          <div className="bd-card-h"><b>{L("পেস বনাম স্পিন", "Pace vs spin")}</b></div>
          <div className="bd-pvs">
            {pvs.map((x) => (
              <div key={x.t} className={"bd-pvs-c pv-" + x.t}>
                <small>{x.t === "pace" ? L("পেস", "Pace") : L("স্পিন", "Spin")}</small>
                <b>{N(x.r)}/{N(x.w)}</b>
                <span className="muted">{L(`${N(ov(x.legal))} ওভার · ইকো ${N(((x.r * st.S.bpo) / x.legal).toFixed(2))}`, `${ov(x.legal)} ov · econ ${((x.r * st.S.bpo) / x.legal).toFixed(2)}`)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {drops.length > 0 && (
        <div className="card bd-card">
          <div className="bd-card-h"><b>{L("হাতছাড়া সুযোগ", "Missed chances")}</b><small className="muted">{N(drops.length)}</small></div>
          {drops.map((d, k) => (
            <div key={k} className="bd-drop"><span>{L(...DROPS.find((x) => x[0] === d.drop.k).slice(1))}</span><small className="muted">{d.drop.f ? nm(d.drop.f) : L("ফিল্ডার জানা নেই", "Unknown")} · {L(`ব্যাটার ${nm(d.bat)}`, `batter ${nm(d.bat)}`)}</small></div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═════ বল ধরে ধারাভাষ্য (তথ্য থেকে নিজে থেকে লেখা; স্কোরারের মন্তব্যও) ═════
export function Commentary({ m, st, balls, nm, i }) {
  const { L, N } = useL();
  const [all, setAll] = useState(false);
  const hands = m.settings?.hand || {};
  const S = st.S;
  const rows = useMemo(() => {
    let legal = 0; const out = [];
    for (const b of balls || []) {
      const d = b.data; if (d?.t !== "b" || (d.i || 1) !== i) continue;
      const isLegal = d.x !== "wd" && d.x !== "nb";
      out.push({ d, seq: b.seq, ov: `${Math.floor(legal / S.bpo)}.${(legal % S.bpo) + (isLegal ? 1 : 0)}` });
      if (isLegal) legal++;
    }
    return out.reverse();
  }, [balls, i]);
  if (!rows.length) return null;
  const what = (d) => {
    if (d.w) return L(`আউট! ${W_TXT(d.w.k, true)}${d.w.f ? `, ${nm(d.w.f)}` : ""}`, `OUT! ${W_TXT(d.w.k, false)}${d.w.f ? `, ${nm(d.w.f)}` : ""}`);
    if (d.x === "wd") return L(`ওয়াইড${d.xr ? `, সাথে ${N(d.xr)} রান` : ""}`, `wide${d.xr ? ` +${d.xr}` : ""}`);
    if (d.x === "nb") return L(`নো-বল${d.r ? `, ব্যাট থেকে ${N(d.r)}` : d.xr ? `, ${N(d.xr)} ${d.xk === "lb" ? "লেগ বাই" : "বাই"}` : ""}`, `no-ball${d.r ? ` +${d.r}` : d.xr ? ` +${d.xr}` : ""}`);
    if (d.x === "b" || d.x === "lb") return L(`${N(d.xr || 0)} ${d.x === "b" ? "বাই" : "লেগ বাই"}`, `${d.xr || 0} ${d.x === "b" ? "bye" : "leg bye"}${(d.xr || 0) > 1 ? "s" : ""}`);
    const r = d.r || 0;
    if (r === 6 && !d.run) return L("ছক্কা!", "SIX!");
    if (r === 4 && !d.run) return L("চার!", "FOUR!");
    return r ? L(`${N(r)} রান`, `${r} run${r > 1 ? "s" : ""}`) : L("ডট বল", "no run");
  };
  const bits = (d) => [
    d.pm && L(...LENGTHS[lenOf(d.pm)].slice(2)) + ", " + L(...LINES[lineOf(d.pm, hands[d.bat])]),
    d.st && L(...SHOTS.find((x) => x[0] === d.st).slice(1)),
    d.q && d.q !== "mid" && L(...Q.find((x) => x[0] === d.q).slice(1)),
    d.sh && L(...ZONES[zoneOf(d.sh)]),
    d.ot && L(`${N(d.ot)} ওভারথ্রো`, `${d.ot} overthrow${d.ot > 1 ? "s" : ""}`),
    d.short && L("শর্ট রান", "short run"),
    d.drop?.k && L(...DROPS.find((x) => x[0] === d.drop.k).slice(1)) + (d.drop.f ? ` (${nm(d.drop.f)})` : ""),
  ].filter(Boolean);
  const list = all ? rows : rows.slice(0, 24);
  return (
    <div className="bd-com">
      {list.map(({ d, seq, ov }) => {
        const k = d.w ? "w" : (d.r === 6 && !d.run) ? "six" : (d.r === 4 && !d.run) ? "four" : "";
        const b = bits(d);
        return (
          <div key={seq} className={"bd-com-r " + k}>
            <span className="bd-com-o">{N(ov)}</span>
            <div>
              <p><span className="muted">{L(`${nm(d.bowl)} থেকে ${nm(d.bat)}`, `${nm(d.bowl)} to ${nm(d.bat)}`)}, </span><b>{what(d)}</b></p>
              {b.length > 0 && <small className="muted">{b.join(" · ")}</small>}
              {d.note && <q>{d.note}</q>}
            </div>
          </div>
        );
      })}
      {!all && rows.length > 24 && <button className="btn ghost block" onClick={() => setAll(true)}>{L(`আরও ${N(rows.length - 24)} বল`, `${rows.length - 24} more balls`)}</button>}
    </div>
  );
}
const W_BN2 = { bowled: "বোল্ড", caught: "ক্যাচ", lbw: "এলবিডব্লিউ", stumped: "স্টাম্পড", runout: "রান আউট", hitwicket: "হিট উইকেট", obstruct: "মাঠে বাধা", hittwice: "দুবার বল মারা", timedout: "টাইমড আউট", retiredout: "রিটায়ার্ড আউট" };
const W_TXT = (k, bn) => (bn ? W_BN2[k] || k : { hitwicket: "hit wicket", runout: "run out", lbw: "lbw", obstruct: "obstructing the field", hittwice: "hit the ball twice", timedout: "timed out", retiredout: "retired out" }[k] || k);

// ═════ স্কোর তোলার সময়: কি-প্যাডের ওপরে ছোট প্যানেল (কিছু আটকায় না; না ছুঁলেও চলে) ═════
// mode = "ww" হলে শুধু শটের দিক; "det" হলে পিচ, ব্যাটে কেমন লাগল আর শটের ধরন। প্রতিটা ছোঁয়া সাথে সাথে সেভ।
export function DetailStrip({ mode, d, label, nm, hand, onChange, onMore }) {
  const { L } = useL();
  const has = !!d;
  const batRuns = !d || d.x === "wd" || d.x === "b" || d.x === "lb" ? 0 : d.r || 0;
  const set = (k, v) => onChange({ [k]: d?.[k] === v ? undefined : v });
  if (mode === "ww") {
    return (
      <div className="ds ds-ww">
        <div className="ds-h">{has && batRuns > 0 ? <><i className="bd-ball sm">{label}</i><span>{L(`${nm(d.bat)}: শট কোন দিকে? মাঠে ছুঁয়ে দিন`, `${nm(d.bat)}: tap where it went`)}</span></> : <span className="muted">{L("রান হলে এখানে মাঠে ছুঁয়ে শটের দিক দিন (না দিলেও চলে)", "After a scoring shot, tap its direction here (optional)")}</span>}</div>
        <div className={"ds-field" + (has && batRuns > 0 ? "" : " off")}>
          <Field onTap={has && batRuns > 0 ? (p) => onChange({ sh: p }) : undefined} size={150} labels="min">
            {d?.sh && batRuns > 0 && <><line x1="0" y1="0" x2={d.sh[0] * 100} y2={d.sh[1] * 100} stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" /><circle cx={d.sh[0] * 100} cy={d.sh[1] * 100} r="6" fill="#fde047" /></>}
          </Field>
          {d?.sh && batRuns > 0 && <small className="ds-ok">{L(...ZONES[zoneOf(d.sh)])} ✓</small>}
        </div>
      </div>
    );
  }
  return (
    <div className={"ds ds-det" + (has ? "" : " idle")}>
      <div className="ds-pitch">
        <Pitch onTap={has ? (p) => onChange({ pm: p }) : undefined} hand={hand} mark={d?.pm} size={112} />
      </div>
      <div className="ds-r">
        <div className="ds-h">{has ? <><i className="bd-ball sm">{label}</i><span>{nm(d.bat)}{d.pm ? <small className="ds-ok">{L(...LENGTHS[lenOf(d.pm)].slice(2))} ✓</small> : <small className="muted">{L("পিচে বল কোথায় পড়ল?", "Where did it pitch?")}</small>}</span></> : <span className="muted">{L("প্রতি বলের পর চাইলে এখানে ছুঁয়ে বিবরণ দিন। না দিলেও চলে।", "Optionally tap details here after each ball.")}</span>}</div>
        <div className="ds-q">{Q.map(([k, bn, en]) => <button key={k} type="button" disabled={!has} className={d?.q === k ? "on" : ""} onClick={() => set("q", k)}>{L(bn, en)}</button>)}</div>
        <div className="ds-s">{SHOTS.map(([k, bn, en]) => <button key={k} type="button" disabled={!has || d?.q === "left" || d?.x === "wd"} className={d?.st === k ? "on" : ""} onClick={() => set("st", k)}>{L(bn, en)}</button>)}</div>
        {has && <button className="link ds-more" onClick={onMore}>{L("শটের দিক, হাতছাড়া সুযোগ, মন্তব্য ›", "Direction, missed chance, note ›")}</button>}
      </div>
    </div>
  );
}

// ═════ খেলোয়াড়ের পাতা: আরও পরিসংখ্যান ═════
function useNames(ids) {
  const [n, setN] = useState({});
  const key = [...new Set(ids)].sort().join(",");
  useEffect(() => { const x = key ? key.split(",") : []; if (x.length) lc.players(x).then((ps) => setN(nameMap(ps))).catch(() => {}); }, [key]);
  return (id) => n[id] || "…";
}
const PH = [["pp", "পাওয়ারপ্লে", "Powerplay"], ["mid", "মাঝের ওভার", "Middle overs"], ["death", "শেষের ওভার", "Death overs"]];
const phaseOf = (ov, maxOv, pp) => (pp && ov < pp ? "pp" : maxOv && ov >= maxOv - Math.max(1, Math.round(maxOv * 0.2)) ? "death" : "mid");
const NO_FH = ["runout", "obstruct", "hittwice", "timedout", "retiredout"];

export function PlayerExtra({ id, shown, balls }) {
  const { L, N } = useL();
  const D = useMemo(() => {
    // ── স্কোরকার্ড থেকে (আনা ম্যাচেও): কার বলে আউট, কাকে আউট, ক্যারিয়ারের ধারা ──
    const nem = new Map(), vic = new Map(), prog = [];
    let cr = 0, cw = 0;
    const chron = [...shown].sort((a, b) => new Date(a.m.scheduled_at || a.m.created_at) - new Date(b.m.scheduled_at || b.m.created_at));
    for (const { st } of chron) {
      let r = 0, w = 0, played = false;
      for (const inn of statInns(st)) {
        for (const b of inn.batters) {
          if (b.id === id && (b.b || b.r || b.out)) { r += b.r; played = true; if (b.out?.bowl) nem.set(b.out.bowl, (nem.get(b.out.bowl) || 0) + 1); }
          if (b.out?.bowl === id) { vic.set(b.id, (vic.get(b.id) || 0) + 1); w++; }
        }
        if (inn.bowlers.some((x) => x.id === id && (x.legal || x.r))) played = true;
      }
      if (played) { cr += r; cw += w; prog.push({ r: cr, w: cw }); }
    }
    // ── বল ধরে (শুধু বল-বাই-বল ম্যাচ) ──
    const byM = new Map(); for (const b of balls || []) { if (!byM.has(b.match_id)) byM.set(b.match_id, []); byM.get(b.match_id).push(b); }
    const ph = Object.fromEntries(PH.map(([k]) => [k, { r: 0, b: 0, out: 0, d: 0, f: 0, rc: 0, lg: 0, w: 0 }]));
    const ps = { pace: { r: 0, b: 0, out: 0 }, spin: { r: 0, b: 0, out: 0 } };
    const vh = { R: { rc: 0, lg: 0, w: 0 }, L: { rc: 0, lg: 0, w: 0 } };
    const shots = [], pms = [], q = { n: 0, mid: 0, edge: 0, beat: 0 }, bq = { n: 0, edge: 0, beat: 0 };
    const partners = new Map(); let drops = 0, given = 0, fifty = null, nBall = 0, bf = { b: 0, d: 0, f4: 0, f6: 0 }, bw = { lg: 0, d: 0, f: 0, wd: 0, nb: 0 };
    for (const { m, st } of shown) {
      const rows = (byM.get(m.id) || []).slice().sort((a, b) => a.seq - b.seq);
      for (const inn of statInns(st)) for (const p of inn.parts || []) if ((p.a === id || p.b === id) && p.a && p.b) { const o = p.a === id ? p.b : p.a; const x = partners.get(o) || { r: 0, b: 0, n: 0, best: 0 }; x.r += p.runs; x.b += p.balls; x.n++; x.best = Math.max(x.best, p.runs); partners.set(o, x); }
      for (const inn of statInns(st)) { const me = inn.batters.find((x) => x.id === id); if (me?.b50 && (!fifty || me.b50 < fifty)) fifty = me.b50; }
      if (!rows.length) continue;
      const S = settingsOf(m), pp = ppOvers(S), bs = m.settings?.bs || {}, hands = m.settings?.hand || {};
      const legal = {}, fhN = {};
      for (const row of rows) {
        const d = row.data; if (d?.t !== "b") continue;
        const i = d.i || 1, inn = st.inns[i - 1]; const lg = legal[i] || 0;
        // ফ্রি হিটে বোলারের উইকেট গোনা হয় না; সুপার ওভার বাদ
        const fh = fhN[i] && S.freeHit; fhN[i] = d.x === "nb";
        if (!st.test && i > 2) continue;
        const ov = Math.floor(lg / S.bpo), P = S.format === "test" || i > 2 ? null : phaseOf(ov, inn?.maxOv || S.overs, inn?.pp?.ov ?? pp);
        const isLegal = d.x !== "wd" && d.x !== "nb"; if (isLegal) legal[i] = lg + 1;
        const batR = d.x === "wd" || d.x === "b" || d.x === "lb" ? 0 : d.r || 0;
        const faced = d.x !== "wd";
        const wOk = d.w?.k && !(fh && !NO_FH.includes(d.w.k));
        const outMe = wOk && (d.w.out || d.bat) === id;
        if (d.bat === id) {
          nBall++;
          if (faced) { bf.b++; if (!batR) bf.d++; if (batR === 4 && !d.run) bf.f4++; if (batR === 6 && !d.run) bf.f6++; }
          if (P) { const x = ph[P]; x.r += batR; if (faced) x.b++; if (faced && !batR) x.d++; if ((batR === 4 || batR === 6) && !d.run) x.f++; if (outMe) x.out++; }
          const k = bs[d.bowl]; if (k) { const x = ps[isSpin(k) ? "spin" : "pace"]; x.r += batR; if (faced) x.b++; if (outMe) x.out++; }
          if (d.sh && batR > 0) shots.push({ sh: d.sh, r: batR });
          if (d.q && d.q !== "left") { q.n++; if (d.q === "mid") q.mid++; if (d.q === "edge") q.edge++; if (d.q === "beat" || d.q === "miss") q.beat++; }
          if (d.drop?.k) given++;
        } else if (outMe && P) ph[P].out++;
        if (d.bowl === id) {
          const rc = batR + (d.x === "wd" ? (S.wd ?? 1) + (d.xr || 0) : d.x === "nb" ? (S.nb ?? 1) : 0);
          const wk = wOk && BOWLER_W.has(d.w.k);
          if (isLegal) { bw.lg++; if (!rc) bw.d++; } if ((batR === 4 || batR === 6) && !d.run) bw.f++; if (d.x === "wd") bw.wd++; if (d.x === "nb") bw.nb++;
          if (P) { const x = ph[P]; x.rc += rc; if (isLegal) x.lg++; if (wk) x.w++; }
          const h = hands[d.bat] === "L" ? "L" : "R"; vh[h].rc += rc; if (isLegal) vh[h].lg++; if (wk) vh[h].w++;
          if (d.pm) pms.push({ pm: d.pm, c: dotCol(d), w: !!d.w });
          if (d.q && d.q !== "left") { bq.n++; if (d.q === "edge") bq.edge++; if (d.q === "beat" || d.q === "miss") bq.beat++; }
        }
        if (d.drop?.f === id) drops++;
      }
    }
    return { nem: [...nem].sort((a, b) => b[1] - a[1]).slice(0, 5), vic: [...vic].sort((a, b) => b[1] - a[1]).slice(0, 5), prog, ph, ps, vh, shots, pms, q, bq,
      partners: [...partners].sort((a, b) => b[1].r - a[1].r).slice(0, 5), drops, given, fifty, nBall, bf, bw, vhOn: Object.values(shown).some(({ m }) => Object.values(m.settings?.hand || {}).includes("L")) };
  }, [shown, balls, id]);
  const nm = useNames([...D.nem.map((x) => x[0]), ...D.vic.map((x) => x[0]), ...D.partners.map((x) => x[0])]);
  const f1 = (v) => (v == null || !isFinite(v) ? "–" : N(v.toFixed(1))), f2 = (v) => (v == null || !isFinite(v) ? "–" : N(v.toFixed(2)));
  const ov = (l) => `${Math.floor(l / 6)}${l % 6 ? "." + (l % 6) : ""}`;
  const phBat = PH.filter(([k]) => D.ph[k].b > 0), phBowl = PH.filter(([k]) => D.ph[k].lg > 0);
  const People = ({ list, title, unit }) => list.length ? (
    <div className="card pd-c">
      <div className="pd-h">{title}</div>
      {list.map(([pid, n]) => (
        <button key={pid} className="pd-opp two" onClick={() => lgo(`/local/p/${pid}`)}>
          <Pic kind="player" id={pid} name={nm(pid)} size={28} />
          <span className="pd-opp-n"><b>{nm(pid)}</b></span>
          <span className="pd-opp-v"><b>{N(n)}</b><small className="muted">{unit}</small></span>
        </button>
      ))}
    </div>
  ) : null;
  const P = D.prog, pr = P.length >= 4;
  const maxR = Math.max(1, ...P.map((x) => x.r)), maxW = Math.max(1, ...P.map((x) => x.w));
  const W = 320, H = 120;
  const path = (f, mx) => P.map((x, k) => `${k ? "L" : "M"}${(k * W) / Math.max(1, P.length - 1)} ${H - (f(x) / mx) * (H - 10) - 4}`).join(" ");
  return (
    <div className="pd">
      {pr && (
        <div className="card pd-c">
          <div className="pd-h">{L("ক্যারিয়ারের ধারা", "Career progression")}<span className="pd-key"><i className="r" />{L("রান", "Runs")}{maxW > 1 && <><i className="w" />{L("উইকেট", "Wkts")}</>}</span></div>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="pd-prog">
            <path d={path((x) => x.r, maxR)} className="r" />
            {maxW > 1 && <path d={path((x) => x.w, maxW)} className="w" />}
          </svg>
          <small className="muted">{L(`${N(P.length)} ম্যাচে ${N(P[P.length - 1].r)} রান${P[P.length - 1].w ? `, ${N(P[P.length - 1].w)} উইকেট` : ""}`, `${P[P.length - 1].r} runs${P[P.length - 1].w ? `, ${P[P.length - 1].w} wkts` : ""} in ${P.length} matches`)}</small>
        </div>
      )}
      <People list={D.nem} title={L("যাঁদের বলে বেশি আউট", "Dismissed most by")} unit={L("বার", "times")} />
      <People list={D.vic} title={L("যাঁদের বেশি আউট করেছেন", "Favourite victims")} unit={L("বার", "times")} />
      {D.partners.length > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("সেরা ব্যাটিং সঙ্গী", "Best batting partners")}</div>
          {D.partners.map(([pid, x]) => (
            <button key={pid} className="pd-opp two" onClick={() => lgo(`/local/p/${pid}`)}>
              <Pic kind="player" id={pid} name={nm(pid)} size={28} />
              <span className="pd-opp-n"><b>{nm(pid)}</b><small className="muted">{L(`${N(x.n)} জুটি · সেরা ${N(x.best)}`, `${x.n} stands · best ${x.best}`)}</small></span>
              <span className="pd-opp-v"><b>{N(x.r)}</b><small className="muted">{L("রান", "runs")}</small></span>
            </button>
          ))}
        </div>
      )}
      {(D.bf.b > 0 || D.bw.lg > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("বল ধরে হিসাব", "Ball by ball")}<small className="muted">{L("বল-বাই-বল ম্যাচ থেকে", "from ball-by-ball matches")}</small></div>
          <div className="pd-capg">
            {D.bf.b > 0 && <div><b>{N(Math.round((D.bf.d * 100) / D.bf.b))}%</b><small className="muted">{L("ডট বল খেলেছেন", "Dot balls faced")}</small></div>}
            {D.bf.b > 0 && <div><b>{D.bf.f4 + D.bf.f6 ? f1(D.bf.b / (D.bf.f4 + D.bf.f6)) : "–"}</b><small className="muted">{L("বলে একটা বাউন্ডারি", "Balls per boundary")}</small></div>}
            {D.fifty && <div><b>{N(D.fifty)}</b><small className="muted">{L("বলে দ্রুততম পঞ্চাশ", "Fastest 50 (balls)")}</small></div>}
            {D.bw.lg > 0 && <div><b>{N(Math.round((D.bw.d * 100) / D.bw.lg))}%</b><small className="muted">{L("ডট বল করেছেন", "Dot balls bowled")}</small></div>}
            {D.bw.lg > 0 && <div><b>{D.bw.f ? f1(D.bw.lg / D.bw.f) : "–"}</b><small className="muted">{L("বলে একটা বাউন্ডারি দিয়েছেন", "Balls per boundary conceded")}</small></div>}
            {D.bw.lg > 0 && <div><b>{f2(((D.bw.wd + D.bw.nb) * 6) / D.bw.lg)}</b><small className="muted">{L("ওভারপ্রতি ওয়াইড-নো বল", "Wides+NBs per over")}</small></div>}
          </div>
        </div>
      )}
      {phBat.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ম্যাচের ধাপ ধরে ব্যাটিং", "Batting by phase")}</div>
          {phBat.map(([k, bn, en]) => { const x = D.ph[k]; return (
            <div key={k} className="pd-row">
              <div className="pd-row-t"><span>{L(bn, en)}</span><small className="muted">{L(`${N(x.b)} বল · আউট ${N(x.out)} · ডট ${N(Math.round((x.d * 100) / x.b))}%`, `${x.b} b · out ${x.out} · dots ${Math.round((x.d * 100) / x.b)}%`)}</small></div>
              <div className="pd-bar"><i style={{ width: `${Math.min(100, (x.r * 100) / x.b / 2)}%` }} /><b>{N(x.r)} <small>({L("স্ট্রা.রে.", "SR")} {f1((x.r * 100) / x.b)})</small></b></div>
            </div>
          ); })}
        </div>
      )}
      {phBowl.length > 1 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ম্যাচের ধাপ ধরে বোলিং", "Bowling by phase")}</div>
          {phBowl.map(([k, bn, en]) => { const x = D.ph[k]; const e = (x.rc * 6) / x.lg; return (
            <div key={k} className="pd-row">
              <div className="pd-row-t"><span>{L(bn, en)}</span><small className="muted">{L(`${N(ov(x.lg))} ওভার · ${N(x.w)} উইকেট`, `${ov(x.lg)} ov · ${x.w} wkts`)}</small></div>
              <div className="pd-bar"><i className="g" style={{ width: `${Math.min(100, e * 7)}%` }} /><b>{L("ইকো", "Econ")} {f2(e)}</b></div>
            </div>
          ); })}
        </div>
      )}
      {D.ps.pace.b > 0 && D.ps.spin.b > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("পেস বনাম স্পিন (ব্যাটিং)", "Against pace vs spin")}</div>
          <div className="bd-pvs">{["pace", "spin"].map((t) => { const x = D.ps[t]; return (
            <div key={t} className={"bd-pvs-c pv-" + t}><small>{t === "pace" ? L("পেসের বিপক্ষে", "v pace") : L("স্পিনের বিপক্ষে", "v spin")}</small><b>{N(x.r)}</b><span className="muted">{L(`${N(x.b)} বল · স্ট্রা.রে. ${f1((x.r * 100) / x.b)} · আউট ${N(x.out)}`, `${x.b} b · SR ${f1((x.r * 100) / x.b)} · out ${x.out}`)}</span></div>
          ); })}</div>
        </div>
      )}
      {D.vhOn && D.vh.R.lg > 0 && D.vh.L.lg > 0 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ডানহাতি বনাম বাঁহাতি ব্যাটার (বোলিং)", "Bowling v right/left-handers")}</div>
          <div className="bd-pvs">{["R", "L"].map((h) => { const x = D.vh[h]; return (
            <div key={h} className={"bd-pvs-c pv-" + (h === "R" ? "pace" : "spin")}><small>{h === "R" ? L("ডানহাতির বিপক্ষে", "v RHB") : L("বাঁহাতির বিপক্ষে", "v LHB")}</small><b>{N(x.w)}/{N(x.rc)}</b><span className="muted">{L(`${N(ov(x.lg))} ওভার · ইকো ${f2((x.rc * 6) / x.lg)}`, `${ov(x.lg)} ov · econ ${f2((x.rc * 6) / x.lg)}`)}</span></div>
          ); })}</div>
        </div>
      )}
      {D.q.n >= 6 && (
        <div className="card pd-c">
          <div className="pd-h">{L("ব্যাটিংয়ে নিয়ন্ত্রণ", "Batting control")}</div>
          <div className="pd-capg"><div><b className="w">{N(Math.round((D.q.mid * 100) / D.q.n))}%</b><small className="muted">{L("ঠিকঠাক ব্যাটে", "Middled")}</small></div><div><b>{N(D.q.edge)}</b><small className="muted">{L("এজ", "Edges")}</small></div><div><b className="l">{N(D.q.beat)}</b><small className="muted">{L("বিট বা ফসকেছে", "Beaten/missed")}</small></div></div>
        </div>
      )}
      {D.bq.n >= 6 && (D.bq.edge + D.bq.beat > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("বলে ব্যাটারকে ঝামেলায় ফেলা", "Beating the bat")}</div>
          <div className="pd-capg"><div><b>{N(D.bq.beat)}</b><small className="muted">{L("বার বিট করেছেন", "Times beaten the bat")}</small></div><div><b>{N(D.bq.edge)}</b><small className="muted">{L("বার এজ নিয়েছে", "Edges induced")}</small></div><div><b className="w">{N(Math.round(((D.bq.edge + D.bq.beat) * 100) / D.bq.n))}%</b><small className="muted">{L("বলে ভুল শট", "False-shot %")}</small></div></div>
        </div>
      )}
      {D.shots.length >= 5 && <div className="card pd-c"><Wagon shots={D.shots} title={<div className="pd-h">{L("ক্যারিয়ারের ওয়াগন হুইল", "Career wagon wheel")}<small className="muted">{L(`${N(D.shots.length)} শট`, `${D.shots.length} shots`)}</small></div>} /></div>}
      {D.pms.length >= 6 && (
        <div className="card pd-c">
          <div className="pd-h">{L("বোলিংয়ের পিচ ম্যাপ", "Bowling pitch map")}<small className="muted">{L(`${N(D.pms.length)} বল`, `${D.pms.length} balls`)}</small></div>
          <Pitch dots={D.pms} size={200} />
        </div>
      )}
      {(D.drops > 0 || D.given > 0) && (
        <div className="card pd-c">
          <div className="pd-h">{L("হাতছাড়া সুযোগ", "Missed chances")}</div>
          <div className="pd-capg">{D.drops > 0 && <div><b className="l">{N(D.drops)}</b><small className="muted">{L("ফিল্ডিংয়ে হাতছাড়া", "Chances missed in the field")}</small></div>}{D.given > 0 && <div><b className="w">{N(D.given)}</b><small className="muted">{L("ব্যাটিংয়ে জীবন পেয়েছেন", "Lives given while batting")}</small></div>}</div>
        </div>
      )}
    </div>
  );
}
