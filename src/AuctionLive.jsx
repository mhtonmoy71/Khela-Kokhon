// ═══════════════════════════════════════════════════════════════
//  নিলামের পাবলিক পর্দা: /local/t/<টুর্নামেন্ট>/auction/live
//  ফেসবুক লাইভ বা প্রজেক্টরে দেখানোর জন্য পূর্ণ পর্দা, অ্যাপের হেডার/ন্যাভ নেই
//  ?lang=en ইংরেজি, আড়াআড়ি পর্দায় পাশাপাশি, খাড়া ফোনে ওপর-নিচে
// ═══════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from "react";
import { bnNum } from "./cricket.js";
import { useAuctionData, useCareer, maxBid, nextBid } from "./auctionData.js";
import { soundPref, setSoundPref, unlock, audioReady, startBed, stopBed, setTension, sfx } from "./aucSound.js";
import "./auction.css";

const Q = new URLSearchParams(location.search);

export default function AuctionLive({ tid }) {
  const lang = Q.get("lang") === "en" ? "en" : "bn";
  const L = (b, e) => (lang === "bn" ? b : e);
  const N = (n) => bnNum(n, lang);
  const M = (n) => "৳" + N(Number(n || 0).toLocaleString("en-IN"));
  const D = useAuctionData(tid, lang);
  const { a, tour, teams, pl, bids, photos, logos } = D;
  const T = useMemo(() => Object.fromEntries(teams.map((t) => [t.id, t])), [teams]);
  const cur = a?.cur_player ? pl.find((x) => x.player_id === a.cur_player) : null;
  const career = useCareer(cur?.player_id);
  const [now, setNow] = useState(Date.now());
  const [stamp, setStamp] = useState(null);
  const last = useRef(null);
  // শব্দ: পছন্দ মনে থাকে; ব্রাউজার আগে একবার চাপ চায়
  const [snd, setSnd] = useState(() => Q.get("sound") !== "0" && soundPref());
  const [ready, setReady] = useState(false);
  const prevA = useRef(null), lastTick = useRef(-1);
  useEffect(() => { if (snd) unlock().then(setReady); }, [snd]);
  useEffect(() => { if (snd && ready) startBed(); else stopBed(); return () => {}; }, [snd, ready]);
  useEffect(() => () => stopBed(), []);
  const toggle = async (e) => { e?.stopPropagation(); const v = !snd; setSnd(v); setSoundPref(v); if (v) setReady(await unlock()); };
  const wake = async () => { if (snd && !ready) setReady(await unlock()); };

  useEffect(() => { document.title = `${tour?.name || ""} ${L("নিলাম", "Auction")} · খেলা কখন?`; document.body.classList.add("aul-body"); document.documentElement.style.background = "#070b1a"; }, [tour?.name]);
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(iv); }, []);
  // হাতুড়ি পড়লে স্ট্যাম্প
  useEffect(() => {
    if (!a) return;
    const prev = last.current;
    if (prev && prev !== a.cur_player) {
      const x = pl.find((y) => y.player_id === prev);
      if (x?.status === "sold" || x?.status === "unsold") setStamp({ x, at: Date.now() });
    }
    last.current = a.cur_player;
    // শব্দের সংকেত
    const p0 = prevA.current;
    if (p0 && snd && audioReady()) {
      if (a.cur_player && a.cur_player !== p0.cur_player) sfx("player");
      else if (a.cur_player && (a.cur_bid !== p0.cur_bid || a.cur_team !== p0.cur_team) && a.cur_team) sfx("bid");
      if (a.cur_player && a.call !== p0.call && a.call > 0) sfx(a.call === 1 ? "once" : "twice");
    }
    prevA.current = a;
  }, [a?.cur_player, a?.rev]);
  useEffect(() => { if (stamp && snd && audioReady()) sfx(stamp.x.status === "sold" ? "sold" : "unsold"); }, [stamp?.at]);
  useEffect(() => { if (!stamp) return; const k = setTimeout(() => setStamp(null), 6000); return () => clearTimeout(k); }, [stamp?.at]);

  if (a === undefined) return <div className="aul aul-wait"><Brand L={L} /></div>;
  if (!a) return <div className="aul aul-wait"><Brand L={L} /><p>{L("এই টুর্নামেন্টে এখনও নিলাম খোলা হয়নি", "No auction for this tournament yet")}</p></div>;

  const sold = pl.filter((x) => x.status === "sold"), pool = pl.filter((x) => x.status === "pool");
  const total = sold.reduce((s, x) => s + (x.price || 0), 0);
  const photo = (id) => photos[id] || null;
  const left = a.timer > 0 && cur && a.cur_at ? Math.max(0, a.timer - (now - new Date(a.cur_at).getTime()) / 1000) : null;
  const myBids = cur ? bids.filter((b) => b.player_id === cur.player_id) : [];
  const lead = a.cur_team ? T[a.cur_team] : null;
  const paddle = myBids[0]?.team_id === a.cur_team ? myBids[0]?.by_name : null;
  // উত্তেজনা: ডাক যত বেশি আর টাইমার যত কম, সুর তত দ্রুত
  setTension(!cur ? 0 : Math.min(1, myBids.length / 8 + (a.call ? 0.35 * a.call : 0) + (left != null && left < 8 ? (8 - left) / 10 : 0)));
  if (left != null && left > 0 && left <= 5 && snd) { const k = Math.ceil(left); if (k !== lastTick.current) { lastTick.current = k; sfx("tick"); } }

  return (
    <div className="aul" style={lead ? { "--tc": lead.color } : undefined} onClick={wake}>
      <button className={"aul-snd" + (snd ? " on" : "")} onClick={toggle} aria-label={snd ? L("শব্দ বন্ধ", "Mute") : L("শব্দ চালু", "Sound on")}>
        <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" />{snd ? <path className="w" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /> : <path className="w" d="M16 9l5 6M21 9l-5 6" />}</svg>
      </button>
      {snd && !ready && <div className="aul-tap">{L("শব্দ চালু করতে পর্দার যেকোনো জায়গায় চাপুন", "Tap anywhere to start the sound")}</div>}
      {/* ওপরের সারি */}
      <header className="aul-top">
        <div className="aul-tour">
          {logos && tour?.logo ? <img src={tour.logo} alt="" /> : <span className="aul-tlogo">{(tour?.name || "?").slice(0, 1)}</span>}
          <div><b>{tour?.name}</b><small>{a.title || L("খেলোয়াড় নিলাম", "Player auction")}</small></div>
        </div>
        <div className="aul-meta">
          {a.status === "live" && <span className="aul-live">{L("লাইভ", "LIVE")}</span>}
          <span><b>{N(sold.length)}</b>{L(" বিক্রি", " sold")}</span>
          <span><b>{N(pool.length)}</b>{L(" বাকি", " left")}</span>
          <span><b>{M(total)}</b>{L(" খরচ", " spent")}</span>
        </div>
        <Brand L={L} small />
      </header>

      {/* মঞ্চ */}
      <main className="aul-main">
        {cur ? (
          <>
            <section className="aul-player" key={cur.player_id}>
              <div className="aul-ph">
                {photo(cur.player_id) ? <img src={photo(cur.player_id)} alt="" /> : <span>{cur.name.slice(0, 1)}</span>}
                <em className="aul-ph-n">#{N(pl.indexOf(cur) + 1)}<small>/{N(pl.length)}</small></em>
              </div>
              <div className="aul-pinfo">
                <div className="aul-chips">{cur.grp && <i className="gold">{cur.grp}</i>}{cur.role && <i>{cur.role}</i>}</div>
                <h1>{cur.name}</h1>
                <p>{L("ভিত্তিমূল্য", "Base price")} <b>{M(cur.base ?? a.base)}</b></p>
                <Career c={career} L={L} N={N} />
              </div>
            </section>
            <section className={"aul-bid" + (lead ? " has" : "")}>
              {lead && logos[lead.id] && <img className="aul-wm" src={logos[lead.id]} alt="" key={"wm" + lead.id} />}
              {lead && <i className="aul-pulse" key={"p" + a.cur_bid} />}
              <small>{lead ? L("বর্তমান ডাক", "Current bid") : L("ডাক শুরু", "Opening bid")}</small>
              <div className="aul-amt" key={a.cur_bid + ":" + a.cur_team}>{M(a.cur_bid)}</div>
              {lead ? (
                <div className="aul-lead" key={"l" + a.cur_team}>
                  <Logo t={lead} src={logos[lead.id]} size="lg" />
                  <div><b>{lead.name}</b>{paddle && <small>{L("পেডল: ", "Paddle: ")}{paddle}</small>}</div>
                </div>
              ) : <div className="aul-nobid">{L("প্রথম ডাকের অপেক্ষা", "Waiting for the first bid")}</div>}
              <div className="aul-row">
                {left != null && <Timer left={left} total={a.timer} N={N} />}
                {a.call > 0 && <div className={"aul-call c" + a.call} key={"c" + a.call + a.rev}>{a.call === 1 ? L("গোয়িং ওয়ান্স…", "Going once…") : L("গোয়িং টোয়াইস…", "Going twice…")}</div>}
                {!a.call && lead && <div className="aul-next">{L("পরের ডাক ", "Next bid ")}<b>{M(nextBid(a))}</b></div>}
              </div>
              {myBids.length > 0 && (
                <ol className="aul-hist">
                  {myBids.slice(0, 4).map((b, i) => <li key={b.id} className={i === 0 ? "top" : ""}><Logo t={T[b.team_id]} src={logos[b.team_id]} /><span>{T[b.team_id]?.name}{b.by_name && <small> · {b.by_name}</small>}</span><b>{M(b.bid)}</b></li>)}
                </ol>
              )}
            </section>
          </>
        ) : a.status === "done" ? (
          <Final L={L} M={M} N={N} teams={teams} pl={pl} logos={logos} />
        ) : (
          <Idle L={L} M={M} N={N} sold={sold} T={T} logos={logos} photo={photo} pool={pool} />
        )}
      </main>

      <div className="aul-bottom">
      {/* সদ্য বিক্রির চলমান লেখা */}
      {sold.length > 0 && (
        <div className="aul-ticker"><b>{L("সদ্য বিক্রি", "Just sold")}</b>
          <div className="aul-tick-in"><div className="aul-tick-run" style={{ animationDuration: `${Math.max(18, Math.min(sold.length, 10) * 6)}s` }}>
            {[0, 1].map((k) => <span key={k}>{[...sold].sort((x, y) => new Date(y.sold_at) - new Date(x.sold_at)).slice(0, 10).map((x) => <i key={x.player_id}><Logo t={T[x.team_id]} src={logos[x.team_id]} />{x.name} <s>→</s> {T[x.team_id]?.short || T[x.team_id]?.name} <em>{M(x.price)}</em></i>)}</span>)}
          </div></div>
        </div>
      )}
      {/* দলের বাজেট */}
      <footer className="aul-purses" style={{ "--n": teams.length || 1 }}>
        {teams.map((t) => {
          const m = maxBid(a, pl, t.id);
          return (
            <div key={t.id} className={"aul-purse" + (a.cur_team === t.id ? " lead" : "")} style={{ "--c": t.color }}>
              <Logo t={t} src={logos[t.id]} />
              <div className="aul-purse-t">
                <b>{t.short || t.name}</b>
                <small>{N(m.count)}{a.max_players ? "/" + N(a.max_players) : ""} {L("জন", "pl")}{a.min_players > 0 && cur ? ` · ${L("সর্বোচ্চ", "max")} ${M(Math.max(0, m.max))}` : ""}</small>
              </div>
              <div className="aul-purse-m"><b>{M(m.left)}</b></div>
              <i className="aul-purse-bar"><s style={{ width: `${Math.min(100, (m.spent * 100) / a.budget)}%` }} /></i>
            </div>
          );
        })}
      </footer>
      </div>

      {stamp && <Stamp s={stamp} T={T} logos={logos} photo={photo} L={L} M={M} />}
    </div>
  );
}

