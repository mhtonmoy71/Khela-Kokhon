// ═══════════════════════════════════════════════════════════════
//  টুর্নামেন্টের ফরম্যাট: বাছাই, গ্রুপ ভাগ, সূচি বানানো, গ্রুপের টেবিল, নকআউটের ব্র্যাকেট
//  হিসাব src/tourFormat.js-এ
// ═══════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { sb } from "./App.jsx";
import { clockText } from "./cricket.js";
import { useL, Pic, lgo, okr } from "./Local.jsx";
import { GROUP_KEYS, GROUP_BN, splitGroups, shuffle, describe, stageFixtures, stageLabel, bracket, pendingKo, tables, koSize, THIRD, isIpl, unplayed, presets, roundStage, nextPow2 } from "./tourFormat.js";

export const DEFAULT_FMT = { type: "league", legs: 1, adv: 2, groups: 2, third: false, draw: "order" };
// ম্যাচের নিয়ম (ফরম্যাট ছাড়া), নতুন ম্যাচে বসানোর জন্য
export const rulesOf = (t) => { const { fmt, ...r } = t?.settings || {}; void fmt; return r; };
const gName = (g, L) => L(`গ্রুপ ${GROUP_BN[g]}`, `Group ${g}`);

// ── ফরম্যাট বাছাইয়ের ফর্ম ──
export function FormatForm({ value, onChange, n }) {
  const { L, N } = useL();
  const v = { ...DEFAULT_FMT, ...(value || {}) };
  if (v.type === "league" && v.adv === 4 && !v.po) v.po = "std";
  const set = (o) => onChange({ ...v, ...o });
  const Chips = ({ k, opts, fmt }) => (
    <div className="lc-chips wrap">{opts.map((o) => <button type="button" key={String(o)} className={"chip" + (v[k] === o ? " on" : "")} onClick={() => set({ [k]: o })}>{fmt ? fmt(o) : N(o)}</button>)}</div>
  );
  const adv = v.type === "league"
    ? [[0, L("শুধু লিগ", "League only")], [2, L("শীর্ষ ২: ফাইনাল", "Top 2: final")], [4, L("শীর্ষ ৪: সেমিফাইনাল", "Top 4: semis")], [8, L("শীর্ষ ৮: কোয়ার্টার ফাইনাল", "Top 8: quarters")]]
    : [[1, L("প্রতি গ্রুপের ১ম", "Group winners")], [2, L("প্রতি গ্রুপের ১ম ও ২য়", "Top 2 per group")]];
  return (
    <div className="tf-form">
      <label className="lc-lbl">{L("টুর্নামেন্ট কীভাবে হবে", "Format")}</label>
      <div className="tf-types">
        {[["league", L("লিগ", "League"), L("সবাই সবার সঙ্গে খেলবে", "Everyone plays everyone")], ["groups", L("গ্রুপ + নকআউট", "Groups + knockout"), L("গ্রুপ থেকে সেরারা পরের পর্বে", "Best of each group go through")], ["ko", L("সরাসরি নকআউট", "Knockout"), L("হারলেই বাদ, বেশি দলের জন্য", "Lose and you're out")]].map(([k, t, d]) => (
          <button type="button" key={k} className={v.type === k ? "on" : ""} onClick={() => set({ type: k, adv: k === "groups" ? 2 : k === "league" ? (v.adv >= 2 ? v.adv : 2) : v.adv })}><b>{t}</b><small>{d}</small></button>
        ))}
      </div>
      {v.type === "groups" && <><label className="lc-lbl">{L("গ্রুপ কয়টা", "Groups")}</label><Chips k="groups" opts={[2, 3, 4, 8]} /></>}
      {v.type !== "ko" && <><label className="lc-lbl">{L("প্রতিটা দল একে অপরের সঙ্গে", "Each pair plays")}</label><Chips k="legs" opts={[1, 2]} fmt={(o) => (o === 1 ? L("একবার", "Once") : L("দুবার", "Twice"))} /></>}
      {v.type !== "ko" && <><label className="lc-lbl">{v.type === "league" ? L("লিগের পর", "After the league") : L("পরের পর্বে যাবে", "Who goes through")}</label>
        <div className="lc-chips wrap">{adv.map(([o, t]) => <button type="button" key={o} className={"chip" + (v.adv === o ? " on" : "")} onClick={() => set({ adv: o })}>{t}</button>)}</div></>}
      {v.type === "league" && v.adv === 4 && <><label className="lc-lbl">{L("প্লে-অফ কীভাবে", "Playoff style")}</label><Chips k="po" opts={["ipl", "std"]} fmt={(o) => (o === "ipl" ? L("আইপিএল ধাঁচ: কোয়ালিফায়ার ও এলিমিনেটর", "IPL style: qualifiers & eliminator") : L("সেমিফাইনাল: ১-৪, ২-৩", "Semis: 1v4, 2v3"))} /></>}
      {v.type === "ko" && <><label className="lc-lbl">{L("প্রথম রাউন্ডের জুটি", "First-round pairs")}</label><Chips k="draw" opts={["order", "random"]} fmt={(o) => (o === "order" ? L("দলের তালিকার ক্রমে", "In list order") : L("লটারি করে", "Random draw"))} /></>}
      {(v.type === "ko" || v.adv >= 2 || v.type === "groups") && !isIpl(v) && (
        <label className="tf-check"><input type="checkbox" checked={!!v.third} onChange={(e) => set({ third: e.target.checked })} />{L("তৃতীয় স্থান নির্ধারণী ম্যাচও হবে", "Play a third-place match")}</label>
      )}
      <p className="tf-sum">{describe(v, n || 0, L, N) || ""}</p>
      {!n && <p className="muted lc-note">{L("দল যোগ করার পর টুর্নামেন্টের পাতার \"ফরম্যাট ও সূচি\" থেকে গ্রুপ ভাগ আর পুরো সূচি এক চাপে বানানো যাবে। পরেও ফরম্যাট বদলানো যায়।", "After adding teams, use \"Format & fixtures\" on the tournament page to split groups and create every match in one tap.")}</p>}
    </div>
  );
}

