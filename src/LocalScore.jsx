// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: নতুন ম্যাচ খোলা (দল → নিয়ম → টস → একাদশ) আর মাঠ থেকে বল-বাই-বল স্কোর তোলা
//  প্রতিটা বল lc_balls-এ এক সারি; হিসাব cricket.js-এর compute() থেকে। আগের বল মুছলে সব নিজে থেকে ঠিক হয়।
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from "react";
import { sb, Loading } from "./App.jsx";
import { compute, summaryOf, resultText, battingSide, settingsOf, W_BN } from "./cricket.js";
import { lc, lgo, useL, nameMap, sideName, RulesForm, ballCls, PersonPicker, Pic, useFx, FxOverlay, SoundBtn } from "./Local.jsx";
import { fxOf, play } from "./lcFx.js";

const okr = ({ data, error }) => { if (error) throw error; return data; };
const buzz = () => { try { navigator.vibrate?.(12); } catch { /* ignore */ } };

function Head({ title, back }) {
  return (
    <div className="lc-head">
      <button className="lc-back" onClick={back || (() => (history.state?.inApp ? history.back() : lgo("/local")))} aria-label="back">←</button>
      <div className="lc-head-t"><h1 className="lc-h1">{title}</h1></div>
    </div>
  );
}

// ── দল বাছাই: আমার দল, কোড দিয়ে, বা নতুন নাম ──
function TeamPick({ label, value, onChange, exclude, mine, toast }) {
  const { L } = useL();
  const [mode, setMode] = useState(null);
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const opts = mine.filter((t) => t.id !== exclude);
  if (value) {
    return (
      <div className="card lc-pick-done"><small className="muted">{label}</small><b>{value.name}</b><button className="link" onClick={() => onChange(null)}>{L("বদলান", "Change")}</button></div>
    );
  }
  async function submit(e) {
    e.preventDefault();
    if (!v.trim()) return;
    setBusy(true);
    try {
      const t = mode === "code" ? await lc.teamByCode(v) : await lc.newTeam(v);
      if (!t) toast(L("এই কোডে কোনো দল নেই", "No team with this code"), 3000);
      else if (t.id === exclude) toast(L("একই দল দুবার নয়", "Pick a different team"), 2500);
      else { onChange(t); setV(""); setMode(null); }
    } catch { toast(L("হলো না, আবার চেষ্টা করুন", "Try again"), 3000); }
    setBusy(false);
  }
  return (
    <div className="card lc-pad lc-pick">
      <b>{label}</b>
      {opts.length > 0 && <div className="lc-chips wrap">{opts.map((t) => <button key={t.id} className="chip" onClick={() => onChange(t)}>{t.name}</button>)}</div>}
      <div className="lc-chips wrap">
        <button className={"chip" + (mode === "new" ? " on" : "")} onClick={() => setMode("new")}>+ {L("নতুন দল", "New team")}</button>
        <button className={"chip" + (mode === "code" ? " on" : "")} onClick={() => setMode("code")}>{L("দলের কোড দিয়ে", "By team code")}</button>
      </div>
      {mode && (
        <form className="lc-inline" onSubmit={submit}>
          <input autoFocus value={v} onChange={(e) => setV(mode === "code" ? e.target.value.toUpperCase() : e.target.value)} placeholder={mode === "code" ? L("দলের কোড", "Team code") : L("দলের নাম", "Team name")} maxLength={60} />
          <button className="btn" disabled={busy}>{busy ? "…" : L("ঠিক আছে", "OK")}</button>
        </form>
      )}
    </div>
  );
}

// ── টস ──
function TossStep({ m, toss, setToss }) {
  const { L } = useL();
  return (
    <div className="card lc-pad">
      <b>{L("টস জিতেছে কে?", "Who won the toss?")}</b>
      <div className="lc-two">{["a", "b"].map((s) => <button key={s} className={"btn " + (toss.won === s ? "" : "ghost")} onClick={() => setToss({ ...toss, won: s })}>{sideName(m, s)}</button>)}</div>
      {toss.won && (
        <>
          <b className="lc-mt">{L("কী নিল?", "Chose to")}</b>
          <div className="lc-two">
            <button className={"btn " + (toss.chose === "bat" ? "" : "ghost")} onClick={() => setToss({ ...toss, chose: "bat" })}>{L("ব্যাটিং", "Bat")}</button>
            <button className={"btn " + (toss.chose === "bowl" ? "" : "ghost")} onClick={() => setToss({ ...toss, chose: "bowl" })}>{L("বোলিং", "Bowl")}</button>
          </div>
        </>
      )}
    </div>
  );
}