function Brand({ L, small }) {
  return <div className={"aul-brand" + (small ? " sm" : "")}><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="36" fill="#0b3d2e" stroke="#10b981" strokeWidth="5" /><path d="M40 18v22l14 9" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" /></svg><span>খেলা কখন<em>?</em></span>{!small && <small>{L("নিলামের পর্দা", "Auction screen")}</small>}</div>;
}
function Logo({ t, src, size }) {
  if (!t) return <span className={"aul-logo " + (size || "")} />;
  return src ? <img className={"aul-logo " + (size || "")} src={src} alt="" /> : <span className={"aul-logo " + (size || "")} style={{ background: t.color }}>{(t.short || t.name || "?").slice(0, 2)}</span>;
}
function Timer({ left, total, N }) {
  const p = total ? left / total : 0, r = 26, c = 2 * Math.PI * r;
  return (
    <div className={"aul-timer" + (left <= 5 ? " hot" : "")}>
      <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={r} className="bg" /><circle cx="32" cy="32" r={r} className="fg" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - p) }} /></svg>
      <b>{N(Math.ceil(left))}</b>
    </div>
  );
}
function Career({ c, L, N }) {
  if (!c) return <div className="aul-stats wait">{[0, 1, 2, 3].map((k) => <span key={k} />)}</div>;
  if (!c.matches) return <div className="aul-stats none">{L("খেলা কখনে এখনও কোনো ম্যাচের রেকর্ড নেই", "No match record on Khela Kokhon yet")}</div>;
  const tiles = [
    [N(c.matches), L("ম্যাচ", "Matches")],
    c.inns > 0 && [N(c.r), L("রান", "Runs")],
    c.b >= 10 && [N(Math.round(c.sr)), L("স্ট্রাইক রেট", "Strike rate")],
    c.inns > 0 && [`${N(c.hs)}${c.hsNo ? "*" : ""}`, L("সর্বোচ্চ", "Best")],
    c.legal > 0 && [N(c.bw), L("উইকেট", "Wickets")],
    c.legal >= 12 && [N(c.econ.toFixed(1)), L("ইকোনমি", "Economy")],
    c.best?.w > 0 && [`${N(c.best.w)}/${N(c.best.r)}`, L("সেরা বোলিং", "Best bowling")],
  ].filter(Boolean).slice(0, 6);
  return <div className="aul-stats">{tiles.map(([v, l]) => <span key={l}><b>{v}</b><small>{l}</small></span>)}</div>;
}
function Idle({ L, M, N, sold, T, logos, photo, pool }) {
  const top = [...sold].sort((x, y) => (y.price || 0) - (x.price || 0)).slice(0, 5);
  const recent = [...sold].sort((x, y) => new Date(y.sold_at) - new Date(x.sold_at)).slice(0, 5);
  return (
    <section className="aul-idle">
      <div className="aul-idle-h"><span className="aul-dot" />{pool.length ? L("পরের খেলোয়াড় আসছেন…", "Next player coming up…") : L("নিলামের বিরতি", "Auction break")}</div>
      {top.length > 0 && (
        <div className="aul-boards">
          <div className="aul-board">
            <h3>{L("সবচেয়ে দামি", "Top buys")}</h3>
            {top.map((x, i) => <div key={x.player_id} className="aul-brow"><i>{N(i + 1)}</i><Ph id={x.player_id} name={x.name} photo={photo} /><span><b>{x.name}</b><small>{T[x.team_id]?.name}</small></span><b>{M(x.price)}</b></div>)}
          </div>
          <div className="aul-board">
            <h3>{L("সদ্য বিক্রি", "Just sold")}</h3>
            {recent.map((x) => <div key={x.player_id} className="aul-brow"><Logo t={T[x.team_id]} src={logos[x.team_id]} /><span><b>{x.name}</b><small>{T[x.team_id]?.name}</small></span><b>{M(x.price)}</b></div>)}
          </div>
        </div>
      )}
    </section>
  );
}
function Final({ L, M, N, teams, pl, logos }) {
  return (
    <section className="aul-final">
      <h2>{L("নিলাম শেষ: দলগুলোর স্কোয়াড", "Auction complete: squads")}</h2>
      <div className="aul-squads" style={{ "--n": teams.length || 1 }}>
        {teams.map((t) => {
          const mine = pl.filter((x) => x.team_id === t.id && x.status === "sold").sort((x, y) => (y.price || 0) - (x.price || 0));
          return (
            <div key={t.id} className="aul-squad" style={{ "--c": t.color }}>
              <div className="aul-squad-h"><Logo t={t} src={logos[t.id]} /><b>{t.name}</b><small>{N(mine.length)} {L("জন", "players")}</small></div>
              {mine.map((x) => <div key={x.player_id} className="aul-squad-r"><span>{x.name}</span><b>{M(x.price)}</b></div>)}
            </div>
          );
        })}
      </div>
    </section>
  );
}
function Ph({ id, name, photo }) {
  return photo(id) ? <img className="aul-mini" src={photo(id)} alt="" /> : <span className="aul-mini">{(name || "?").slice(0, 1)}</span>;
}
function Stamp({ s, T, logos, photo, L, M }) {
  const x = s.x, t = T[x.team_id], ok = x.status === "sold";
  return (
    <div className={"aul-stamp " + (ok ? "sold" : "unsold")} style={t ? { "--c": t.color } : undefined}>
      {ok && <div className="aul-confetti">{Array.from({ length: 48 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 12) * 0.12}s`, animationDuration: `${2.6 + (i % 5) * 0.4}s`, background: i % 3 === 0 ? "var(--c, #fbbf24)" : i % 3 === 1 ? "#fbbf24" : "#fff" }} />)}</div>}
      <div className="aul-stamp-card">
        <div className="aul-stamp-ph">{photo(x.player_id) ? <img src={photo(x.player_id)} alt="" /> : <span>{x.name.slice(0, 1)}</span>}</div>
        <h2>{x.name}</h2>
        <div className="aul-stamp-mark">{ok ? L("বিক্রি!", "SOLD!") : L("অবিক্রীত", "UNSOLD")}</div>
        {ok && <div className="aul-stamp-to"><Logo t={t} src={logos[x.team_id]} size="lg" /><div><b>{t?.name}</b><span>{M(x.price)}</span></div></div>}
      </div>
    </div>
  );
}