// ── তারিখ: শুরুর দিন থেকে দিনে কয়টা, প্রথম ম্যাচের সময়, দুই ম্যাচের মাঝে কত মিনিট (ঢাকার সময়) ──
export const DEF_DATES = () => ({ on: false, start: new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10), per: 2, time: "15:00", gap: 150 });
export function dateAt(dates, i) {
  if (!dates.on) return null;
  const day = Math.floor(i / Math.max(1, dates.per)), slot = i % Math.max(1, dates.per);
  const [h, mi] = (dates.time || "15:00").split(":").map(Number);
  const d = new Date(`${dates.start}T00:00:00+06:00`);
  d.setUTCDate(d.getUTCDate() + day);
  d.setUTCMinutes(d.getUTCMinutes() + h * 60 + mi + slot * (dates.gap || 0));
  return d.toISOString();
}
const toLocal = (iso) => (iso ? new Date(Date.parse(iso) + 6 * 3600e3).toISOString().slice(0, 16) : "");
const fromLocal = (v) => (v ? new Date(v + ":00+06:00").toISOString() : null);
const showDate = (iso, L) => (iso ? `${new Date(iso).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", day: "numeric", month: "short" })}, ${clockText(iso, L("bn", "en"))}` : "");

function DatesForm({ dates, setDates }) {
  const { L } = useL();
  return (
    <div className="tf-dgrid">
      <label className="field"><span>{L("প্রথম দিন", "First day")}</span><input type="date" value={dates.start} onChange={(e) => setDates({ ...dates, start: e.target.value })} /></label>
      <label className="field"><span>{L("প্রথম ম্যাচ", "First match")}</span><input type="time" value={dates.time} onChange={(e) => setDates({ ...dates, time: e.target.value })} /></label>
      <label className="field"><span>{L("দিনে কয়টা ম্যাচ", "Matches a day")}</span><input type="number" min="1" max="8" value={dates.per} onChange={(e) => setDates({ ...dates, per: Math.max(1, +e.target.value || 1) })} /></label>
      <label className="field"><span>{L("দুই ম্যাচের ব্যবধান (মিনিট)", "Gap (minutes)")}</span><input type="number" min="0" step="15" value={dates.gap} onChange={(e) => setDates({ ...dates, gap: Math.max(0, +e.target.value || 0) })} /></label>
    </div>
  );
}

// ── প্রস্তাবের নাম আর ধাপগুলো ──
function presetTitle(f, L, N) {
  const lg = f.legs === 2 ? L("লিগ, সবাই সবার সঙ্গে দুবার", "League, everyone twice") : L("লিগ, সবাই সবার সঙ্গে একবার", "League, everyone once");
  if (f.type === "league") return lg + (f.adv === 2 ? L(" + ফাইনাল", " + final") : f.adv === 4 ? (f.po === "ipl" ? L(" + আইপিএল ধাঁচের প্লে-অফ", " + IPL-style playoffs") : L(" + সেমিফাইনাল", " + semis")) : f.adv === 8 ? L(" + কোয়ার্টার ফাইনাল", " + quarters") : L(", শীর্ষ দল চ্যাম্পিয়ন", ", top team wins"));
  if (f.type === "groups") return L(`${N(f.groups)} গ্রুপ, প্রতি গ্রুপের সেরা ${N(f.adv)} দল`, `${f.groups} groups, top ${f.adv} go through`);
  return L("শুরু থেকেই নকআউট", "Straight knockout");
}
function presetFlow(f, n, L) {
  const st = [];
  if (f.type === "league") st.push(L("লিগ", "League"));
  if (f.type === "groups") st.push(L("গ্রুপ পর্ব", "Groups"));
  if (isIpl(f)) st.push(L("কোয়ালিফায়ার ১ ও এলিমিনেটর", "Q1 & Eliminator"), L("কোয়ালিফায়ার ২", "Q2"), L("ফাইনাল", "Final"));
  else { const P = koSize(f, n); for (let s = P; s >= 2; s /= 2) st.push(stageLabel(roundStage(s), L)); }
  return st;
}
const sameFmt = (a, b) => a.type === b.type && (a.type === "ko" || ((a.legs || 1) === (b.legs || 1) && (a.adv || 0) === (b.adv || 0))) && (a.type !== "groups" || (a.groups || 2) === (b.groups || 2)) && (!(a.type === "league" && a.adv === 4) || (a.po || "std") === (b.po || "std"));

