// হোমপেজে "নিলাম চলছে" জানালা: কোনো টুর্নামেন্টে নিলাম লাইভ থাকলে টুর্নামেন্টের নাম, এখন যিনি নিলামে, বর্তমান ডাক
// চাপলে পাবলিক পর্দা; "বিস্তারিত" দিলে টুর্নামেন্টের নিলাম ট্যাব
import { useEffect, useState } from "react";
import { sb } from "./App.jsx";
import { bnNum } from "./cricket.js";

let CACHE = null;
export default function AuctionBanner({ lang = "bn", onOpen }) {
  const [list, setList] = useState(CACHE);
  const L = (b, e) => (lang === "bn" ? b : e);
  const N = (n) => bnNum(n, lang);
  const M = (n) => "৳" + N(Number(n || 0).toLocaleString("en-IN"));
  const nm = (x) => (x ? (lang === "bn" && x.name_bn ? x.name_bn : x.name) : "");
  useEffect(() => {
    let a = true;
    const load = () => sb.from("lc_auctions")
      .select("id,tournament_id,title,cur_bid,cur_team,cur_player,updated:cur_at,tour:lc_tournaments(id,name,name_bn,logo,hidden),player:lc_players!lc_auctions_cur_player_fkey(name,name_bn),team:lc_teams!lc_auctions_cur_team_fkey(name,name_bn,short,logo)")
      .eq("status", "live").order("cur_at", { ascending: false, nullsFirst: false }).limit(3)
      .then(({ data }) => { const r = (data || []).filter((x) => x.tour && !x.tour.hidden); CACHE = r; if (a) setList(r); }, () => a && setList([]));
    load();
    const iv = setInterval(() => !document.hidden && load(), 15000);
    return () => { a = false; clearInterval(iv); };
  }, []);
  if (!list?.length) return null;
  return (
    <div className="aub-wrap">
      {list.map((x) => (
        <div key={x.id} className="aub" role="link" tabIndex={0} onClick={() => { location.href = `/local/t/${x.tournament_id}/auction/live`; }}>
          <span className="aub-glow" />
          <div className="aub-l">
            {x.tour.logo ? <img src={x.tour.logo} alt="" /> : <span className="aub-tl">{nm(x.tour).slice(0, 1)}</span>}
            <i className="aub-live">{L("নিলাম চলছে", "Auction live")}</i>
          </div>
          <div className="aub-m">
            <b>{nm(x.tour)}</b>
            {x.player ? (
              <small><em>{nm(x.player)}</em>{x.cur_bid ? <> · <strong>{M(x.cur_bid)}</strong></> : null}{x.team ? <> · {x.team.short || nm(x.team)}</> : null}</small>
            ) : <small>{x.title || L("পরের খেলোয়াড় আসছেন…", "Next player coming up…")}</small>}
          </div>
          <div className="aub-r">
            <span className="aub-go">{L("লাইভ দেখুন", "Watch")}</span>
            {onOpen && <button className="aub-more" onClick={(e) => { e.stopPropagation(); onOpen(`/local/t/${x.tournament_id}?tab=auction`); }}>{L("বিস্তারিত", "Details")}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