// ── একাদশ: দলের খেলোয়াড় থেকে বাছাই, নতুন নামও যোগ ──
function XiStep({ team, side, xi, setXi, need, toast }) {
  const { L, N } = useL();
  const [mem, setMem] = useState(null);
  const [canTeam, setCanTeam] = useState(false);
  const sel = xi[side] || [];
  useEffect(() => {
    lc.members(team.id).then((r) => {
      setMem(r);
      // প্রথমবার: দলে খেলোয়াড় দরকারের সমান বা কম হলে সবাইকে বেছে রাখা
      if (!xi[side]?.length && r.length && r.length <= need) setXi((x) => ({ ...x, [side]: r.map((p) => p.id) }));
    }).catch(() => setMem([]));
    lc.can("team", team.id, "admin").then(setCanTeam);
  }, [team.id]);
  const toggle = (id) => setXi((x) => ({ ...x, [side]: sel.includes(id) ? sel.filter((y) => y !== id) : [...sel, id] }));
  // নতুন খেলোয়াড়: খেলা কখনে নিবন্ধিত হলে তাঁর নিজের সারি (ক্যারিয়ার তাঁর প্রোফাইলে), নইলে শুধু নাম
  async function addP(getP) {
    try {
      const p = await getP();
      if (canTeam) await lc.addMember(team.id, p.id).catch(() => {});
      setMem((m) => (m || []).some((x) => x.id === p.id) ? m : [...(m || []), p]);
      setXi((x) => ({ ...x, [side]: (x[side] || []).includes(p.id) ? x[side] : [...(x[side] || []), p.id] }));
    } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }
  return (
    <div className="card lc-pad">
      <div className="lc-row-b"><b>{team.name}</b><small className={sel.length === need ? "lc-ok" : "muted"}>{N(sel.length)}/{N(need)} {L("জন", "")}</small></div>
      {mem === null ? <Loading /> : (
        <div className="lc-xi">
          {mem.map((p) => <button key={p.id} className={"lc-xi-p" + (sel.includes(p.id) ? " on" : "")} onClick={() => toggle(p.id)}>{p.name}</button>)}
        </div>
      )}
      <div className="lc-mt"><PersonPicker onPick={(x) => addP(() => lc.rpc("lc_player_for_user", { p_user: x.user_id }))} onName={(n) => addP(() => lc.newPlayer(n))}
        exclude={(mem || []).map((p) => p.id).concat((mem || []).map((p) => p.user_id).filter(Boolean))} placeholder={L("আরও খেলোয়াড়: নাম লিখুন", "More players: type a name")} /></div>
    </div>
  );
}