// ── অ্যাডমিন: ফরম্যাট বাছাই (প্রস্তাব থেকে বা নিজে), গ্রুপ ভাগ, সূচি বানানো বা নতুন করে বানানো ──
export function FormatSheet({ t, teams, ms, onClose, onDone, toast }) {
  const { L, N } = useL();
  const ids = teams.map((x) => x.team.id);
  const name = Object.fromEntries(teams.map((x) => [x.team.id, x.team.name]));
  const opts = useMemo(() => presets(ids.length), [ids.length]);
  const saved = t.settings?.fmt;
  const [fmt, setFmt] = useState(() => (saved ? { ...DEFAULT_FMT, ...saved } : { ...DEFAULT_FMT, ...(opts[0]?.fmt || {}) }));
  const [custom, setCustom] = useState(() => !!saved && !opts.some((o) => sameFmt(o.fmt, saved)));
  const [more, setMore] = useState(false);
  const [grp, setGrp] = useState(() => {
    const g = Object.fromEntries(teams.filter((x) => x.grp).map((x) => [x.team.id, x.grp]));
    const f = saved || opts[0]?.fmt;
    if (f?.type === "groups") { const g2 = GROUP_KEYS.slice(0, f.groups || 2); if (!ids.every((id) => g2.includes(g[id]))) { const G = splitGroups(ids, f.groups || 2); for (const k in G) for (const id of G[k]) g[id] = k; } }
    return g;
  });
  const [dates, setDates] = useState(() => ({ ...DEF_DATES(), ...(t.starts_on ? { start: t.starts_on } : {}) }));
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const old = (ms || []).filter(unplayed), played = (ms || []).filter((m) => !unplayed(m));
  const [mode, setMode] = useState(old.length ? "replace" : "add");
  const base = mode === "replace" ? played : ms || [];
  const gs = GROUP_KEYS.slice(0, fmt.groups || 2);
  // গ্রুপ ঠিক আছে কিনা: সবাই কোনো না কোনো বৈধ গ্রুপে
  const grpOk = fmt.type !== "groups" || ids.every((id) => gs.includes(grp[id]));
  const auto = (rand) => { const G = splitGroups(rand ? shuffle(ids) : ids, fmt.groups || 2); const m = {}; for (const g in G) for (const id of G[g]) m[id] = g; setGrp(m); };
  const cycle = (id) => setGrp((x) => ({ ...x, [id]: gs[(gs.indexOf(x[id]) + 1) % gs.length] || gs[0] }));
  // গ্রুপের ফরম্যাট বাছলে আর গ্রুপ ঠিক না থাকলে নিজে থেকেই ভাগ করে দেওয়া
  const pick = (f) => {
    setFmt({ ...DEFAULT_FMT, ...f, third: fmt.third && !isIpl(f), draw: fmt.draw, order: f.type === fmt.type ? fmt.order : undefined });
    if (f.type === "groups") { const g2 = GROUP_KEYS.slice(0, f.groups); if (!ids.every((id) => g2.includes(grp[id]))) { const G = splitGroups(ids, f.groups); const m = {}; for (const g in G) for (const id of G[g]) m[id] = g; setGrp(m); } }
  };
  const koOrder = fmt.order?.length && mode !== "replace" ? fmt.order : null;
  const plan = useMemo(() => {
    if (fmt.type === "ko") {
      const order = koOrder || ids;
      const br = bracket({ ...fmt, order }, ids, {}, base, null);
      return pendingKo(br).map((x) => ({ a: x.a, b: x.b, stage: x.stage, slot: { r: x.r, k: x.k } }));
    }
    if (!grpOk) return [];
    return stageFixtures(fmt, ids, grp, base);
  }, [fmt, grp, ms, mode, ids.join()]);
  async function saveFmt(extra) {
    const next = { ...fmt, ...(extra || {}) };
    if (!(next.type === "league" && next.adv === 4)) delete next.po;
    else if (!next.po) next.po = "std";
    const { error } = await sb.from("lc_tournaments").update({ settings: { ...(t.settings || {}), fmt: next } }).eq("id", t.id);
    if (error) throw error;
    if (next.type === "groups") {
      for (const id of ids) if ((teams.find((x) => x.team.id === id)?.grp || null) !== (grp[id] || null)) {
        const r = await sb.from("lc_tournament_teams").update({ grp: grp[id] || null }).eq("tournament_id", t.id).eq("team_id", id);
        if (r.error) throw r.error;
      }
    }
    return next;
  }
  async function save(make) {
    if (fmt.type === "groups" && !grpOk) return toast(L("আগে সব দলকে গ্রুপে দিন", "Put every team in a group first"), 2500);
    if (make && mode === "replace" && old.length && !confirm(L(`এখনো শুরু না হওয়া ${N(old.length)}টি ম্যাচ মুছে নতুন সূচি বানানো হবে। শেষ হওয়া বা চলমান ম্যাচ থাকবে। চালিয়ে যাবেন?`, `${old.length} unplayed matches will be replaced. Played matches stay. Continue?`))) return;
    setBusy(true);
    try {
      let order = null;
      if (make && fmt.type === "ko" && !koOrder) order = fmt.draw === "random" ? shuffle(ids) : ids;
      let next = await saveFmt(order ? { order } : null);
      if (make) {
        const rules = rulesOf(t);
        if (mode === "replace" && old.length) {
          const del = old.map((m) => m.id);
          for (let i = 0; i < del.length; i += 100) okr(await sb.from("lc_matches").delete().in("id", del.slice(i, i + 100)));
        }
        let rows = plan;
        if (next.type === "ko") { const br = bracket(next, ids, {}, base, null); rows = pendingKo(br).map((x) => ({ a: x.a, b: x.b, stage: x.stage, slot: { r: x.r, k: x.k } })); }
        const ins = rows.map((x, i) => ({ tournament_id: t.id, team_a: x.a, team_b: x.b, stage: x.stage, scheduled_at: dateAt(dates, i), settings: x.slot ? { ...rules, slot: x.slot } : rules }));
        if (ins.length) okr(await sb.from("lc_matches").insert(ins));
        toast(L(`${N(ins.length)}টি ম্যাচের সূচি তৈরি হলো`, `${ins.length} matches scheduled`));
      } else toast(L("ফরম্যাট সংরক্ষণ হলো", "Format saved"));
      onDone();
    } catch (e) { console.error(e); toast(L("সংরক্ষণ করা গেল না", "Couldn't save"), 3000); setBusy(false); }
  }
  const count = plan.length;
  const shown = more ? opts : opts.slice(0, 4);
  const showPlan = all ? plan : plan.slice(0, 6);
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet tf-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>{L("ফরম্যাট ও সূচি", "Format & fixtures")}</h3>
        {ids.length < 2 ? <p className="muted">{L("আগে অন্তত দুটো দল যোগ করুন।", "Add at least two teams first.")}</p> : <>
          <p className="muted lc-note">{L(`${N(ids.length)}টি দলের জন্য যেভাবে খেলা যায়। একটা বেছে নিন, পরে যতবার খুশি বদলানো যাবে।`, `Ways to run a ${ids.length}-team tournament. Pick one; you can change it any time.`)}</p>
          <div className="tf-steph">{L("১. ফরম্যাট", "1. Format")}</div>
          <div className="tf-pres">
            {shown.map((o) => {
              const on = !custom && sameFmt(o.fmt, fmt);
              const fl = presetFlow(o.fmt, ids.length, L);
              return (
                <button type="button" key={o.key} className={"tf-pre" + (on ? " on" : "") + (o.best ? " best" : "")} onClick={() => { setCustom(false); pick(o.fmt); }}>
                  {o.best && <span className="tf-badge">{L("সেরা প্রস্তাব", "Recommended")}</span>}
                  <b>{presetTitle(o.fmt, L, N)}</b>
                  <span className="tf-flow">{fl.map((x, i) => <span key={i}>{x}</span>)}</span>
                  <span className="tf-stat"><span>{L(`মোট ${N(o.st.total)} ম্যাচ`, `${o.st.total} matches`)}</span><span>{o.fmt.type === "ko" ? L(`চ্যাম্পিয়ন হতে ${N(o.st.max)} জয়`, `${o.st.max} wins to the title`) : o.st.min === o.st.max ? L(`প্রতি দল ${N(o.st.min)} ম্যাচ`, `${o.st.min} per team`) : L(`প্রতি দল ${N(o.st.min)}–${N(o.st.max)} ম্যাচ`, `${o.st.min}–${o.st.max} per team`)}</span></span>
                  <i className="tf-radio" />
                </button>
              );
            })}
          </div>
          <div className="tf-morebar">
            {opts.length > 4 && <button type="button" className="link" onClick={() => setMore(!more)}>{more ? L("কম দেখান", "Show fewer") : L(`আরও ${N(opts.length - 4)}টি বিকল্প`, `${opts.length - 4} more options`)}</button>}
            <button type="button" className={"link" + (custom ? " on" : "")} onClick={() => setCustom(!custom)}>{custom ? L("প্রস্তাব থেকে বাছব", "Use a suggestion") : L("নিজের মতো সাজান", "Customise")}</button>
          </div>
          {custom ? <div className="card lc-pad tf-custom"><FormatForm value={fmt} onChange={(v) => pick(v)} n={ids.length} /></div> : <>
            {fmt.type === "ko" && <div className="lc-chips wrap tf-opt">{[["order", L("জুটি তালিকার ক্রমে", "Pairs in list order")], ["random", L("জুটি লটারিতে", "Random draw")]].map(([k, l]) => <button type="button" key={k} className={"chip" + (fmt.draw === k ? " on" : "")} onClick={() => setFmt({ ...fmt, draw: k, order: undefined })}>{l}</button>)}</div>}
            {koSize(fmt, ids.length) >= 4 && !isIpl(fmt) && <label className="tf-check"><input type="checkbox" checked={!!fmt.third} onChange={(e) => setFmt({ ...fmt, third: e.target.checked })} />{L("তৃতীয় স্থান নির্ধারণী ম্যাচও হবে", "Play a third-place match")}</label>}
          </>}
          {fmt.type === "groups" && (
            <div className="tf-groups">
              <div className="tf-steph">{L("২. গ্রুপ ভাগ", "2. Groups")}</div>
              <div className="tf-gh"><span><button type="button" className="chip" onClick={() => auto(false)}>{L("তালিকার ক্রমে", "In order")}</button><button type="button" className="chip" onClick={() => auto(true)}>{L("লটারি", "Random draw")}</button></span></div>
              <p className="muted lc-note">{L("কোনো দলের নামে চাপলে সেটা পরের গ্রুপে যায়।", "Tap a team to move it to the next group.")}</p>
              <div className="tf-gcols">
                {gs.map((g) => (
                  <div key={g} className="tf-gcol">
                    <small>{gName(g, L)} · {N(ids.filter((id) => grp[id] === g).length)}</small>
                    {ids.filter((id) => grp[id] === g).map((id) => <button type="button" key={id} className="tf-team" onClick={() => cycle(id)}><Pic kind="team" id={id} name={name[id]} size={20} />{name[id]}</button>)}
                  </div>
                ))}
              </div>
              {ids.some((id) => !gs.includes(grp[id])) && (
                <div className="tf-gcol tf-none"><small>{L("গ্রুপ দেওয়া হয়নি", "No group yet")}</small>{ids.filter((id) => !gs.includes(grp[id])).map((id) => <button type="button" key={id} className="tf-team" onClick={() => cycle(id)}><Pic kind="team" id={id} name={name[id]} size={20} />{name[id]}</button>)}</div>
              )}
            </div>
          )}
          <div className="tf-steph">{fmt.type === "groups" ? L("৩. সূচি", "3. Fixtures") : L("২. সূচি", "2. Fixtures")}</div>
          {old.length > 0 && (
            <div className="tf-mode">
              <button type="button" className={mode === "replace" ? "on" : ""} onClick={() => setMode("replace")}><b>{L("নতুন করে সূচি", "Fresh schedule")}</b><small>{L(`শুরু না হওয়া ${N(old.length)}টি ম্যাচ বাদ দিয়ে পুরো সূচি আবার`, `Replace ${old.length} unplayed matches`)}</small></button>
              <button type="button" className={mode === "add" ? "on" : ""} onClick={() => setMode("add")}><b>{L("শুধু বাকিগুলো যোগ", "Add missing only")}</b><small>{L("আগের সূচি যেমন আছে থাকবে", "Keep the current schedule")}</small></button>
            </div>
          )}
          {played.length > 0 && mode === "replace" && <p className="muted lc-note">{L(`শেষ হওয়া বা চলমান ${N(played.length)}টি ম্যাচ থাকবে, সেই জুটি আবার তৈরি হবে না।`, `${played.length} played matches stay and aren't repeated.`)}</p>}
          {count > 0 && <>
            <label className="tf-check"><input type="checkbox" checked={dates.on} onChange={(e) => setDates({ ...dates, on: e.target.checked })} />{L("তারিখ ও সময়ও বসিয়ে দিন", "Also set dates & times")}</label>
            {dates.on && <DatesForm dates={dates} setDates={setDates} />}
            <div className="tf-plan">
              <small className="muted">{L(`খসড়া: ${N(count)}টি ম্যাচ`, `Preview: ${count} matches`)}</small>
              {showPlan.map((x, i) => (
                <div key={i} className="tf-prow"><span className="tf-pn">{N(i + 1)}</span><span className="tf-pt">{name[x.a]} <i>{L("বনাম", "vs")}</i> {name[x.b]}</span><small className="muted">{[stageLabel(x.stage, L), showDate(dateAt(dates, i), L)].filter(Boolean).join(" · ")}</small></div>
              ))}
              {plan.length > 6 && <button type="button" className="link tf-pall" onClick={() => setAll(!all)}>{all ? L("কম দেখান", "Show less") : L(`বাকি ${N(plan.length - 6)}টি দেখুন`, `Show ${plan.length - 6} more`)}</button>}
            </div>
          </>}
          <div className="tf-acts">
            <button className="btn block" disabled={busy || !count} onClick={() => save(true)}>{busy ? "…" : count ? L(`ফিক্সচার তৈরি করুন (${N(count)}টি ম্যাচ)`, `Create fixtures (${count} matches)`) : !grpOk ? L("আগে সব দলকে গ্রুপে দিন", "Put every team in a group first") : L("সব ম্যাচ আগেই বানানো আছে", "All matches already created")}</button>
            <button className="btn ghost block" disabled={busy} onClick={() => save(false)}>{L("শুধু ফরম্যাট সংরক্ষণ করুন", "Save format only")}</button>
          </div>
          <p className="muted lc-note">{fmt.type === "ko" ? L("পরের রাউন্ডের ম্যাচ জয়ী ঠিক হলে \"নকআউট\" ট্যাব থেকে এক চাপে বানানো যাবে।", "Next-round matches can be created from the Knockout tab once winners are known.") : L("লিগ বা গ্রুপ শেষ হলে \"নকআউট\" ট্যাব থেকে পরের পর্বের ম্যাচ এক চাপে বানানো যাবে। সূচির কোনো ম্যাচ হাতে বদলাতে \"সূচি সম্পাদনা\" ব্যবহার করুন।", "When the stage ends, create knockout matches from the Knockout tab. Use \"Edit schedule\" to change any match by hand.")}</p>
        </>}
      </div>
    </div>
  );
}

