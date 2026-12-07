// Ask.jsx: App.jsx থেকে আলাদা (দরকার হলে তখনই নামে)
import { Fragment, useContext, useEffect, useMemo, useRef, useState } from "react";
import { poss, whenText, isGuideQuestion, getMatchesByIds, withLive, getStandings, BN_MONTHS, Crest, DatedRows, EN_MONTHS, FavCtx, HELP_CHIPS, I, League, MailIcon, MatchRow, MoonIcon, QuizIcon, RES, SearchIcon, SparkIcon, TargetIcon, Team, TrophyIcon, UserIcon, UsersIcon, W, answer, compLabel, dayKey, num, pName, shortName, teamName, useNav, useT, zone } from "./App.jsx";

const EXAMPLES = {
  bn: ["রিয়ালের পরের খেলা কবে", "লা লিগায় এমবাপ্পে কয়টা গোল করেছে", "প্রিমিয়ার লিগের সর্বোচ্চ গোলদাতা", "বার্সার শেষ ম্যাচের ফল", "আজ কী খেলা"],
  en: ["Real Madrid next match", "Mbappé La Liga goals", "Premier League top scorer", "Barça last result", "Today's matches"],
};

// ── জিজ্ঞেস করো: আলাদা পাতা (/ask) ──
// মাইকে বলে জিজ্ঞেস (যে ব্রাউজারে আছে)
const SpeechRec = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

// গাইডের ইনফোগ্রাফিক: আইকন, ধাপের সিঁড়ি, মূল সংখ্যা, টিপস আর "এখনই চেষ্টা করুন"
const LockIcon = I(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>);
const PhoneIcon = I(<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>);
const GUIDE_ICON = { quiz: QuizIcon, target: TargetIcon, trophy: TrophyIcon, users: UsersIcon, search: SearchIcon, user: UserIcon, phone: PhoneIcon, moon: MoonIcon, lock: LockIcon, mail: MailIcon };
function GuideCard({ g, lang }) {
  const nav = useNav();
  const Ic = GUIDE_ICON[g.icon];
  const act = { quiz: () => nav.openQuiz(), predict: () => nav.go("predict"), friends: () => nav.openFriends(), search: () => nav.openSearch(), profile: () => nav.go("profile"), privacy: () => nav.openPage("privacy"), contact: () => nav.openPage("contact") };
  return (
    <div className="guide">
      <div className="guide-h"><span className="guide-ic">{Ic ? <Ic width={22} height={22} /> : "★"}</span><b>{g.title}</b></div>
      {g.facts && <div className="guide-facts">{g.facts.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div>}
      <ol className="guide-steps">
        {g.steps.map(([h, d], i) => (
          <li key={i} style={{ animationDelay: `${i * 70}ms` }}><span className="guide-n">{num(i + 1, lang)}</span><div><b>{h}</b>{d && <p>{d}</p>}</div></li>
        ))}
      </ol>
      {g.tips?.length > 0 && <div className="guide-tips"><b>{lang === "bn" ? "মনে রাখুন" : "Good to know"}</b>{g.tips.map((t) => <p key={t}>{t}</p>)}</div>}
      {g.cta && act[g.cta[1]] && <button className="btn block guide-cta" onClick={act[g.cta[1]]}>{g.cta[0]} →</button>}
    </div>
  );
}

// উত্তরের ভেতরের ছোট টেবিল
function AskTable({ t, lang }) {
  const nav = useNav();
  const bn = lang === "bn";
  let prev = 0;
  return (
    <div className="card ask-tbl" style={{ marginTop: 8 }}>
      <div className="tbl tbl-h ask"><span>#</span><span>{bn ? "দল" : "Team"}</span><span>{bn ? "ম্যাচ" : "P"}</span><span>+/-</span><span>{bn ? "পয়েন্ট" : "Pts"}</span></div>
      {t.rows.map((r) => {
        const gapRow = prev > 0 && r.position > prev + 1; prev = r.position;
        return (
          <Fragment key={r.team_id}>
            {gapRow && <div className="ask-gap">⋯</div>}
            <button className={"tbl ask " + (t.hl.includes(r.team_id) ? "hl " : "") + zone(t.code, r.position, 99)} onClick={() => nav.openTeam(r.team_id)}>
              <span className="pos">{num(r.position, lang)}</span>
              <span className="tm"><Crest team={r.team} size={20} /><b>{teamName(r.team, lang)}</b></span>
              <span>{num(r.played, lang)}</span><span>{r.gd > 0 ? "+" : ""}{num(r.gd, lang)}</span><span className="pts">{num(r.points, lang)}</span>
            </button>
          </Fragment>
        );
      })}
      <button className="ask-more" onClick={() => nav.openLeague(t.code)}>{bn ? "পুরো টেবিল দেখুন →" : "Full table →"}</button>
    </div>
  );
}

// উত্তর এলে হালকা টুং শব্দ (কোনো অডিও ফাইল ছাড়া, ব্রাউজারেই তৈরি)। প্রশ্ন পাঠানোর চাপেই শব্দ চালু হয়, তাই ফোনে আটকায় না
let audioCtx = null;
const wakeAudio = () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx ||= new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch { /* শব্দ না হলেও চলবে */ }
};
const chime = () => {
  try {
    if (!audioCtx || document.visibilityState !== "visible") return;
    const t0 = audioCtx.currentTime + 0.01;
    [[784, 0], [1175, 0.09]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.08, t0 + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.25);
    });
  } catch { /* ignore */ }
};
const SoundIcon = ({ on }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4z" />
    {on ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></> : <path d="m16 9 5 6m0-6-5 6" />}
  </svg>
);