// ═════════ নতুন একক ম্যাচ ═════════
export function NewMatch({ user, goProfile, toast }) {
  const { L } = useL();
  const [step, setStep] = useState(0);
  const [mine, setMine] = useState([]);
  const [a, setA] = useState(null), [b, setB] = useState(null);
  const [rules, setRules] = useState({ overs: 10, players: 11, ball: "tape" });
  const [venue, setVenue] = useState("");
  const [toss, setToss] = useState({});
  const [xi, setXi] = useState({ a: [], b: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) lc.mine().then((r) => setMine([...new Map([...(r?.teams || []), ...(r?.my_teams || [])].map((t) => [t.id, t])).values()])).catch(() => {}); }, [user?.id]);
  if (!user) return <><Head title={L("নতুন ম্যাচ", "New match")} /><div className="sec"><div className="card lc-need"><button className="btn block" onClick={goProfile}>{L("আগে লগইন করুন", "Log in first")}</button></div></div></>;
  const S = settingsOf({ settings: rules });
  const pseudo = { a, b };
  const steps = [L("দল", "Teams"), L("নিয়ম", "Rules"), L("টস", "Toss"), L("একাদশ", "Playing XI")];
  const ok = [a && b, true, toss.won && toss.chose, xi.a.length >= 2 && xi.b.length >= 2][step];
  async function create() {
    setBusy(true);
    try {
      const m = okr(await sb.from("lc_matches").insert({ team_a: a.id, team_b: b.id, settings: rules, venue: venue.trim() || null, toss, xi, status: "live", scheduled_at: new Date().toISOString() }).select("id").single());
      lgo(`/local/m/${m.id}/score`, true);
    } catch { toast(L("ম্যাচ খোলা গেল না", "Couldn't create the match"), 3000); setBusy(false); }
  }
  return (
    <>
      <Head title={L("নতুন ম্যাচ", "New match")} back={step ? () => setStep(step - 1) : undefined} />
      <div className="lc-steps">{steps.map((s, k) => <span key={k} className={k === step ? "on" : k < step ? "done" : ""}>{s}</span>)}</div>
      <div className="sec">
        {step === 0 && (
          <>
            <TeamPick label={L("প্রথম দল", "Team 1")} value={a} onChange={setA} exclude={b?.id} mine={mine} toast={toast} />
            <div className="lc-vs">{L("বনাম", "vs")}</div>
            <TeamPick label={L("দ্বিতীয় দল", "Team 2")} value={b} onChange={setB} exclude={a?.id} mine={mine} toast={toast} />
          </>
        )}
        {step === 1 && (
          <div className="card lc-pad">
            <RulesForm value={rules} onChange={setRules} />
            <label className="field lc-mt"><span>{L("মাঠ (ঐচ্ছিক)", "Ground (optional)")}</span><input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={60} /></label>
          </div>
        )}
        {step === 2 && <TossStep m={pseudo} toss={toss} setToss={setToss} />}
        {step === 3 && (
          <>
            <XiStep team={a} side="a" xi={xi} setXi={setXi} need={S.players} toast={toast} />
            <div className="lc-mt" />
            <XiStep team={b} side="b" xi={xi} setXi={setXi} need={S.players} toast={toast} />
          </>
        )}
        <button className="btn block lc-mt lc-cta" disabled={!ok || busy} onClick={() => (step < 3 ? setStep(step + 1) : create())}>
          {busy ? "…" : step < 3 ? L("পরের ধাপ", "Next") : L("খেলা শুরু করুন", "Start the match")}
        </button>
      </div>
    </>
  );
}

