// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: নতুন ম্যাচ খোলা (দল → নিয়ম → টস → একাদশ) আর মাঠ থেকে বল-বাই-বল স্কোর তোলা
//  প্রতিটা বল lc_balls-এ এক সারি; হিসাব cricket.js-এর compute() থেকে। আগের বল মুছলে সব নিজে থেকে ঠিক হয়।
// ═══════════════════════════════════════════════════════════════
import { autoPotm } from "./potm.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { sb, Loading } from "./App.jsx";
import { compute, summaryOf, resultText, battingSide, settingsOf, W_BN, bowlerCap, ballLabel } from "./cricket.js";
import { MatchTabs, lc, lgo, useL, nameMap, sideName, RulesForm, ballCls, PersonPicker, Pic, findTeams, teamsData, useFx, FxOverlay, SoundBtn, VoiceBtn, Confetti } from "./Local.jsx";
import { voiceOn, callOf, speak } from "./lcVoice.js";
import { fxOf, play } from "./lcFx.js";
import { BallDetail, DetailStrip, BSTYLE } from "./ballDetail.jsx";

const okr = ({ data, error }) => { if (error) throw error; return data; };
const buzz = (p = 12) => { try { navigator.vibrate?.(p); } catch { /* ignore */ } };
// নেট না থাকলে বল ফোনে জমা থাকে, নেট ফিরলে নিজে থেকে সার্ভারে যায় (মাঠে নেট প্রায়ই যায়)
const qKey = (id) => `kk_lc_q_${id}`;
const readQ = (id) => { try { return JSON.parse(localStorage.getItem(qKey(id)) || "[]"); } catch { return []; } };
const writeQ = (id, q) => { try { if (q.length) localStorage.setItem(qKey(id), JSON.stringify(q)); else localStorage.removeItem(qKey(id)); } catch { /* ignore */ } };
// ফলো করা দর্শকদের নোটিফিকেশন: সার্ভার নিজেই বল দেখে নতুন ঘটনা বের করে (একই ঘটনা একবারই যায়)
let pingT = 0;
const pingFollowers = (id) => { clearTimeout(pingT); pingT = setTimeout(() => fetch(`/api/extra?type=lcpush&id=${id}`, { keepalive: true }).catch(() => {}), 1500); };
const isNet = (e) => (typeof navigator !== "undefined" && navigator.onLine === false) || !e?.code || /fetch|network|timeout|load failed/i.test(e?.message || "");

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
  const [code, setCode] = useState(false);   // দলের কোড দিয়ে খোঁজা
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState([]);   // সাইটের সব দল (খেলোয়াড় খোঁজার মতো)
  useEffect(() => { teamsData().then(setSite).catch(() => {}); }, []);
  if (value) {
    return (
      <div className="card lc-pick-done"><small className="muted">{label}</small><b>{value.name}</b><button className="link" onClick={() => onChange(null)}>{L("বদলান", "Change")}</button></div>
    );
  }
  // লিখলে তবেই মিলে যাওয়া দল (খেলোয়াড় খোঁজার মতো); শুরুতে মেলা, তারপর ভেতরে মেলা
  const q = v.trim().toLowerCase();
  // আমার দল আর সাইটের সব দল একসাথে; সমান মিলে আমার দল আগে
  const mineIds = new Set(mine.map((t) => t.id));
  const siteById = new Map(site.map((t) => [t.id, t]));
  const pool = [...mine.map((t) => ({ ...t, ...(siteById.get(t.id) || {}) })), ...site.filter((t) => !mineIds.has(t.id))].filter((t) => t.id !== exclude);
  const hits = !q || code ? [] : findTeams(v, pool, 6, mineIds);
  const exact = hits.find((t) => t.exact || [t.name, t.name_bn].some((n) => n && n.trim().toLowerCase() === q));
  async function create() {
    if (!v.trim() || busy) return;
    setBusy(true);
    try {
      const t = code ? await lc.teamByCode(v) : await lc.newTeam(v.trim());
      if (!t) toast(L("এই কোডে কোনো দল নেই", "No team with this code"), 3000);
      else if (t.id === exclude) toast(L("একই দল দুবার নয়", "Pick a different team"), 2500);
      else { onChange(t); setV(""); setCode(false); }
    } catch { toast(L("হলো না, আবার চেষ্টা করুন", "Try again"), 3000); }
    setBusy(false);
  }
  function submit(e) {
    e.preventDefault();
    if (!code && (exact || hits.length === 1)) return onChange(exact || hits[0]);
    create();
  }
  return (
    <div className="card lc-pad lc-pick">
      <b>{label}</b>
      <form className="lc-inline lc-tsearch" onSubmit={submit}>
        <input value={v} onChange={(e) => setV(code ? e.target.value.toUpperCase() : e.target.value)} maxLength={60} autoComplete="off"
          placeholder={code ? L("দলের কোড", "Team code") : L("দলের নাম লিখুন", "Type a team name")} />
        {code && <button className="btn" disabled={busy || !v.trim()}>{busy ? "…" : L("খুঁজুন", "Find")}</button>}
      </form>
      {hits.length > 0 && (
        <div className="lc-tsug">{hits.map((t) => (
          <button key={t.id} type="button" className="lc-tsug-r" onClick={() => onChange(t)}><Pic kind="team" id={t.id} name={t.name} size={28} /><span>{L(t.name_bn || t.name, t.name)}{t.place && <small className="muted"> · {t.place}</small>}</span></button>
        ))}</div>
      )}
      {!code && q && !exact && (
        <button type="button" className="lc-tsug-new" disabled={busy} onClick={create}>+ {L(`"${v.trim()}" নামে নতুন দল`, `New team "${v.trim()}"`)}</button>
      )}
      <button type="button" className="link lc-tcode" onClick={() => { setCode((c) => !c); setV(""); }}>{code ? L("নাম দিয়ে খুঁজুন", "Search by name") : L("দলের কোড দিয়ে যোগ করুন", "Add by team code")}</button>
    </div>
  );
}

// ── টস ──
function TossStep({ m, toss, setToss }) {
  const { L } = useL();
  return (
    <div className="card lc-pad">
      {toss.none ? (
        <>
          <b>{L("কে আগে ব্যাট করবে?", "Who bats first?")}</b>
          <div className="lc-two">{["a", "b"].map((s) => <button key={s} className={"btn " + (toss.won === s ? "" : "ghost")} onClick={() => setToss({ won: s, chose: "bat", none: true })}>{sideName(m, s)}</button>)}</div>
          <button className="link lc-mt" onClick={() => setToss({})}>{L("টস হয়েছে, সেটা দেব", "There was a toss")}</button>
        </>
      ) : <>
      <b>{L("টস জিতেছে কে?", "Who won the toss?")}</b>
      <div className="lc-two">{["a", "b"].map((s) => <button key={s} className={"btn " + (toss.won === s ? "" : "ghost")} onClick={() => setToss({ ...toss, won: s })}>{sideName(m, s)}</button>)}</div>
      {!toss.won && <button className="link lc-mt" onClick={() => setToss({ none: true })}>{L("টস হয়নি বা জানা নেই", "No toss / not known")}</button>}
      {toss.won && (
        <>
          <b className="lc-mt">{L("কী নিল?", "Chose to")}</b>
          <div className="lc-two">
            <button className={"btn " + (toss.chose === "bat" ? "" : "ghost")} onClick={() => setToss({ ...toss, chose: "bat" })}>{L("ব্যাটিং", "Bat")}</button>
            <button className={"btn " + (toss.chose === "bowl" ? "" : "ghost")} onClick={() => setToss({ ...toss, chose: "bowl" })}>{L("বোলিং", "Bowl")}</button>
          </div>
        </>
      )}
      </>}
    </div>
  );
}

// ── একাদশ: দলের খেলোয়াড় থেকে বাছাই, নতুন নামও যোগ ──
// একাদশ ঐচ্ছিক: না দিলে খেলার সময় ব্যাটার-বোলার বাছার সময়ই নাম যোগ করা যায়
function XiHint() {
  const { L } = useL();
  return <p className="muted lc-note lc-xi-hint">{L("একাদশ এখন না দিলেও চলবে। খেলা চলার সময় ব্যাটার বা বোলার বাছার সময়ই নাম যোগ করতে পারবেন।", "The playing XI is optional. You can add names when picking batters and bowlers during the match.")}</p>;
}

function XiStep({ team, side, xi, setXi, need, toast, roles, setRoles }) {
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
  // অধিনায়ক আর শুরুর উইকেটকিপার (ঐচ্ছিক; কিপার পরে বদলালে ক্যাচের সময় আলাদা করে বলা যায়)
  const R = roles?.[side] || {};
  const setR = (k, id) => setRoles?.((r) => ({ ...r, [side]: { ...(r[side] || {}), [k]: (r[side] || {})[k] === id ? undefined : id } }));
  const nameOf = (id) => (mem || []).find((p) => p.id === id)?.name || "";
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
      <div className="lc-row-b"><b>{team.name}</b><small className={sel.length === need ? "lc-ok" : "muted"}>{sel.length ? `${N(sel.length)}/${N(need)} ${L("জন", "")}` : L("ঐচ্ছিক", "Optional")}</small></div>
      {mem === null ? <Loading /> : (
        <div className="lc-xi">
          {mem.map((p) => <button key={p.id} className={"lc-xi-p" + (sel.includes(p.id) ? " on" : "")} onClick={() => toggle(p.id)}>{p.name}</button>)}
        </div>
      )}
      {setRoles && sel.length > 0 && mem && (
        <div className="lc-roles">
          {[["c", L("অধিনায়ক", "Captain")], ["wk", L("উইকেটকিপার", "Wicketkeeper")]].map(([k, l]) => (
            <div key={k} className="lc-role">
              <small className="muted">{l}{k === "wk" ? L(" (শুরুতে)", " (to start)") : ""}</small>
              <div className="lc-role-l">{sel.map((id) => <button key={id} type="button" className={"chip" + (R[k] === id ? " on" : "")} onClick={() => setR(k, id)}>{nameOf(id) || "…"}</button>)}</div>
            </div>
          ))}
        </div>
      )}
      <div className="lc-mt"><PersonPicker onPick={(x) => addP(() => lc.rpc("lc_player_for_user", { p_user: x.user_id }))} onName={(n) => addP(() => lc.newPlayer(n))} onPlayer={(p) => addP(async () => p)} team={team.id}
        exclude={(mem || []).map((p) => p.id).concat((mem || []).map((p) => p.user_id).filter(Boolean))} placeholder={L("আরও খেলোয়াড়: নাম লিখুন", "More players: type a name")} /></div>
    </div>
  );
}