function AskPage({ teams, preds, onOpen, chat, setChat }) {
  const { lang } = useT();
  const nav = useNav();
  const favIds = useContext(FavCtx);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");   // অপেক্ষার সময় কী হচ্ছে: বোঝা → তথ্য খোঁজা
  const [listening, setListening] = useState(false);
  const [sound, setSound] = useState(() => { try { return localStorage.getItem("kk_ask_sound") !== "0"; } catch { return true; } });
  const flipSound = () => { const n = !sound; setSound(n); try { localStorage.setItem("kk_ask_sound", n ? "1" : "0"); } catch { /* ignore */ } if (n) { wakeAudio(); chime(); } };
  const recRef = useRef(null);
  // শুরুর পরামর্শ: প্রিয় দল থাকলে সেই দল দিয়ে, না থাকলে জনপ্রিয় প্রশ্ন; সংখ্যায় কম, যাতে এক নজরে দেখা যায়
  const startChips = useMemo(() => {
    const bn = lang === "bn";
    const favs = favIds.map((id) => teams.find((t) => t.id === id)).filter(Boolean).slice(0, 2).map((t) => teamName(t, lang));
    const list = bn
      ? [...(favs[0] ? [`${poss(favs[0], "bn")} পরের খেলা`, `${poss(favs[0], "bn")} শেষ ম্যাচের সারাংশ`] : ["রিয়ালের পরের খেলা কবে", "বার্সেলোনার ফর্ম কেমন"]),
        ...(favs[1] ? [`${favs[1]} টেবিলে কততম`] : []), "আজ কী খেলা", "এখন কী খেলা চলছে", "প্রিমিয়ার লিগ টেবিল", "কুইজ কীভাবে খেলব", "কী কী জিজ্ঞেস করা যায়"]
      : [...(favs[0] ? [`${favs[0]} next match`, `${favs[0]} match summary`] : ["Real Madrid next match", "Barcelona form"]),
        ...(favs[1] ? [`${favs[1]} table position`] : []), "Today's matches", "Live now", "Premier League table", "How does the quiz work", "What can I ask?"];
    return list.slice(0, 8);
  }, [favIds, teams, lang]);
  // আগের প্রশ্নের দল বা লিগ মনে রাখা
  const ctx = [...chat].reverse().find((m) => m.ctx && (m.ctx.ids?.length || m.ctx.comp))?.ctx || {};
  function listen() {
    if (!SpeechRec) return;
    if (listening) { recRef.current?.stop(); return; }
    const r = new SpeechRec();
    r.lang = lang === "bn" ? "bn-BD" : "en-US"; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => { const t = e.results?.[0]?.[0]?.transcript; if (t) ask(t); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recRef.current = r; setListening(true);
    try { r.start(); } catch { setListening(false); }
  }
  const endRef = useRef(null);
  useEffect(() => { if (chat.length || busy) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [chat, busy]);
  // কিবোর্ড খুললে নিচের ন্যাভ লুকায়, যাতে লেখার ঘর কিবোর্ডের ঠিক ওপরে বসে
  const kbTimer = useRef(null);
  const kb = (on) => {
    clearTimeout(kbTimer.current);
    if (on) document.documentElement.classList.add("kb-open");
    else kbTimer.current = setTimeout(() => document.documentElement.classList.remove("kb-open"), 150);
  };
  useEffect(() => () => { clearTimeout(kbTimer.current); document.documentElement.classList.remove("kb-open"); }, []);

  // আগের কথা মিলিয়ে প্রশ্নটা বোঝা (সার্ভারে AI); না পেলে বা দেরি হলে প্রশ্ন যেমন আছে তেমনই
  const understandOff = useRef(false); // সার্ভারে AI কি না থাকলে লেখার ধাপও বাদ
  async function understand(t) {
    const history = chat.slice(-8).map((m) => (m.me ? { role: "user", text: m.me } : { role: "assistant", text: m.text || "" }));
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 6000);
    try {
      const r = await fetch("/api/extra?type=ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: t, history }), signal: ac.signal });
      const d = await r.json();
      understandOff.current = d?.why === "off";
      return d?.ok ? d : null;
    } catch { return null; } finally { clearTimeout(timer); }
  }

  // ডেটাবেসের উত্তর থেকে AI-কে দেওয়ার মতো ছোট তথ্য (নাম বাংলায়, সময় বাংলাদেশ সময়ে লেখা)
  function compact(a) {
    const bn = lang === "bn";
    const tn = (t) => (t ? teamName(t, lang) : "");
    const st = (m) => (m.status === "FINISHED" ? "শেষ" : ["IN_PLAY", "PAUSED", "LIVE"].includes(m.status) ? "চলছে" : ["POSTPONED", "CANCELLED", "SUSPENDED"].includes(m.status) ? "স্থগিত/বাতিল" : "সামনে");
    const d = { draft: a.text || "" };
    if (a.matches?.length) d.matches = a.matches.slice(0, 8).map((m) => ({
      home: tn(m.home), away: tn(m.away), competition: compLabel(m.competition_code, lang), status: st(m),
      when: whenText(m.utc_date, lang, { abs: true }),
      ...(m.home_score != null ? { score: `${m.home_score}-${m.away_score}` } : {}),
      ...(m.minute ? { minute: m.minute } : {}),
      ...(m.pen_home != null && m.pen_away != null ? { penalties: `${m.pen_home}-${m.pen_away}` } : {}),
    }));
    if (a.table?.rows?.length) d.table = { competition: compLabel(a.table.code, lang), rows: a.table.rows.slice(0, 10).map((r) => ({ pos: r.position, team: tn(r.team), played: r.played, points: r.points, gd: r.gd })) };
    if (a.players?.length) d.players = a.players.slice(0, 6).map((r) => ({ name: pName(r, lang), team: tn(r.team), competition: r.code ? compLabel(r.code, lang) : null, goals: r.goals, assists: r.assists ?? null, played: r.played ?? null }));
    if (a.h2h) d.head_to_head = { team_a: tn(teams.find((t) => t.id === a.h2h.a)), team_b: tn(teams.find((t) => t.id === a.h2h.b)), a_wins: a.h2h.ra.w, b_wins: a.h2h.rb.w, draws: a.h2h.ra.d };
    if (!bn) d.reply_language = "English";
    return d;
  }

  // AI-এর লেখা উত্তর একটু একটু করে আসে; onText প্রতিবার পুরো লেখাটা পায়। ব্যর্থ হলে null
  async function compose(t, a, history, onText) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await fetch("/api/extra?type=ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "compose", message: t, history, data: compact(a) }), signal: ac.signal });
      if (r.status !== 200 || !r.body || !(r.headers.get("content-type") || "").startsWith("text/plain")) return null;
      const reader = r.body.getReader(), dec = new TextDecoder();
      let out = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        out += dec.decode(value, { stream: true });
        if (out.trim().length > 12) onText(out);
      }
      return out.trim().length > 12 ? out.trim() : null;
    } catch { return null; } finally { clearTimeout(timer); }
  }

  // ── নতুন চ্যাট (Sonnet + যন্ত্র): উত্তর, অবস্থা আর কার্ড স্ট্রিমে আসে। চালু না থাকলে false (তখন আগের ব্যবস্থা) ──
  const chatOff = useRef(false);
  async function chatAsk(t, history) {
    if (chatOff.current) return false;
    const ac = new AbortController();
    let timer = setTimeout(() => ac.abort(), 20000);
    let r;
    try { r = await fetch("/api/extra?type=chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: t, history }), signal: ac.signal }); }
    catch { clearTimeout(timer); return false; }
    if (!r.ok || !(r.headers.get("content-type") || "").includes("ndjson") || !r.body) {
      clearTimeout(timer);
      try { const d = await r.json(); if (d?.why === "off") chatOff.current = true; } catch { /* ignore */ }
      return false;
    }
    const id = Date.now() + Math.random();
    setChat((c) => [...c, { id, text: "", writing: true, status: lang === "bn" ? "প্রশ্নটা বুঝে নিচ্ছি" : "Thinking", matches: [] }]);
    setBusy(false);
    const upd = (fn) => setChat((c) => c.map((m) => (m.id === id ? { ...m, ...fn(m) } : m)));
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "", text = "", rang = false, got = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(timer); timer = setTimeout(() => ac.abort(), 25000);
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (ev.t === "status") upd(() => ({ status: ev.s }));
          else if (ev.t === "reset") { text = ""; upd(() => ({ text: "" })); }
          else if (ev.t === "text") {
            text += ev.d; got = true; upd(() => ({ text }));
            if (!rang && sound) { chime(); rang = true; }
          } else if (ev.t === "cards") {
            upd(() => ({ chips: ev.suggestions?.length ? ev.suggestions : undefined }));
            (async () => {
              const out = {};
              if (ev.match_ids?.length) {
                const ms = await withLive(await getMatchesByIds(ev.match_ids)).catch(() => []);
                out.matches = ev.match_ids.map((mid) => ms.find((m) => m.id === mid)).filter(Boolean);
              }
              if (ev.table?.competition_code) {
                const rows = await getStandings(ev.table.competition_code).catch(() => []);
                if (rows.length) {
                  const hl = ev.table.team_ids || [];
                  const pos = rows.filter((x) => hl.includes(x.team_id)).map((x) => x.position);
                  out.table = { code: ev.table.competition_code, hl, rows: pos.length ? rows.filter((x) => x.position === 1 || pos.some((p) => Math.abs(x.position - p) <= 2)) : rows.slice(0, 8), more: !pos.length };
                }
              }
              upd(() => out);
            })().catch(() => {});
          } else if (ev.t === "error" && !got) { throw new Error("chat"); }
        }
      }
    } catch {
      if (!got) { setChat((c) => c.filter((m) => m.id !== id)); clearTimeout(timer); return false; }
    }
    clearTimeout(timer);
    upd(() => ({ writing: false, status: undefined, text: text.trim() || (lang === "bn" ? "দুঃখিত, এখন উত্তর দিতে পারছি না। একটু পরে আবার চেষ্টা করুন।" : "Sorry, couldn't answer right now.") }));
    if (!rang && sound) chime();
    return true;
  }

  // chip = পরামর্শের বোতাম: লেখা আগেই স্পষ্ট, তাই প্রশ্ন বোঝার ধাপ লাগে না (উত্তর লেখা আগের মতোই AI করে)
  async function ask(text, chip = false) {
    const t = text.trim();
    if (!t || busy) return;
    setQ(""); setBusy(true);
    if (sound) wakeAudio();
    const history = chat.slice(-8).map((m) => (m.me ? { role: "user", text: m.me } : { role: "assistant", text: m.text || "" }));
    setChat((c) => [...c, { me: t }]);
    // গাইডের প্রশ্ন ছাড়া সব প্রশ্ন আগে নতুন চ্যাটে; চ্যাট চালু না থাকলে বা ব্যর্থ হলে নিচের আগের ব্যবস্থা
    if (!isGuideQuestion(t)) {
      setStage("think");
      if (await chatAsk(t, history)) { setBusy(false); return; }
    }
    try {
      setStage(chip ? "data" : "think");
      const u = chip ? null : await understand(t);
      setStage("data");
      if (u?.action === "reply") {
        setChat((c) => [...c, { text: u.reply, matches: [], chips: u.suggestions?.length ? u.suggestions : HELP_CHIPS[lang === "bn" ? "bn" : "en"].slice(0, 4), ctx }]);
        if (sound) chime();
        setBusy(false);
        return;
      }
      const a = (await answer(u?.action === "query" ? u.query : t, teams, lang, ctx, favIds)) || { text: "…", matches: [] };
      // গাইড, "কী কী জিজ্ঞেস করা যায়" আর ম্যাচ রিপোর্ট আগে থেকেই গোছানো লেখা; বাকিগুলো AI কথা বলার ঢঙে লেখে
      const plain = a.guide || a.narr || a.chips === HELP_CHIPS.bn || a.chips === HELP_CHIPS.en || !a.text || a.text === "…";
      if (plain || u === null && !chip && understandOff.current) {
        setChat((c) => [...c, a]);
        if (sound) chime();
      } else {
        const id = Date.now() + Math.random();
        setChat((c) => [...c, { ...a, id, draft: a.text, text: "", writing: true }]);
        setBusy(false);
        let rang = false;
        const put = (txt, writing) => setChat((c) => c.map((m) => (m.id === id ? { ...m, text: txt, writing } : m)));
        const out = await compose(t, a, [...history, { role: "user", text: t }], (txt) => {
          put(txt, true);
          if (!rang && sound) { chime(); rang = true; }
        });
        put(out || a.text, false);
        if (!rang && sound) chime();
        return;
      }
    } catch {
      setChat((c) => [...c, { text: lang === "bn" ? "দুঃখিত, এখন উত্তর আনা যাচ্ছে না। একটু পরে চেষ্টা করুন।" : "Sorry, couldn't fetch that right now.", matches: [] }]);
    }
    setBusy(false);
  }

  return (
    <div className="ask-page">
        <div className="ask-head"><span className="ask-orb sm"><SparkIcon /></span>{lang === "bn" ? "খেলা কখন? জিজ্ঞেস করুন" : "Ask Khela Kokhon"}
          <button className="ask-snd" onClick={flipSound} aria-pressed={sound} aria-label={sound ? (lang === "bn" ? "উত্তরের শব্দ বন্ধ করুন" : "Mute reply sound") : (lang === "bn" ? "উত্তরের শব্দ চালু করুন" : "Unmute reply sound")} title={sound ? (lang === "bn" ? "শব্দ চালু" : "Sound on") : (lang === "bn" ? "শব্দ বন্ধ" : "Sound off")}><SoundIcon on={sound} /></button>
          {chat.length > 0 && <button className="ask-new" onClick={() => setChat([])}>{lang === "bn" ? "নতুন করে" : "New chat"}</button>}
        </div>
        <div className="ask-body">
          {chat.length === 0 && (
            <div className="ask-empty">
              <span className="ask-orb"><SparkIcon /></span>
              <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.6, marginBottom: 10 }}>
                {lang === "bn" ? "ফুটবল নিয়ে যা খুশি জিজ্ঞেস করুন, বন্ধুকে যেভাবে জিজ্ঞেস করেন সেভাবেই। আগের কথা মনে রেখে উত্তর দেব, তাই \"আর ওদের পরের খেলা?\" লিখলেও বুঝব। বাংলিশেও লিখতে পারেন। সময় বলব বাংলাদেশ সময়ে।" : "Ask anything about football, the way you'd ask a friend. I remember the conversation, so follow-ups like \"and their next match?\" work too. Times are in Bangladesh time."}
              </p>
              <div className="ask-ex">
                {startChips.map((e) => <button key={e} className="chip" onClick={() => ask(e, true)}>{e}</button>)}
              </div>
            </div>
          )}
          {chat.map((m, i) => m.me ? (
            <div key={i} className="bubble me">{m.me}</div>
          ) : (
            <div key={i} className="bubble bot">
              <div style={{ whiteSpace: "pre-line" }} className={m.writing ? "ask-writing" : undefined}>{m.text || (m.writing ? (m.status || "…") : "")}</div>
              {m.players?.length > 0 && (
                <div className="card" style={{ marginTop: 8 }}>
                  {m.players.map((x) => (
                    <button key={x.player_id + (x.code || x.label)} className="ask-pl" onClick={() => nav.openPlayer(x.player_id)}>
                      <Crest team={x.team} size={26} />
                      <span className="ask-pl-n"><b>{pName(x, lang)}</b><small className="muted">{x.label || (x.code ? compLabel(x.code, lang) : x.team ? teamName(x.team, lang) : "")}</small></span>
                      <span className="ask-pl-g">{x.goals == null ? "—" : num(x.goals, lang)}<small>{lang === "bn" ? "গোল" : "goals"}</small></span>
                    </button>
                  ))}
                </div>
              )}
              {m.guide && <GuideCard g={m.guide} lang={lang} />}
              {m.table && <AskTable t={m.table} lang={lang} />}
              {m.form && (
                <div className="form-row" style={{ marginTop: 10 }}>
                  {[...m.form.list].reverse().map((x) => { const me = x.home_id === m.form.id ? x.home_score : x.away_score, th = x.home_id === m.form.id ? x.away_score : x.home_score; const r = me > th ? "W" : me < th ? "L" : "D";
                    return <button key={x.id} className={"badge big " + r + (lang === "bn" ? " word" : "")} onClick={() => onOpen(x)}>{RES[r][lang === "bn" ? 0 : 1]}</button>; })}
                </div>
              )}
              {m.h2h && (
                <div className="card ask-h2h" style={{ marginTop: 8 }}>
                  <div className="h2h-bar">
                    <span style={{ flex: m.h2h.ra.w || 0.001 }} className="a">{m.h2h.ra.w ? num(m.h2h.ra.w, lang) : ""}</span>
                    <span style={{ flex: m.h2h.ra.d || 0.001 }} className="d">{m.h2h.ra.d ? num(m.h2h.ra.d, lang) : ""}</span>
                    <span style={{ flex: m.h2h.rb.w || 0.001 }} className="b">{m.h2h.rb.w ? num(m.h2h.rb.w, lang) : ""}</span>
                  </div>
                  <div className="h2h-legend"><span><i className="a" />{teamName(teams.find((t) => t.id === m.h2h.a), lang)}</span><span><i className="d" />{lang === "bn" ? "ড্র" : "Draw"}</span><span><i className="b" />{teamName(teams.find((t) => t.id === m.h2h.b), lang)}</span></div>
                  {m.h2h.rows.map((x) => {
                    const hn = teams.find((t) => t.id === x.homeTeam?.id), an = teams.find((t) => t.id === x.awayTeam?.id);
                    return <div key={x.id} className="ah-row"><small className="muted">{(() => { const [y, mo, d] = dayKey(x.utcDate).split("-").map(Number); return lang === "bn" ? `${num(d, "bn")} ${BN_MONTHS[mo - 1].slice(0, 4)} ’${num(String(y).slice(2), "bn")}` : `${d} ${EN_MONTHS[mo - 1].slice(0, 3)} ’${String(y).slice(2)}`; })()}</small><span>{hn ? teamName(hn, lang) : x.homeTeam?.shortName || x.homeTeam?.name}</span><b>{num(x.score.home, lang)}–{num(x.score.away, lang)}</b><span>{an ? teamName(an, lang) : x.awayTeam?.shortName || x.awayTeam?.name}</span></div>;
                  })}
                </div>
              )}
              {m.matches?.length > 0 && (
                <div className="card" style={{ marginTop: 8 }}>
                  {m.dated ? <DatedRows list={m.matches.slice(0, 12)} preds={preds} onOpen={onOpen} /> : m.matches.slice(0, 8).map((x) => <MatchRow key={x.id} m={x} pred={preds[x.id]} onOpen={onOpen} />)}
                </div>
              )}
              {m.teamLink && <button className="chip" style={{ marginTop: 8 }} onClick={() => nav.openTeam(m.teamLink)}>{lang === "bn" ? (m.squadLink ? "পুরো স্কোয়াড দেখুন →" : "দলের পাতা খুলুন →") : (m.squadLink ? "Full squad →" : "Open team page →")}</button>}
              {i === chat.length - 1 && m.chips?.length > 0 && (
                <div className="ask-ex ask-follow">{m.chips.slice(0, 6).map((e) => <button key={e} className="chip" onClick={() => ask(e, true)}>{e}</button>)}</div>
              )}
            </div>
          ))}
          {busy && <div className="bubble bot muted ask-writing">{stage === "think" ? (lang === "bn" ? "প্রশ্নটা বুঝে নিচ্ছি" : "Reading your question") : (lang === "bn" ? "তথ্য খুঁজছি" : "Looking it up")}</div>}
          <div ref={endRef} />
        </div>
        <form className="ask-input" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => kb(true)} onBlur={() => kb(false)} enterKeyHint="send" placeholder={listening ? (lang === "bn" ? "শুনছি… বলুন" : "Listening…") : lang === "bn" ? "যেমন: বার্সার ফর্ম কেমন" : "e.g. Barcelona form"} />
          {SpeechRec && <button type="button" className={"ask-mic" + (listening ? " on" : "")} onClick={listen} aria-label="voice"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></svg></button>}
          <button className="btn" disabled={!q.trim() || busy}>{lang === "bn" ? "পাঠান" : "Send"}</button>
        </form>
    </div>
  );
}

export { AskPage, AskTable, EXAMPLES, GUIDE_ICON, GuideCard, LockIcon, PhoneIcon, SpeechRec };
