// ═══════════════════════════════════════════════════════════════
//  টুর্নামেন্টের ফরম্যাট: বাছাই, গ্রুপ ভাগ, সূচি বানানো, গ্রুপের টেবিল, নকআউটের ব্র্যাকেট
//  হিসাব src/tourFormat.js-এ
// ═══════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { sb } from "./App.jsx";
import { useL, Pic, lgo, okr } from "./Local.jsx";
import { GROUP_KEYS, GROUP_BN, splitGroups, shuffle, describe, stageFixtures, stageLabel, bracket, pendingKo, tables, koSize, THIRD } from "./tourFormat.js";

export const DEFAULT_FMT = { type: "league", legs: 1, adv: 2, groups: 2, third: false, draw: "order" };
// ম্যাচের নিয়ম (ফরম্যাট ছাড়া), নতুন ম্যাচে বসানোর জন্য
export const rulesOf = (t) => { const { fmt, ...r } = t?.settings || {}; void fmt; return r; };
const gName = (g, L) => L(`গ্রুপ ${GROUP_BN[g]}`, `Group ${g}`);

// ── ফরম্যাট বাছাইয়ের ফর্ম ──
export function FormatForm({ value, onChange, n }) {
  const { L, N } = useL();
  const v = { ...DEFAULT_FMT, ...(value || {}) };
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
      {v.type === "ko" && <><label className="lc-lbl">{L("প্রথম রাউন্ডের জুটি", "First-round pairs")}</label><Chips k="draw" opts={["order", "random"]} fmt={(o) => (o === "order" ? L("দলের তালিকার ক্রমে", "In list order") : L("লটারি করে", "Random draw"))} /></>}
      {(v.type === "ko" || v.adv >= 2 || v.type === "groups") && (
        <label className="tf-check"><input type="checkbox" checked={!!v.third} onChange={(e) => set({ third: e.target.checked })} />{L("তৃতীয় স্থান নির্ধারণী ম্যাচও হবে", "Play a third-place match")}</label>
      )}
      <p className="tf-sum">{describe(v, n || 0, L, N) || ""}</p>
      {!n && <p className="muted lc-note">{L("দল যোগ করার পর টুর্নামেন্টের পাতার \"ফরম্যাট ও সূচি\" থেকে গ্রুপ ভাগ আর পুরো সূচি এক চাপে বানানো যাবে। পরেও ফরম্যাট বদলানো যায়।", "After adding teams, use \"Format & fixtures\" on the tournament page to split groups and create every match in one tap.")}</p>}
    </div>
  );
}

