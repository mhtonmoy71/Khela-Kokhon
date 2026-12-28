// ═══════════════════════════════════════════════════════════════
//  খেলোয়াড় নিলাম (অ্যাপের ভেতরে), তিন রকম দেখা:
//  • হোস্ট (টুর্নামেন্ট অ্যাডমিন): পুরো কনসোল। খেলোয়াড় তোলা, দলের হয়ে ডাক, গোয়িং ওয়ান্স/টোয়াইস, বিক্রি,
//    দলের বিডারদের পেডল লিংক, খেলোয়াড়ের তালিকা আর সেট, পাবলিক পর্দার লিংক
//  • দলের অনুমোদিত বিডার: নিজের দলের পেডল। বড় একটা ডাকের বোতাম, বাজেট, দলের খেলোয়াড়
//  • দর্শক: পাবলিক পর্দার লিংক আর সংক্ষেপ
//  সব লেখা সার্ভারের ফাংশন দিয়ে (supabase/lc_auction.sql, lc_auction_v2.sql)
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from "react";
import { sb } from "./App.jsx";
import { useL, lc, Pic, PersonPicker, lgo, M_SEL } from "./Local.jsx";
import { compute } from "./cricket.js";
import { playerScores } from "./BestXI.jsx";
import { QrSheet } from "./Qr.jsx";
import { useAuctionData, maxBid, nextBid, stepAt, aucMissing } from "./auctionData.js";

const ERR = {
  forbidden: ["এটা করার অনুমতি নেই", "Not allowed"], budget: ["বাজেটে কুলাবে না", "Not enough budget"], leading: ["এই দলই এখন এগিয়ে", "Already the highest bid"],
  stale: ["এর মধ্যেই অন্য ডাক এসেছে, আবার চাপুন", "Someone bid first, tap again"], full: ["দলের খেলোয়াড় পূর্ণ", "Squad is full"], idle: ["এখন কোনো খেলোয়াড় তোলা নেই", "No player up"],
  busy: ["আগের খেলোয়াড়ের ফয়সালা আগে করুন", "Settle the current player first"], empty: ["তালিকায় আর কেউ নেই", "No players left"], low: ["দাম পরের ডাকের চেয়ে কম", "Bid too low"],
  team: ["দলটি এই টুর্নামেন্টে নেই", "Team not in this tournament"], current: ["এখন যিনি নিলামে তাঁকে সরানো যাবে না", "Can't remove the player on the block"], bad: ["সংখ্যাগুলো ঠিক নেই", "Check the numbers"],
};

