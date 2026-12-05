// ═══════════════════════════════════════════════════════════════
//  বলের পূর্ণ বিবরণ (ঐচ্ছিক, আন্তর্জাতিক স্কোরিংয়ের ধাঁচে)
//  · পিচ ম্যাপ: বল কোথায় পড়ল (pm = [x, d]; x = স্টাম্প থেকে আড়াআড়ি মিটার, ডানে ধনাত্মক; d = ব্যাটারের স্টাম্প থেকে মিটার)
//  · ব্যাটে কেমন লাগল (q), শটের ধরন (st), শটের দিক (sh), হাতছাড়া সুযোগ (drop), মন্তব্য (note)
//  · ব্যাটার ডানহাতি না বাঁহাতি, বোলারের ধরন: ম্যাচের settings.hand / settings.bs-এ একবারই
//  ছবি: পিচ ম্যাপ, লেংথ আর লাইন ধরে হিসাব, শট ধরে রান, ব্যাটিংয়ে নিয়ন্ত্রণ, পেস বনাম স্পিন
// ═══════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { useL } from "./Local.jsx";
import { Field, ZONES, zoneOf } from "./matchViz.jsx";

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
              <div key={x.t} className={"bd-pvs-c " + x.t}>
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