// ── হাতে সূচি সম্পাদনা: শুরু না হওয়া ম্যাচের দল, তারিখ, পর্ব, ক্রম বদলানো, মোছা, নতুন যোগ ──
export function ScheduleEditor({ t, teams, ms, onClose, onDone, toast }) {
  const { L, N } = useL();
  const tl = teams.map((x) => x.team);
  const init = () => (ms || []).filter(unplayed).sort((a, b) => new Date(a.scheduled_at || a.created_at) - new Date(b.scheduled_at || b.created_at))
    .map((m) => ({ id: m.id, a: m.team_a, b: m.team_b, stage: m.stage ? stageLabel(m.stage, L) : "", at: toLocal(m.scheduled_at), o: m }));
  const [rows, setRows] = useState(init);
  const [gone, setGone] = useState([]);
  const [re, setRe] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (i, o) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...o } : x)));
  const move = (i, d) => setRows((r) => { const x = [...r]; const j = i + d; if (j < 0 || j >= x.length) return r; [x[i], x[j]] = [x[j], x[i]]; return x; });
  const del = (i) => { const x = rows[i]; if (x.id) setGone((g) => [...g, x.id]); setRows((r) => r.filter((_, k) => k !== i)); };
  const redate = () => { setRows((r) => r.map((x, i) => ({ ...x, at: toLocal(dateAt({ ...re, on: true }, i)) }))); setRe(null); };
  const dirty = (x) => !x.id || x.a !== x.o.team_a || x.b !== x.o.team_b || (x.stage || "") !== (x.o.stage ? stageLabel(x.o.stage, L) : "") || x.at !== toLocal(x.o.scheduled_at);
  const changes = rows.filter(dirty).length + gone.length;
  async function save() {
    if (rows.some((x) => !x.a || !x.b || x.a === x.b)) return toast(L("প্রতিটা ম্যাচে দুটো আলাদা দল দিন", "Each match needs two different teams"), 3000);
    setBusy(true);
    try {
      if (gone.length) okr(await sb.from("lc_matches").delete().in("id", gone));
      for (const x of rows.filter((r) => r.id && dirty(r))) okr(await sb.from("lc_matches").update({ team_a: x.a, team_b: x.b, stage: x.o.stage && x.stage === stageLabel(x.o.stage, L) ? x.o.stage : x.stage.trim() || null, scheduled_at: fromLocal(x.at) }).eq("id", x.id));
      const add = rows.filter((r) => !r.id).map((x) => ({ tournament_id: t.id, team_a: x.a, team_b: x.b, stage: x.stage.trim() || null, scheduled_at: fromLocal(x.at), settings: rulesOf(t) }));
      if (add.length) okr(await sb.from("lc_matches").insert(add));
      toast(L("সূচি হালনাগাদ হলো", "Schedule updated"));
      onDone();
    } catch (e) { console.error(e); toast(L("সংরক্ষণ করা গেল না", "Couldn't save"), 3000); setBusy(false); }
  }
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet tf-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>{L("সূচি সম্পাদনা", "Edit schedule")}</h3>
        <p className="muted lc-note">{L("শুরু না হওয়া ম্যাচগুলো এখানে। দল, তারিখ, পর্ব বদলান, ওপর-নিচ করে ক্রম সাজান, বা মুছে দিন। শেষে সংরক্ষণ চাপুন।", "Unplayed matches. Change teams, dates or stage, reorder, or delete, then save.")}</p>
        <div className="tf-ebar">
          <button type="button" className="chip" onClick={() => setRe(re ? null : { ...DEF_DATES(), on: true, start: (rows[0]?.at || "").slice(0, 10) || DEF_DATES().start })}>{L("ক্রম ধরে সব তারিখ নতুন করে", "Re-date all in order")}</button>
          <button type="button" className="chip" onClick={() => setRows((r) => [...r, { id: null, a: "", b: "", stage: "", at: "", o: {} }])}>{L("+ ম্যাচ", "+ Match")}</button>
        </div>
        {re && <div className="card lc-pad tf-re"><DatesForm dates={re} setDates={setRe} /><button className="btn block" onClick={redate}>{L(`${N(rows.length)}টি ম্যাচে তারিখ বসান`, `Apply to ${rows.length} matches`)}</button></div>}
        <div className="tf-elist">
          {rows.map((x, i) => (
            <div key={x.id || "n" + i} className={"tf-erow" + (dirty(x) ? " ch" : "")}>
              <div className="tf-ehead"><span className="tf-pn">{N(i + 1)}</span>
                <span className="tf-emv"><button type="button" aria-label={L("ওপরে", "Up")} onClick={() => move(i, -1)} disabled={!i}>↑</button><button type="button" aria-label={L("নিচে", "Down")} onClick={() => move(i, 1)} disabled={i === rows.length - 1}>↓</button><button type="button" className="tf-edel" aria-label={L("মুছুন", "Delete")} onClick={() => del(i)}>×</button></span></div>
              <div className="tf-eteams">
                <select value={x.a} onChange={(e) => set(i, { a: e.target.value })}><option value="">—</option>{tl.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}</select>
                <button type="button" className="tf-swap" aria-label={L("দল অদলবদল", "Swap")} onClick={() => set(i, { a: x.b, b: x.a })}>⇄</button>
                <select value={x.b} onChange={(e) => set(i, { b: e.target.value })}><option value="">—</option>{tl.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}</select>
              </div>
              <div className="tf-emeta">
                <input type="datetime-local" value={x.at} onChange={(e) => set(i, { at: e.target.value })} />
                <input value={x.stage} onChange={(e) => set(i, { stage: e.target.value })} placeholder={L("পর্ব", "Stage")} maxLength={40} />
              </div>
            </div>
          ))}
          {!rows.length && <div className="empty">{L("শুরু না হওয়া কোনো ম্যাচ নেই", "No unplayed matches")}</div>}
        </div>
        <div className="tf-acts tf-esave">
          <button className="btn block" disabled={busy || !changes} onClick={save}>{busy ? "…" : changes ? L(`${N(changes)}টি বদল সংরক্ষণ করুন`, `Save ${changes} changes`) : L("কোনো বদল নেই", "No changes")}</button>
        </div>
      </div>
    </div>
  );
}