// ═════════ সূচিতে থাকা (টুর্নামেন্টের) ম্যাচ শুরু: টস আর একাদশ ═════════
export function StartMatch({ id, toast }) {
  const { L } = useL();
  const [m, setM] = useState(null);
  const [step, setStep] = useState(0);
  const [toss, setToss] = useState({});
  const [xi, setXi] = useState({ a: [], b: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => { lc.match(id).then((x) => { setM(x || false); if (x?.toss) setToss(x.toss); if (x?.xi?.a) setXi({ a: x.xi.a || [], b: x.xi.b || [] }); }).catch(() => setM(false)); }, [id]);
  if (m === null) return <Loading />;
  if (!m) return <div className="sec"><div className="card empty">{L("ম্যাচটি পাওয়া যায়নি", "Match not found")}</div></div>;
  const S = settingsOf(m);
  const ok = step === 0 ? toss.won && toss.chose : xi.a.length >= 2 && xi.b.length >= 2;
  async function start() {
    setBusy(true);
    try { okr(await sb.from("lc_matches").update({ toss, xi, status: "live", updated_at: new Date().toISOString() }).eq("id", id)); lgo(`/local/m/${id}/score`, true); }
    catch { toast(L("শুরু করা গেল না", "Couldn't start"), 3000); setBusy(false); }
  }
  return (
    <>
      <Head title={`${m.a?.name} ${L("বনাম", "vs")} ${m.b?.name}`} back={step ? () => setStep(0) : undefined} />
      <div className="sec">
        {step === 0 ? <TossStep m={m} toss={toss} setToss={setToss} /> : (
          <>
            <XiStep team={m.a} side="a" xi={xi} setXi={setXi} need={S.players} toast={toast} />
            <div className="lc-mt" />
            <XiStep team={m.b} side="b" xi={xi} setXi={setXi} need={S.players} toast={toast} />
          </>
        )}
        <button className="btn block lc-mt lc-cta" disabled={!ok || busy} onClick={() => (step === 0 ? setStep(1) : start())}>{busy ? "…" : step === 0 ? L("পরের ধাপ", "Next") : L("খেলা শুরু করুন", "Start the match")}</button>
      </div>
    </>
  );
}

// ═════════ স্কোর তোলা ═════════
export function ScorePage({ id, user, goProfile, toast }) {
  const { L, N, lang } = useL();
  const [m, setM] = useState(null);
  const [balls, setBalls] = useState(null);
  const [names, setNames] = useState({});
  const [can, setCan] = useState(null);
  const [sel, setSel] = useState({});
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fx, fire] = useFx();
  const load = async () => {
    const [mm, bb] = await Promise.all([lc.match(id), lc.balls(id)]);
    setM(mm || false); setBalls(bb || []);
    if (mm) lc.players([...(mm.xi?.a || []), ...(mm.xi?.b || [])]).then((ps) => setNames(nameMap(ps)));
  };
  useEffect(() => { load().catch(() => setM(false)); if (user) lc.can("match", id).then(setCan); else setCan(false); }, [id, user?.id]);
  // অন্য স্কোরারের বল (একাধিক ফোনে স্কোর তুললে) আর ফোনে ফিরে এলে নতুন করে
  useEffect(() => { const f = () => { if (!document.hidden && !busy) lc.balls(id).then(setBalls).catch(() => {}); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [id, busy]);
  const st = useMemo(() => (m && balls ? compute(m, balls) : null), [m, balls]);
  if (m === null || can === null || !st) return <Loading />;
  if (!m) return <div className="sec"><div className="card empty">{L("ম্যাচটি পাওয়া যায়নি", "Match not found")}</div></div>;
  if (!user) return <div className="sec"><div className="card lc-need"><button className="btn block" onClick={goProfile}>{L("স্কোর তুলতে লগইন করুন", "Log in to score")}</button></div></div>;
  if (!can) return <div className="sec"><div className="card empty">{L("এই ম্যাচের স্কোর তোলার অনুমতি আপনার নেই। ম্যাচের অ্যাডমিন আপনাকে স্কোরার করতে পারেন।", "You can't score this match. Ask its admin to add you as a scorer.")}<button className="btn ghost block lc-mt" onClick={() => lgo(`/local/m/${id}`, true)}>{L("ম্যাচ দেখুন", "View match")}</button></div></div>;

  const nm = (pid) => names[pid] || "…";
  const cur = st.cur;
  const i = cur.i || 1;
  const bs = st.inns[i - 1]?.bat || battingSide(m, i);
  const fs = bs === "a" ? "b" : "a";
  const inn = st.inns[i - 1];
  const batXI = m.xi?.[bs] || [], bowlXI = m.xi?.[fs] || [];
  const striker = sel.striker !== undefined ? sel.striker : cur.striker;
  const ns = sel.ns !== undefined ? sel.ns : cur.ns;
  const bowler = sel.bowler !== undefined ? sel.bowler : cur.bowler;
  const outIds = new Set((inn?.batters || []).filter((b) => b.out).map((b) => b.id));
  const freeBat = batXI.filter((p) => !outIds.has(p) && p !== striker && p !== ns);

  async function saveSummary(newBalls) {
    const ns2 = compute(m, newBalls);
    const done = !!ns2.cur.over;
    const patch = { summary: { ...summaryOf(m, ns2) }, status: done ? "done" : "live", result: ns2.result || null, updated_at: new Date().toISOString() };
    await sb.from("lc_matches").update(patch).eq("id", id);
    if (done !== (m.status === "done")) setM((x) => ({ ...x, status: patch.status }));
  }
  async function push(data) {
    if (busy) return;
    buzz();
    const seq = (balls[balls.length - 1]?.seq || 0) + 1;
    const row = { seq, data: { i, ...data } };
    const next = [...balls, row];
    setBalls(next); setSel({}); setSheet(null); setBusy(true);
    const k = fxOf(row.data);
    if (k) fire(k);
    if (compute(m, next).cur.over) setTimeout(() => fire("win"), 900);
    const { error } = await sb.from("lc_balls").insert({ match_id: id, seq, data: row.data });
    if (error) {
      toast(L("সেভ হয়নি। নেট দেখে আবার চেষ্টা করুন।", "Not saved. Check the connection and retry."), 3500);
      setBalls(await lc.balls(id).catch(() => balls));
    } else saveSummary(next).catch(() => {});
    setBusy(false);
  }
  const ball = (ev) => push({ t: "b", bat: striker, ns: ns || null, bowl: bowler, r: 0, ...ev });
  async function undo() {
    const last = balls[balls.length - 1];
    if (!last || busy) return;
    buzz();
    const next = balls.slice(0, -1);
    setBalls(next); setSel({}); setBusy(true);
    play("undo");
    const { error } = await sb.from("lc_balls").delete().eq("match_id", id).eq("seq", last.seq);
    if (error) { toast(L("মোছা গেল না", "Couldn't undo"), 3000); setBalls(await lc.balls(id).catch(() => balls)); }
    else saveSummary(next).catch(() => {});
    setBusy(false);
  }

  // ── শেষ ──
  if (cur.over) {
    const res = st.result ? resultText(st.result, (s) => sideName(m, s), lang) : L("ম্যাচ শেষ", "Match over");
    return (
      <>
        <Head title={L("ম্যাচ শেষ", "Match over")} />
        <div className="sec">
          <div className="card lc-pad lc-final">
            {st.inns.map((x) => <div key={x.i} className="lc-now-r"><span>{sideName(m, x.bat)}</span><b>{N(x.runs)}/{N(x.wkts)}</b><small className="muted">({N(x.oversTxt)})</small></div>)}
            <p className="lc-res">{res}</p>
          </div>
          <button className="btn block lc-mt" onClick={() => lgo(`/local/m/${id}`, true)}>{L("স্কোরকার্ড দেখুন", "View scorecard")}</button>
          <button className="btn ghost block lc-mt" onClick={undo}>{L("শেষ বলটা মুছুন", "Undo last ball")}</button>
        </div>
      </>
    );
  }

  // ── বাছাই: ব্যাটার, বোলার ──
  let pick = null;
  if (!striker) pick = { title: cur.needOpeners ? L("স্ট্রাইকে কে?", "Who's on strike?") : L("নতুন ব্যাটার (স্ট্রাইকে)", "New batter (on strike)"), list: freeBat, set: (p) => setSel({ ...sel, striker: p }) };
  else if (!ns && !cur.alone) pick = { title: cur.needOpeners ? L("নন-স্ট্রাইকার কে?", "Non-striker?") : L("নতুন ব্যাটার", "New batter"), list: freeBat, set: (p) => setSel({ ...sel, ns: p }) };
  else if (!bowler) pick = { title: L("এই ওভার বল করবেন কে?", "Who bowls this over?"), list: bowlXI.filter((p) => !(cur.needBowler && p === cur.lastBowler && inn && inn.legal % st.S.bpo === 0 && inn.legal > 0)), set: (p) => setSel({ ...sel, bowler: p }) };

  const bw = inn?.bowlers.find((x) => x.id === bowler);
  return (
    <>
      <FxOverlay fx={fx} />
      <div className="lc-topbar"><button className="lc-back" onClick={() => lgo(`/local/m/${id}`)} aria-label="back">←</button><span className="lc-topbar-t">{sideName(m, "a")} {L("বনাম", "vs")} {sideName(m, "b")}</span><SoundBtn /></div>
      <div className="lc-board lc-board-score">
        <div className="lc-board-k"><span className="lc-pill live">{L("স্কোর তুলছেন", "SCORING")}</span><span>{i === 1 ? L("প্রথম ইনিংস", "1st innings") : L("দ্বিতীয় ইনিংস", "2nd innings")}</span></div>
        <div className="lc-sc-main">
          <Pic kind="team" id={bs === "a" ? m.team_a : m.team_b} name={sideName(m, bs)} size={44} />
          <div className="lc-sc-num"><small>{sideName(m, bs)}</small><b>{N(inn?.runs || 0)}<em>/{N(inn?.wkts || 0)}</em></b></div>
          <div className="lc-sc-ov"><b>{N(inn?.oversTxt || "0")}</b><small>{st.S.overs ? L(`${N(st.S.overs)} ওভারের`, `of ${st.S.overs}`) : L("ওভার", "overs")}</small></div>
        </div>
        <div className="lc-board-st">
          {cur.need != null ? L(`জিততে ${N(cur.need)} রান, ${N(cur.ballsLeft)} বলে`, `Need ${cur.need} from ${cur.ballsLeft}`)
            : i === 2 && cur.needOpeners && st.inns[0] ? L(`লক্ষ্য ${N(st.inns[0].runs + 1)}`, `Target ${st.inns[0].runs + 1}`)
            : inn?.legal ? L(`রান রেট ${N(inn.rr.toFixed(2))}`, `Run rate ${inn.rr.toFixed(2)}`) : ""}
          {cur.freeHit && <span className="lc-fh">{L("ফ্রি হিট", "Free hit")}</span>}
        </div>
      </div>
      <div className="sec">
        <div className="card lc-now lc-now2">
          {[striker, ns].filter(Boolean).map((pid) => {
            const b = inn?.batters.find((x) => x.id === pid);
            return (
              <div key={pid} className={"lc-now2-r" + (pid === striker ? " on" : "")}>
                <Pic kind="player" id={pid} name={nm(pid)} size={34} />
                <span className="lc-now2-n">{nm(pid)}{pid === striker && <i className="lc-strike" />}</span>
                <b>{N(b?.r || 0)}</b><small className="muted">({N(b?.b || 0)})</small>
              </div>
            );
          })}
          {bowler && (
            <div className="lc-now2-r bowl">
              <Pic kind="player" id={bowler} name={nm(bowler)} size={34} />
              <span className="lc-now2-n">{nm(bowler)}</span>
              <b>{N(bw?.w || 0)}-{N(bw?.r || 0)}</b><small className="muted">({N(bw?.oversTxt || "0")})</small>
            </div>
          )}
          <div className="lc-over lc-over-big">{(cur.overBalls || []).map((x, k) => <i key={k} className={ballCls(x)}>{x === "0" ? "•" : x}</i>)}{Array.from({ length: Math.max(0, st.S.bpo - (cur.overBalls || []).filter((x) => !/wd|nb/.test(x)).length) }).map((_, k) => <i key={"e" + k} className="empty" />)}</div>
        </div>
      </div>
      {pick ? (
        <div className="sec">
          <div className="card lc-pad">
            <b>{pick.title}</b>
            <div className="lc-xi lc-xi-ph">{pick.list.map((p) => <button key={p} className="lc-xi-p" onClick={() => pick.set(p)}><Pic kind="player" id={p} name={nm(p)} size={28} />{nm(p)}</button>)}</div>
            {!pick.list.length && <p className="muted lc-note">{L("বাছাই করার মতো কেউ নেই। দরকার হলে ইনিংস শেষ করুন।", "No one left to pick.")}</p>}
            {balls.length > 0 && <button className="btn ghost block lc-mt" onClick={undo}>{L("শেষ বলটা মুছুন", "Undo last ball")}</button>}
            {!pick.list.length && <button className="btn ghost block lc-mt" onClick={() => push({ t: "end" })}>{L("ইনিংস শেষ করুন", "End innings")}</button>}
          </div>
        </div>
      ) : (
        <div className="lc-pad-grid">
          {[0, 1, 2, 3, 4, 6].map((r) => <button key={r} className={"lc-k" + (r === 4 ? " four" : r === 6 ? " six" : "")} disabled={busy} onClick={() => ball({ r })}>{r === 0 ? "•" : N(r)}</button>)}
          <button className="lc-k ex" onClick={() => setSheet("wd")}>{L("ওয়াইড", "Wd")}</button>
          <button className="lc-k ex" onClick={() => setSheet("nb")}>{L("নো-বল", "Nb")}</button>
          <button className="lc-k ex" onClick={() => setSheet("b")}>{L("বাই", "B")}</button>
          <button className="lc-k ex" onClick={() => setSheet("lb")}>{L("লেগ বাই", "Lb")}</button>
          <button className="lc-k out" onClick={() => setSheet("w")}>{L("আউট", "Out")}</button>
          <button className="lc-k sm" disabled={!balls.length || busy} onClick={undo}>{L("মুছুন", "Undo")}</button>
          <button className="lc-k wide2" onClick={() => setSheet("more")}>{L("আরও", "More")}</button>
        </div>
      )}
      {sheet && <ScoreSheet kind={sheet} onClose={() => setSheet(null)} ball={ball} push={push} nm={nm} striker={striker} ns={ns} bowler={bowler} bowlXI={bowlXI} S={st.S}
        changeBowler={() => { setSel({ ...sel, bowler: null }); setSheet(null); }}
        abandon={async () => { await sb.from("lc_matches").update({ status: "abandoned", updated_at: new Date().toISOString() }).eq("id", id); lgo(`/local/m/${id}`, true); }} />}
    </>
  );
}

// ── অতিরিক্ত রান, আউট আর অন্যান্য ──
function ScoreSheet({ kind, onClose, ball, push, nm, striker, ns, bowler, bowlXI, S, changeBowler, abandon }) {
  const { L, N } = useL();
  const [bye, setBye] = useState(false);
  const [wk, setWk] = useState(null);
  const [f, setF] = useState(null);
  const [who, setWho] = useState(striker);
  const [ran, setRan] = useState(0);
  const [confirm, setConfirm] = useState(null);
  const Row = ({ opts, onPick, fmt }) => <div className="lc-xi">{opts.map((o) => <button key={o} className="lc-xi-p" onClick={() => onPick(o)}>{fmt ? fmt(o) : N(o)}</button>)}</div>;
  let body;
  if (kind === "wd") body = <><b>{L(`ওয়াইড (${N(S.wd)} রান)। সাথে দৌড়ে বা বাউন্ডারিতে আরও কত?`, `Wide. Extra runs?`)}</b><Row opts={[0, 1, 2, 3, 4]} onPick={(n) => ball({ x: "wd", xr: n })} /></>;
  else if (kind === "nb") body = (
    <>
      <b>{L(`নো-বল (${N(S.nb)} রান)। ব্যাট থেকে কত রান?`, "No-ball. Runs off the bat?")}</b>
      <label className="lc-sw"><input type="checkbox" checked={bye} onChange={(e) => setBye(e.target.checked)} />{L("রান ব্যাট থেকে নয় (বাই/লেগ বাই)", "Runs were byes")}</label>
      <Row opts={[0, 1, 2, 3, 4, 6]} onPick={(n) => ball(bye ? { x: "nb", xr: n } : { x: "nb", r: n })} />
    </>
  );
  else if (kind === "b" || kind === "lb") body = <><b>{kind === "b" ? L("বাই: কত রান?", "Byes: how many?") : L("লেগ বাই: কত রান?", "Leg byes: how many?")}</b><Row opts={[1, 2, 3, 4]} onPick={(n) => ball({ x: kind, xr: n })} /></>;
  else if (kind === "w") {
    const kinds = ["bowled", "caught", "lbw", "runout", "stumped", "hitwicket", "retiredout", "obstruct", "hittwice", "timedout"];
    const needF = wk === "caught" || wk === "stumped" || wk === "runout";
    const needWho = wk === "runout" || wk === "obstruct" || wk === "retiredout" || wk === "timedout";
    const ready = wk && (!needF || f || wk === "runout") && (!needWho || who);
    body = (
      <>
        <b>{L("কীভাবে আউট?", "How out?")}</b>
        <div className="lc-xi">{kinds.map((k) => <button key={k} className={"lc-xi-p" + (wk === k ? " on" : "")} onClick={() => { setWk(k); setF(null); }}>{W_BN[k] && L(W_BN[k], k)}</button>)}</div>
        {needWho && ns && (
          <><b className="lc-mt">{L("কে আউট?", "Who is out?")}</b>
            <div className="lc-xi">{[striker, ns].map((p) => <button key={p} className={"lc-xi-p" + (who === p ? " on" : "")} onClick={() => setWho(p)}>{nm(p)}</button>)}</div></>
        )}
        {needF && (
          <><b className="lc-mt">{wk === "caught" ? L("ক্যাচ ধরেছেন কে?", "Caught by?") : wk === "stumped" ? L("স্টাম্প করেছেন কে?", "Stumped by?") : L("রান আউট করেছেন কে? (ঐচ্ছিক)", "Run out by? (optional)")}</b>
            <div className="lc-xi">{bowlXI.map((p) => <button key={p} className={"lc-xi-p" + (f === p ? " on" : "")} onClick={() => setF(p)}>{nm(p)}{p === bowler ? L(" (বোলার)", " (bowler)") : ""}</button>)}</div></>
        )}
        {wk === "runout" && (
          <><b className="lc-mt">{L("আউটের আগে কত রান হয়েছে?", "Runs completed?")}</b>
            <div className="lc-xi">{[0, 1, 2, 3].map((n) => <button key={n} className={"lc-xi-p" + (ran === n ? " on" : "")} onClick={() => setRan(n)}>{N(n)}</button>)}</div></>
        )}
        <button className="btn block lc-mt out-btn" disabled={!ready} onClick={() => ball({ r: wk === "runout" ? ran : 0, run: wk === "runout" ? true : undefined, w: { k: wk, out: needWho ? who : striker, f: f || null } })}>{L("আউট দিন", "Confirm out")}</button>
      </>
    );
  } else if (kind === "more") {
    body = confirm ? (
      <>
        <b>{confirm === "end" ? L("ইনিংস এখনই শেষ করবেন?", "End the innings now?") : L("ম্যাচ পরিত্যক্ত ঘোষণা করবেন?", "Abandon the match?")}</b>
        <div className="lc-two lc-mt"><button className="btn ghost" onClick={() => setConfirm(null)}>{L("না", "No")}</button><button className="btn" onClick={() => (confirm === "end" ? push({ t: "end" }) : abandon())}>{L("হ্যাঁ", "Yes")}</button></div>
      </>
    ) : (
      <div className="lc-more">
        <button className="btn ghost block" onClick={() => ball({ r: 5, run: true })}>{L("৫ রান (দৌড়ে)", "5 runs")}</button>
        <button className="btn ghost block" onClick={() => ball({ r: 4, run: true })}>{L("৪ রান দৌড়ে (বাউন্ডারি নয়)", "4 runs (run)")}</button>
        <button className="btn ghost block" onClick={changeBowler}>{L("বোলার বদলান (ওভারের মাঝে)", "Change bowler")}</button>
        <button className="btn ghost block" onClick={() => push({ t: "ret", p: striker })}>{L(`${nm(striker)} রিটায়ার্ড হার্ট`, `${nm(striker)} retired hurt`)}</button>
        {ns && <button className="btn ghost block" onClick={() => push({ t: "ret", p: ns })}>{L(`${nm(ns)} রিটায়ার্ড হার্ট`, `${nm(ns)} retired hurt`)}</button>}
        <button className="btn ghost block" onClick={() => push({ t: "pen", r: 5 })}>{L("পেনাল্টি ৫ রান (ব্যাটিং দল)", "5 penalty runs")}</button>
        <button className="btn ghost block" onClick={() => setConfirm("end")}>{L("ইনিংস শেষ", "End innings")}</button>
        <button className="btn ghost block lc-danger" onClick={() => setConfirm("abandon")}>{L("ম্যাচ পরিত্যক্ত", "Abandon match")}</button>
      </div>
    );
  }
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet lc-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {body}
      </div>
    </div>
  );
}
