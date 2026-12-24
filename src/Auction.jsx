// ═══════════════════════════════════════════════════════════════
//  খেলোয়াড় নিলাম: টুর্নামেন্টের অ্যাডমিন চালান, দলের অ্যাডমিনরা নিজের ফোন থেকে ডাক দিতে পারেন,
//  দর্শকেরা লাইভ দেখেন। বিক্রি হলেই খেলোয়াড় সেই দলের স্কোয়াডে।
//  সব লেখা সার্ভারের ফাংশন দিয়ে (supabase/lc_auction.sql), এখানে শুধু দেখানো আর বোতাম
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "./App.jsx";
import { useL, lc, Pic, PersonPicker, nameMap, lgo } from "./Local.jsx";

const missing = (e) => /lc_auction|relation|function .* does not exist|schema cache/i.test(String(e?.message || e));
const ERR = {
  forbidden: ["এটা করার অনুমতি নেই", "Not allowed"], budget: ["বাজেটে কুলাবে না", "Not enough budget"], leading: ["এই দলই এখন এগিয়ে", "Already the highest bid"],
  stale: ["এর মধ্যেই অন্য ডাক এসেছে, আবার দেখুন", "Someone bid first, try again"], full: ["দলের খেলোয়াড় পূর্ণ", "Squad is full"], idle: ["এখন কোনো খেলোয়াড় তোলা নেই", "No player up"],
  busy: ["আগের খেলোয়াড়ের ফয়সালা আগে করুন", "Settle the current player first"], empty: ["তালিকায় আর কেউ নেই", "No players left"], low: ["দাম বর্তমান ডাকের চেয়ে কম", "Bid too low"],
  team: ["দলটি এই টুর্নামেন্টে নেই", "Team not in this tournament"], current: ["এখন যিনি নিলামে তাঁকে সরানো যাবে না", "Can't remove the player on the block"],
};