// একাদশে নেই এমন কাউকে বাদ দিয়ে অধিনায়ক/কিপার; কিছু না থাকলে null
function cleanRoles(roles, xi) {
  const out = {};
  for (const sd of ["a", "b"]) {
    const r = {};
    for (const k of ["c", "wk"]) if (roles?.[sd]?.[k] && (xi?.[sd] || []).includes(roles[sd][k])) r[k] = roles[sd][k];
    if (Object.keys(r).length) out[sd] = r;
  }
  return Object.keys(out).length ? out : null;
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
  const [roles, setRoles] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) lc.mine().then((r) => setMine([...new Map([...(r?.teams || []), ...(r?.my_teams || [])].map((t) => [t.id, t])).values()])).catch(() => {}); }, [user?.id]);
  if (!user) return <><Head title={L("নতুন ম্যাচ", "New match")} /><div className="sec"><div className="card lc-need"><p className="muted lc-note">{L("ম্যাচ খুলে বল-বাই-বল স্কোর তুলতে লগইন করুন। খেলা কখনের সাধারণ অ্যাকাউন্টই যথেষ্ট।", "Log in to create a match and score it ball by ball.")}</p><button className="btn block" onClick={goProfile}>{L("লগইন / রেজিস্ট্রেশন", "Log in / Sign up")}</button></div></div></>;
  const S = settingsOf({ settings: rules });
  const pseudo = { a, b };
  const steps = [L("দল", "Teams"), L("নিয়ম", "Rules"), L("টস", "Toss"), L("একাদশ", "Playing XI")];
  const ok = [a && b, true, toss.won && toss.chose, true][step];
  async function create() {
    setBusy(true);
    try {
      const m = okr(await sb.from("lc_matches").insert({ team_a: a.id, team_b: b.id, settings: { ...rules, ...(cleanRoles(roles, xi) ? { roles: cleanRoles(roles, xi) } : {}) }, venue: venue.trim() || null, toss, xi, status: "live", scheduled_at: new Date().toISOString() }).select("id").single());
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
            <XiHint />
            <XiStep team={a} side="a" xi={xi} setXi={setXi} need={S.players} toast={toast} roles={roles} setRoles={setRoles} />
            <div className="lc-mt" />
            <XiStep team={b} side="b" xi={xi} setXi={setXi} need={S.players} toast={toast} roles={roles} setRoles={setRoles} />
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
  const [roles, setRoles] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { lc.match(id).then((x) => { setM(x || false); if (x?.toss) setToss(x.toss); if (x?.xi?.a) setXi({ a: x.xi.a || [], b: x.xi.b || [] }); if (x?.settings?.roles) setRoles(x.settings.roles); }).catch(() => setM(false)); }, [id]);
  if (m === null) return <Loading />;
  if (!m) return <div className="sec"><div className="card empty">{L("ম্যাচটি পাওয়া যায়নি", "Match not found")}</div></div>;
  const S = settingsOf(m);
  const ok = step === 0 ? toss.won && toss.chose : true;
  async function start() {
    setBusy(true);
    try { okr(await sb.from("lc_matches").update({ toss, xi, settings: { ...(m.settings || {}), roles: cleanRoles(roles, xi) || undefined }, status: "live", updated_at: new Date().toISOString() }).eq("id", id)); lgo(`/local/m/${id}/score`, true); }
    catch { toast(L("শুরু করা গেল না", "Couldn't start"), 3000); setBusy(false); }
  }
  return (
    <>
      <Head title={`${m.a?.name} ${L("বনাম", "vs")} ${m.b?.name}`} back={step ? () => setStep(0) : undefined} />
      <div className="sec">
        {step === 0 ? <TossStep m={m} toss={toss} setToss={setToss} /> : (
          <>
            <XiHint />
            <XiStep team={m.a} side="a" xi={xi} setXi={setXi} need={S.players} toast={toast} roles={roles} setRoles={setRoles} />
            <div className="lc-mt" />
            <XiStep team={m.b} side="b" xi={xi} setXi={setXi} need={S.players} toast={toast} roles={roles} setRoles={setRoles} />
          </>
        )}
        <button className="btn block lc-mt lc-cta" disabled={!ok || busy} onClick={() => (step === 0 ? setStep(1) : start())}>{busy ? "…" : step === 0 ? L("পরের ধাপ", "Next") : L("খেলা শুরু করুন", "Start the match")}</button>
      </div>
    </>
  );
}