// ── টেবিল: লিগ বা প্রতিটা গ্রুপ, পরের পর্বে যাওয়া দল চিহ্নিত ──
export function FmtTables({ fmt, teams, items, shortT }) {
  const { L, N } = useL();
  const ids = teams.map((x) => x.team.id);
  const grp = Object.fromEntries(teams.map((x) => [x.team.id, x.grp]));
  const tById = Object.fromEntries(teams.map((x) => [x.team.id, x.team]));
  const T = tables(fmt, ids, grp, items);
  const q = fmt?.type === "groups" ? fmt.adv || 1 : fmt?.type === "league" ? (fmt.adv >= 2 ? fmt.adv : 1) : 0;
  return (
    <>
      {T.map(({ g, rows }) => (
        <div key={g || "L"} className="tf-tbl">
          {g && <h3 className="tf-th">{gName(g, L)}</h3>}
          <div className="card lc-tbl">
            <div className="lc-tr th pt"><span>{L("দল", "Team")}</span><span>{L("ম্যাচ", "P")}</span><span>{L("জয়", "W")}</span><span>{L("হার", "L")}</span><span>{L("পয়েন্ট", "Pts")}</span><span title={L("নেট রান রেট", "Net run rate")}>{L("এনআরআর", "NRR")}</span></div>
            {rows.map((r, k) => (
              <div key={r.id} className={"lc-tr pt" + (k < q ? " tf-q" : "") + (k === q - 1 && rows.length > q ? " tf-cut" : "")}><span className="lc-pcell"><small className="muted lc-rk">{N(k + 1)}</small><Pic kind="team" id={r.id} name={shortT(tById[r.id]?.name)} size={24} /><button className="link lc-pn" title={tById[r.id]?.name} onClick={() => lgo(`/local/team/${r.id}`)}>{shortT(tById[r.id]?.name)}</button></span><span>{N(r.p)}</span><span>{N(r.w)}</span><span>{N(r.l)}</span><span><b>{N(r.pts)}</b></span><span>{N((r.nrr >= 0 ? "+" : "") + r.nrr.toFixed(2))}</span></div>
            ))}
            {!rows.length && <div className="empty">{L("এই গ্রুপে এখনো দল নেই", "No teams in this group yet")}</div>}
          </div>
        </div>
      ))}
      {q > 0 && <p className="muted lc-note tf-key"><i />{fmt.type === "groups" ? L(`প্রতি গ্রুপের শীর্ষ ${N(q)} দল পরের পর্বে`, `Top ${q} in each group go through`) : fmt.adv >= 2 ? L(`শীর্ষ ${N(q)} দল নকআউটে`, `Top ${q} go to the knockouts`) : L("শীর্ষ দল চ্যাম্পিয়ন", "Top team wins the title")}</p>}
    </>
  );
}