export default function Auction({ t, can, user, toast }) {
  const { L, N, lang } = useL();
  const D = useAuctionData(t.id, lang);
  const { a, teams, pl, bids, bidders } = D;
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [qr, setQr] = useState(null);
  const T = useMemo(() => Object.fromEntries(teams.map((x) => [x.id, x])), [teams]);
  const M = (n) => `৳${N(Number(n || 0).toLocaleString("en-IN"))}`;
  const fail = (r) => toast(r?.error ? L(...(ERR[r.error] || ["হলো না, আবার চেষ্টা করুন", "Failed, try again"])) + (r.error === "budget" && r.left != null ? ` (${L("সর্বোচ্চ", "max")} ${M(r.left)})` : "") : L("হলো না, আবার চেষ্টা করুন", "Failed, try again"), 3000);
  async function call(fn, args, ok) {
    setBusy(true);
    try {
      const r = await lc.rpc(fn, args);
      if (r?.ok) { ok?.(r); await D.reload(); } else fail(r);
      return r;
    } catch (e) { toast(aucMissing(e) ? L(fn === "lc_auction_delete" ? "মোছার ফাংশন (lc_auction_delete.sql) এখনও চালানো হয়নি" : "নিলামের নতুন ডেটাবেস (lc_auction_v2.sql) এখনও চালানো হয়নি", "Run the SQL first") : L("হলো না, আবার চেষ্টা করুন", "Failed, try again"), 3500); }
    finally { setBusy(false); }
  }
  const liveUrl = `${location.origin}/local/t/${t.id}/auction/live`;
  async function delAuction() {
    if (!confirm(L("পুরো নিলাম মুছে ফেলবেন? খেলোয়াড়ের তালিকা, সব ডাক, বিডার আর পেডল মুছে যাবে। এটা আর ফেরানো যাবে না।", "Delete the whole auction? The pool, all bids, bidders and paddles will be removed. This can't be undone."))) return;
    const sold = (D.pl || []).filter((x) => x.status === "sold").length;
    const squads = sold > 0 && confirm(L(`নিলামে বিক্রি হওয়া ${N(sold)} জন খেলোয়াড়কে দলের স্কোয়াড থেকেও সরাবেন?\n\nঠিক আছে = সরাবেন, বাতিল = স্কোয়াডে থাকবেন`, `Also remove the ${sold} sold players from team squads?\n\nOK = remove, Cancel = keep`));
    await call("lc_auction_delete", { p_a: a.id, p_squads: squads }, () => toast(L("নিলাম মুছে ফেলা হয়েছে", "Auction deleted")));
  }

  if (a === undefined) return <div className="card empty">{L("আসছে…", "Loading…")}</div>;
  if (a === false) return <div className="card empty">{L("নিলাম শিগগির চালু হবে", "Auctions are coming soon")}</div>;
  if (a === null) {
    if (!can) return <div className="card empty">{L("এই টুর্নামেন্টে এখনও নিলাম খোলা হয়নি", "No auction for this tournament yet")}</div>;
    return <Setup L={L} busy={busy} intro onSave={(v) => call("lc_auction_setup", { p_tour: t.id, ...v })} />;
  }

  const myTeam = user && bidders.find((b) => b.user_id === user.id)?.team_id;
  const cur = a.cur_player ? pl.find((x) => x.player_id === a.cur_player) : null;
  const share = (
    <div className="card auc-screen">
      <div className="auc-screen-t"><b>{L("পাবলিক পর্দা", "Public screen")}</b><small className="muted">{L("ফেসবুক লাইভ, প্রজেক্টর বা টিভিতে দেখানোর জন্য। শব্দসহ, নিজে থেকেই বদলায়।", "For Facebook Live, a projector or TV. With sound, updates live.")}</small></div>
      <div className="auc-screen-b">
        <a className="btn" href={liveUrl} target="_blank" rel="noopener">{L("পর্দা খুলুন", "Open screen")}</a>
        <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(liveUrl).then(() => toast(L("লিংক কপি হয়েছে", "Link copied")))}>{L("লিংক কপি", "Copy link")}</button>
        <button className="btn ghost" onClick={() => setQr({ url: liveUrl, title: t.name, note: L("স্ক্যান করে নিলাম লাইভ দেখুন", "Scan to watch the auction live") })}>{L("কিউআর", "QR")}</button>
      </div>
    </div>
  );
  const qrSheet = qr && <QrSheet bn={lang === "bn"} toast={toast} onClose={() => setQr(null)} url={qr.url} title={qr.title} sub={qr.sub} note={qr.note} extra={qr.extra} file="auction-qr.png" />;

  // ── দলের বিডার: পেডল ──
  if (!can && myTeam) return <>{qrSheet}<Paddle {...{ a, pl, bids, T, team: T[myTeam], cur, busy, call, L, N, M, liveUrl, user, toast }} /></>;

  // ── দর্শক ──
  if (!can) {
    const sold = pl.filter((x) => x.status === "sold").sort((x, y) => (y.price || 0) - (x.price || 0));
    return (
      <div className="auc">
        {qrSheet}{share}
        {cur && <Stage {...{ a, cur, T, bids, L, M }} />}
        <Purses {...{ a, pl, teams, L, N, M }} />
        {sold.length > 0 && <><h2 className="lc-ts-h">{L("বিক্রি হয়েছেন", "Sold")}</h2><div className="card auc-list">{sold.map((x) => <Row key={x.player_id} x={x} T={T} M={M} />)}</div></>}
        {user && <p className="muted lc-note">{L("আপনি কোনো দলের হয়ে ডাক দেবেন? হোস্টের কাছ থেকে আপনার দলের পেডল লিংক বা কিউআর চেয়ে নিন।", "Bidding for a team? Ask the host for your team's paddle link or QR.")}</p>}
      </div>
    );
  }

  // ── হোস্টের কনসোল ──
  const groups = { pool: pl.filter((x) => x.status === "pool"), sold: pl.filter((x) => x.status === "sold"), unsold: pl.filter((x) => x.status === "unsold") };
  const sets = [...new Set(pl.filter((x) => x.status !== "sold" && x.grp).map((x) => x.grp))];
  const paddle = async (tid) => {
    const r = await call("lc_auction_paddle", { p_a: a.id, p_team: tid });
    if (r?.ok) setQr({ url: `${location.origin}/local/paddle/${r.token}`, title: L(`${T[tid]?.name}: বিডারের পেডল`, `${T[tid]?.name}: bidder paddle`), sub: t.name,
      note: L("স্ক্যান করে লগইন করলেই এই দলের বিডার · ৭ দিন", "Scan and log in to bid for this team · 7 days"),
      extra: <p className="muted lc-note qr-warn">{L("শুধু এই দলের প্রতিনিধিকে দেখান বা পাঠান।", "Only share with this team's representative.")}</p> });
  };
  return (
    <div className="auc">
      {qrSheet}
      <div className="auc-top">
        <span className={"auc-st " + a.status}>{a.status === "live" ? L("লাইভ", "LIVE") : a.status === "done" ? L("শেষ", "Finished") : L("প্রস্তুতি", "Setting up")}</span>
        <small className="muted">{[L(`বাজেট ${M(a.budget)}`, `Budget ${M(a.budget)}`), L(`ভিত্তি ${M(a.base)}`, `Base ${M(a.base)}`), L(`ধাপ ${M(a.step)}`, `Step ${M(a.step)}`),
          a.min_players ? L(`দলপ্রতি কমপক্ষে ${N(a.min_players)}`, `Min ${a.min_players}`) : null, a.max_players ? L(`সর্বোচ্চ ${N(a.max_players)}`, `Max ${a.max_players}`) : null,
          a.timer ? L(`টাইমার ${N(a.timer)} সে.`, `Timer ${a.timer}s`) : null].filter(Boolean).join(" · ")}</small>
        <button className="link" onClick={() => setEdit((x) => !x)}>{L("নিয়ম", "Rules")}</button>
      </div>
      {edit && <Setup L={L} a={a} busy={busy} onSave={(v) => call("lc_auction_setup", { p_tour: t.id, ...v }, () => setEdit(false))} />}
      {share}

      {/* মঞ্চ */}
      {cur ? (
        <div className="card auc-console">
          <Stage {...{ a, cur, T, bids, L, M }} />
          <div className="auc-sub">{L("দলের হয়ে ডাক দিন", "Bid for a team")}</div>
          <div className="auc-bidders">
            {teams.map((tm) => {
              const m = maxBid(a, pl, tm.id), nb = nextBid(a), lead = a.cur_team === tm.id, full = a.max_players && m.count >= a.max_players;
              return (
                <button key={tm.id} className={"auc-bb" + (lead ? " lead" : "")} style={{ "--c": tm.color }} disabled={busy || lead || nb > m.max || full || a.status === "done"}
                  onClick={() => call("lc_auction_bid", { p_a: a.id, p_team: tm.id, p_rev: a.rev })}>
                  <Pic kind="team" id={tm.id} name={tm.name} size={28} />
                  <span><b>{tm.short || tm.name}</b><small>{lead ? L("এগিয়ে", "Leading") : full ? L("পূর্ণ", "Full") : nb > m.max ? L("বাজেট নেই", "No budget") : M(nb)}</small></span>
                </button>
              );
            })}
          </div>
          <div className="auc-calls">
            <button className={"btn ghost" + (a.call === 1 ? " on" : "")} disabled={busy || !a.cur_team} onClick={() => call("lc_auction_call", { p_a: a.id, p_call: a.call === 1 ? 0 : 1 })}>{L("গোয়িং ওয়ান্স", "Going once")}</button>
            <button className={"btn ghost" + (a.call === 2 ? " on" : "")} disabled={busy || !a.cur_team} onClick={() => call("lc_auction_call", { p_a: a.id, p_call: a.call === 2 ? 0 : 2 })}>{L("গোয়িং টোয়াইস", "Going twice")}</button>
          </div>
          <div className="auc-ham">
            <button className={"btn" + (a.cur_team ? " gold" : "")} disabled={busy} onClick={() => call("lc_auction_hammer", { p_a: a.id })}>{a.cur_team ? L(`সোল্ড: ${T[a.cur_team]?.short || T[a.cur_team]?.name}, ${M(a.cur_bid)}`, `SOLD to ${T[a.cur_team]?.short || T[a.cur_team]?.name}`) : L("অবিক্রীত", "Unsold")}</button>
            <button className="btn ghost" disabled={busy} onClick={() => confirm(L("এই খেলোয়াড়কে নিলাম থেকে ফিরিয়ে নেবেন? ডাক বাতিল হবে।", "Withdraw this player? Bids are cancelled.")) && call("lc_auction_undo", { p_a: a.id })}>{L("ফিরিয়ে নিন", "Withdraw")}</button>
          </div>
        </div>
      ) : (
        <div className="card auc-console auc-idle">
          {a.status === "done" ? <b>{L("নিলাম শেষ", "Auction finished")}</b> : <>
            <b>{groups.pool.length || groups.unsold.length ? L("পরের খেলোয়াড় তুলুন", "Bring up the next player") : L("তালিকায় খেলোয়াড় যোগ করুন", "Add players to the pool")}</b>
            {(groups.pool.length > 0 || groups.unsold.length > 0) && (
              <div className="auc-nexts">
                <button className="btn" disabled={busy} onClick={() => call("lc_auction_next", { p_a: a.id })}>{L("পরের জন (ক্রমে)", "Next in order")}</button>
                {sets.map((g) => <button key={g} className="btn ghost" disabled={busy} onClick={() => call("lc_auction_next", { p_a: a.id, p_grp: g })}>{g}</button>)}
              </div>
            )}
            <small className="muted">{L("বা নিচের তালিকায় কারও পাশে 'তুলুন' চাপুন", "or tap 'Up' next to a player below")}</small>
          </>}
        </div>
      )}

      {/* দলের বিডার */}
      <h2 className="lc-ts-h">{L("দলের অনুমোদিত বিডার", "Authorised bidders")}</h2>
      <div className="card auc-list">
        {teams.map((tm) => {
          const mine = bidders.filter((b) => b.team_id === tm.id);
          return (
            <div key={tm.id} className="auc-row auc-bdr">
              <Pic kind="team" id={tm.id} name={tm.name} size={30} />
              <span className="auc-row-n"><b>{tm.name}</b><small className="muted">{mine.length ? mine.map((b) => b.name || L("নাম নেই", "No name")).join(", ") : L("এখনও কেউ নেই", "None yet")}</small></span>
              {mine.map((b) => <button key={b.user_id} className="lc-x" title={b.name || ""} aria-label={L("সরান", "Remove")} onClick={() => confirm(L(`${b.name || "এই বিডার"}-কে সরাবেন?`, "Remove this bidder?")) && call("lc_auction_unbid", { p_a: a.id, p_user: b.user_id })}>×</button>)}
              <button className="btn sm ghost" disabled={busy} onClick={() => paddle(tm.id)}>{L("পেডল", "Paddle")}</button>
            </div>
          );
        })}
      </div>
      <p className="muted lc-note">{L("প্রতিটা দলের প্রতিনিধিকে তাঁর দলের পেডল কিউআর দিন। তিনি লগইন করে নিজের ফোন থেকে ডাক দেবেন, আর হোস্ট হিসেবে আপনি পর্দায় ঘোষণা করবেন। চাইলে আপনিও ওপরের বোতাম দিয়ে যেকোনো দলের হয়ে ডাক তুলতে পারেন।", "Give each team's representative their paddle QR. They log in and bid from their phone while you host.")}</p>

      <Purses {...{ a, pl, teams, L, N, M }} />
      <Pool {...{ t, a, pl, groups, T, busy, call, L, N, M, toast }} reload={D.reload} bidders={bidders} />
      {bids.length > 0 && (
        <>
          <h2 className="lc-ts-h">{L("শেষ ডাক", "Recent bids")}</h2>
          <div className="card auc-list">
            {bids.slice(0, 12).map((b) => (
              <div key={b.id} className="auc-row">
                <Pic kind="team" id={b.team_id} name={T[b.team_id]?.name} size={22} />
                <span className="auc-row-n">{T[b.team_id]?.short || T[b.team_id]?.name} <small className="muted">→ {pl.find((x) => x.player_id === b.player_id)?.name || "…"}{b.by_name ? ` · ${b.by_name}` : ""}</small></span>
                <b>{M(b.bid)}</b>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="auc-end">
        {a.status !== "done" ? <button className="btn ghost block" disabled={busy || !!a.cur_player} onClick={() => confirm(L("নিলাম শেষ ঘোষণা করবেন? পাবলিক পর্দায় সব দলের স্কোয়াড দেখাবে।", "Finish the auction?")) && call("lc_auction_status", { p_a: a.id, p_status: "done" })}>{L("নিলাম শেষ", "Finish auction")}</button>
          : <button className="btn ghost block" disabled={busy} onClick={() => call("lc_auction_status", { p_a: a.id, p_status: "live" })}>{L("আবার খুলুন", "Reopen")}</button>}
        <button className="btn ghost block auc-del" disabled={busy} onClick={delAuction}>{L("নিলাম মুছে ফেলুন", "Delete auction")}</button>
      </div>
    </div>
  );
}

// মঞ্চ: এখন যিনি নিলামে
function Stage({ a, cur, T, bids, L, M }) {
  const lead = a.cur_team ? T[a.cur_team] : null;
  const last = bids.find((b) => b.player_id === cur.player_id);
  return (
    <div className="auc-stage" style={lead ? { "--c": lead.color } : undefined}>
      <div className="auc-who">
        <Pic kind="player" id={cur.player_id} name={cur.name} size={72} />
        <div>
          <small className="muted">{[L("এখন নিলামে", "On the block"), cur.grp, cur.role].filter(Boolean).join(" · ")}</small>
          <button className="auc-name" onClick={() => lgo(`/local/p/${cur.player_id}`)}>{cur.name}</button>
          <small className="muted">{L(`ভিত্তিমূল্য ${M(cur.base ?? a.base)}`, `Base ${M(cur.base ?? a.base)}`)}</small>
        </div>
      </div>
      <div className="auc-bid" key={a.cur_bid + ":" + a.cur_team}>
        <b>{M(a.cur_bid)}</b>
        {lead ? <span className="auc-lead"><Pic kind="team" id={lead.id} name={lead.name} size={24} />{lead.name}{last?.by_name && last.team_id === lead.id ? <small className="muted"> · {last.by_name}</small> : null}</span>
          : <span className="muted">{L("এখনও কেউ ডাকেনি", "No bids yet")}</span>}
      </div>
      {a.call > 0 && <div className={"auc-callb c" + a.call}>{a.call === 1 ? L("গোয়িং ওয়ান্স…", "Going once…") : L("গোয়িং টোয়াইস…", "Going twice…")}</div>}
    </div>
  );
}

// দলের বিডারের পেডল
function Paddle({ a, pl, bids, T, team, cur, busy, call, L, N, M, liveUrl }) {
  const m = maxBid(a, pl, team.id), nb = nextBid(a), lead = a.cur_team === team.id;
  const full = a.max_players && m.count >= a.max_players;
  const mine = pl.filter((x) => x.team_id === team.id && x.status === "sold").sort((x, y) => (y.price || 0) - (x.price || 0));
  const [flash, setFlash] = useState(false);
  useEffect(() => { if (!flash) return; const k = setTimeout(() => setFlash(false), 700); return () => clearTimeout(k); }, [flash]);
  const why = !cur ? L("পরের খেলোয়াড়ের অপেক্ষা", "Waiting for the next player") : lead ? L("আপনার দল এগিয়ে", "Your team leads") : full ? L("দলের খেলোয়াড় পূর্ণ", "Squad full") : nb > m.max ? L("বাজেটে কুলাবে না", "Over budget") : a.status === "done" ? L("নিলাম শেষ", "Finished") : null;
  return (
    <div className="auc pad" style={{ "--c": team.color }}>
      <div className="card pad-team">
        <Pic kind="team" id={team.id} name={team.name} size={48} />
        <div><small className="muted">{L("আপনি ডাক দিচ্ছেন", "You're bidding for")}</small><b>{team.name}</b></div>
        <div className="pad-purse"><b>{M(m.left)}</b><small className="muted">{L("বাকি", "left")}</small></div>
      </div>
      <div className="pad-mini muted">{[L(`${N(m.count)} জন কেনা`, `${m.count} bought`), a.max_players ? L(`সর্বোচ্চ ${N(a.max_players)}`, `max ${a.max_players}`) : null, a.min_players ? L(`এই খেলোয়াড়ে সর্বোচ্চ ডাক ${M(Math.max(0, m.max))}`, `max bid now ${M(Math.max(0, m.max))}`) : null].filter(Boolean).join(" · ")}</div>
      {cur ? <div className="card"><Stage {...{ a, cur, T, bids, L, M }} /></div> : <div className="card auc-idle"><b>{L("পরের খেলোয়াড়ের অপেক্ষা", "Waiting for the next player")}</b><small className="muted">{L("পাতাটা খোলা রাখুন", "Keep this page open")}</small></div>}
      <button className={"pad-btn" + (flash ? " hit" : "") + (lead ? " lead" : "")} disabled={busy || !!why}
        onClick={async () => { const r = await call("lc_auction_bid", { p_a: a.id, p_team: team.id, p_rev: a.rev }); if (r?.ok) { setFlash(true); navigator.vibrate?.(40); } }}>
        {why ? <span>{why}</span> : <><small>{L("ডাক দিন", "BID")}</small><b>{M(nb)}</b><small>{L(`+${M(stepAt(a, a.cur_bid))}`, `+${M(stepAt(a, a.cur_bid))}`)}</small></>}
      </button>
      <a className="btn ghost block" href={liveUrl} target="_blank" rel="noopener">{L("পাবলিক পর্দা দেখুন", "Watch the public screen")}</a>
      <h2 className="lc-ts-h">{L("আপনার দলের কেনা খেলোয়াড়", "Your squad so far")}</h2>
      <div className="card auc-list">{mine.length ? mine.map((x) => <Row key={x.player_id} x={x} T={T} M={M} />) : <div className="auc-row muted">{L("এখনও কেউ নেই", "None yet")}</div>}</div>
    </div>
  );
}

function Purses({ a, pl, teams, L, N, M }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      <h2 className="lc-ts-h">{L("দলের বাজেট", "Team purses")}</h2>
      <div className="auc-purses">
        {teams.map((tm) => {
          const m = maxBid(a, pl, tm.id);
          const mine = pl.filter((x) => x.team_id === tm.id && x.status === "sold").sort((x, y) => (y.price || 0) - (x.price || 0));
          return (
            <div key={tm.id} className={"card auc-purse" + (a.cur_team === tm.id ? " lead" : "")} style={{ "--c": tm.color }}>
              <button className="auc-purse-h" onClick={() => setOpen(open === tm.id ? null : tm.id)}>
                <Pic kind="team" id={tm.id} name={tm.name} size={34} />
                <span className="auc-purse-t"><b>{tm.name}</b><small className="muted">{L(`${N(m.count)} জন · খরচ ${M(m.spent)}`, `${m.count} players · spent ${M(m.spent)}`)}</small></span>
                <span className="auc-left"><b>{M(m.left)}</b><small className="muted">{L("বাকি", "left")}</small></span>
              </button>
              <div className="auc-bar"><i style={{ width: `${Math.min(100, (m.spent * 100) / a.budget)}%` }} /></div>
              {open === tm.id && <div className="auc-purse-l">{mine.length ? mine.map((x) => <div key={x.player_id} className="auc-row"><Pic kind="player" id={x.player_id} name={x.name} size={26} /><span>{x.name}</span><b>{M(x.price)}</b></div>) : <small className="muted">{L("এখনও কেউ কেনা হয়নি", "No players bought yet")}</small>}</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Row({ x, T, M }) {
  return (
    <div className="auc-row">
      <Pic kind="player" id={x.player_id} name={x.name} size={28} />
      <span className="auc-row-n">{x.name}{x.role && <small className="muted"> · {x.role}</small>}</span>
      <span className="auc-row-s"><Pic kind="team" id={x.team_id} name={T[x.team_id]?.name} size={20} /><b>{M(x.price)}</b></span>
    </div>
  );
}

// খেলোয়াড়ের তালিকা (হোস্ট)
function Pool({ t, a, pl, groups, T, busy, call, L, N, M, toast, reload, bidders }) {
  const [tab, setTab] = useState("pool");
  const [def, setDef] = useState({ role: "", grp: "", base: "" });
  const [ed, setEd] = useState(null);
  const [imp, setImp] = useState(null);   // "hist" | "file"
  const bUsers = new Set((bidders || []).map((b) => b.user_id).filter(Boolean));
  const exclude = [...pl.map((x) => x.player?.user_id).filter(Boolean), ...bUsers];
  // বিডার নিজে নিলামে উঠবেন না
  const bidInPool = pl.filter((x) => x.status !== "sold" && bUsers.has(x.player?.user_id));
  async function dropBidders() {
    for (const x of bidInPool) await lc.rpc("lc_auction_remove", { p_a: a.id, p_player: x.player_id }).catch(() => null);
    await reload(); toast(L("বিডারদের তালিকা থেকে সরানো হয়েছে", "Bidders removed from the pool"));
  }
  const addIds = (ids) => call("lc_auction_add", { p_a: a.id, p_players: ids, p_base: def.base === "" ? null : +def.base, p_role: def.role || null, p_grp: def.grp || null }, (r) => toast(L(`${N(r.added)} জন যোগ হয়েছে`, `${r.added} added`)));
  async function addName(n) {
    const parts = n.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    try { const made = []; for (const p of parts) made.push((await lc.newPlayer(p)).id); await addIds(made); } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); }
  }
  async function addUser(x) { try { const p = await lc.rpc("lc_player_for_user", { p_user: x.user_id }); await addIds([p.id]); } catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); } }
  const ROLES = [L("ব্যাটার", "Batter"), L("বোলার", "Bowler"), L("অলরাউন্ডার", "All-rounder"), L("উইকেটকিপার", "Keeper")];
  return (
    <>
      <h2 className="lc-ts-h">{L("খেলোয়াড়", "Players")}</h2>
      <div className="seg auc-tabs">
        {[["pool", L("অপেক্ষায়", "Waiting")], ["sold", L("বিক্রি", "Sold")], ["unsold", L("অবিক্রীত", "Unsold")]].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} <small>{N(groups[k].length)}</small></button>)}
      </div>
      {bidInPool.length > 0 && a.status !== "done" && (
        <div className="card auc-warn">
          <span>{L(`${N(bidInPool.length)} জন বিডার খেলোয়াড়ের তালিকাতেও আছেন: `, `${bidInPool.length} bidder(s) are also in the pool: `)}<b>{bidInPool.map((x) => x.name).join(", ")}</b></span>
          <button className="btn sm" disabled={busy} onClick={dropBidders}>{L("তালিকা থেকে সরান", "Remove")}</button>
        </div>
      )}
      <div className="card auc-list">
        {groups[tab].length === 0 && <div className="auc-row muted">{tab === "pool" ? L("তালিকা খালি", "Empty") : L("এখনও কেউ নেই", "None yet")}</div>}
        {groups[tab].map((x) => ed === x.player_id ? (
          <EditRow key={x.player_id} x={x} a={a} L={L} ROLES={ROLES} busy={busy} onCancel={() => setEd(null)} onSave={(v) => call("lc_auction_edit", { p_a: a.id, p_player: x.player_id, ...v }, () => setEd(null))} />
        ) : (
          <div key={x.player_id} className={"auc-row" + (x.player_id === a.cur_player ? " cur" : "")}>
            <Pic kind="player" id={x.player_id} name={x.name} size={30} />
            <button className="auc-row-n auc-row-btn" disabled={x.status === "sold"} onClick={() => setEd(x.player_id)}>{x.name}{bUsers.has(x.player?.user_id) && <em className="auc-tag">{L("বিডার", "Bidder")}</em>}<small className="muted">{[x.grp, x.role].filter(Boolean).map((s) => " · " + s).join("")}</small></button>
            {x.status === "sold" ? <span className="auc-row-s"><Pic kind="team" id={x.team_id} name={T[x.team_id]?.name} size={20} /><b>{M(x.price)}</b></span> : <small className="muted">{M(x.base ?? a.base)}</small>}
            {x.status !== "sold" && !a.cur_player && a.status !== "done" && <button className="link" disabled={busy} onClick={() => call("lc_auction_next", { p_a: a.id, p_player: x.player_id })}>{L("তুলুন", "Up")}</button>}
            {x.status !== "sold" && x.player_id !== a.cur_player && <button className="lc-x" aria-label={L("সরান", "Remove")} onClick={() => confirm(L(`${x.name}-কে তালিকা থেকে সরাবেন?`, `Remove ${x.name}?`)) && call("lc_auction_remove", { p_a: a.id, p_player: x.player_id })}>×</button>}
            {x.status === "sold" && <button className="link" onClick={() => confirm(L(`${x.name}-এর বিক্রি বাতিল করবেন? দল থেকে সরে আবার তালিকায় যাবেন।`, "Undo this sale?")) && call("lc_auction_undo", { p_a: a.id, p_player: x.player_id })}>{L("বাতিল", "Undo")}</button>}
          </div>
        ))}
      </div>
      {imp && <ImportSheet mode={imp} t={t} a={a} pl={pl} def={def} L={L} N={N} toast={toast} reload={reload} bidders={bidders} onClose={() => setImp(null)} />}
      {a.status !== "done" && (
        <div className="card auc-add">
          <b>{L("তালিকায় খেলোয়াড় যোগ", "Add players to the pool")}</b>
          <div className="auc-defs">
            <select value={def.role} onChange={(e) => setDef({ ...def, role: e.target.value })}><option value="">{L("ভূমিকা", "Role")}</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
            <input value={def.grp} onChange={(e) => setDef({ ...def, grp: e.target.value })} placeholder={L("সেট (যেমন মার্কি)", "Set (e.g. Marquee)")} />
            <input type="number" inputMode="numeric" value={def.base} onChange={(e) => setDef({ ...def, base: e.target.value })} placeholder={L(`ভিত্তি ${a.base}`, `Base ${a.base}`)} />
          </div>
          <div className="auc-imp-b">
            <button className="btn ghost" onClick={() => setImp("hist")}>{L("আগের খেলোয়াড় একসাথে আনুন", "Import past players")}</button>
            <button className="btn ghost" onClick={() => setImp("file")}>{L("এক্সেল / CSV ফাইল", "Excel / CSV file")}</button>
          </div>
          <PersonPicker onPick={addUser} onPlayer={(p) => addIds([p.id])} onName={addName} exclude={exclude} busy={busy} placeholder={L("নাম লিখুন (কমা দিয়ে একসাথে কয়েকজন)", "Type names (comma-separated for many)")} />
          <small className="muted">{L("ওপরের ভূমিকা, সেট আর ভিত্তিমূল্য নতুন যোগ হওয়া সবার ক্ষেত্রে বসবে। পরে কারও নামে চেপে আলাদা করে বদলানো যায়।", "Role, set and base above apply to everyone you add now. Tap a name later to change it.")}</small>
        </div>
      )}
    </>
  );
}

function EditRow({ x, a, L, ROLES, busy, onSave, onCancel }) {
  const [v, setV] = useState({ base: x.base ?? "", role: x.role || "", grp: x.grp || "" });
  return (
    <div className="auc-row auc-edit">
      <b>{x.name}</b>
      <div className="auc-defs">
        <select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}><option value="">{L("ভূমিকা", "Role")}</option>{[...new Set([...ROLES, v.role].filter(Boolean))].map((r) => <option key={r}>{r}</option>)}</select>
        <input value={v.grp} onChange={(e) => setV({ ...v, grp: e.target.value })} placeholder={L("সেট", "Set")} />
        <input type="number" inputMode="numeric" value={v.base} onChange={(e) => setV({ ...v, base: e.target.value })} placeholder={L(`ভিত্তি ${a.base}`, `Base ${a.base}`)} />
      </div>
      <div className="auc-edit-b">
        <button className="btn sm" disabled={busy} onClick={() => onSave({ p_base: v.base === "" ? null : +v.base, p_role: v.role, p_grp: v.grp })}>{L("সেভ", "Save")}</button>
        <button className="btn sm ghost" onClick={onCancel}>{L("বাদ", "Cancel")}</button>
      </div>
    </div>
  );
}

function Setup({ L, a, onSave, busy, intro }) {
  const t0 = Array.isArray(a?.tiers) ? a.tiers : [];
  const [v, setV] = useState({ title: a?.title || "", budget: a?.budget ?? 10000, base: a?.base ?? 500, step: a?.step ?? 100, min: a?.min_players ?? 0, max: a?.max_players ?? 0, timer: a?.timer ?? 20,
    t1f: t0[0]?.from ?? "", t1s: t0[0]?.step ?? "", t2f: t0[1]?.from ?? "", t2s: t0[1]?.step ?? "" });
  const f = (k, label, hint, type = "number") => (
    <label className="auc-f"><span>{label}</span><input type={type} inputMode={type === "number" ? "numeric" : undefined} min={0} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{hint && <small className="muted">{hint}</small>}</label>
  );
  const save = (e) => {
    e.preventDefault();
    const tiers = [[v.t1f, v.t1s], [v.t2f, v.t2s]].filter(([x, y]) => +x > 0 && +y > 0).map(([x, y]) => ({ from: +x, step: +y }));
    onSave({ p_budget: +v.budget || 0, p_base: +v.base || 0, p_step: +v.step || 0, p_max: +v.max || 0, p_min: +v.min || 0, p_timer: +v.timer || 0, p_tiers: tiers.length ? tiers : null, p_title: v.title || null });
  };
  return (
    <form className="card auc-setup" onSubmit={save}>
      {intro && <><b className="auc-setup-h">{L("খেলোয়াড় নিলাম", "Player auction")}</b><p className="muted lc-note">{L("আইপিএলের মতো নিলাম: প্রতিটা দলের সমান বাজেট, দলের অনুমোদিত বিডার নিজের ফোন থেকে ডাক দেন, আপনি হোস্ট হিসেবে খেলোয়াড় তোলেন আর 'সোল্ড' ঘোষণা করেন। পাবলিক পর্দাটা ফেসবুক লাইভ বা প্রজেক্টরে দেখান।", "IPL-style: equal budgets, team bidders bid from their phones, you host and call SOLD. Show the public screen on Facebook Live or a projector.")}</p></>}
      <div className="auc-fs">
        <div className="auc-wide">{f("title", L("নিলামের নাম (ঐচ্ছিক)", "Auction title (optional)"), null, "text")}</div>
        {f("budget", L("দলপ্রতি বাজেট (৳)", "Budget per team"))}
        {f("base", L("ভিত্তিমূল্য (৳)", "Base price"))}
        {f("step", L("প্রতি ডাকে বাড়বে (৳)", "Bid step"))}
        {f("timer", L("প্রতি ডাকে সময় (সেকেন্ড)", "Seconds per bid"), L("০ মানে টাইমার নেই", "0 = no timer"))}
        {f("min", L("দলপ্রতি কমপক্ষে খেলোয়াড়", "Min players per team"), L("এতজন কেনার টাকা রেখে ডাক", "Keeps budget for this many"))}
        {f("max", L("দলপ্রতি সর্বোচ্চ খেলোয়াড়", "Max players per team"), L("০ মানে সীমা নেই", "0 = no limit"))}
      </div>
      <details className="auc-tiers">
        <summary>{L("দাম বাড়লে ধাপ বাড়ানো (ঐচ্ছিক)", "Bigger steps at higher prices (optional)")}</summary>
        <div className="auc-fs">
          {f("t1f", L("দাম এত হলে…", "From price…"))}{f("t1s", L("…ধাপ হবে", "…step becomes"))}
          {f("t2f", L("দাম এত হলে…", "From price…"))}{f("t2s", L("…ধাপ হবে", "…step becomes"))}
        </div>
      </details>
      <button className="btn block" disabled={busy}>{intro ? L("নিলাম খুলুন", "Create auction") : L("সেভ করুন", "Save")}</button>
    </form>
  );
}

// ── একসাথে খেলোয়াড় আনা: আগের মৌসুম/টুর্নামেন্ট থেকে, বা এক্সেল/CSV ফাইল থেকে ──
async function pastPlayers(tourIds, withStats) {
  const ids = new Map();   // খেলোয়াড় → কত ম্যাচ
  const ms = (await sb.from("lc_matches").select(withStats ? M_SEL : "id,xi,tournament_id").in("tournament_id", tourIds).neq("status", "scheduled").limit(2000)).data || [];
  for (const m of ms) for (const id of [...(m.xi?.a || []), ...(m.xi?.b || [])]) if (/^[0-9a-f-]{36}$/.test(id)) ids.set(id, (ids.get(id) || 0) + 1);
  const tt = (await sb.from("lc_tournament_teams").select("team_id").in("tournament_id", tourIds)).data || [];
  if (tt.length) {
    const sq = (await sb.from("lc_team_players").select("player_id").in("team_id", tt.map((x) => x.team_id)).limit(3000)).data || [];
    for (const x of sq) if (!ids.has(x.player_id)) ids.set(x.player_id, 0);
  }
  const all = [...ids.keys()], out = [];
  for (let i = 0; i < all.length; i += 150) out.push(...((await sb.from("lc_players").select("id,name,name_bn,user_id").in("id", all.slice(i, i + 150))).data || []));
  const list = out.map((p) => ({ ...p, n: ids.get(p.id) || 0, sc: {}, role: null }));
  if (withStats && ms.length) {
    // প্রতি মৌসুমের আর সব মিলিয়ে পয়েন্ট
    const done = ms.filter((m) => m.status === "done");
    const balls = await lc.ballsOf(done);
    const items = done.map((m) => ({ m, st: compute(m, balls.filter((b) => b.match_id === m.id)) }));
    const P = new Map(list.map((p) => [p.id, p]));
    const put = (key, its) => { for (const x of playerScores(its)) { const p = P.get(x.id); if (p) { p.sc[key] = Math.round(x.tot); if (key === "all") p.role = x.role; } } };
    put("all", items);
    for (const tid of tourIds) put(tid, items.filter((it) => it.m.tournament_id === tid));
  }
  return list;
}
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const key = (s) => clean(s).toLowerCase();
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === "," || c === "\t" || c === ";") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => clean(x)));
}
// প্রথম সারি শিরোনাম হলে কলাম চেনা; না হলে প্রথম কলাম নাম
function toRows(grid) {
  if (!grid.length) return [];
  const h = grid[0].map((x) => key(x));
  const find = (re) => h.findIndex((x) => re.test(x));
  const ci = { name: find(/^(name|player|নাম|খেলোয়াড়)/), role: find(/(role|ভূমিকা|ধরন|type)/), grp: find(/(set|সেট|group|grp|ক্যাটাগরি|category)/), base: find(/(base|ভিত্তি|price|দাম|মূল্য)/) };
  const header = ci.name >= 0 || ci.role >= 0 || ci.base >= 0;
  if (ci.name < 0) ci.name = 0;
  const num = (v) => { const n = parseInt(String(v ?? "").replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)).replace(/[^0-9]/g, ""), 10); return Number.isFinite(n) ? n : null; };
  return (header ? grid.slice(1) : grid).map((r) => ({ name: clean(r[ci.name]).slice(0, 60), role: ci.role >= 0 ? clean(r[ci.role]) : "", grp: ci.grp >= 0 ? clean(r[ci.grp]) : "", base: ci.base >= 0 ? num(r[ci.base]) : null })).filter((r) => r.name);
}