export default function Auction({ t, teams, can, user, toast, goProfile }) {
  const { L, N } = useL();
  const [a, setA] = useState(undefined);          // undefined = আসছে, null = নেই, false = SQL চালানো হয়নি
  const [pl, setPl] = useState([]);
  const [bids, setBids] = useState([]);
  const [names, setNames] = useState({});
  const [mine, setMine] = useState([]);          // যেসব দলের হয়ে আমি ডাক দিতে পারি (দলের অ্যাডমিন)
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);      // বিক্রির ঘোষণা
  const [tab, setTab] = useState("pool");
  const [open, setOpen] = useState(null);        // কোন দলের তালিকা খোলা
  const [edit, setEdit] = useState(false);
  const rev = useRef(-1), lastCur = useRef(null);
  const T = useMemo(() => Object.fromEntries((teams || []).map((x) => [x.team.id, x.team])), [teams]);
  const M = (n) => `৳${N(Number(n || 0).toLocaleString("en-IN"))}`;
  const fail = (r) => toast(r?.error ? L(...(ERR[r.error] || ["হলো না, আবার চেষ্টা করুন", "Failed, try again"])) + (r.error === "budget" && r.left != null ? ` (${L("বাকি", "left")} ${M(r.left)})` : "") : L("হলো না, আবার চেষ্টা করুন", "Failed, try again"), 3000);

  async function load(force) {
    const { data, error } = await sb.from("lc_auctions").select("*").eq("tournament_id", t.id).maybeSingle();
    if (error) { setA(missing(error) ? false : null); return; }
    if (!data) { setA(null); return; }
    if (!force && data.rev === rev.current) return;
    rev.current = data.rev;
    const [p, b] = await Promise.all([
      sb.from("lc_auction_players").select("player_id,base,role,status,team_id,price,sold_at,ord,player:lc_players(id,name,name_bn,user_id,created_by)").eq("auction_id", data.id).order("ord"),
      sb.from("lc_auction_bids").select("id,player_id,team_id,bid,created_at").eq("auction_id", data.id).order("id", { ascending: false }).limit(12),
    ]);
    const list = p.data || [];
    setNames(nameMap(list.map((x) => x.player).filter(Boolean)));
    // হাতুড়ি পড়লে ঘোষণা
    const prev = lastCur.current;
    if (prev && data.cur_player !== prev) {
      const x = list.find((y) => y.player_id === prev);
      if (x?.status === "sold") setFlash({ id: prev, team: x.team_id, price: x.price, at: Date.now() });
      else if (x?.status === "unsold") setFlash({ id: prev, unsold: true, at: Date.now() });
    }
    lastCur.current = data.cur_player;
    setPl(list); setBids(b.data || []); setA(data);
  }
  useEffect(() => { load(true); }, [t.id]);
  // লাইভ চলাকালে ঘন ঘন দেখা
  useEffect(() => {
    if (!a) return;
    const ms = a.status === "live" ? 2000 : 15000;
    const iv = setInterval(() => !document.hidden && load(), ms);
    return () => clearInterval(iv);
  }, [a?.id, a?.status]);
  useEffect(() => { if (!flash) return; const k = setTimeout(() => setFlash(null), 4200); return () => clearTimeout(k); }, [flash?.at]);
  useEffect(() => {
    if (!user || can || !teams?.length) { setMine([]); return; }
    Promise.all(teams.map((x) => lc.can("team", x.team.id, "admin").then((ok) => (ok ? x.team.id : null)))).then((r) => setMine(r.filter(Boolean)));
  }, [user?.id, can, teams?.length]);

  async function call(fn, args, ok) {
    setBusy(true);
    try {
      const r = await lc.rpc(fn, args);
      if (r?.ok) { ok?.(r); await load(true); } else fail(r);
      return r;
    } catch (e) { toast(missing(e) ? L("নিলামের ডেটাবেস এখনও চালু হয়নি", "Auction database not set up yet") : L("হলো না, আবার চেষ্টা করুন", "Failed, try again"), 3000); }
    finally { setBusy(false); }
  }

  if (a === undefined) return <div className="card empty">{L("আসছে…", "Loading…")}</div>;
  if (a === false) return <div className="card empty">{L("নিলাম শিগগির চালু হবে", "Auctions are coming soon")}</div>;
  if (a === null) {
    if (!can) return <div className="card empty">{L("এই টুর্নামেন্টে এখনও নিলাম খোলা হয়নি", "No auction for this tournament yet")}</div>;
    return <Setup L={L} onSave={(v) => call("lc_auction_setup", { p_tour: t.id, ...v })} busy={busy} intro />;
  }

  const nm = (id) => names[id] || "…";
  const spent = (tid) => pl.filter((x) => x.team_id === tid && x.status === "sold").reduce((s, x) => s + (x.price || 0), 0);
  const count = (tid) => pl.filter((x) => x.team_id === tid && x.status === "sold").length;
  const cur = a.cur_player ? pl.find((x) => x.player_id === a.cur_player) : null;
  const next = (tid) => (a.cur_team ? a.cur_bid + a.step : a.cur_bid);
  const bidders = can ? (teams || []).map((x) => x.team.id) : mine;
  const groups = { pool: pl.filter((x) => x.status === "pool"), sold: pl.filter((x) => x.status === "sold"), unsold: pl.filter((x) => x.status === "unsold") };
  const top = [...groups.sold].sort((x, y) => (y.price || 0) - (x.price || 0))[0];
  const exclude = pl.map((x) => x.player?.user_id).filter(Boolean);

  const addIds = (ids) => call("lc_auction_add", { p_a: a.id, p_players: ids }, (r) => toast(L(`${N(r.added)} জন যোগ হয়েছে`, `${r.added} added`)));
  async function addName(n) {
    const parts = n.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    try { const made = []; for (const p of parts) made.push((await lc.newPlayer(p)).id); await addIds(made); }
    catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }
  async function addUser(x) {
    try { const p = await lc.rpc("lc_player_for_user", { p_user: x.user_id }); await addIds([p.id]); } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }

  return (
    <div className="auc">
      {/* নিয়ম আর অবস্থা */}
      <div className="auc-top">
        <span className={"auc-st " + a.status}>{a.status === "live" ? L("লাইভ", "LIVE") : a.status === "done" ? L("শেষ", "Finished") : L("প্রস্তুতি", "Setting up")}</span>
        <small className="muted">{[L(`বাজেট ${M(a.budget)}`, `Budget ${M(a.budget)}`), L(`ভিত্তি ${M(a.base)}`, `Base ${M(a.base)}`), L(`ধাপ ${M(a.step)}`, `Step ${M(a.step)}`), a.max_players ? L(`দলপ্রতি সর্বোচ্চ ${N(a.max_players)} জন`, `Max ${a.max_players}/team`) : null].filter(Boolean).join(" · ")}</small>
        {can && <button className="link" onClick={() => setEdit((x) => !x)}>{L("নিয়ম", "Rules")}</button>}
      </div>
      {edit && can && <Setup L={L} a={a} busy={busy} onSave={(v) => call("lc_auction_setup", { p_tour: t.id, ...v }, () => setEdit(false))} />}

      {/* মঞ্চ */}
      <div className={"card auc-stage" + (cur ? " on" : "") + (flash ? (flash.unsold ? " unsold" : " sold") : "")}>
        {flash ? (
          <div className="auc-flash" key={flash.at}>
            <Pic kind="player" id={flash.id} name={nm(flash.id)} size={84} />
            <b>{nm(flash.id)}</b>
            {flash.unsold ? <span className="auc-flash-l">{L("অবিক্রীত", "UNSOLD")}</span>
              : <><span className="auc-flash-l">{L("বিক্রি!", "SOLD!")}</span><span className="auc-flash-t"><Pic kind="team" id={flash.team} name={T[flash.team]?.name} size={26} />{T[flash.team]?.name} · {M(flash.price)}</span></>}
          </div>
        ) : cur ? (
          <>
            <div className="auc-who">
              <Pic kind="player" id={cur.player_id} name={nm(cur.player_id)} size={88} />
              <div>
                <small className="muted">{L("এখন নিলামে", "On the block")}</small>
                <button className="auc-name" onClick={() => lgo(`/local/p/${cur.player_id}`)}>{nm(cur.player_id)}</button>
                <small className="muted">{[cur.role, L(`ভিত্তিমূল্য ${M(cur.base ?? a.base)}`, `Base ${M(cur.base ?? a.base)}`)].filter(Boolean).join(" · ")}</small>
              </div>
            </div>
            <div className="auc-bid" key={a.cur_bid + ":" + a.cur_team}>
              <b>{M(a.cur_bid)}</b>
              {a.cur_team ? <span className="auc-lead"><Pic kind="team" id={a.cur_team} name={T[a.cur_team]?.name} size={24} />{T[a.cur_team]?.name}</span>
                : <span className="muted">{L("এখনও কেউ ডাকেনি", "No bids yet")}</span>}
            </div>
            {bidders.length > 0 && a.status !== "done" && (
              <div className="auc-bidders">
                {bidders.map((tid) => {
                  const left = a.budget - spent(tid), nb = next(tid);
                  const full = a.max_players && count(tid) >= a.max_players;
                  const lead = a.cur_team === tid;
                  return (
                    <button key={tid} className={"auc-bb" + (lead ? " lead" : "")} disabled={busy || lead || nb > left || full}
                      onClick={() => call("lc_auction_bid", { p_a: a.id, p_team: tid, p_rev: a.rev })}>
                      <Pic kind="team" id={tid} name={T[tid]?.name} size={28} />
                      <span><b>{T[tid]?.short || T[tid]?.name}</b><small>{lead ? L("এগিয়ে", "Leading") : full ? L("পূর্ণ", "Full") : nb > left ? L("বাজেট নেই", "No budget") : M(nb)}</small></span>
                    </button>
                  );
                })}
              </div>
            )}
            {can && (
              <div className="auc-ham">
                <button className="btn" disabled={busy} onClick={() => call("lc_auction_hammer", { p_a: a.id })}>{a.cur_team ? L(`বিক্রি: ${T[a.cur_team]?.short || T[a.cur_team]?.name}, ${M(a.cur_bid)}`, `Sold to ${T[a.cur_team]?.short || T[a.cur_team]?.name}`) : L("অবিক্রীত", "Unsold")}</button>
                <button className="btn ghost" disabled={busy} onClick={() => call("lc_auction_undo", { p_a: a.id })}>{L("ফিরিয়ে নিন", "Withdraw")}</button>
              </div>
            )}
          </>
        ) : (
          <div className="auc-idle">
            {a.status === "done" ? <><b>{L("নিলাম শেষ", "Auction finished")}</b>{top && <small className="muted">{L(`সবচেয়ে দামি: ${nm(top.player_id)}, ${M(top.price)} (${T[top.team_id]?.name || ""})`, `Top buy: ${nm(top.player_id)}, ${M(top.price)}`)}</small>}</>
              : can ? <>
                <b>{groups.pool.length || groups.unsold.length ? L("পরের খেলোয়াড় তুলুন", "Bring up the next player") : L("তালিকায় খেলোয়াড় যোগ করুন", "Add players to the pool")}</b>
                {(groups.pool.length > 0 || groups.unsold.length > 0) && <button className="btn" disabled={busy} onClick={() => call("lc_auction_next", { p_a: a.id })}>{L("এলোমেলো একজন", "Random player")}</button>}
                <small className="muted">{L("বা নিচের তালিকা থেকে কাউকে বেছে 'তুলুন' চাপুন", "or pick one from the list below")}</small>
              </> : <><b>{L("পরের খেলোয়াড়ের অপেক্ষা", "Waiting for the next player")}</b><small className="muted">{L("পাতাটা খোলা রাখুন, নিজে থেকেই বদলাবে", "Keep this open, it updates live")}</small></>}
          </div>
        )}
      </div>
      {!user && a.status === "live" && <p className="muted lc-note">{L("দলের অ্যাডমিন হলে লগইন করে নিজের ফোন থেকেই ডাক দিতে পারবেন।", "Team admins can log in to bid from their own phone.")} {goProfile && <button className="link" onClick={goProfile}>{L("লগইন", "Log in")}</button>}</p>}

      {/* দলের বাজেট */}
      <h2 className="lc-ts-h">{L("দলের বাজেট", "Team purses")}</h2>
      <div className="auc-purses">
        {(teams || []).map(({ team }) => {
          const s = spent(team.id), left = a.budget - s;
          const mineList = pl.filter((x) => x.team_id === team.id && x.status === "sold").sort((x, y) => (y.price || 0) - (x.price || 0));
          return (
            <div key={team.id} className={"card auc-purse" + (open === team.id ? " open" : "") + (a.cur_team === team.id ? " lead" : "")}>
              <button className="auc-purse-h" onClick={() => setOpen(open === team.id ? null : team.id)}>
                <Pic kind="team" id={team.id} name={team.name} size={34} />
                <span className="auc-purse-t"><b>{team.name}</b><small className="muted">{L(`${N(mineList.length)} জন · খরচ ${M(s)}`, `${mineList.length} players · spent ${M(s)}`)}</small></span>
                <span className="auc-left"><b>{M(left)}</b><small className="muted">{L("বাকি", "left")}</small></span>
              </button>
              <div className="auc-bar"><i style={{ width: `${Math.min(100, (s * 100) / a.budget)}%` }} /></div>
              {open === team.id && (
                <div className="auc-purse-l">
                  {mineList.length ? mineList.map((x) => (
                    <div key={x.player_id} className="auc-row">
                      <Pic kind="player" id={x.player_id} name={nm(x.player_id)} size={26} /><span>{nm(x.player_id)}</span><b>{M(x.price)}</b>
                    </div>
                  )) : <small className="muted">{L("এখনও কেউ কেনা হয়নি", "No players bought yet")}</small>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* খেলোয়াড়ের তালিকা */}
      <h2 className="lc-ts-h">{L("খেলোয়াড়", "Players")}</h2>
      <div className="seg auc-tabs">
        {[["pool", L("অপেক্ষায়", "Waiting")], ["sold", L("বিক্রি", "Sold")], ["unsold", L("অবিক্রীত", "Unsold")]].map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} <small>{N(groups[k].length)}</small></button>
        ))}
      </div>
      <div className="card auc-list">
        {groups[tab].length === 0 && <div className="auc-row muted">{tab === "pool" ? L("তালিকা খালি", "Empty") : L("এখনও কেউ নেই", "None yet")}</div>}
        {groups[tab].map((x) => (
          <div key={x.player_id} className={"auc-row" + (x.player_id === a.cur_player ? " cur" : "")}>
            <Pic kind="player" id={x.player_id} name={nm(x.player_id)} size={30} />
            <span className="auc-row-n">{nm(x.player_id)}{x.role && <small className="muted"> · {x.role}</small>}</span>
            {x.status === "sold" ? <span className="auc-row-s"><Pic kind="team" id={x.team_id} name={T[x.team_id]?.name} size={20} /><b>{M(x.price)}</b></span>
              : <small className="muted">{M(x.base ?? a.base)}</small>}
            {can && x.status !== "sold" && !a.cur_player && a.status !== "done" && <button className="link" disabled={busy} onClick={() => call("lc_auction_next", { p_a: a.id, p_player: x.player_id })}>{L("তুলুন", "Up")}</button>}
            {can && x.status !== "sold" && x.player_id !== a.cur_player && <button className="lc-x" aria-label={L("সরান", "Remove")} onClick={() => confirm(L(`${nm(x.player_id)}-কে তালিকা থেকে সরাবেন?`, `Remove ${nm(x.player_id)}?`)) && call("lc_auction_remove", { p_a: a.id, p_player: x.player_id })}>×</button>}
            {can && x.status === "sold" && <button className="link" onClick={() => confirm(L(`${nm(x.player_id)}-এর বিক্রি বাতিল করবেন? দল থেকে সরে আবার তালিকায় যাবেন।`, `Undo this sale?`)) && call("lc_auction_undo", { p_a: a.id, p_player: x.player_id })}>{L("বাতিল", "Undo")}</button>}
          </div>
        ))}
      </div>
      {can && a.status !== "done" && (
        <div className="card auc-add">
          <b>{L("তালিকায় খেলোয়াড় যোগ", "Add players to the pool")}</b>
          <PersonPicker onPick={addUser} onPlayer={(p) => addIds([p.id])} onName={addName} exclude={exclude} busy={busy}
            placeholder={L("নাম লিখুন (কমা দিয়ে একসাথে কয়েকজন)", "Type names (comma-separated for many)")} />
          <small className="muted">{L("আগে থেকে থাকা খেলোয়াড় বা খেলা কখনে নিবন্ধিত কাউকে বাছলে তাঁর ক্যারিয়ার এক জায়গায় থাকবে।", "Pick existing players where possible so their career stays in one place.")}</small>
        </div>
      )}

      {/* শেষ ডাকগুলো */}
      {bids.length > 0 && (
        <>
          <h2 className="lc-ts-h">{L("শেষ ডাক", "Recent bids")}</h2>
          <div className="card auc-list">
            {bids.map((b) => (
              <div key={b.id} className="auc-row">
                <Pic kind="team" id={b.team_id} name={T[b.team_id]?.name} size={22} />
                <span className="auc-row-n">{T[b.team_id]?.short || T[b.team_id]?.name} <small className="muted">→ {nm(b.player_id)}</small></span>
                <b>{M(b.bid)}</b>
              </div>
            ))}
          </div>
        </>
      )}
      {can && (
        <div className="auc-end">
          {a.status !== "done" ? <button className="btn ghost block" disabled={busy || !!a.cur_player} onClick={() => confirm(L("নিলাম শেষ ঘোষণা করবেন?", "Finish the auction?")) && call("lc_auction_status", { p_a: a.id, p_status: "done" })}>{L("নিলাম শেষ", "Finish auction")}</button>
            : <button className="btn ghost block" disabled={busy} onClick={() => call("lc_auction_status", { p_a: a.id, p_status: "live" })}>{L("আবার খুলুন", "Reopen")}</button>}
        </div>
      )}
      <p className="muted lc-note">{L("বিক্রি হওয়া খেলোয়াড় সাথে সাথে দলের স্কোয়াডে যোগ হন। দলের অ্যাডমিনরা লগইন করে এই পাতা থেকেই নিজের দলের হয়ে ডাক দিতে পারেন।", "Sold players join the squad instantly. Team admins can bid for their team from this page.")}</p>
    </div>
  );
}

function Setup({ L, a, onSave, busy, intro }) {
  const [v, setV] = useState({ budget: a?.budget ?? 10000, base: a?.base ?? 500, step: a?.step ?? 100, max: a?.max_players ?? 0 });
  const f = (k, label, hint) => (
    <label className="auc-f"><span>{label}</span><input type="number" inputMode="numeric" min={k === "base" || k === "max" ? 0 : 1} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{hint && <small className="muted">{hint}</small>}</label>
  );
  const save = (e) => { e.preventDefault(); onSave({ p_budget: +v.budget || 0, p_base: +v.base || 0, p_step: +v.step || 0, p_max: +v.max || 0 }); };
  return (
    <form className="card auc-setup" onSubmit={save}>
      {intro && <><b className="auc-setup-h">{L("খেলোয়াড় নিলাম", "Player auction")}</b><p className="muted lc-note">{L("প্রতিটা দলকে সমান বাজেট দিন, খেলোয়াড়দের তালিকা বানান, তারপর একজন একজন করে তুলুন। দলের অ্যাডমিনরা নিজের ফোন থেকে ডাক দিতে পারবেন, বা আপনি নিজেই দলের নামে চেপে ডাক তুলবেন। বিক্রি হলেই খেলোয়াড় সেই দলের স্কোয়াডে।", "Give each team the same budget, build a player pool, then bring players up one by one. Sold players join the squad instantly.")}</p></>}
      <div className="auc-fs">
        {f("budget", L("দলপ্রতি বাজেট", "Budget per team"))}
        {f("base", L("ভিত্তিমূল্য", "Base price"))}
        {f("step", L("প্রতি ডাকে বাড়বে", "Bid step"))}
        {f("max", L("দলপ্রতি সর্বোচ্চ খেলোয়াড়", "Max players per team"), L("০ মানে সীমা নেই", "0 = no limit"))}
      </div>
      <button className="btn block" disabled={busy}>{intro ? L("নিলাম খুলুন", "Create auction") : L("সেভ করুন", "Save")}</button>
    </form>
  );
}