// ── নকআউটের ব্র্যাকেট ──
export function Bracket({ t, teams, ms, items, can, onDone, toast }) {
  const { L, N } = useL();
  const fmt = t.settings?.fmt;
  const ids = teams.map((x) => x.team.id);
  const grp = Object.fromEntries(teams.map((x) => [x.team.id, x.grp]));
  const tById = Object.fromEntries(teams.map((x) => [x.team.id, x.team]));
  const tbls = useMemo(() => (items && fmt?.type !== "ko" ? tables(fmt, ids, grp, items) : null), [items, fmt, ids.join()]);
  const br = useMemo(() => (fmt ? bracket(fmt, ids, grp, ms, tbls) : null), [fmt, ms, tbls, ids.join()]);
  const [busy, setBusy] = useState(false);
  if (!br) return <div className="card empty">{L("এই টুর্নামেন্টে নকআউট পর্ব নেই", "No knockout stage")}</div>;
  const pend = pendingKo(br);
  const src = (s) => {
    if (!s) return L("বাই", "Bye");
    let m = /^([A-H])(\d)$/.exec(s);
    if (m) return L(`${gName(m[1], L)}-এর ${N(+m[2])} নম্বর`, `${m[1]}${m[2]}`);
    m = /^L(\d+)$/.exec(s);
    if (m) return L(`লিগের ${N(+m[1])} নম্বর`, `League #${m[1]}`);
    m = /^([WL]):(\d+):(\d+)$/.exec(s);
    if (m) { const rd = br.rounds[+m[2]]; const sl = rd.slots[+m[3]]; const nm = sl?.stage ? stageLabel(sl.stage, L) : stageLabel(rd.stage, L) + (rd.slots.length > 1 ? ` ${N(+m[3] + 1)}` : ""); return m[1] === "W" ? L(`${nm}-এর জয়ী`, `Winner ${nm}`) : L(`${nm}-এর পরাজিত`, `Loser ${nm}`); }
    if (s.startsWith("T:")) return tById[s.slice(2)]?.name || "—";
    return s;
  };
  async function setWin(m, id) {
    if (!confirm(L(`${tById[id]?.name} পরের পর্বে যাবে?`, `Send ${tById[id]?.name} through?`))) return;
    setBusy(true);
    const { error } = await sb.from("lc_matches").update({ settings: { ...(m.settings || {}), koWin: id } }).eq("id", m.id);
    setBusy(false);
    if (error) return toast(L("সংরক্ষণ করা গেল না", "Couldn't save"), 3000);
    toast(L("জয়ী ঠিক হলো", "Winner set"));
    onDone();
  }
  async function make() {
    setBusy(true);
    try {
      const rules = (() => { const { fmt: _f, ...r } = t.settings || {}; void _f; return r; })();
      const rows = pend.map((x) => ({ tournament_id: t.id, team_a: x.a, team_b: x.b, stage: x.stage, settings: { ...rules, slot: x.third ? { r: x.r, k: 1, third: true } : { r: x.r, k: x.k } } }));
      okr(await sb.from("lc_matches").insert(rows));
      toast(L(`${N(rows.length)}টি ম্যাচ যোগ হলো`, `${rows.length} matches added`));
      onDone();
    } catch (e) { console.error(e); toast(L("ম্যাচ বানানো গেল না", "Couldn't create"), 3000); }
    setBusy(false);
  }
  const Side = ({ id, s, m, side, win }) => {
    const sc = m?.summary?.[side];
    const known = !!id;
    return (
      <div className={"tf-side" + (win && id === win ? " w" : win && known ? " l" : "") + (known ? "" : " tbd")}>
        {known ? <Pic kind="team" id={id} name={tById[id]?.name} size={20} /> : <i className="tf-dot" />}
        <span>{known ? tById[id]?.name || "—" : src(s)}</span>
        {sc && <b>{sc.t ? N(sc.t) : `${N(sc.r)}/${N(sc.w)}`}</b>}
      </div>
    );
  };
  const Slot = ({ s, label }) => (
    <div className={"tf-slot" + (s.m ? " has" : "") + (s.bye ? " bye" : "")} onClick={() => s.m && lgo(`/local/m/${s.m.id}`)} role={s.m ? "button" : undefined}>
      {label && <small className="tf-sl">{label}</small>}
      {s.bye ? <><Side id={s.win} s={s.srcA || s.srcB} /><small className="tf-byet">{L("বাই পেয়ে পরের রাউন্ডে", "Bye to next round")}</small></> : <>
        <Side id={s.a} s={s.srcA} m={s.m} side="a" win={s.win} />
        <Side id={s.b} s={s.srcB} m={s.m} side="b" win={s.win} />
        {s.m?.status === "live" && <small className="tf-live">{L("লাইভ", "Live")}</small>}
        {can && s.m && (s.m.status === "done" || s.m.status === "abandoned") && !s.win && s.a && s.b && (
          <div className="tf-tie" onClick={(e) => e.stopPropagation()}>
            <small>{s.m.status === "abandoned" ? L("ম্যাচ পরিত্যক্ত। পরের পর্বে কে যাবে?", "Abandoned. Who goes through?") : L("টাই। সুপার ওভার বা টসে কে জিতল?", "Tied. Who won the super over or toss?")}</small>
            <span>{[s.a, s.b].map((id) => <button type="button" key={id} className="chip" disabled={busy} onClick={() => setWin(s.m, id)}>{tById[id]?.name}</button>)}</span>
          </div>
        )}
      </>}
    </div>
  );
  const champ = br.rounds[br.rounds.length - 1].slots[0].win;
  return (
    <>
      {!br.ready && fmt.type !== "ko" && <p className="muted lc-note">{fmt.type === "groups" ? L("গ্রুপ পর্ব শেষ হলে দলগুলোর নাম বসে যাবে।", "Teams fill in when the group stage ends.") : L("লিগ শেষ হলে দলগুলোর নাম বসে যাবে।", "Teams fill in when the league ends.")}</p>}
      {can && pend.length > 0 && <button className="btn block tf-make" disabled={busy} onClick={make}>{busy ? "…" : L(`${N(pend.length)}টি নকআউট ম্যাচ বানান`, `Create ${pend.length} knockout matches`)}</button>}
      {champ && <div className="tf-champ"><span>{L("চ্যাম্পিয়ন", "Champions")}</span><Pic kind="team" id={champ} name={tById[champ]?.name} size={40} /><b>{tById[champ]?.name}</b></div>}
      <div className="tf-br">
        {br.rounds.map((rd, r) => (
          <div key={r} className="tf-round">
            <h4>{stageLabel(rd.stage, L)}</h4>
            <div className="tf-col" style={{ "--n": rd.slots.length }}>
              {rd.slots.filter((s) => !s.empty).map((s) => <Slot key={s.k} s={s} label={s.stage && rd.slots.length > 1 ? stageLabel(s.stage, L) : rd.slots.length > 1 ? `${N(s.k + 1)}` : null} />)}
            </div>
          </div>
        ))}
      </div>
      {br.third && <div className="tf-third"><h4>{stageLabel(THIRD, L)}</h4><Slot s={br.third} /></div>}
      <p className="muted lc-note">{L(`নকআউটে ${N(br.P)} দলের জায়গা। ম্যাচে চাপলে স্কোর দেখা যাবে।`, `${br.P}-team bracket. Tap a match for its score.`)}</p>
    </>
  );
}
export { koSize };