function ImportSheet({ mode, t, a, pl, def, L, N, toast, reload, onClose, bidders }) {
  const inPool = useMemo(() => new Set(pl.map((x) => x.player_id)), [pl]);
  const [src, setSrc] = useState("series");
  const [sort, setSort] = useState("all");      // all | <tournament id> | exp | rand
  const [seed, setSeed] = useState(1);
  const [autoRole, setAutoRole] = useState(true);
  const bidderUsers = useMemo(() => new Set((bidders || []).map((b) => b.user_id).filter(Boolean)), [bidders]);
  const [tours, setTours] = useState([]);
  const [list, setList] = useState(null);        // আগের খেলোয়াড়
  const [pick, setPick] = useState(new Set());
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);        // ফাইলের সারি
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(null);
  const nm = (p) => p.name_bn || p.name;
  const seasonTours = useMemo(() => {
    const l = tours.filter((x) => t.series && x.series === t.series);
    if (!l.some((x) => x.id === t.id)) l.push(t);
    return l.sort((x, y) => new Date(x.created_at || 0) - new Date(y.created_at || 0));
  }, [tours, t]);
  const srcIds = src === "series" ? seasonTours.map((x) => x.id) : [src];
  const tName = (x) => (x.season ? L(`মৌসুম ${N(x.season)}`, `Season ${x.season}`) : x.name_bn || x.name);
  useEffect(() => { if (mode === "hist") sb.from("lc_tournaments").select("id,name,name_bn,season,series,created_at").eq("hidden", false).order("created_at", { ascending: false }).limit(200).then(({ data }) => setTours(data || [])); }, [mode]);
  useEffect(() => {
    if (mode !== "hist") return;
    let ok = true; setList(null); setPick(new Set());
    if (src === "series" && !tours.length) return;
    pastPlayers(srcIds, true).then((r) => { if (!ok) return; const fresh = r.filter((p) => !inPool.has(p.id)); setList(fresh); setPick(new Set(fresh.filter((p) => !bidderUsers.has(p.user_id)).map((p) => p.id))); setSort(srcIds.length > 1 ? "all" : srcIds[0]); }).catch(() => ok && setList([]));
    return () => { ok = false; };
  }, [mode, src, tours.length]);

  async function readFile(f) {
    if (!f) return;
    setBusy(true);
    try {
      let grid;
      if (/\.xlsx?$/i.test(f.name)) { const { default: readXlsx } = await import("read-excel-file"); grid = (await readXlsx(f)).map((r) => r.map((c) => (c == null ? "" : String(c)))); }
      else grid = parseCSV(await f.text());
      const r = toRows(grid);
      if (!r.length) { toast(L("ফাইলে কোনো নাম পাওয়া যায়নি", "No names found in the file"), 3000); return; }
      // একই নামের আগের প্রোফাইল খোঁজা (এই সিরিজে খেলেছেন এমন আগে)
      const names = [...new Set(r.map((x) => x.name))];
      const found = [];
      for (let i = 0; i < names.length; i += 100) {
        const part = names.slice(i, i + 100);
        const [x1, x2] = await Promise.all([sb.from("lc_players").select("id,name,name_bn,user_id").in("name", part), sb.from("lc_players").select("id,name,name_bn,user_id").in("name_bn", part)]);
        found.push(...(x1.data || []), ...(x2.data || []));
      }
      const seriesIds = t.series ? ((await sb.from("lc_tournaments").select("id").eq("series", t.series)).data || []).map((x) => x.id) : [t.id];
      const known = new Set((await pastPlayers(seriesIds)).map((p) => p.id));
      const byName = new Map();
      for (const p of found) for (const k of [key(p.name), key(p.name_bn)]) if (k) { const l = byName.get(k) || []; if (!l.some((y) => y.id === p.id)) l.push(p); byName.set(k, l); }
      setRows(r.map((x) => {
        const c = (byName.get(key(x.name)) || []).sort((p, q2) => (known.has(q2.id) ? 1 : 0) - (known.has(p.id) ? 1 : 0));
        return { ...x, match: c[0] || null, many: c.length, use: !!c[0], dup: c[0] && inPool.has(c[0].id), bid: !!(c[0] && bidderUsers.has(c[0].user_id)) };
      }));
    } catch { toast(L("ফাইলটা পড়া গেল না। .xlsx বা .csv দিন।", "Couldn't read the file. Use .xlsx or .csv."), 3500); }
    finally { setBusy(false); }
  }
  function template() {
    const csv = "\ufeffনাম,ভূমিকা,সেট,ভিত্তিমূল্য\nসাকিব আল হাসান,অলরাউন্ডার,মার্কি,2000\nতামিম ইকবাল,ব্যাটার,সেট ১,1000\nমুস্তাফিজুর রহমান,বোলার,সেট ১,1000\n";
    const u = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const el = document.createElement("a"); el.href = u; el.download = "nilam-players.csv"; el.click(); setTimeout(() => URL.revokeObjectURL(u), 3000);
  }
  async function addGroups(items) {   // items: [{id, base, role, grp}]
    const g = new Map();
    for (const x of items) { const k = [x.base ?? "", x.role || "", x.grp || ""].join("|"); if (!g.has(k)) g.set(k, { ...x, ids: [] }); g.get(k).ids.push(x.id); }
    let added = 0;
    for (const x of g.values()) for (let i = 0; i < x.ids.length; i += 200) {
      const r = await lc.rpc("lc_auction_add", { p_a: a.id, p_players: x.ids.slice(i, i + 200), p_base: x.base ?? null, p_role: x.role || null, p_grp: x.grp || null });
      if (!r?.ok) throw new Error(r?.error || "x");
      added += r.added || 0;
    }
    return added;
  }
  const dBase = def.base === "" ? null : +def.base;
  async function importHist() {
    setBusy(true);
    try { const n = await addGroups(ordered.filter((p) => pick.has(p.id)).map((p) => ({ id: p.id, base: dBase, role: def.role || (autoRole && p.role ? ROLE[p.role] : ""), grp: def.grp }))); toast(L(`${N(n)} জন যোগ হয়েছে`, `${n} added`)); await reload(); onClose(); }
    catch { toast(L("যোগ করা গেল না", "Couldn't add"), 3000); } finally { setBusy(false); }
  }
  async function importFile() {
    setBusy(true);
    try {
      const todo = rows.filter((r) => !r.dup && !r.bid);
      const items = [];
      for (const [i, r] of todo.entries()) {
        setProg(`${N(i + 1)}/${N(todo.length)}`);
        const id = r.use && r.match ? r.match.id : (await lc.newPlayer(r.name)).id;
        items.push({ id, base: r.base ?? dBase, role: r.role || def.role, grp: r.grp || def.grp });
      }
      const n = await addGroups(items);
      toast(L(`${N(n)} জন যোগ হয়েছে`, `${n} added`)); await reload(); onClose();
    } catch { toast(L("সবাইকে যোগ করা গেল না, তালিকা দেখে আবার চেষ্টা করুন", "Some couldn't be added"), 3500); }
    finally { setBusy(false); setProg(null); }
  }
  const ordered = useMemo(() => {
    const l = [...(list || [])];
    const rnd = (id) => { let h = seed * 2654435761; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 2246822507) >>> 0; return h; };
    if (sort === "exp") l.sort((x, y) => y.n - x.n || (y.sc.all || 0) - (x.sc.all || 0));
    else if (sort === "rand") l.sort((x, y) => rnd(x.id) - rnd(y.id));
    else l.sort((x, y) => (y.sc[sort] ?? -1) - (x.sc[sort] ?? -1) || y.n - x.n);
    return l.filter((p) => !bidderUsers.has(p.user_id)).concat(l.filter((p) => bidderUsers.has(p.user_id)));
  }, [list, sort, seed, bidderUsers]);
  const pickTop = (k) => setPick(new Set(ordered.filter((p) => !bidderUsers.has(p.user_id)).slice(0, k).map((p) => p.id)));
  const ROLE = { wk: L("উইকেটকিপার", "Wicketkeeper"), ar: L("অলরাউন্ডার", "All-rounder"), bowl: L("বোলার", "Bowler"), bat: L("ব্যাটার", "Batter") };
  const shown = ordered.filter((p) => !q.trim() || key(nm(p)).includes(key(q)) || key(p.name).includes(key(q)));
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet auc-imp" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <div className="qr-h"><b>{mode === "hist" ? L("আগের খেলোয়াড় একসাথে আনুন", "Import past players") : L("এক্সেল / CSV থেকে খেলোয়াড়", "Players from Excel / CSV")}</b><button className="link" onClick={onClose}>{L("বন্ধ", "Close")}</button></div>
        {(def.role || def.grp || def.base !== "") && <small className="muted">{L("সবার জন্য বসবে: ", "Applied to all: ")}{[def.role, def.grp, def.base !== "" ? `৳${N(def.base)}` : null].filter(Boolean).join(" · ")}</small>}
        {mode === "hist" ? (
          <>
            <select className="auc-imp-src" value={src} onChange={(e) => setSrc(e.target.value)}>
              <option value="series">{L(`এই টুর্নামেন্টের সব মৌসুম (${N(seasonTours.length)}টি)`, `All seasons (${seasonTours.length})`)}</option>
              {tours.filter((x) => x.id !== t.id).map((x) => <option key={x.id} value={x.id}>{x.name_bn || x.name}{x.season ? ` · ${L("মৌসুম", "S")} ${N(x.season)}` : ""}</option>)}
            </select>
            {list === null ? <div className="auc-imp-wait">{L("খেলোয়াড় আর তাদের পরিসংখ্যান হিসাব করছি…", "Crunching players and stats…")}</div> : !list.length ? <p className="muted lc-note">{L("এখান থেকে নতুন কেউ নেই। সবাই হয় তালিকায় আছেন, নয়তো এই টুর্নামেন্টে কোনো খেলা বা স্কোয়াড নেই।", "No new players here.")}</p> : (
              <>
                <div className="auc-imp-sort">
                  <small className="muted">{L("ক্রম", "Order")}</small>
                  <div className="auc-chips">
                    {srcIds.length > 1 && <button className={sort === "all" ? "on" : ""} onClick={() => setSort("all")}>{L(`${N(srcIds.length)} মৌসুম মিলিয়ে সেরা`, `Best across ${srcIds.length}`)}</button>}
                    {srcIds.map((id) => { const x = seasonTours.find((y) => y.id === id) || tours.find((y) => y.id === id) || t; return <button key={id} className={sort === id ? "on" : ""} onClick={() => setSort(id)}>{srcIds.length > 1 ? L(`${tName(x)}-এর সেরা`, `Best of ${tName(x)}`) : L("সেরা", "Best")}</button>; })}
                    <button className={sort === "exp" ? "on" : ""} onClick={() => setSort("exp")}>{L("অভিজ্ঞতা", "Experience")}</button>
                    <button className={sort === "rand" ? "on" : ""} onClick={() => { setSort("rand"); setSeed((x) => x + 1); }}>{L("এলোমেলো", "Random")}</button>
                  </div>
                  <div className="auc-chips sm">
                    <small className="muted">{L("বাছাই", "Pick")}</small>
                    {[10, 20, 30, 50].filter((k) => k < ordered.length).map((k) => <button key={k} onClick={() => pickTop(k)}>{L(`প্রথম ${N(k)}`, `Top ${k}`)}</button>)}
                    <button onClick={() => pickTop(9999)}>{L("সবাই", "All")}</button>
                    <button onClick={() => setPick(new Set())}>{L("কেউ না", "None")}</button>
                  </div>
                  {!def.role && <label className="auc-imp-ar"><input type="checkbox" checked={autoRole} onChange={() => setAutoRole(!autoRole)} />{L("পারফরম্যান্স দেখে ভূমিকা বসান (ব্যাটার, বোলার…)", "Set role from performance")}</label>}
                </div>
                <div className="auc-imp-bar">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("নাম খুঁজুন", "Search")} />
                </div>
                <div className="auc-imp-list">
                  {shown.map((p) => {
                    const bid = bidderUsers.has(p.user_id), sc = sort === "exp" || sort === "rand" ? p.sc.all : p.sc[sort];
                    return (
                      <label key={p.id} className={"auc-imp-r" + (bid ? " dup" : "")}>
                        <input type="checkbox" disabled={bid} checked={!bid && pick.has(p.id)} onChange={() => { const s2 = new Set(pick); s2.has(p.id) ? s2.delete(p.id) : s2.add(p.id); setPick(s2); }} />
                        <em className="auc-imp-k">{N(ordered.indexOf(p) + 1)}</em>
                        <Pic kind="player" id={p.id} name={nm(p)} size={28} />
                        <span className="auc-imp-n"><b>{nm(p)}</b><small className="muted">{[p.role && ROLE[p.role], p.n ? L(`${N(p.n)} ম্যাচ`, `${p.n} m`) : L("শুধু স্কোয়াডে", "squad only")].filter(Boolean).join(" · ")}</small></span>
                        {bid ? <em className="auc-tag">{L("বিডার", "Bidder")}</em> : sc != null && <b className="auc-imp-pt">{N(sc)}<small>{L(" পয়েন্ট", " pts")}</small></b>}
                      </label>
                    );
                  })}
                </div>
                <button className="btn block" disabled={busy || !pick.size} onClick={importHist}>{busy ? L("যোগ হচ্ছে…", "Adding…") : L(`${N(pick.size)} জনকে এই ক্রমে তালিকায় যোগ করুন`, `Add ${pick.size} in this order`)}</button>
              </>
            )}
          </>
        ) : !rows ? (
          <>
            <p className="muted lc-note">{L("এক্সেল (.xlsx) বা CSV ফাইলে প্রথম সারিতে কলামের নাম দিন: নাম, ভূমিকা, সেট, ভিত্তিমূল্য। শুধু নামের একটা কলাম হলেও চলবে।", "First row: Name, Role, Set, Base. A single name column also works.")}</p>
            <label className="btn block auc-file">{busy ? L("পড়ছি…", "Reading…") : L("ফাইল বাছুন", "Choose file")}<input type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => readFile(e.target.files?.[0])} disabled={busy} /></label>
            <button className="link" onClick={template}>{L("নমুনা ফাইল নামান", "Download a sample file")}</button>
          </>
        ) : (
          <>
            <small className="muted">{L(`${N(rows.length)} জন · ${N(rows.filter((r) => r.match).length)} জনের আগের প্রোফাইল পাওয়া গেছে`, `${rows.length} rows · ${rows.filter((r) => r.match).length} matched`)}</small>
            <div className="auc-imp-list">
              {rows.map((r, i) => (
                <div key={i} className={"auc-imp-r" + (r.dup || r.bid ? " dup" : "")}>
                  <span className="auc-imp-n"><b>{r.name}</b><small className="muted">{[r.role, r.grp, r.base != null ? `৳${N(r.base)}` : null].filter(Boolean).join(" · ")}</small></span>
                  {r.bid ? <em className="auc-tag">{L("বিডার, বাদ", "Bidder, skipped")}</em> : r.dup ? <em className="auc-tag">{L("আগেই তালিকায়", "Already in")}</em>
                    : r.match ? <label className="auc-imp-use"><input type="checkbox" checked={r.use} onChange={() => setRows(rows.map((y, k) => (k === i ? { ...y, use: !y.use } : y)))} />{r.use ? L(`আগের প্রোফাইল${r.many > 1 ? ` (${N(r.many)} জন একই নামে)` : ""}`, "Existing profile") : L("নতুন প্রোফাইল", "New profile")}</label>
                    : <em className="auc-tag new">{L("নতুন", "New")}</em>}
                </div>
              ))}
            </div>
            <button className="btn block" disabled={busy || !rows.some((r) => !r.dup && !r.bid)} onClick={importFile}>{busy ? (prog ? L(`যোগ হচ্ছে ${prog}`, `Adding ${prog}`) : L("যোগ হচ্ছে…", "Adding…")) : L(`${N(rows.filter((r) => !r.dup && !r.bid).length)} জনকে তালিকায় যোগ করুন`, `Add ${rows.filter((r) => !r.dup && !r.bid).length} players`)}</button>
            <button className="link" onClick={() => setRows(null)}>{L("অন্য ফাইল", "Another file")}</button>
          </>
        )}
      </div>
    </div>
  );
}