// ── ম্যাচের মাঝে নতুন খেলোয়াড়: দলের তালিকা থেকে, অ্যাপের কাউকে খুঁজে, বা শুধু নাম লিখে (লোকাল ক্রিকেটে একাদশ বদলায়) ──
function AddToXi({ team, xi, onAdd, toast, label, defOpen }) {
  const { L } = useL();
  const [open, setOpen] = useState(!!defOpen);
  const [mem, setMem] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && team?.id && mem === null) lc.members(team.id).then(setMem).catch(() => setMem([])); }, [open, team?.id]);
  async function add(getP) {
    if (busy) return;
    setBusy(true);
    try { const p = await getP(); await onAdd(p); setOpen(false); }
    catch { toast?.(L("যোগ করা গেল না", "Couldn't add"), 3000); }
    setBusy(false);
  }
  const rest = (mem || []).filter((p) => !xi.includes(p.id));
  if (!open) return <button className="btn ghost block lc-mt lc-addxi" onClick={() => setOpen(true)}>+ {label || L("নতুন খেলোয়াড় যোগ করুন", "Add a player")}</button>;
  return (
    <div className="lc-addxi-box lc-mt">
      <div className="lc-row-b"><b>{L(`${team?.name || ""} দলে যোগ`, `Add to ${team?.name || ""}`)}</b><button className="link" onClick={() => setOpen(false)}>{L("বন্ধ", "Close")}</button></div>
      {mem === null ? <Loading /> : rest.length > 0 && (
        <>
          <small className="muted">{L("দলের তালিকা থেকে", "From the squad")}</small>
          <div className="lc-xi">{rest.map((p) => <button key={p.id} className="lc-xi-p" disabled={busy} onClick={() => add(async () => p)}>{p.name}</button>)}</div>
        </>
      )}
      <small className="muted">{L("নতুন কেউ হলে নাম লিখুন", "Someone new: type a name")}</small>
      <PersonPicker busy={busy} onPick={(x) => add(() => lc.rpc("lc_player_for_user", { p_user: x.user_id }))} onName={(n) => add(() => lc.newPlayer(n))} onPlayer={(p) => add(async () => p)} team={team?.id}
        exclude={xi.concat((mem || []).map((p) => p.user_id).filter(Boolean))} placeholder={L("নাম লিখুন", "Type a name")} />
    </div>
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
  const [card, setCard] = useState(null);   // স্কোর তোলার মাঝে স্কোরকার্ড: sum | card | balls
  const [busy, setBusy] = useState(false);
  const [fx, fire] = useFx();
  const [foSkip, setFoSkip] = useState(false);
  const [guide, setGuide] = useState(() => { try { return !localStorage.getItem("kk_lc_guide"); } catch { return false; } });
  const [pend, setPend] = useState(() => readQ(id).length);
  const [cele, setCele] = useState(null);
  const [detB, setDetB] = useState(null);   // কি-প্যাডের ওপরের প্যানেলে যে বলের বিবরণ (seq)
  const [detFull, setDetFull] = useState(false);   // পূর্ণ বিবরণের শিট (দিক, সুযোগ, মন্তব্য)
  const inflight = useRef(new Set());
  const flushing = useRef(false);
  const mRef = useRef(null);
  // স্কোর তোলার সময় মনোযোগের মোড: নিচের ন্যাভ আর সাইটের মাথা লুকানো, কি-প্যাড সবসময় নিচে আটকে থাকে
  useEffect(() => { document.documentElement.classList.add("lc-scoring"); return () => document.documentElement.classList.remove("lc-scoring"); }, []);
  // রোদের মোড: খোলা মাঠে পড়ার জন্য বেশি কনট্রাস্ট, বড় অক্ষর
  const [sun, setSun] = useState(() => { try { return localStorage.getItem("kk_lc_sun") === "1"; } catch { return false; } });
  useEffect(() => { document.documentElement.classList.toggle("lc-sun", sun); try { localStorage.setItem("kk_lc_sun", sun ? "1" : "0"); } catch { /* ignore */ } return () => document.documentElement.classList.remove("lc-sun"); }, [sun]);
  // সন্দেহজনক বল: খুব দ্রুত পরপর দুটো চাপ (ভুলে দুবার) হলে মুছে ফেলার সুযোগ
  const [warn, setWarn] = useState(null);
  const [quick, setQuick] = useState(null);   // ওয়াইড/নো-বলের পর কি-প্যাডেই বাড়তি রানের সারি
  const lastAt = useRef(0);
  useEffect(() => { if (!warn) return; const t = setTimeout(() => setWarn(null), 6000); return () => clearTimeout(t); }, [warn]);
  const load = async () => {
    const [mm, bb] = await Promise.all([lc.match(id), lc.balls(id)]);
    // ফোনে জমা থাকা বল (আগের বার নেট ছিল না) সার্ভারের বলের পরে জুড়ে দেওয়া
    const max = (bb || []).at(-1)?.seq || 0;
    const q = readQ(id).filter((r) => r.seq > max);
    writeQ(id, q); setPend(q.length);
    setM(mm || false); setBalls([...(bb || []), ...q.map((r) => ({ ...r, pending: true }))]);
    if (mm) lc.players([...(mm.xi?.a || []), ...(mm.xi?.b || [])]).then((ps) => setNames(nameMap(ps)));
  };
  useEffect(() => { load().catch(() => setM(false)); if (user) lc.can("match", id).then(setCan); else setCan(false); }, [id, user?.id]);
  // অন্য স্কোরারের বল (একাধিক ফোনে স্কোর তুললে) আর ফোনে ফিরে এলে নতুন করে
  useEffect(() => { const f = () => { if (!document.hidden && !busy && !readQ(id).length) lc.balls(id).then(setBalls).catch(() => {}); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [id, busy]);
  // স্কোর তোলার সময় স্ক্রিন বন্ধ হবে না
  useEffect(() => {
    let lock = null;
    const get = () => { if (!document.hidden && navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { lock = l; }).catch(() => {}); };
    get(); document.addEventListener("visibilitychange", get);
    return () => { document.removeEventListener("visibilitychange", get); lock?.release?.().catch(() => {}); };
  }, []);
  mRef.current = m;
  const ballsRef = useRef(null);
  ballsRef.current = balls;
  // জমা বল পাঠানো: নেট ফিরলে, আর জমা থাকলে প্রতি ৮ সেকেন্ডে
  async function flush() {
    if (flushing.current) return;
    let q = readQ(id);
    if (!q.length) return;
    flushing.current = true;
    while (q.length) {
      const r = q[0];
      const { error } = await sb.from("lc_balls").insert({ match_id: id, seq: r.seq, data: r.data });
      if (error && error.code !== "23505") break;
      q = q.slice(1); writeQ(id, q); setPend(q.length);
      setBalls((bs) => (bs || []).map((b) => (b.seq === r.seq ? { seq: b.seq, data: b.data } : b)));
    }
    flushing.current = false;
    if (!q.length) {
      toast(L("নেট ফিরেছে, সব বল সেভ হয়েছে", "Back online, all balls saved"), 2600);
      const fresh = await lc.balls(id).catch(() => null);
      if (fresh && mRef.current) { pingFollowers(id); setBalls(fresh); const ns2 = compute(mRef.current, fresh); sb.from("lc_matches").update({ summary: { ...summaryOf(mRef.current, ns2) }, status: ns2.cur.over ? "done" : "live", result: ns2.result || null, updated_at: new Date().toISOString() }).eq("id", id).then(() => {}, () => {}); }
    }
  }
  useEffect(() => {
    const on = () => flush();
    window.addEventListener("online", on);
    const t = setInterval(() => { if (readQ(id).length) flush(); }, 8000);
    flush();
    return () => { window.removeEventListener("online", on); clearInterval(t); };
  }, [id]);
  const st = useMemo(() => (m && balls ? compute(m, balls) : null), [m, balls]);
  if (m === null || can === null || !st) return <Loading />;
  if (!m) return <div className="sec"><div className="card empty">{L("ম্যাচটি পাওয়া যায়নি", "Match not found")}</div></div>;
  if (!user) return <div className="sec"><div className="card lc-need"><button className="btn block" onClick={goProfile}>{L("স্কোর তুলতে লগইন করুন", "Log in to score")}</button></div></div>;
  if (!can) return <div className="sec"><div className="card empty">{L("এই ম্যাচের স্কোর তোলার অনুমতি আপনার নেই। ম্যাচের অ্যাডমিন আপনাকে স্কোরার করতে পারেন।", "You can't score this match. Ask its admin to add you as a scorer.")}<button className="btn ghost block lc-mt" onClick={() => lgo(`/local/m/${id}`, true)}>{L("ম্যাচ দেখুন", "View match")}</button></div></div>;

  const nm = (pid) => names[pid] || "…";
  const cur = st.cur;
  const i = cur.i || 1;
  const bs = st.inns[i - 1]?.bat || cur.bat || battingSide(m, i);
  const fs = bs === "a" ? "b" : "a";
  const inn = st.inns[i - 1];
  const batXI = m.xi?.[bs] || [], bowlXI = m.xi?.[fs] || [];
  const striker = sel.striker !== undefined ? sel.striker : cur.striker;
  const ns = sel.ns !== undefined ? sel.ns : cur.ns;
  const bowler = sel.bowler !== undefined ? sel.bowler : cur.bowler;
  const outIds = new Set((inn?.batters || []).filter((b) => b.out).map((b) => b.id));
  const freeBat = batXI.filter((p) => !outIds.has(p) && p !== striker && p !== ns);
  // ম্যাচের মাঝে একাদশে নতুন খেলোয়াড় (ব্যাটিং বা বোলিং দলে): ম্যাচে সেভ, পারলে দলের তালিকাতেও
  async function addXi(side, p) {
    if (!p?.id) throw new Error("player");
    const xi = { ...(m.xi || {}), [side]: [...new Set([...(m.xi?.[side] || []), p.id])] };
    const { error } = await sb.from("lc_matches").update({ xi, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    setM((x) => ({ ...x, xi }));
    setNames((n) => ({ ...n, ...nameMap([p]) }));
    const tid = side === "a" ? m.team_a : m.team_b;
    if (tid) lc.addMember(tid, p.id).catch(() => {});
    toast?.(L(`${p.name} যোগ হয়েছেন`, `${p.name} added`));
  }

  // শটের দিক রাখা (ওয়াগন হুইল): ম্যাচে একবার জিজ্ঞেস, যেকোনো সময় বদলানো যায়
  // পূর্ণ বিবরণ (det): প্রতিটা বলের পর পিচ ম্যাপ, শট, ব্যাটে কেমন লাগল; শটের দিকও সেখানেই
  const ww = m.settings?.ww, det = !!m.settings?.det;
  async function setSet(patch) {
    const settings = { ...(mRef.current?.settings || m.settings || {}), ...patch };
    setM((x) => ({ ...x, settings }));
    await sb.from("lc_matches").update({ settings }).eq("id", id).then(() => {}, () => {});
  }
  const setWw = (v) => setSet({ ww: v });
  const setMode = (k) => setSet({ ww: k === "ww", det: k === "det" });
  const hands = m.settings?.hand || {}, bstyles = m.settings?.bs || {};
  const setHand = (pid, v) => setSet({ hand: { ...hands, [pid]: v } });
  const setBstyle = (pid, v) => setSet({ bs: { ...bstyles, [pid]: v } });
  const runKey = (r) => ball({ r });
  // আগে দেওয়া বলে বিবরণ জুড়ে দেওয়া (নেট না থাকলে ফোনে জমা বলেই)
  async function patchBall(seq, patch) {
    if (!patch || !Object.keys(patch).length) return;
    // বলটা এখনো সার্ভারে যাচ্ছে: একটু পরে
    if (inflight.current.has(seq)) { setTimeout(() => patchBall(seq, patch), 500); return; }
    const clean = (o) => { const x = { ...o }; for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k]; return x; };
    let data = null;
    setBalls((bs) => (bs || []).map((b) => (b.seq === seq ? ((data = clean({ ...b.data, ...patch })), { ...b, data }) : b)));
    const q = readQ(id);
    if (q.some((r) => r.seq === seq)) { writeQ(id, q.map((r) => (r.seq === seq ? { ...r, data: clean({ ...r.data, ...patch }) } : r))); return; }
    const row = (ballsRef.current || []).find((b) => b.seq === seq);
    const full = clean({ ...(row?.data || data || {}), ...patch });
    const { error } = await sb.from("lc_balls").update({ data: full }).eq("match_id", id).eq("seq", seq);
    if (error) toast(L("বিবরণ সেভ হয়নি", "Details not saved"), 2500);
  }

  async function saveSummary(newBalls) {
    const ns2 = compute(m, newBalls);
    const done = !!ns2.cur.over;
    const patch = { summary: { ...summaryOf(m, ns2) }, status: done ? "done" : "live", result: ns2.result || null, updated_at: new Date().toISOString() };
    // খেলা শেষ হলে স্বয়ংক্রিয় ম্যাচসেরা (অ্যাডমিন হাতে বাছলে সেটাই থাকে); খেলা আবার চালু হলে স্বয়ংক্রিয়টা সরে যায়
    const by = m.settings?.potmBy || (m.potm ? "manual" : null);
    if (by !== "manual") {
      let pick = null;
      if (done) { try { pick = autoPotm(m, newBalls, ns2)?.id || null; } catch { pick = null; } }
      if (pick !== (m.potm || null)) { patch.potm = pick; patch.settings = { ...(m.settings || {}), potmBy: "auto" }; }
    }
    await sb.from("lc_matches").update(patch).eq("id", id);
    if ("potm" in patch) setM((x) => ({ ...x, potm: patch.potm, settings: patch.settings }));
    if (done !== (m.status === "done")) setM((x) => ({ ...x, status: patch.status }));
  }
  async function push(data) {
    if (busy) return;
    const seq = (balls[balls.length - 1]?.seq || 0) + 1;
    const row = { seq, data: { i, ...data } };
    const next = [...balls, row];
    setBalls(next); setSel({}); setSheet(null); setQuick(null); setBusy(true);
    // ১.২ সেকেন্ডের মধ্যে আরেকটা বল: ভুলে দুবার চাপা হলো কিনা জিজ্ঞেস
    const nowT = Date.now();
    if (row.data.t === "b" && nowT - lastAt.current < 1200) setWarn({ seq, at: nowT, what: L("খুব দ্রুত পরপর দুটো বল তোলা হলো। ভুলে দুবার চাপলে শেষটা মুছুন।", "Two balls in a row very quickly. Tapped twice by mistake? Undo the last one.") });
    else if (row.data.t === "b" && ((row.data.xr || 0) + (row.data.r || 0) >= 7)) setWarn({ seq, at: nowT, what: L(`এক বলে ${N((row.data.xr || 0) + (row.data.r || 0))} রান, ঠিক আছে তো?`, "That many runs off one ball, correct?") });
    else setWarn(null);
    if (row.data.t === "b") lastAt.current = nowT;
    if (row.data.w?.k) { try { const f = JSON.parse(localStorage.getItem("kk_wk_freq") || "{}"); f[row.data.w.k] = (f[row.data.w.k] || 0) + 1; localStorage.setItem("kk_wk_freq", JSON.stringify(f)); } catch { /* ignore */ } }
    const k = fxOf(row.data);
    buzz(k === "six" || k === "out" ? [20, 40, 30] : k === "four" ? [15, 30, 15] : 12);
    if (k) fire(k);
    if ((det || ww) && row.data.t === "b") { setDetB(seq); setDetFull(false); }
    const after = compute(m, next);
    if (voiceOn()) { const c = callOf(m, st, after, row.data, nm); if (c) setTimeout(() => speak(c.text, c.lang), k === "six" || k === "four" || k === "out" ? 900 : 150); }
    if (after.cur.over) setTimeout(() => fire("win"), 900);
    else milestone(row.data, after);
    // আগে থেকে বল জমা থাকলে এটাও লাইনে (ক্রম ঠিক রাখতে)
    if (readQ(id).length) { const q = [...readQ(id), row]; writeQ(id, q); setPend(q.length); setBalls(next.map((b) => (b.seq === seq ? { ...b, pending: true } : b))); setBusy(false); return; }
    inflight.current.add(seq);
    const { error } = await sb.from("lc_balls").insert({ match_id: id, seq, data: row.data });
    inflight.current.delete(seq);
    if (error && isNet(error)) {
      const q = [...readQ(id), row]; writeQ(id, q); setPend(q.length);
      setBalls(next.map((b) => (b.seq === seq ? { ...b, pending: true } : b)));
    } else if (error) {
      toast(L("সেভ হয়নি। আবার চেষ্টা করুন।", "Not saved. Please retry."), 3500);
      setBalls(await lc.balls(id).catch(() => balls));
    } else { saveSummary(next).catch(() => {}); pingFollowers(id); }
    setBusy(false);
  }
  // ফিফটি, সেঞ্চুরি, হ্যাটট্রিক, পাঁচ উইকেট: বড় করে উদযাপন
  function milestone(d, after) {
    if (d.t !== "b") return;
    const inn2 = after.inns[(d.i || 1) - 1];
    const prev = inn?.batters.find((x) => x.id === d.bat)?.r || 0;
    const now = inn2?.batters.find((x) => x.id === d.bat)?.r || 0;
    let c = null;
    for (const n of [200, 150, 100, 50]) if (prev < n && now >= n) { c = { k: n >= 100 ? "ton" : "fifty", n, t: n >= 100 ? L(`${N(n)}! সেঞ্চুরি`, `${n}! Century`) : L("ফিফটি!", "Fifty!"), who: d.bat, sub: L(`${N(now)} রান`, `${now} runs`) }; break; }
    if (!c && d.w && d.w.k !== "runout" && d.w.k !== "retiredout" && d.w.k !== "obstruct" && d.w.k !== "timedout") {
      const bwN = inn2?.bowlers.find((x) => x.id === d.bowl)?.w || 0;
      const mine = (balls || []).concat([{ data: d }]).filter((b) => b.data?.t === "b" && (b.data.i || 1) === (d.i || 1) && b.data.bowl === d.bowl && !(b.data.x === "wd" && !b.data.w)).slice(-3);
      const hat = mine.length === 3 && mine.every((b) => b.data.w && !["runout", "retiredout", "obstruct", "timedout"].includes(b.data.w.k));
      if (hat) c = { k: "hat", t: L("হ্যাটট্রিক!", "Hat-trick!"), who: d.bowl, sub: L("টানা তিন বলে তিন উইকেট", "Three in three") };
      else if (bwN === 5) c = { k: "five", t: L("পাঁচ উইকেট!", "Five-for!"), who: d.bowl, sub: L("এক ইনিংসে পাঁচ উইকেট", "Five in an innings") };
    }
    if (c) { setTimeout(() => { setCele({ ...c, at: Date.now() }); play("milestone"); buzz([30, 60, 30, 60, 30]); }, 700); setTimeout(() => setCele((x) => (x && Date.now() - x.at > 2800 ? null : x)), 3700); }
  }
  // লাইভ স্কোরের লিংক শেয়ার (দর্শকেরা সরাসরি দেখতে পারবেন)
  async function shareLive() {
    const url = `https://khelakokhon.com/local/m/${id}`;
    const ii = st.inns[st.inns.length - 1];
    const text = `${sideName(m, "a")} ${L("বনাম", "vs")} ${sideName(m, "b")}` + (ii ? ` | ${sideName(m, ii.bat)} ${ii.runs}/${ii.wkts} (${ii.oversTxt})` : "") + L(" | লাইভ দেখুন", " | Watch live");
    try { if (navigator.share) { await navigator.share({ title: text, text, url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast(L("লিংক কপি হয়েছে", "Link copied")); } catch { toast(url, 4000); }
  }
  const ball = (ev) => push({ t: "b", bat: striker, ns: ns || null, bowl: bowler, r: 0, ...ev });
  async function undo() {
    const last = balls[balls.length - 1];
    if (!last || busy) return;
    buzz();
    const next = balls.slice(0, -1);
    setBalls(next); setSel({}); setBusy(true);
    play("undo");
    if (last.pending) { const q = readQ(id).filter((r) => r.seq !== last.seq); writeQ(id, q); setPend(q.length); toast(L("শেষ বলটা মুছে ফেলা হলো", "Removed the last ball"), 2200); setBusy(false); return; }
    // কী মুছল, সেটা জানানো (ভুল করে মুছলে বোঝা যায়)
    const d = last.data || {};
    const what = d.t === "b" ? `${ballLabel(d, st.S) === "0" ? L("ডট বল", "dot ball") : ballLabel(d, st.S)}${d.bat ? ` · ${nm(d.bat)}` : ""}`
      : d.t === "rain" ? L("ওভার কমানো", "overs change") : d.t === "end" ? L("ইনিংস শেষ", "end of innings") : d.t === "so" ? L("সুপার ওভার", "super over") : d.t === "ret" ? L("রিটায়ার্ড", "retirement") : d.t === "pen" ? L("পেনাল্টি", "penalty") : "";
    toast(L(`মুছে ফেলা হলো: ${what}`, `Removed: ${what}`), 2600);
    const { error } = await sb.from("lc_balls").delete().eq("match_id", id).eq("seq", last.seq);
    if (error) { toast(L("মোছা গেল না", "Couldn't undo"), 3000); setBalls(await lc.balls(id).catch(() => balls)); }
    else saveSummary(next).catch(() => {});
    setBusy(false);
  }

  // আগের কোনো বল ঠিক করা (খেলোয়াড় আর আউট আগের মতো থাকে, শুধু রান/অতিরিক্ত বদলায়); null = মুছে ফেলা
  async function fixBall(row, patch) {
    if (busy) return;
    if (readQ(id).length) { toast(L("নেট ফিরলে আগের বল ঠিক করা যাবে", "Fix earlier balls once back online"), 3000); return; }
    setBusy(true); setSheet(null);
    const next = patch === null ? balls.filter((b) => b.seq !== row.seq) : balls.map((b) => (b.seq === row.seq ? { ...b, data: { ...b.data, ...patch } } : b));
    setBalls(next);
    const q = patch === null ? sb.from("lc_balls").delete().eq("match_id", id).eq("seq", row.seq)
      : sb.from("lc_balls").update({ data: next.find((b) => b.seq === row.seq).data }).eq("match_id", id).eq("seq", row.seq);
    const { error } = await q;
    if (error) { toast(L("ঠিক করা গেল না", "Couldn't fix"), 3000); setBalls(await lc.balls(id).catch(() => balls)); }
    else { toast(L("ঠিক করা হয়েছে", "Fixed")); saveSummary(next).catch(() => {}); }
    setBusy(false);
  }
  // একই দুই দল, একই নিয়ম আর একাদশে নতুন ম্যাচ (টস আবার)
  async function rematch() {
    try {
      const n = (await sb.from("lc_matches").insert({ team_a: m.team_a, team_b: m.team_b, tournament_id: m.tournament_id || null, settings: m.settings, xi: m.xi, venue: m.venue, stage: m.stage, status: "scheduled", scheduled_at: new Date().toISOString() }).select("id").single()).data;
      if (n?.id) lgo(`/local/m/${n.id}/start`, true); else throw new Error("x");
    } catch { toast(L("নতুন ম্যাচ খোলা গেল না", "Couldn't create the match"), 3000); }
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
          {cur.canSuper && (
            <div className="card lc-pad lc-mt lc-super">
              <b>{L("ম্যাচ টাই! সুপার ওভার খেলবেন?", "It's a tie! Play a super over?")}</b>
              <p className="muted lc-note">{L("এক ওভার, দুই উইকেট। যারা পরে ব্যাট করেছিল তারা আগে ব্যাট করবে।", "One over, two wickets. The side that batted second bats first.")}</p>
              <button className="btn block" onClick={() => push({ t: "so" })}>{L("সুপার ওভার শুরু করুন", "Start the super over")}</button>
            </div>
          )}
          <button className="btn block lc-mt" onClick={() => lgo(`/local/m/${id}`, true)}>{L("স্কোরকার্ড দেখুন", "View scorecard")}</button>
          <button className="btn ghost block lc-mt" onClick={rematch}>{L("একই দুই দলে আবার খেলুন", "Rematch")}</button>
          <button className="btn ghost block lc-mt" onClick={undo}>{L("শেষ বলটা মুছুন", "Undo last ball")}</button>
        </div>
      </>
    );
  }

  // ── বাছাই: ব্যাটার, বোলার ──
  let pick = null;
  if (!striker) pick = { side: bs, title: cur.needOpeners ? L("স্ট্রাইকে কে?", "Who's on strike?") : L("নতুন ব্যাটার (স্ট্রাইকে)", "New batter (on strike)"), list: freeBat, set: (p) => setSel({ ...sel, striker: p }) };
  else if (!ns && !cur.alone) pick = { side: bs, title: cur.needOpeners ? L("নন-স্ট্রাইকার কে?", "Non-striker?") : L("নতুন ব্যাটার", "New batter"), list: freeBat, set: (p) => setSel({ ...sel, ns: p }) };
  else if (!bowler) {
    // একই বোলার পরপর দুই ওভার নয়; বোলারপ্রতি সর্বোচ্চ ওভার ছাড়িয়ে নয়
    const cap = cur.superOver ? 0 : bowlerCap(st.S);
    const usedOv = (p) => (inn?.bowlers.find((x) => x.id === p)?.legal || 0) / st.S.bpo;
    pick = {
      side: fs,
      title: L("এই ওভার বল করবেন কে?", "Who bowls this over?"),
      list: bowlXI.filter((p) => !(cur.needBowler && p === cur.lastBowler && inn && inn.legal % st.S.bpo === 0 && inn.legal > 0) && !(cap && usedOv(p) >= cap)),
      note: cap ? L(`প্রত্যেকে সর্বোচ্চ ${N(cap)} ওভার`, `Max ${cap} overs each`) : null,
      sub: (p) => {
        const b = inn?.bowlers.find((x) => x.id === p);
        const fig = b?.legal || b?.r ? `${N(b.w)}-${N(b.r)} (${N(b.oversTxt)})` : null;
        const left = cap ? L(`${N(Math.max(0, cap - Math.ceil(usedOv(p))))} ওভার বাকি`, `${Math.max(0, cap - Math.ceil(usedOv(p)))} left`) : null;
        return [fig, left].filter(Boolean).join(" · ") || null;
      },
      over: cur.needBowler && inn?.legal > 0 && inn.legal % st.S.bpo === 0 && inn.overs.length ? { balls: inn.overs[inn.overs.length - 1] || [], runs: inn.overTot[inn.overTot.length - 1] || 0, n: inn.overs.length, by: cur.lastBowler } : null,
      set: (p) => setSel({ ...sel, bowler: p }),
    };
  }

  const bw = inn?.bowlers.find((x) => x.id === bowler);
  // প্যানেলে শেষ দেওয়া বল (একই ইনিংসের, মুছে না ফেলা)
  const detRow = detB != null ? balls.find((b) => b.seq === detB && b.data?.t === "b" && (b.data.i || 1) === i) : null;
  const detLabel = detRow ? (() => { const x = ballLabel(detRow.data, st.S); return x === "0" ? "•" : x; })() : "";
  const sideXi = pick ? m.xi?.[pick.side] || [] : [];
  return (
    <>
      <FxOverlay fx={fx} />
      <div className="lc-topbar"><button className="lc-back" onClick={() => lgo(`/local/m/${id}`)} aria-label="back">←</button><span className="lc-topbar-t">{sideName(m, "a")} {L("বনাম", "vs")} {sideName(m, "b")}</span>
        <button className="lc-snd" onClick={shareLive} aria-label={L("লাইভ লিংক শেয়ার", "Share live link")}><svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></svg></button><button className={"lc-snd lc-sun-b" + (sun ? " on" : "")} onClick={() => setSun(!sun)} aria-pressed={sun} aria-label={L("রোদের মোড", "Sunlight mode")} title={L("রোদের মোড", "Sunlight mode")}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg></button><VoiceBtn /><SoundBtn /></div>
      {pend > 0 && <div className="lc-offline"><i />{L(`নেট নেই। ${N(pend)}টি বল ফোনে জমা আছে, নেট ফিরলে নিজে থেকে সেভ হবে।`, `Offline. ${pend} ball${pend > 1 ? "s" : ""} saved on this phone, will sync automatically.`)}</div>}
      {cele && <div key={cele.at} className={"lc-cele k-" + cele.k} onClick={() => setCele(null)}><Confetti k={cele.at} kind="six" /><div className="lc-cele-in"><Pic kind="player" id={cele.who} name={nm(cele.who)} size={72} /><b>{cele.t}</b><span>{nm(cele.who)}</span><small>{cele.sub}</small></div></div>}
      <div className="lc-board lc-board-score">
        <div className="lc-board-k"><span className="lc-pill live">{L("স্কোর তুলছেন", "SCORING")}</span>{inn?.pp?.ov > 0 && inn.legal < inn.pp.ov * st.S.bpo && <span className="lc-pill pp">{L(`পাওয়ারপ্লে ${N(inn.pp.ov)} ওভার`, `POWERPLAY ${inn.pp.ov}`)}</span>}{cur.test && <span className="lc-pill">{L(`দিন ${N(cur.day || 1)}`, `DAY ${cur.day || 1}`)}</span>}<span>{cur.test ? L(`${N(i)} নং ইনিংস`, `Innings ${i}`) : i === 1 ? L("প্রথম ইনিংস", "1st innings") : L("দ্বিতীয় ইনিংস", "2nd innings")}</span><button className="lc-sc-cardbtn" onClick={() => setCard("card")}><svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8.5h8M8 12h8M8 15.5h5" /></svg>{L("স্কোরকার্ড", "Scorecard")}</button></div>
        <div className="lc-sc-main">
          <Pic kind="team" id={bs === "a" ? m.team_a : m.team_b} name={sideName(m, bs)} size={44} />
          <div className="lc-sc-num"><small>{sideName(m, bs)}</small><b>{N(inn?.runs || 0)}<em>/{N(inn?.wkts || 0)}</em></b></div>
          <div className="lc-sc-ov"><b>{N(inn?.oversTxt || "0")}</b><small>{st.S.overs ? L(`${N(st.S.overs)} ওভারের`, `of ${st.S.overs}`) : L("ওভার", "overs")}</small></div>
        </div>
        <div className="lc-board-st">
          {cur.superOver && <span className="lc-fh">{L("সুপার ওভার", "Super over")}</span>}
          {cur.test && cur.need == null && cur.lead != null && inn?.legal && st.inns.length > 1 ? <span>{cur.lead > 0 ? L(`এগিয়ে ${N(cur.lead)} রানে`, `Lead by ${cur.lead}`) : cur.lead < 0 ? L(`পিছিয়ে ${N(-cur.lead)} রানে`, `Trail by ${-cur.lead}`) : L("সমান সমান", "Scores level")} ·</span> : null}
          {cur.need != null && cur.test ? L(`জিততে দরকার ${N(cur.need)} রান`, `Need ${cur.need} to win`) : cur.need != null ? <>{L(`জিততে ${N(cur.need)} রান, ${N(cur.ballsLeft)} বলে`, `Need ${cur.need} from ${cur.ballsLeft}`)}{cur.dls && <small className="lc-dls">{L(`ডাকওয়ার্থ-লুইস লক্ষ্য ${N(cur.target)}`, `DLS target ${cur.target}`)}</small>}</>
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
                <span className="lc-now2-n">{nm(pid)}{pid === striker && <i className="lc-strike" />}{det ? <button className="lc-hand t" onClick={() => setHand(pid, hands[pid] === "L" ? "R" : "L")}>{hands[pid] === "L" ? L("বাঁহাতি", "LHB") : L("ডানহাতি", "RHB")}</button> : hands[pid] === "L" && <em className="lc-hand">{L("বাঁহাতি", "LHB")}</em>}</span>
                <b>{N(b?.r || 0)}</b><small className="muted">({N(b?.b || 0)})</small>
              </div>
            );
          })}
          {bowler && (
            <div className="lc-now2-r bowl">
              <Pic kind="player" id={bowler} name={nm(bowler)} size={34} />
              <span className="lc-now2-n">{nm(bowler)}{det ? (
                <select className="lc-hand t" value={bstyles[bowler] || ""} onChange={(e) => setBstyle(bowler, e.target.value || undefined)} aria-label={L("বলের ধরন", "Bowling style")}>
                  <option value="">{L("বলের ধরন?", "Style?")}</option>
                  {BSTYLE.map(([k, bn, en]) => <option key={k} value={k}>{L(bn, en)}</option>)}
                </select>
              ) : bstyles[bowler] && <em className="lc-hand">{L(...BSTYLE.find((x) => x[0] === bstyles[bowler]).slice(1, 3))}</em>}</span>
              <b>{N(bw?.w || 0)}-{N(bw?.r || 0)}</b><small className="muted">({N(bw?.oversTxt || "0")})</small>
            </div>
          )}
          <div className="lc-over lc-over-big">{(cur.overBalls || []).map((x, k) => <i key={k} className={ballCls(x)}>{x === "0" ? "•" : x}</i>)}{Array.from({ length: Math.max(0, st.S.bpo - (cur.overBalls || []).filter((x) => !/wd|nb/.test(x)).length) }).map((_, k) => <i key={"e" + k} className="empty" />)}</div>
          {inn?.legal > 0 && <Pulse inn={inn} cur={cur} S={st.S} i={i} st={st} />}
          {balls.some((b) => b.data?.t === "b" && (b.data.i || 1) === i) && <button className="link lc-fixl" onClick={() => setSheet("fix")}>{L("আগের কোনো বল ভুল হয়েছে? ঠিক করুন", "Fix an earlier ball")}</button>}
        </div>
      </div>
      {cur.canFollowOn && !foSkip && (
        <div className="sec">
          <div className="card lc-pad lc-super">
            <b>{L(`${sideName(m, st.inns[0].bat)} এগিয়ে ${N(cur.lead)} রানে। ফলো-অন করাবেন?`, `${sideName(m, st.inns[0].bat)} lead by ${cur.lead}. Enforce the follow-on?`)}</b>
            <p className="muted lc-note">{L(`ফলো-অন করালে ${sideName(m, st.inns[1].bat)} আবার এখনই ব্যাট করবে।`, `${sideName(m, st.inns[1].bat)} would bat again straight away.`)}</p>
            <div className="lc-two"><button className="btn ghost" onClick={() => setFoSkip(true)}>{L("না, নিজেরা ব্যাট করবে", "No, bat again")}</button><button className="btn" onClick={() => push({ t: "fo" })}>{L("ফলো-অন করান", "Enforce")}</button></div>
          </div>
        </div>
      )}
      {warn && pick && <div className="sec">{warn && <div className="lc-warn" key={warn.at}><span>{warn.what}</span><button className="btn sm" onClick={() => { setWarn(null); undo(); }}>{L("শেষ বল মুছুন", "Undo")}</button><button className="link" onClick={() => setWarn(null)}>{L("ঠিক আছে", "OK")}</button></div>}</div>}
      {pick ? (
        <div className="sec">
          <div className="card lc-pad">
            {pick.over && (
              <div className="lc-ovsum">
                <small>{L(`${N(pick.over.n)} নং ওভার শেষ`, `End of over ${pick.over.n}`)}{pick.over.by ? ` · ${nm(pick.over.by)}` : ""}</small>
                <div className="lc-ovsum-r"><div className="lc-over">{pick.over.balls.map((x, k) => <i key={k} className={ballCls(x)}>{x === "0" ? "•" : x}</i>)}</div><b>{N(pick.over.runs)}<em>{L(" রান", " runs")}</em></b></div>
              </div>
            )}
            <b>{pick.title}</b>
            {pick.note && <p className="muted lc-note">{pick.note}</p>}
            <div className="lc-xi lc-xi-ph">{pick.list.map((p) => <button key={p} className="lc-xi-p" onClick={() => pick.set(p)}><Pic kind="player" id={p} name={nm(p)} size={28} /><span className="lc-xi-t">{nm(p)}{pick.sub?.(p) && <small className="muted">{pick.sub(p)}</small>}</span></button>)}</div>
            {!pick.list.length && <p className="muted lc-note">{sideXi.length ? L("বাছাই করার মতো কেউ নেই। নতুন খেলোয়াড় যোগ করুন, বা দরকার হলে ইনিংস শেষ করুন।", "No one left to pick. Add a player or end the innings.") : L("এই দলের একাদশ দেওয়া হয়নি। নাম লিখে যোগ করুন, যোগ করলেই বাছাই হয়ে যাবে।", "No XI given for this side. Type a name; the player is picked as soon as you add them.")}</p>}
            <AddToXi key={pick.side + i + sideXi.length} team={pick.side === "a" ? m.a : m.b} xi={sideXi} defOpen={!pick.list.length} onAdd={async (p) => { await addXi(pick.side, p); pick.set(p.id); }} toast={toast} />
            {balls.length > 0 && <button className="btn ghost block lc-mt" onClick={undo}>{L("শেষ বলটা মুছুন", "Undo last ball")}</button>}
            {!pick.list.length && sideXi.length > 0 && <button className="btn ghost block lc-mt" onClick={() => push({ t: "end" })}>{L("ইনিংস শেষ করুন", "End innings")}</button>}
            {cur.needOpeners && i <= 2 && !cur.test && <button className="btn ghost block lc-mt" onClick={() => setSheet("rain")}>{L(`এই ইনিংস কত ওভারের? (এখন ${N(cur.maxOv ?? st.S.overs)})`, `Overs this innings (now ${cur.maxOv ?? st.S.overs})`)}</button>}
          </div>
        </div>
      ) : (
        <div className="lc-pad-grid">
          {quick && (
            <div className="lc-quick" key={quick}>
              <span className="lc-quick-t">{quick === "wd" ? L(`ওয়াইড (${N(st.S.wd)}) + বাড়তি রান`, "Wide + extra runs") : quick === "nb" ? L(`নো-বল (${N(st.S.nb)}) + ব্যাট থেকে রান`, "No-ball + runs off bat") : quick === "b" ? L("বাই: কত রান?", "Byes: how many?") : L("লেগ বাই: কত রান?", "Leg byes: how many?")}</span>
              <div className="lc-quick-r">
                {(quick === "wd" ? [0, 1, 2, 3, 4] : quick === "nb" ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4]).map((n) => (
                  <button key={n} className={"lc-qb" + (n === 4 ? " four" : n === 6 ? " six" : "")} disabled={busy}
                    onClick={() => { setQuick(null); ball(quick === "wd" ? { x: "wd", xr: n } : quick === "nb" ? { x: "nb", r: n } : { x: quick, xr: n }); }}>{N(n)}</button>
                ))}
              </div>
              <div className="lc-quick-f">
                {quick === "nb" && <button className="link" onClick={() => { setQuick(null); setSheet("nb"); }}>{L("বাই / লেগ বাই", "Byes / leg byes")}</button>}
                <button className="link muted" onClick={() => setQuick(null)}>{L("বাতিল", "Cancel")}</button>
              </div>
            </div>
          )}
          {warn && <div className="lc-warn" key={warn.at}><span>{warn.what}</span><button className="btn sm" onClick={() => { setWarn(null); undo(); }}>{L("শেষ বল মুছুন", "Undo")}</button><button className="link" onClick={() => setWarn(null)}>{L("ঠিক আছে", "OK")}</button></div>}
          {(det || ww) && <DetailStrip mode={det ? "det" : "ww"} d={detRow?.data} label={detLabel} nm={nm} hand={detRow ? hands[detRow.data.bat] : null}
            onChange={(p) => detRow && patchBall(detRow.seq, p)} onMore={() => setDetFull(true)} />}
          {[0, 1, 2, 3, 4, 6].map((r) => <button key={r} className={"lc-k" + (r === 4 ? " four" : r === 6 ? " six" : "")} disabled={busy} onClick={() => runKey(r)}>{r === 0 ? "•" : N(r)}</button>)}
          <button className={"lc-k ex" + (quick === "wd" ? " on" : "")} disabled={busy} onClick={() => { buzz(); setQuick((q) => (q === "wd" ? null : "wd")); }}>{L("ওয়াইড", "Wd")}</button>
          <button className={"lc-k ex" + (quick === "nb" ? " on" : "")} disabled={busy} onClick={() => { buzz(); setQuick((q) => (q === "nb" ? null : "nb")); }}>{L("নো-বল", "Nb")}</button>
          <button className={"lc-k ex" + (quick === "b" ? " on" : "")} disabled={busy} onClick={() => { buzz(); setQuick((q) => (q === "b" ? null : "b")); }}>{L("বাই", "B")}</button>
          <button className={"lc-k ex" + (quick === "lb" ? " on" : "")} disabled={busy} onClick={() => { buzz(); setQuick((q) => (q === "lb" ? null : "lb")); }}>{L("লেগ বাই", "Lb")}</button>
          <button className="lc-k out" onClick={() => setSheet("w")}>{L("আউট", "Out")}</button>
          <button className="lc-k sm" disabled={!balls.length || busy} onClick={undo}>{L("মুছুন", "Undo")}</button>
          <button className="lc-k wide2" onClick={() => setSheet("more")}>{L("আরও", "More")}</button>
        </div>
      )}
      {detFull && detRow && (
        <div className="veil" onClick={() => setDetFull(false)}>
          <div className="sheet lc-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <BallDetail key={detRow.seq} d={detRow.data} label={detLabel} nm={nm}
              hand={hands[detRow.data.bat] || "R"} setHand={(v) => setHand(detRow.data.bat, v)} bstyle={bstyles[detRow.data.bowl] || "?"} setBstyle={(v) => setBstyle(detRow.data.bowl, v)}
              fielders={m.xi?.[fs] || []} onSkip={() => setDetFull(false)} onOff={() => { setDetFull(false); setMode("none"); toast(L("সাধারণ স্কোরিং", "Simple scoring")); }}
              onSave={(p) => { setDetFull(false); patchBall(detRow.seq, p); }} />
          </div>
        </div>
      )}
      {card && (
        <div className="veil" onClick={() => setCard(null)}>
          <div className="sheet lc-cardsheet" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <div className="lc-cardsheet-h">
              <div className="lc-cardsheet-t"><b>{L("দর্শকেরা যা দেখছেন", "What viewers see")}</b><a className="link" href={`/local/m/${id}`} target="_blank" rel="noopener">{L("পাবলিক পাতা খুলুন", "Open public page")}</a></div>
              <button className="lc-x" aria-label={L("বন্ধ", "Close")} onClick={() => setCard(null)}>×</button>
            </div>
            <div className="lc-cardsheet-b">
              <MatchTabs m={m} st={st} balls={balls} nm={nm} tab={card} setTab={setCard} />
            </div>
            <button className="btn block lc-mt" onClick={() => setCard(null)}>{L("স্কোর তোলায় ফিরুন", "Back to scoring")}</button>
          </div>
        </div>
      )}
      {guide && <Guide onDone={() => { setGuide(false); try { localStorage.setItem("kk_lc_guide", "1"); } catch { /* ignore */ } }} />}
      {sheet && <ScoreSheet kind={sheet} setKind={setSheet} onClose={() => setSheet(null)} ball={ball} push={push} nm={nm} striker={striker} ns={ns} bowler={bowler} bowlXI={bowlXI} S={st.S}
        fieldTeam={fs === "a" ? m.a : m.b} addFielder={(p) => addXi(fs, p)} toast={toast}
        i={i} inn={inn} cur={cur} balls={balls} fixBall={fixBall}
        changeBowler={() => { setSel({ ...sel, bowler: null }); setSheet(null); }} mode={det ? "det" : ww ? "ww" : "none"} setMode={(k) => { setMode(k); setSheet(null); toast(k === "det" ? L("পূর্ণ বিবরণ চালু", "Full detail on") : k === "ww" ? L("শটের দিক নেওয়া চালু", "Shot direction on") : L("সাধারণ স্কোরিং", "Simple scoring")); }}
        abandon={async () => { await sb.from("lc_matches").update({ status: "abandoned", updated_at: new Date().toISOString() }).eq("id", id); lgo(`/local/m/${id}`, true); }} />}
    </>
  );
}

// ── খেলার অবস্থা এক নজরে: জুটি, রান রেট, দরকারি রান রেট, সম্ভাব্য স্কোর ──
function Pulse({ inn, cur, S, i }) {
  const { L, N } = useL();
  const part = inn.parts?.[inn.parts.length - 1];
  const crr = inn.legal ? (inn.runs * S.bpo) / inn.legal : 0;
  const maxOv = cur.maxOv || S.overs;
  const items = [];
  if (part) items.push([L("জুটি", "P'ship"), `${N(part.runs)}`, L(`${N(part.balls)} বলে`, `${part.balls} b`)]);
  items.push([L("রান রেট", "CRR"), N(crr.toFixed(2))]);
  if (cur.need != null && cur.ballsLeft > 0 && !cur.test) items.push([L("দরকার", "RRR"), N(((cur.need * S.bpo) / cur.ballsLeft).toFixed(2)), null, (cur.need * S.bpo) / cur.ballsLeft > crr + 1.5 ? "hot" : "ok"]);
  else if (i === 1 && maxOv && !cur.test) items.push([L("সম্ভাব্য", "Proj."), N(Math.round(inn.runs + (crr * Math.max(0, maxOv * S.bpo - inn.legal)) / S.bpo))]);
  const lastW = inn.fow?.[inn.fow.length - 1];
  if (lastW) items.push([L("শেষ উইকেট", "Last wkt"), `${N(lastW.r)}/${N(lastW.w)}`, L(`${N(lastW.over)} ওভারে`, `${lastW.over} ov`)]);
  return <div className="lc-pulse">{items.map(([k, v, s2, tone]) => <div key={k} className={"lc-pulse-c" + (tone ? " " + tone : "")}><small>{k}</small><b>{v}</b>{s2 && <em>{s2}</em>}</div>)}</div>;
}

// ── অতিরিক্ত রান, আউট আর অন্যান্য ──
function ScoreSheet({ kind, setKind, onClose, ball, push, nm, striker, ns, bowler, bowlXI, S, i, inn, cur, balls, fixBall, changeBowler, abandon, fieldTeam, addFielder, toast, mode, setMode }) {
  const { L, N } = useL();
  const [on, setOn] = useState("legal");          // আউটের বল: বৈধ / ওয়াইড / নো-বল
  const [edit, setEdit] = useState(null);         // ঠিক করার জন্য বাছা বল
  const [ov, setOv] = useState(() => cur?.maxOv || S.overs || 0);
  const [bye, setBye] = useState(null);           // নো-বলে দৌড়ানো রান: null = ব্যাট থেকে, "b" = বাই, "lb" = লেগ বাই
  const [src, setSrc] = useState("bat");          // রানের শিট: ব্যাট / বাই / লেগ বাই
  const [rn, setRn] = useState(1);                // দৌড়ে নেওয়া রান
  const [ot, setOt] = useState(0);                // ওভারথ্রো
  const [sh1, setSh1] = useState(0);              // শর্ট রান
  const [xd, setXd] = useState(false);            // রান আউটের আগে ব্যাটাররা পার হয়েছিলেন
  const [wk, setWk] = useState(null);
  const [f, setF] = useState(null);
  const [byWk, setByWk] = useState(false);       // ক্যাচ উইকেটকিপারের (লোকাল ক্রিকেটে কিপার বদলায়, তাই প্রতি ক্যাচে)
  const [who, setWho] = useState(striker);
  const [ran, setRan] = useState(0);
  const [confirm, setConfirm] = useState(null);
  const [allK, setAllK] = useState(false);
  const Row = ({ opts, onPick, fmt }) => <div className="lc-xi">{opts.map((o) => <button key={o} className="lc-xi-p" onClick={() => onPick(o)}>{fmt ? fmt(o) : N(o)}</button>)}</div>;
  let body;
  if (kind === "wd") body = <><b>{L(`ওয়াইড (${N(S.wd)} রান)। সাথে দৌড়ে বা বাউন্ডারিতে আরও কত?`, `Wide. Extra runs?`)}</b><p className="muted lc-note">{L("ব্যাটারের নাগালের বাইরে দিয়ে যাওয়া বল। বলটা আবার করতে হয়।", "A ball out of the batter's reach; it's bowled again.")}</p><Row opts={[0, 1, 2, 3, 4]} onPick={(n) => ball({ x: "wd", xr: n })} /></>;
  else if (kind === "nb") body = (
    <>
      <b>{L(`নো-বল (${N(S.nb)} রান)। ব্যাট থেকে কত রান?`, "No-ball. Runs off the bat?")}</b>
      <div className="lc-seg3">{[[null, L("ব্যাট থেকে", "Off the bat")], ["b", L("বাই", "Byes")], ["lb", L("লেগ বাই", "Leg byes")]].map(([k, l]) => <button key={l} className={bye === k ? "on" : ""} onClick={() => setBye(k)}>{l}</button>)}</div>
      <Row opts={bye ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 6]} onPick={(n) => ball(bye ? { x: "nb", xr: n, ...(bye === "lb" ? { xk: "lb" } : {}) } : { x: "nb", r: n })} />
    </>
  );
  else if (kind === "b" || kind === "lb") body = <><b>{kind === "b" ? L("বাই: কত রান?", "Byes: how many?") : L("লেগ বাই: কত রান?", "Leg byes: how many?")}</b><p className="muted lc-note">{kind === "b" ? L("বল ব্যাটে বা শরীরে না লেগে রান।", "Runs without the ball touching bat or body.") : L("বল শরীরে লেগে রান (ব্যাটে নয়)।", "Runs off the body, not the bat.")}</p><Row opts={[1, 2, 3, 4]} onPick={(n) => ball({ x: kind, xr: n })} /></>;
  else if (kind === "w") {
    // ওয়াইডে শুধু স্টাম্পড, রান আউট, হিট উইকেট, বাধা; নো-বলে রান আউট, বাধা, দুবার মারা
    const kinds = on === "wd" ? ["stumped", "runout", "hitwicket", "obstruct"] : on === "nb" ? ["runout", "obstruct", "hittwice"]
      : (() => {
        // এই ফোনে আগে যে আউট বেশি হয়েছে সেটা আগে (প্রথম পাঁচটাই বড় করে দেখায়)
        const base = ["caught", "bowled", "runout", "lbw", "stumped", "hitwicket", "retiredout", "obstruct", "hittwice", "timedout"];
        let f = {}; try { f = JSON.parse(localStorage.getItem("kk_wk_freq") || "{}"); } catch { /* ignore */ }
        return [...base].sort((a, b) => (f[b] || 0) - (f[a] || 0) || base.indexOf(a) - base.indexOf(b));
      })();
    const needF = wk === "caught" || wk === "stumped" || wk === "runout";
    const needWho = wk === "runout" || wk === "obstruct" || wk === "retiredout" || wk === "timedout";
    const ready = wk && (!needWho || who);   // ফিল্ডারের নাম ঐচ্ছিক
    body = (
      <>
        <b>{L("বলটা কেমন ছিল?", "What kind of ball?")}</b>
        <div className="lc-seg3">{[["legal", L("সাধারণ বল", "Legal")], ["wd", L("ওয়াইড", "Wide")], ["nb", L("নো-বল", "No-ball")]].map(([k, l]) => <button key={k} className={on === k ? "on" : ""} onClick={() => { setOn(k); setWk(null); setF(null); }}>{l}</button>)}</div>
        <b className="lc-mt">{L("কীভাবে আউট?", "How out?")}</b>
        <div className="lc-wk-grid">{kinds.slice(0, on === "legal" && !allK ? 5 : 99).map((k) => <button key={k} className={"lc-wk-b" + (wk === k ? " on" : "")} onClick={() => { setWk(k); setF(null); buzz(); }}>{W_BN[k] && L(W_BN[k], k)}</button>)}
          {on === "legal" && !allK && <button className="lc-wk-b more" onClick={() => setAllK(true)}>{L("অন্যান্য", "Other")}</button>}</div>
        {needWho && ns && (
          <><b className="lc-mt">{L("কে আউট?", "Who is out?")}</b>
            <div className="lc-xi">{[striker, ns].map((p) => <button key={p} className={"lc-xi-p" + (who === p ? " on" : "")} onClick={() => setWho(p)}>{nm(p)}</button>)}</div></>
        )}
        {wk === "caught" && (
          <><b className="lc-mt">{L("ক্যাচ কে ধরেছেন?", "Who took the catch?")}</b>
            <div className="lc-seg3 two">{[[false, L("ফিল্ডার", "Fielder")], [true, L("উইকেটকিপার", "Wicketkeeper")]].map(([k, l]) => <button key={l} className={byWk === k ? "on" : ""} onClick={() => setByWk(k)}>{l}</button>)}</div></>
        )}
        {needF && (
          <><b className="lc-mt">{wk === "caught" ? (byWk ? L("উইকেটকিপার কে ছিলেন? (ঐচ্ছিক)", "Who was keeping? (optional)") : L("ক্যাচ ধরেছেন কে? (ঐচ্ছিক)", "Caught by? (optional)")) : wk === "stumped" ? L("স্টাম্প করেছেন কে? (ঐচ্ছিক)", "Stumped by? (optional)") : L("রান আউট করেছেন কে? (ঐচ্ছিক)", "Run out by? (optional)")}</b>
            <div className="lc-xi">{bowlXI.map((p) => <button key={p} className={"lc-xi-p" + (f === p ? " on" : "")} onClick={() => setF(p)}>{nm(p)}{p === bowler ? L(" (বোলার)", " (bowler)") : ""}</button>)}</div>
            {addFielder && <AddToXi team={fieldTeam} xi={bowlXI} onAdd={async (p) => { await addFielder(p); setF(p.id); }} toast={toast} label={L("বদলি ফিল্ডার বা নতুন খেলোয়াড়", "Substitute or new player")} />}</>
        )}
        {wk === "runout" && (
          <><b className="lc-mt">{L("আউটের আগে কত রান হয়েছে?", "Runs completed?")}</b>
            <div className="lc-xi">{[0, 1, 2, 3].map((n) => <button key={n} className={"lc-xi-p" + (ran === n ? " on" : "")} onClick={() => setRan(n)}>{N(n)}</button>)}</div>
            <b className="lc-mt">{L("আউটের সময় দুই ব্যাটার কি একে অপরকে পার হয়ে গিয়েছিলেন?", "Had the batters crossed?")}</b>
            <p className="muted lc-note">{L("পার হলে অপর ব্যাটার যে প্রান্তে যাচ্ছিলেন সেখানেই থাকবেন। এতে ঠিক হয় পরের বলে কে স্ট্রাইকে।", "Decides who faces the next ball.")}</p>
            <div className="lc-seg3 two">{[[false, L("না", "No")], [true, L("হ্যাঁ, পার হয়েছিলেন", "Yes, crossed")]].map(([k, l]) => <button key={l} className={xd === k ? "on" : ""} onClick={() => setXd(k)}>{l}</button>)}</div></>
        )}
        <button className="btn block lc-mt out-btn" disabled={!ready} onClick={() => {
          const w = { k: wk, out: needWho ? who : striker, f: f || null, ...(wk === "caught" ? { wk: byWk } : {}) };
          const n = wk === "runout" ? ran : 0;
          const cr = wk === "runout" ? { cross: (n + (xd ? 1 : 0)) % 2 === 1 } : {};
          // ওয়াইডে দৌড়ানো রান ওয়াইডের অতিরিক্ত; নো-বলে ব্যাটের রান
          if (on === "wd") ball({ x: "wd", xr: n, w, ...cr });
          else if (on === "nb") ball({ x: "nb", r: n, run: true, w, ...cr });
          else ball({ r: n, run: wk === "runout" ? true : undefined, w, ...cr });
        }}>{L("আউট দিন", "Confirm out")}</button>
      </>
    );
  } else if (kind === "more") {
    body = confirm ? (
      <>
        <b>{confirm === "end" ? L("ইনিংস এখনই শেষ করবেন?", "End the innings now?") : confirm === "rainend" ? L("খেলা এখানেই শেষ করবেন?", "Stop the match here?") : confirm === "dec" ? L("ইনিংস ঘোষণা করবেন?", "Declare the innings?") : confirm === "draw" ? L("ম্যাচ ড্র ঘোষণা করবেন?", "Declare the match drawn?") : L("ম্যাচ পরিত্যক্ত ঘোষণা করবেন?", "Abandon the match?")}</b>
        {confirm === "rainend" && <p className="muted lc-note">{L("এই মুহূর্তের রান আর উইকেট দেখে ডাকওয়ার্থ-লুইস পদ্ধতিতে \"পার স্কোর\" হিসাব হবে। তার চেয়ে বেশি রান থাকলে ব্যাটিং দল জিতবে, কম থাকলে বোলিং দল।", "A par score is worked out by DLS from runs and wickets now.")}</p>}
        <div className="lc-two lc-mt"><button className="btn ghost" onClick={() => setConfirm(null)}>{L("না", "No")}</button><button className="btn" onClick={() => (confirm === "end" ? push({ t: "end" }) : confirm === "rainend" ? push({ t: "end", reason: "rain" }) : confirm === "dec" ? push({ t: "end", reason: "dec" }) : confirm === "draw" ? push({ t: "draw" }) : abandon())}>{L("হ্যাঁ", "Yes")}</button></div>
      </>
    ) : (
      <div className="lc-more">
        <button className="btn ghost block" onClick={() => setKind("runs")}>{L("ওভারথ্রো, শর্ট রান, দৌড়ে ৪-৫ রান", "Overthrows, short runs, 4-5 run")}</button>
        <button className="btn ghost block" onClick={changeBowler}>{L("বোলার বদলান (ওভারের মাঝে)", "Change bowler")}</button>
        {setMode && (
          <div className="lc-more-mode">
            <small className="muted">{L("বাড়তি বিবরণ (ঐচ্ছিক; সাধারণে শুধু রান আর আউট)", "Extra detail (optional)")}</small>
            <div className="lc-seg3">{[["none", L("সাধারণ", "Simple")], ["ww", L("শটের দিক", "Direction")], ["det", L("পূর্ণ বিবরণ", "Full")]].map(([k, l]) => <button key={k} className={mode === k ? "on" : ""} onClick={() => setMode(k)}>{l}</button>)}</div>
          </div>
        )}
        <button className="btn ghost block" onClick={() => push({ t: "ret", p: striker })}>{L(`${nm(striker)} রিটায়ার্ড হার্ট`, `${nm(striker)} retired hurt`)}</button>
        {ns && <button className="btn ghost block" onClick={() => push({ t: "ret", p: ns })}>{L(`${nm(ns)} রিটায়ার্ড হার্ট`, `${nm(ns)} retired hurt`)}</button>}
        <div className="lc-two">
          <button className="btn ghost" onClick={() => push({ t: "pen", r: 5 })}>{L("পেনাল্টি ৫: ব্যাটিং দল", "5 pen: batting side")}</button>
          <button className="btn ghost" onClick={() => push({ t: "pen", r: 5, to: "field" })}>{L("পেনাল্টি ৫: ফিল্ডিং দল", "5 pen: fielding side")}</button>
        </div>
        {cur?.test ? (
          <>
            <button className="btn ghost block" onClick={() => setConfirm("dec")}>{L("ইনিংস ঘোষণা (ডিক্লেয়ার)", "Declare the innings")}</button>
            <button className="btn ghost block" onClick={() => push({ t: "day" })}>{L(`দিন ${N(cur.day || 1)}-এর খেলা শেষ (স্টাম্পস)`, `Stumps on day ${cur.day || 1}`)}</button>
            <button className="btn ghost block" onClick={() => setConfirm("draw")}>{L("ম্যাচ ড্র ঘোষণা", "Declare a draw")}</button>
          </>
        ) : (
          <>
            {i <= 2 && <button className="btn ghost block" onClick={() => setKind("rain")}>{L("বৃষ্টি বা অন্য কারণে ওভার কমান", "Reduce overs (rain etc.)")}</button>}
            {i === 2 && <button className="btn ghost block" onClick={() => setConfirm("rainend")}>{L("বৃষ্টিতে খেলা এখানেই শেষ (ডাকওয়ার্থ-লুইসে ফল)", "Stop here: result by DLS")}</button>}
          </>
        )}
        <button className="btn ghost block" onClick={() => setConfirm("end")}>{L("ইনিংস শেষ", "End innings")}</button>
        <button className="btn ghost block lc-danger" onClick={() => setConfirm("abandon")}>{L("ম্যাচ পরিত্যক্ত", "Abandon match")}</button>
      </div>
    );
  }
  if (kind === "runs") {
    const otB = ot === 4;                                   // ওভারথ্রো সীমানায় গেলে দৌড় নয়
    const counted = Math.max(0, rn - sh1) + ot;
    const crossN = rn + (otB ? 0 : ot);
    const swap = crossN % 2 === 1;
    const ev = src === "bat" ? { r: counted, run: true } : { x: src, xr: counted };
    body = (
      <>
        <b>{L("রান কোথা থেকে?", "Where did the runs come from?")}</b>
        <div className="lc-seg3">{[["bat", L("ব্যাট থেকে", "Off the bat")], ["b", L("বাই", "Byes")], ["lb", L("লেগ বাই", "Leg byes")]].map(([k, l]) => <button key={k} className={src === k ? "on" : ""} onClick={() => setSrc(k)}>{l}</button>)}</div>
        <b className="lc-mt">{L("দৌড়ে কত রান নিয়েছেন?", "Runs run")}</b>
        <div className="lc-xi">{[0, 1, 2, 3, 4, 5].map((n) => <button key={n} className={"lc-xi-p" + (rn === n ? " on" : "")} onClick={() => { setRn(n); if (sh1 > n) setSh1(0); }}>{N(n)}</button>)}</div>
        <b className="lc-mt">{L("ওভারথ্রো থেকে কত?", "Overthrows")}</b>
        <div className="lc-xi">{[0, 1, 2, 3, 4].map((n) => <button key={n} className={"lc-xi-p" + (ot === n ? " on" : "")} onClick={() => setOt(n)}>{n === 4 ? L("৪ (সীমানায়)", "4 (boundary)") : N(n)}</button>)}</div>
        <b className="lc-mt">{L("শর্ট রান (আম্পায়ার কত রান কেটেছেন)", "Short runs (disallowed)")}</b>
        <div className="lc-xi">{[0, 1, 2].filter((n) => n <= rn).map((n) => <button key={n} className={"lc-xi-p" + (sh1 === n ? " on" : "")} onClick={() => setSh1(n)}>{n ? N(n) : L("নেই", "None")}</button>)}</div>
        <div className="lc-runsum"><b>{L(`মোট ${N(counted)} রান`, `${counted} run${counted === 1 ? "" : "s"}`)}</b><small>{src === "bat" ? L("ব্যাটারের নামে", "to the batter") : src === "b" ? L("বাই, অতিরিক্তে", "as byes") : L("লেগ বাই, অতিরিক্তে", "as leg byes")} · {swap ? L("স্ট্রাইক বদলাবে", "strike changes") : L("স্ট্রাইক একই থাকবে", "same striker")}</small></div>
        <button className="btn block lc-mt" disabled={!counted && !sh1} onClick={() => ball({ ...ev, ...(ot ? { ot } : {}), ...(sh1 ? { short: sh1 } : {}), cross: swap })}>{L("দিন", "Add")}</button>
      </>
    );
  }
  if (kind === "rain") {
    const done = inn ? inn.legal / S.bpo : 0;
    const min = Math.max(1, Math.ceil(done + (inn?.legal % S.bpo ? 0 : 0)));
    const opts = []; for (let n = (cur?.maxOv || S.overs || 20); n >= min && opts.length < 30; n--) opts.push(n);
    body = (
      <>
        <b>{L(`এই ইনিংস (${i === 1 ? "প্রথম" : "দ্বিতীয়"}) কত ওভারের হবে?`, `Overs for this innings (${i === 1 ? "1st" : "2nd"})`)}</b>
        <p className="muted lc-note">{L("বৃষ্টি, আলো বা সময়ের কারণে ওভার কমলে এখানে দিন। দ্বিতীয় ইনিংসের লক্ষ্য ডাকওয়ার্থ-লুইস পদ্ধতিতে নিজে থেকে ঠিক হবে। প্রথম ইনিংসে কমালে দ্বিতীয় ইনিংসও শুরুতে সেই ওভারের হবে।", "Target for the second innings is set by DLS automatically.")}</p>
        <div className="lc-xi">{opts.map((n) => <button key={n} className={"lc-xi-p" + (ov === n ? " on" : "")} onClick={() => setOv(n)}>{N(n)}</button>)}</div>
        <button className="btn block lc-mt" disabled={!ov || ov === (cur?.maxOv || S.overs)} onClick={() => push({ t: "rain", overs: ov })}>{L(`${N(ov)} ওভার করুন`, `Set ${ov} overs`)}</button>
      </>
    );
  }
  if (kind === "fix") {
    const list = (balls || []).filter((b) => b.data?.t === "b" && (b.data.i || 1) === i).slice(-18).reverse();
    const lbl = (d) => { const x = ballLabel(d, S); return x === "0" ? "•" : x; };
    body = edit ? (
      <>
        <b>{L(`${nm(edit.data.bat)}-এর বল (${N(edit.k)} বল আগে): কী হওয়া উচিত ছিল?`, `What should this ball be?`)}</b>
        <p className="muted lc-note">{L("খেলোয়াড় আর আউট আগের মতোই থাকবে। পরের বলগুলোর স্ট্রাইকার বদলাবে না।", "Players and wickets stay the same.")}</p>
        <div className="lc-xi">{[0, 1, 2, 3, 4, 6].map((n) => <button key={n} className="lc-xi-p" onClick={() => fixBall(edit, { r: n, x: null, xr: 0, run: undefined })}>{n === 0 ? L("ডট", "Dot") : N(n)}</button>)}</div>
        <div className="lc-xi">
          {[1, 2].map((n) => <button key={"wd" + n} className="lc-xi-p ex" onClick={() => fixBall(edit, { r: 0, x: "wd", xr: n - 1 })}>{L(`ওয়াইড${n > 1 ? " + " + N(n - 1) : ""}`, `Wide${n > 1 ? " +" + (n - 1) : ""}`)}</button>)}
          {[0, 1, 4].map((n) => <button key={"nb" + n} className="lc-xi-p ex" onClick={() => fixBall(edit, { r: n, x: "nb", xr: 0 })}>{L(`নো-বল${n ? " + " + N(n) : ""}`, `No-ball${n ? " +" + n : ""}`)}</button>)}
          {[1, 4].map((n) => <button key={"b" + n} className="lc-xi-p ex" onClick={() => fixBall(edit, { r: 0, x: "b", xr: n })}>{L(`বাই ${N(n)}`, `Bye ${n}`)}</button>)}
          {[1].map((n) => <button key={"lb" + n} className="lc-xi-p ex" onClick={() => fixBall(edit, { r: 0, x: "lb", xr: n })}>{L(`লেগ বাই ${N(n)}`, `Leg bye ${n}`)}</button>)}
        </div>
        <div className="lc-two lc-mt"><button className="btn ghost" onClick={() => setEdit(null)}>{L("পেছনে", "Back")}</button><button className="btn lc-del-btn" onClick={() => fixBall(edit, null)}>{L("বলটা মুছে দিন", "Delete ball")}</button></div>
      </>
    ) : (
      <>
        <b>{L("কোন বলটা ঠিক করবেন?", "Which ball?")}</b>
        <div className="lc-fixlist">{list.map((b, k) => (
          <button key={b.seq} className="lc-fix-r" onClick={() => setEdit({ ...b, k: k + 1 })}>
            <i className={ballCls(ballLabel(b.data, S))}>{lbl(b.data)}</i>
            <span><b>{nm(b.data.bat)}</b><small className="muted">{L(`বোলার ${nm(b.data.bowl)}`, `bowler ${nm(b.data.bowl)}`)}{b.data.w ? L(" · আউট", " · out") : ""}</small></span>
            <small className="muted">{k === 0 ? L("শেষ বল", "last") : L(`${N(k + 1)} বল আগে`, `${k + 1} ago`)}</small>
          </button>
        ))}</div>
      </>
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

// ── প্রথমবার স্কোর তোলার ছোট গাইড (একবারই দেখায়) ──
function Guide({ onDone }) {
  const { L } = useL();
  const [k, setK] = useState(0);
  const steps = [
    [L("প্রতিটা বলের পর একটা চাপ", "One tap per ball"), L("রান হলে সংখ্যায় চাপুন (• মানে ডট বল)। চার আর ছক্কার আলাদা রঙের বোতাম। স্ট্রাইক বদল আর ওভার শেষ অ্যাপ নিজেই সামলায়।", "Tap the runs after each ball. Strike and overs are handled for you.")],
    [L("ওয়াইড, নো-বল, বাই, আউট", "Extras and wickets"), L("ওয়াইড, নো-বল, বাই বা লেগ বাই চাপলে কি-প্যাডেই রানের সারি আসবে, একটা সংখ্যা চাপলেই জমা। ওয়াইড-নো-বলে বাড়তি রান না হলে ০। আউটে ছোট একটা প্রশ্ন আসবে।", "Wd, Nb, B and Lb show a row of runs right on the keypad; tap one to save. Wickets ask a short question.")],
    [L("ভুল হলে চিন্তা নেই", "Made a mistake?"), L("\"মুছুন\" চাপলে শেষ বলটা মুছে যায়। আগের কোনো বল ভুল হলে ওভারের নিচে \"ঠিক করুন\" চাপুন। বৃষ্টি, সুপার ওভার আর বাকি সব \"আরও\"-তে।", "Undo removes the last ball; fix earlier ones below the over. Rain, super over and more under More.")],
  ];
  return (
    <div className="veil lc-guide-v">
      <div className="sheet lc-guide">
        <div className="lc-guide-dots">{steps.map((_, j) => <i key={j} className={j === k ? "on" : ""} />)}</div>
        <h3>{steps[k][0]}</h3>
        <p>{steps[k][1]}</p>
        <div className="lc-two lc-mt">
          <button className="btn ghost" onClick={onDone}>{L("বাদ দিন", "Skip")}</button>
          <button className="btn" onClick={() => (k < steps.length - 1 ? setK(k + 1) : onDone())}>{k < steps.length - 1 ? L("পরের", "Next") : L("শুরু করি", "Let's start")}</button>
        </div>
      </div>
    </div>
  );
}