// ── এক ম্যাচের তারিখ-সময় দ্রুত বদলানো ──
export function DateSheet({ m, onClose, onDone, toast }) {
  const { L, N } = useL();
  const cur = toLocal(m.scheduled_at);
  const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const [d, setD] = useState(cur.slice(0, 10) || today);
  const [tm, setTm] = useState(cur.slice(11, 16) || "15:00");
  const [busy, setBusy] = useState(false);
  const plus = (k) => { const x = new Date(today + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  const days = [[plus(0), L("আজ", "Today")], [plus(1), L("কাল", "Tomorrow")], [plus(2), L("পরশু", "In 2 days")]];
  const times = ["09:00", "11:30", "14:00", "15:30", "16:30"];
  const { lang } = useL();
  const tLabel = (v) => clockText(fromLocal(`${today}T${v}`), lang);
  async function save(clear) {
    setBusy(true);
    const { error } = await sb.from("lc_matches").update({ scheduled_at: clear ? null : fromLocal(`${d}T${tm}`) }).eq("id", m.id);
    if (error) { toast(L("সংরক্ষণ করা গেল না", "Couldn't save"), 3000); setBusy(false); return; }
    toast(clear ? L("তারিখ সরানো হলো", "Date cleared") : L("তারিখ বদলানো হলো", "Date updated"));
    onDone();
  }
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet tf-dsheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>{L("ম্যাচের তারিখ ও সময়", "Match date & time")}</h3>
        <div className="tf-dvs"><span><Pic kind="team" id={m.team_a} name={m.a?.name} size={28} />{m.a?.name}</span><i>{L("বনাম", "vs")}</i><span><Pic kind="team" id={m.team_b} name={m.b?.name} size={28} />{m.b?.name}</span></div>
        <label className="lc-lbl">{L("দিন", "Day")}</label>
        <div className="lc-chips wrap">{days.map(([v, l]) => <button type="button" key={v} className={"chip" + (d === v ? " on" : "")} onClick={() => setD(v)}>{l}</button>)}</div>
        <input className="tf-din" type="date" value={d} onChange={(e) => setD(e.target.value)} />
        <label className="lc-lbl">{L("সময়", "Time")}</label>
        <div className="lc-chips wrap">{times.map((v) => <button type="button" key={v} className={"chip" + (tm === v ? " on" : "")} onClick={() => setTm(v)}>{tLabel(v)}</button>)}</div>
        <input className="tf-din" type="time" value={tm} onChange={(e) => setTm(e.target.value)} />
        {d && tm && <p className="tf-sum">{new Date(fromLocal(`${d}T${tm}`)).toLocaleDateString(L("bn-BD", "en-GB"), { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" })}, {clockText(fromLocal(`${d}T${tm}`), lang)}</p>}
        <div className="tf-acts">
          <button className="btn block" disabled={busy || !d || !tm} onClick={() => save(false)}>{busy ? "…" : L("সংরক্ষণ করুন", "Save")}</button>
          {m.scheduled_at && <button className="btn ghost block" disabled={busy} onClick={() => save(true)}>{L("তারিখ সরিয়ে দিন", "Clear date")}</button>}
        </div>
      </div>
    </div>
  );
}

// ── টুর্নামেন্টের পাতায় ফরম্যাটের এক লাইন ──
export function fmtShort(fmt, n, L, N) {
  if (!fmt) return "";
  const ko = (P) => stageLabel(roundStage(P), L);
  if (fmt.type === "league") {
    const lg = fmt.legs === 2 ? L("লিগ (দুবার করে)", "League (double)") : L("লিগ", "League");
    if (isIpl(fmt)) return `${lg} · ${L("শীর্ষ ৪: আইপিএল ধাঁচের প্লে-অফ", "Top 4: IPL-style playoffs")}`;
    if (fmt.adv >= 2) return `${lg} · ${fmt.adv === 2 ? L("শীর্ষ ২ দলের ফাইনাল", "Top 2 play the final") : L(`শীর্ষ ${N(fmt.adv)} দল থেকে ${ko(fmt.adv)}`, `Top ${fmt.adv} into the ${ko(fmt.adv)}`)}`;
    return `${lg} · ${L("টেবিলের শীর্ষ দল চ্যাম্পিয়ন", "Top of the table wins")}`;
  }
  if (fmt.type === "groups") return `${L(`${N(fmt.groups || 2)} গ্রুপ`, `${fmt.groups || 2} groups`)} · ${L(`প্রতি গ্রুপের সেরা ${N(fmt.adv || 1)} দল থেকে ${ko(koSize(fmt, n))}`, `Top ${fmt.adv || 1} per group into the ${ko(koSize(fmt, n))}`)}`;
  return n >= 2 ? L(`সরাসরি নকআউট · ${N(nextPow2(n))} দলের ড্র`, `Straight knockout · ${nextPow2(n)}-team draw`) : L("সরাসরি নকআউট", "Straight knockout");
}
