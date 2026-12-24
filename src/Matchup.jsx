// ═══════════════════════════════════════════════════════════════
//  ব্যাটার বনাম বোলার: কে কার বলে কত বলে কত রান, কতবার আউট
//  ম্যাচের পরিসংখ্যানে (একটা ম্যাচ) আর খেলোয়াড়ের পাতায় (পুরো ক্যারিয়ার, শুধু বল-বাই-বল ম্যাচ)
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from "react";
import { useL, lc, nameMap, lgo, Pic } from "./Local.jsx";
import { settingsOf, BOWLER_W } from "./cricket.js";

const NO_FH = ["runout", "obstruct", "hittwice", "timedout", "retiredout"];

// list: [{ m, rows }] (rows = সেই ম্যাচের বল, seq ধরে) → Map("bat|bowl" → হিসাব)
export function matchups(list) {
  const out = new Map();
  for (const { m, rows } of list) {
    const S = settingsOf(m);
    const fhN = {};
    for (const row of [...rows].sort((a, b) => a.seq - b.seq)) {
      const d = row.data; if (d?.t !== "b" || !d.bat || !d.bowl) continue;
      const i = d.i || 1;
      const fh = fhN[i] && S.freeHit; fhN[i] = d.x === "nb";
      if (S.format !== "test" && i > 2) continue;   // সুপার ওভার বাদ
      const k = `${d.bat}|${d.bowl}`;
      const x = out.get(k) || { bat: d.bat, bowl: d.bowl, r: 0, b: 0, out: 0, f4: 0, f6: 0, d: 0 };
      const batR = d.x === "wd" || d.x === "b" || d.x === "lb" ? 0 : d.r || 0;
      if (d.x !== "wd") { x.b++; if (!batR) x.d++; }
      x.r += batR;
      if (!d.run && batR === 4) x.f4++;
      if (!d.run && batR === 6) x.f6++;
      if (d.w?.k && BOWLER_W.has(d.w.k) && (d.w.out || d.bat) === d.bat && !(fh && !NO_FH.includes(d.w.k))) x.out++;
      out.set(k, x);
    }
  }
  return out;
}

function useNames(ids) {
  const [n, setN] = useState({});
  const key = [...new Set(ids.filter(Boolean))].sort().join(",");
  useEffect(() => { const x = key ? key.split(",") : []; if (x.length) lc.players(x).then((ps) => setN(nameMap(ps))).catch(() => {}); }, [key]);
  return (id) => n[id] || "…";
}

// সারি: প্রতিপক্ষ, রান (বল), স্ট্রাইক রেট, চার/ছক্কা, আউট; দণ্ড = রান
function Rows({ rows, other, nm, lead }) {
  const { L, N } = useL();
  const max = Math.max(1, ...rows.map((x) => x.r));
  return (
    <div className="mu-rows">
      <div className="mu-hd"><span>{lead}</span><span>{L("রান (বল)", "R (B)")}</span><span>{L("স্ট্রা. রে.", "SR")}</span><span>{L("৪/৬", "4/6")}</span><span>{L("আউট", "Out")}</span></div>
      {rows.map((x) => {
        const id = x[other];
        return (
          <button key={id} className={"mu-row" + (x.out ? " out" : "")} onClick={() => lgo(`/local/p/${id}`)}>
            <span className="mu-who"><Pic kind="player" id={id} name={nm(id)} size={26} /><b>{nm(id)}</b></span>
            <span className="mu-rb"><b>{N(x.r)}</b><small> ({N(x.b)})</small></span>
            <span className="mu-sr">{x.b ? N(((x.r * 100) / x.b).toFixed(0)) : "–"}</span>
            <span className="mu-fs">{N(x.f4)}/{N(x.f6)}</span>
            <span className="mu-o">{x.out ? <i>{x.out > 1 ? N(x.out) : ""}W</i> : <em>–</em>}</span>
            <span className="mu-bar"><i style={{ width: `${(x.r * 100) / max}%` }} /><s style={{ width: `${(x.d * 100) / Math.max(1, x.b)}%` }} /></span>
          </button>
        );
      })}
    </div>
  );
}