// ── অ্যাডমিন: ফরম্যাট, গ্রুপ ভাগ, সূচি বানানো ──
export function FormatSheet({ t, teams, ms, onClose, onDone, toast }) {
  const { L, N } = useL();
  const ids = teams.map((x) => x.team.id);
  const name = Object.fromEntries(teams.map((x) => [x.team.id, x.team.name]));
  const [fmt, setFmt] = useState({ ...DEFAULT_FMT, ...(t.settings?.fmt || {}) });
  const [grp, setGrp] = useState(() => {
    const g = Object.fromEntries(teams.filter((x) => x.grp).map((x) => [x.team.id, x.grp]));
    return g;
  });
  const [dates, setDates] = useState({ on: false, start: t.starts_on || new Date().toISOString().slice(0, 10), per: 2, time: "15:00", gap: 150 });
  const [busy, setBusy] = useState(false);
  const gs = GROUP_KEYS.slice(0, fmt.groups || 2);
  // গ্রুপ ঠিক আছে কিনা: সবাই কোনো না কোনো বৈধ গ্রুপে
  const grpOk = fmt.type !== "groups" || ids.every((id) => gs.includes(grp[id]));
  const auto = (rand) => { const G = splitGroups(rand ? shuffle(ids) : ids, fmt.groups || 2); const m = {}; for (const g in G) for (const id of G[g]) m[id] = g; setGrp(m); };
  const cycle = (id) => setGrp((x) => ({ ...x, [id]: gs[(gs.indexOf(x[id]) + 1) % gs.length] || gs[0] }));
  const fx = useMemo(() => (fmt.type === "ko" || !grpOk ? [] : stageFixtures(fmt, ids, grp, ms || [])), [fmt, grp, ms, ids.join()]);
  const koFirst = useMemo(() => {
    if (fmt.type !== "ko") return [];
    const order = fmt.order?.length ? fmt.order : ids;
    const br = bracket({ ...fmt, order }, ids, {}, ms || [], null);
    return pendingKo(br).filter((x) => x.r === 0 || (x.r === 1 && br.rounds[0].slots.some((s) => s.bye)));
  }, [fmt, ms, ids.join()]);
  // তারিখ: শুরুর দিন থেকে দিনে কয়টা, প্রথম ম্যাচের সময়, দুই ম্যাচের মাঝে কত মিনিট
  const when = (i) => {
    if (!dates.on) return null;
    const day = Math.floor(i / Math.max(1, dates.per)), slot = i % Math.max(1, dates.per);
    const [h, mi] = (dates.time || "15:00").split(":").map(Number);
    const d = new Date(`${dates.start}T00:00:00+06:00`);
    d.setUTCDate(d.getUTCDate() + day);
    d.setUTCMinutes(d.getUTCMinutes() + h * 60 + mi + slot * (dates.gap || 0));
    return d.toISOString();
  };
  async function saveFmt(extra) {
    const next = { ...fmt, ...(extra || {}) };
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
    setBusy(true);
    try {
      let order = null;
      if (make && fmt.type === "ko" && !(fmt.order?.length)) order = fmt.draw === "random" ? shuffle(ids) : ids;
      const next = await saveFmt(order ? { order } : null);
      if (make) {
        const rules = rulesOf(t);
        let rows;
        if (next.type === "ko") {
          const br = bracket(next, ids, {}, ms || [], null);
          rows = pendingKo(br).map((x, i) => ({ tournament_id: t.id, team_a: x.a, team_b: x.b, stage: x.stage, scheduled_at: when(i), settings: { ...rules, slot: { r: x.r, k: x.k } } }));
        } else rows = fx.map((x, i) => ({ tournament_id: t.id, team_a: x.a, team_b: x.b, stage: x.stage, scheduled_at: when(i), settings: rules }));
        if (rows.length) okr(await sb.from("lc_matches").insert(rows));
        toast(L(`${N(rows.length)}টি ম্যাচ সূচিতে যোগ হলো`, `${rows.length} matches added`));
      } else toast(L("ফরম্যাট সংরক্ষণ হলো", "Format saved"));
      onDone();
    } catch (e) { console.error(e); toast(L("সংরক্ষণ করা গেল না", "Couldn't save"), 3000); setBusy(false); }
  }
  const count = fmt.type === "ko" ? koFirst.length : fx.length;
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet tf-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>{L("ফরম্যাট ও সূচি", "Format & fixtures")}</h3>
        {ids.length < 2 ? <p className="muted">{L("আগে \"দল\" ট্যাবে অন্তত দুটো দল যোগ করুন।", "Add at least two teams first.")}</p> : <>
          <FormatForm value={fmt} onChange={(v) => setFmt({ ...v, order: v.type === fmt.type ? fmt.order : undefined })} n={ids.length} />
          {fmt.type === "groups" && (
            <div className="tf-groups">
              <div className="tf-gh"><b>{L("গ্রুপ ভাগ", "Groups")}</b>
                <span><button type="button" className="chip" onClick={() => auto(false)}>{L("তালিকার ক্রমে ভাগ", "Split in order")}</button><button type="button" className="chip" onClick={() => auto(true)}>{L("লটারি", "Random draw")}</button></span></div>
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
          {count > 0 && (
            <div className="tf-dates">
              <label className="tf-check"><input type="checkbox" checked={dates.on} onChange={(e) => setDates({ ...dates, on: e.target.checked })} />{L("ম্যাচগুলোর তারিখও বসিয়ে দিন", "Also set dates")}</label>
              {dates.on && (
                <div className="tf-dgrid">
                  <label className="field"><span>{L("প্রথম দিন", "First day")}</span><input type="date" value={dates.start} onChange={(e) => setDates({ ...dates, start: e.target.value })} /></label>
                  <label className="field"><span>{L("প্রথম ম্যাচ", "First match")}</span><input type="time" value={dates.time} onChange={(e) => setDates({ ...dates, time: e.target.value })} /></label>
                  <label className="field"><span>{L("দিনে কয়টা ম্যাচ", "Matches a day")}</span><input type="number" min="1" max="8" value={dates.per} onChange={(e) => setDates({ ...dates, per: Math.max(1, +e.target.value || 1) })} /></label>
                  <label className="field"><span>{L("দুই ম্যাচের ব্যবধান (মিনিট)", "Gap (minutes)")}</span><input type="number" min="0" step="15" value={dates.gap} onChange={(e) => setDates({ ...dates, gap: Math.max(0, +e.target.value || 0) })} /></label>
                </div>
              )}
            </div>
          )}
          <div className="tf-acts">
            <button className="btn block" disabled={busy || !count} onClick={() => save(true)}>{busy ? "…" : count ? (fmt.type === "ko" ? L(`প্রথম রাউন্ডের ${N(count)}টি ম্যাচ বানান`, `Create ${count} first-round matches`) : L(`${N(count)}টি ম্যাচের সূচি বানান`, `Create ${count} matches`)) : L("সব ম্যাচ আগেই বানানো আছে", "All matches already created")}</button>
            <button className="btn ghost block" disabled={busy} onClick={() => save(false)}>{L("শুধু ফরম্যাট সংরক্ষণ করুন", "Save format only")}</button>
          </div>
          <p className="muted lc-note">{fmt.type === "ko" ? L("পরের রাউন্ডের ম্যাচ জয়ী ঠিক হলে \"নকআউট\" ট্যাব থেকে এক চাপে বানানো যাবে।", "Next-round matches can be created from the Knockout tab once winners are known.") : L("আগে বানানো একই জুটির ম্যাচ আবার তৈরি হবে না। গ্রুপ বা লিগ শেষ হলে \"নকআউট\" ট্যাব থেকে পরের পর্বের ম্যাচ বানানো যাবে।", "Existing pairs aren't duplicated. When the stage ends, create knockout matches from the Knockout tab.")}</p>
        </>}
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
    if (m) { const rd = br.rounds[+m[2]]; const nm = stageLabel(rd.stage, L) + (rd.slots.length > 1 ? ` ${N(+m[3] + 1)}` : ""); return m[1] === "W" ? L(`${nm}-এর জয়ী`, `Winner ${nm}`) : L(`${nm}-এর পরাজিত`, `Loser ${nm}`); }
    if (s.startsWith("T:")) return tById[s.slice(2)]?.name || "—";
    return s;
  };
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
              {rd.slots.filter((s) => !s.empty).map((s) => <Slot key={s.k} s={s} label={rd.slots.length > 1 ? `${N(s.k + 1)}` : null} />)}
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