// ── একটা ম্যাচ: ব্যাটার বা বোলার বেছে নিয়ে মুখোমুখি ──
export function MatchMatchups({ m, st, balls, nm }) {
  const { L, N } = useL();
  const map = useMemo(() => matchups([{ m, rows: balls || [] }]), [m, balls]);
  const [mode, setMode] = useState("bat");
  const all = [...map.values()];
  // ব্যাটার: রান ধরে; বোলার: উইকেট, তারপর বল
  const people = useMemo(() => {
    const agg = new Map();
    for (const x of all) {
      const id = mode === "bat" ? x.bat : x.bowl;
      const a = agg.get(id) || { id, r: 0, b: 0, out: 0 };
      a.r += x.r; a.b += x.b; a.out += x.out; agg.set(id, a);
    }
    return [...agg.values()].sort((p, q) => (mode === "bat" ? q.r - p.r || q.b - p.b : q.out - p.out || q.b - p.b));
  }, [map, mode]);
  const [sel, setSel] = useState(null);
  const cur = people.find((p) => p.id === sel) || people[0];
  if (!all.length || !cur) return null;
  const rows = all.filter((x) => (mode === "bat" ? x.bat : x.bowl) === cur.id).sort((p, q) => q.b - p.b);
  void st;
  return (
    <div className="card mu">
      <div className="mu-h"><b>{L("ব্যাটার বনাম বোলার", "Batter vs bowler")}</b>
        <div className="seg mu-seg"><button className={mode === "bat" ? "on" : ""} onClick={() => { setMode("bat"); setSel(null); }}>{L("ব্যাটার ধরে", "By batter")}</button><button className={mode === "bowl" ? "on" : ""} onClick={() => { setMode("bowl"); setSel(null); }}>{L("বোলার ধরে", "By bowler")}</button></div>
      </div>
      <div className="lc-chips mu-chips">
        {people.map((p) => <button key={p.id} className={"chip" + (p.id === cur.id ? " on" : "")} onClick={() => setSel(p.id)}>{nm(p.id)}<small>{mode === "bat" ? ` ${N(p.r)}` : ` ${N(p.out)}/${N(p.r)}`}</small></button>)}
      </div>
      <div className="mu-sum muted">{mode === "bat"
        ? L(`${nm(cur.id)}: ${N(cur.r)} রান, ${N(cur.b)} বল · কোন বোলারের বিপক্ষে কেমন`, `${nm(cur.id)}: ${cur.r} off ${cur.b} · against each bowler`)
        : L(`${nm(cur.id)}: ${N(cur.out)} উইকেট, ${N(cur.r)} রান · কোন ব্যাটারের বিপক্ষে কেমন`, `${nm(cur.id)}: ${cur.out} wkts, ${cur.r} runs · against each batter`)}</div>
      <Rows rows={rows} other={mode === "bat" ? "bowl" : "bat"} nm={nm} lead={mode === "bat" ? L("বোলার", "Bowler") : L("ব্যাটার", "Batter")} />
      <div className="mu-key muted"><span><i className="r" />{L("রান", "Runs")}</span><span><i className="d" />{L("ডট বলের ভাগ", "Dot-ball share")}</span></div>
    </div>
  );
}

// ── খেলোয়াড়ের ক্যারিয়ার: ব্যাটার হিসেবে কোন বোলারের বিপক্ষে, বোলার হিসেবে কোন ব্যাটারের বিপক্ষে ──
export function PlayerMatchups({ id, shown, balls }) {
  const { L, N } = useL();
  const map = useMemo(() => {
    const byM = new Map();
    for (const b of balls || []) { if (!byM.has(b.match_id)) byM.set(b.match_id, []); byM.get(b.match_id).push(b); }
    return matchups(shown.filter(({ m }) => byM.has(m.id)).map(({ m }) => ({ m, rows: byM.get(m.id) })));
  }, [shown, balls]);
  const asBat = [...map.values()].filter((x) => x.bat === id && x.b > 0).sort((p, q) => q.b - p.b).slice(0, 8);
  const asBowl = [...map.values()].filter((x) => x.bowl === id && x.b > 0).sort((p, q) => q.b - p.b).slice(0, 8);
  const nm = useNames([...asBat.map((x) => x.bowl), ...asBowl.map((x) => x.bat)]);
  const [mode, setMode] = useState(null);
  const md = mode || (asBat.length >= asBowl.length ? "bat" : "bowl");
  if (!asBat.length && !asBowl.length) return null;
  const rows = md === "bat" ? asBat : asBowl;
  return (
    <div className="card pd-c mu">
      <div className="mu-h"><b>{L("মুখোমুখি", "Head to head")}</b>
        {asBat.length > 0 && asBowl.length > 0 && <div className="seg mu-seg"><button className={md === "bat" ? "on" : ""} onClick={() => setMode("bat")}>{L("ব্যাটিংয়ে", "Batting")}</button><button className={md === "bowl" ? "on" : ""} onClick={() => setMode("bowl")}>{L("বোলিংয়ে", "Bowling")}</button></div>}
      </div>
      <div className="mu-sum muted">{md === "bat" ? L("যেসব বোলারের সবচেয়ে বেশি বল খেলেছেন", "Bowlers faced most") : L("যেসব ব্যাটারকে সবচেয়ে বেশি বল করেছেন", "Batters bowled to most")}{L(` · ${N(rows.length)} জন`, ` · ${rows.length}`)}</div>
      <Rows rows={rows} other={md === "bat" ? "bowl" : "bat"} nm={nm} lead={md === "bat" ? L("বোলার", "Bowler") : L("ব্যাটার", "Batter")} />
    </div>
  );
}
