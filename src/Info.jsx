// Info.jsx: App.jsx থেকে আলাদা (দরকার হলে তখনই নামে)
import { useState } from "react";
import { FAQ } from "./faq.js";
import { FbIcon, Friends, League, Leagues, MailIcon, Predict, Profile, answer, has, num, store, stored, useT, zone } from "./App.jsx";

// ── মতামত দিন: সরাসরি অ্যাডমিন প্যানেলে জমা হয় (/api/log, kind: feedback) ──
function FeedbackForm({ bn, user }) {
  const [type, setType] = useState("idea");
  const [body, setBody] = useState("");
  const [contact, setContact] = useState("");
  const [st, setSt] = useState("");   // "" | busy | ok | err
  const T = [["bug", bn ? "সমস্যা" : "Problem"], ["idea", bn ? "পরামর্শ" : "Idea"], ["like", bn ? "ভালো লেগেছে" : "Liked it"]];
  async function send(e) {
    e.preventDefault();
    if (body.trim().length < 3 || st === "busy") return;
    setSt("busy");
    const app = (() => { try { return matchMedia("(display-mode: standalone)").matches || document.referrer.startsWith("android-app://"); } catch { return false; } })();
    try {
      const r = await fetch("/api/log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        kind: "feedback", type, body: body.trim(), contact: contact.trim(), uid: user?.id || null,
        name: user?.user_metadata?.full_name || user?.user_metadata?.name || null, via: app ? "app" : "web", url: location.href, build: window.__kkBuild }) });
      if (!r.ok) throw new Error();
      setSt("ok"); setBody(""); setContact("");
    } catch { setSt("err"); }
  }
  if (st === "ok") return (
    <div className="card fb-form fb-ok">
      <b>{bn ? "ধন্যবাদ! আপনার মতামত পৌঁছেছে।" : "Thanks! Your feedback has been received."}</b>
      <p className="muted">{bn ? "প্রতিটা মতামত পড়া হয়। যা ঠিক করা হবে, পরের আপডেটে দেখতে পাবেন।" : "Every message is read. Fixes show up in the next update."}</p>
      <button className="btn ghost" onClick={() => setSt("")}>{bn ? "আরেকটা লিখুন" : "Write another"}</button>
    </div>
  );
  return (
    <form className="card fb-form" onSubmit={send}>
      <h2>{bn ? "মতামত দিন" : "Send feedback"}</h2>
      <div className="seg fb-seg">{T.map(([k, l]) => <button type="button" key={k} className={type === k ? "on" : ""} onClick={() => setType(k)}>{l}</button>)}</div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1500} required
        placeholder={type === "bug" ? (bn ? "কোন পাতায় কী সমস্যা হলো? যেমন: স্কোর করতে গিয়ে আউট বোতাম কাজ করছে না" : "What went wrong, and on which page?")
          : type === "like" ? (bn ? "কোনটা ভালো লেগেছে?" : "What did you like?") : (bn ? "কী যোগ হলে বা বদলালে ভালো হয়?" : "What should we add or change?")} />
      <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder={bn ? "ইমেইল বা ফোন (না দিলেও চলবে)" : "Email or phone (optional)"} />
      {st === "err" && <div className="fb-err">{bn ? "পাঠানো গেল না। ইন্টারনেট দেখে আবার চেষ্টা করুন।" : "Couldn't send. Check your connection and try again."}</div>}
      <button className="btn block" disabled={st === "busy" || body.trim().length < 3}>{st === "busy" ? (bn ? "পাঠানো হচ্ছে…" : "Sending…") : (bn ? "পাঠান" : "Send")}</button>
    </form>
  );
}

// ── ফুটারের আলাদা পাতা: আমাদের কথা / কীভাবে কাজ করে / প্রতিষ্ঠাতা ──
function InfoPage({ id, user, goProfile }) {
  const { t, lang } = useT();
  const A = ABOUT[lang === "bn" ? "bn" : "en"];
  const back = <div className="page-head"><button className="back" onClick={() => window.history.back()} aria-label="back">←</button></div>;
  if (id === "founder") return (
    <>
      {back}
      <div className="sec info">
        <div className="founder">
          <img className="founder-photo" src={DEV_PHOTO} alt={A.devName} width="120" height="120" />
          <h1>{A.devName}</h1>
          <div className="muted">{A.devRole}</div>
          <div className="foot-social" style={{ justifyContent: "center", marginTop: 12 }}>
            <a href="mailto:khelakokhon@gmail.com" aria-label="Email"><MailIcon /></a>
            <a href="https://www.facebook.com/mahbub.tonmoy.71/" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><FbIcon /></a>
          </div>
        </div>
        {[].concat(A.dev).map((t, i) => <p key={i} className="founder-p">{t}</p>)}
        {A.devFacts && (
          <div className="card founder-facts">
            {A.devFacts.map(([k, v]) => <div key={k} className="info-row"><span className="muted">{k}</span><b>{v}</b></div>)}
          </div>
        )}
      </div>
    </>
  );
  if (id === "privacy") {
    const bn = lang === "bn";
    const parts = bn
      ? [["কী তথ্য রাখা হয়", "Google বা ইমেইল দিয়ে লগইন করলে আপনার নাম, ইমেইল আর প্রোফাইল ছবি রাখা হয়। আপনার প্রিয় দল, ম্যাচের প্রেডিকশন, কুইজ আর বন্ধুদের লিগের তথ্যও জমা থাকে। নোটিফিকেশন চালু করলে ফোনে নোটিফিকেশন পাঠানোর ঠিকানা আর কোন ধরনের নোটিফিকেশন চান, সেটা রাখা হয়। লগইন ছাড়া ব্যবহার করলে কোনো ব্যক্তিগত তথ্য নেওয়া হয় না।"],
         ["কেন রাখা হয়", "শুধু আপনার দল, প্রেডিকশন, পয়েন্ট আর লিডারবোর্ড দেখানোর জন্য। লিডারবোর্ড আর বন্ধুদের লিগে অন্যরা শুধু আপনার নাম ও ছবি দেখে, ইমেইল নয়।"],
         ["সাইট ব্যবহারের হিসাব", "সাইট আরো ভালো করতে আমরা দেখি সাইটে কতক্ষণ সময় কাটানো হয়, কোন অংশ (ম্যাচ, লিগ, প্রেডিকশন, কুইজ ইত্যাদি) বেশি দেখা হয়, প্রথমবার কোথা থেকে এসেছেন (যেমন ফেসবুক বা গুগল) আর কোন ধরনের ডিভাইস (অ্যান্ড্রয়েড, আইফোন, কম্পিউটার)। সাইট খোলা আর স্ক্রিনে সামনে থাকলেই শুধু সময় গোনা হয়। লগইন করা থাকলে এই হিসাব আপনার অ্যাকাউন্টের সাথে থাকে, না থাকলে ফোনের একটা বেনামি আইডির সাথে। আপনি কী লিখছেন বা টাইপ করছেন, তা এতে জমা হয় না (শুধু নিচের \"জিজ্ঞেস করুন\" আলাদা), আর এই হিসাব শুধু সাইটের পরিচালক দেখেন। অ্যাকাউন্ট মুছে ফেললে এই হিসাবও মুছে যায়।"],
         ["জিজ্ঞেস করুন ও AI", "\"জিজ্ঞেস করুন\"-এ লেখা প্রশ্ন আর ওই কথোপকথনের শেষ কয়েকটা বার্তা প্রশ্ন বুঝে উত্তর লেখার জন্য Anthropic-এর Claude AI-তে পাঠানো হয়। আপনার নাম, ইমেইল বা অ্যাকাউন্টের কোনো তথ্য পাঠানো হয় না। উত্তর ভালো করার জন্য প্রশ্নের লেখা নাম ও অ্যাকাউন্ট ছাড়া আমাদের কাছে সর্বোচ্চ ৩০ দিন থাকে, তারপর মুছে যায়। তাই প্রশ্নে নিজের ফোন নম্বর, ঠিকানা বা অন্য ব্যক্তিগত তথ্য লিখবেন না। মাইকে বলে জিজ্ঞেস করলে কথাটাকে লেখায় রূপান্তর করে আপনার ফোনের ব্রাউজার (যেমন Chrome-এ Google), আমরা কোনো শব্দ রেকর্ড করি না।"],
         ["ভুল ধরা পড়লে", "সাইটে কোনো ত্রুটি হলে সেটা ঠিক করার জন্য ত্রুটির বিবরণ, কোন পাতায় হয়েছে আর ডিভাইস ও ব্রাউজারের ধরন আমাদের কাছে আসে। এতে আপনার নাম, ইমেইল বা অন্য ব্যক্তিগত তথ্য থাকে না।"],
         ["ফোনে কী জমা থাকে", "ভাষা, থিম, সাম্প্রতিক খোঁজ আর এমন কিছু পছন্দ আপনার ফোনের ব্রাউজারেই থাকে, আমাদের কাছে আসে না।"],
         ["তথ্য বিক্রি বা বিজ্ঞাপনে দেওয়া হয় না", "আপনার তথ্য বিক্রি করা হয় না, বিজ্ঞাপনদাতা বা অন্য কাউকে দেওয়া হয় না। সাইট চালাতে কয়েকটা সেবা ব্যবহার করা হয়, তারা শুধু আমাদের হয়ে নির্দিষ্ট কাজটুকু করে: Supabase (তথ্য নিরাপদে রাখা), Vercel (সাইট চালানো), Google (Google দিয়ে লগইন করলে) আর Anthropic (\"জিজ্ঞেস করুন\"-এর উত্তর)। খেলার সূচি, স্কোর আর পরিসংখ্যান আসে football-data.org আর API-Football থেকে; সেখানে আপনার কোনো তথ্য যায় না।"],
         ["অ্যাকাউন্ট ও তথ্য মুছে ফেলা", "অ্যাপের ভেতর থেকেই মুছতে পারবেন: প্রোফাইল → একদম নিচে \"অ্যাকাউন্ট মুছুন\" → নিশ্চিত করতে \"ডিলিট একাউন্ট\" লিখে চাপুন। আপনার প্রোফাইল, প্রিয় দল, প্রেডিকশন, পয়েন্ট, লিগের সদস্যপদ, কুইজ ও দৈনিক চ্যালেঞ্জের রেকর্ড আর নোটিফিকেশন সাথে সাথে স্থায়ীভাবে মুছে যায়। লগিন করতে না পারলে khelakokhon@gmail.com-এ ইমেইল করুন, আমরা মুছে দেব।"]]
      : [["What we store", "If you sign in with Google or email, we keep your name, email and profile photo, plus your favourite teams, match predictions, quiz records and friends' leagues. If you turn on notifications, we keep your device's notification address and which notifications you want. Nothing personal is collected if you use the site without signing in."],
         ["Why", "Only to show your teams, predictions, points and leaderboards. Others see just your name and photo on leaderboards, never your email."],
         ["Usage statistics", "To improve the site we measure how long it is used, which sections (matches, leagues, predictions, quizzes and so on) are viewed most, where you first came from (for example Facebook or Google) and the type of device (Android, iPhone, computer). Time is only counted while the site is open and on screen. If you are signed in this is linked to your account; otherwise to an anonymous device ID. Nothing you type is collected here (Ask, below, is the one exception), and only the site's operator can see these figures. Deleting your account deletes them too."],
         ["Ask and AI", "Questions you type in Ask, with the last few messages of that conversation, are sent to Anthropic's Claude AI to understand the question and write the answer. Your name, email and account details are never sent. To improve answers, the text of questions is kept without any name or account for up to 30 days, then deleted, so please don't include your phone number, address or other personal details. If you speak a question, your phone's browser (for example Google in Chrome) turns it into text; we never record audio."],
         ["Error reports", "If something breaks, we receive the error details, the page it happened on and your device and browser type so we can fix it. No name, email or other personal information is included."],
         ["On your device", "Language, theme, recent searches and similar preferences stay in your browser and are never sent to us."],
         ["Never sold or used for ads", "Your data is never sold or given to advertisers or anyone else. A few services run the site for us and only do that specific job: Supabase (secure storage), Vercel (hosting), Google (if you sign in with Google) and Anthropic (answers in Ask). Fixtures, scores and statistics come from football-data.org and API-Football; none of your data goes to them."],
         ["Deleting your account and data", "You can delete it in the app: Profile → \"Delete account\" at the bottom → type DELETE ACCOUNT to confirm. Your profile, teams, predictions, points, league memberships, quiz and daily-challenge records and notifications are deleted permanently, right away. If you can't log in, email khelakokhon@gmail.com and we'll delete it for you."]];
    return (
      <>
        {back}
        <div className="sec info">
          <h1>{bn ? "গোপনীয়তা নীতি" : "Privacy policy"}</h1>
          <p className="muted">{bn ? "খেলা কখন? (khelakokhon.com ও অ্যান্ড্রয়েড অ্যাপ) আপনার তথ্য কীভাবে ব্যবহার করে। সর্বশেষ হালনাগাদ: ২৮ নভেম্বর ২০২৬।" : "How Khela Kokhon (khelakokhon.com and the Android app) uses your information. Last updated: 28 November 2026."}</p>
          {parts.map(([h, d]) => <div key={h}><h2>{h}</h2><p>{d}</p></div>)}
        </div>
      </>
    );
  }
  if (id === "contact") {
    const bn = lang === "bn";
    const topics = bn
      ? [["মতামত ও পরামর্শ", "সাইটের কোনো অংশ ভালো লাগলে বা কিছু বদলানো দরকার মনে হলে জানান।"],
         ["ভুল বা সমস্যা", "কোনো সময়, ফল বা নাম ভুল দেখলে, অথবা কিছু কাজ না করলে লিখুন। কোন পাতায় কী দেখছেন, সম্ভব হলে স্ক্রিনশটসহ।"],
         ["নতুন ফিচারের অনুরোধ", "নতুন লিগ, নতুন সুবিধা বা অন্য কোনো ভাবনা থাকলে জানাতে পারেন।"],
         ["সহযোগিতা ও বিজ্ঞাপন", "যৌথ কাজ, স্পনসরশিপ বা বিজ্ঞাপন নিয়ে কথা বলতে চাইলে ইমেইল করুন।"]]
      : [["Feedback", "Tell us what you like or what should change."],
         ["Errors and problems", "Spotted a wrong time, score or name, or something not working? Tell us which page, with a screenshot if you can."],
         ["Feature requests", "New leagues, new features or any other idea."],
         ["Partnerships and ads", "For collaborations, sponsorship or advertising, please email."]];
    return (
      <>
        {back}
        <div className="sec info">
          <h1>{bn ? "যোগাযোগ" : "Contact"}</h1>
          <p>{bn ? "খেলা কখন? একজন মানুষের হাতে বানানো আর চালানো সাইট। আপনার মতামত, প্রশ্ন বা ভুল ধরিয়ে দেওয়া, সবই সাইটটাকে আরও ভালো করে। নিচের যেকোনো উপায়ে লিখতে পারেন, প্রতিটা বার্তা পড়া হয়।" : "Khela Kokhon is built and run by one person. Your feedback, questions and bug reports all make it better. Reach out any way below; every message is read."}</p>
          <FeedbackForm bn={bn} user={user} />
          <div className="contact-cards">
            <a className="card contact-card" href="mailto:khelakokhon@gmail.com">
              <span className="contact-ic"><MailIcon /></span>
              <span><b>{bn ? "ইমেইল" : "Email"}</b><small>khelakokhon@gmail.com</small></span>
            </a>
            <a className="card contact-card" href="https://www.facebook.com/khelakokhon" target="_blank" rel="noopener noreferrer">
              <span className="contact-ic fb"><FbIcon /></span>
              <span><b>{bn ? "ফেসবুক পেজ" : "Facebook page"}</b><small>facebook.com/khelakokhon</small></span>
            </a>
          </div>
          <h2>{bn ? "কী নিয়ে লিখতে পারেন" : "What you can write about"}</h2>
          <div className="contact-topics">
            {topics.map(([h, d]) => <div key={h}><b>{h}</b><p>{d}</p></div>)}
          </div>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 14 }}>{bn ? "ভুল জানানোর সময় কোন ম্যাচ বা পাতা, আর কোন ফোন বা ব্রাউজার ব্যবহার করছেন লিখলে দ্রুত ঠিক করা সহজ হয়।" : "When reporting a problem, mentioning the match or page and your phone or browser helps fix it faster."}</p>
        </div>
      </>
    );
  }
  if (id === "faq") return (
    <>
      {back}
      <div className="sec info">
        <h1>{lang === "bn" ? "প্রশ্নোত্তর" : "Frequently asked questions"}</h1>
        <div className="faq">
          {FAQ[lang === "bn" ? "bn" : "en"].map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </div>
    </>
  );
  if (id === "how") return (
    <>
      {back}
      <div className="sec info">
        <h1>{A.howH}</h1>
        <div className="steps">
          {A.steps.map(([h, d], i) => <div key={h}><span className="step-n">{num(i + 1, lang)}</span><b>{h}</b><p>{d}</p></div>)}
        </div>
        <h2>{lang === "bn" ? "পয়েন্টের নিয়ম" : "Scoring"}</h2>
        <p>{t("rules")}</p>
        {!user && <button className="btn" style={{ marginTop: 16 }} onClick={goProfile}>{A.cta} →</button>}
      </div>
    </>
  );
  return (
    <>
      {back}
      <div className="sec info">
        <h1>{A.whatH}</h1>
        {[].concat(A.what).map((t, i) => <p key={i} className="founder-p">{t}</p>)}
        <div className="facts">{A.facts.map(([b, s]) => <div key={s}><b>{b}</b><span>{s}</span></div>)}</div>
        {A.sections && <div className="about-secs">{A.sections.map(([h, t]) => <div key={h} className="card about-sec"><h2>{h}</h2><p>{t}</p></div>)}</div>}
        {!user && <button className="btn" style={{ marginTop: 18 }} onClick={goProfile}>{A.cta} →</button>}
      </div>
    </>
  );
}

// ════════════════ pages/Home.jsx ════════════════
// ── খেলা কখন? কী / কীভাবে কাজ করে / ডেভেলপার ──
const DEV_PHOTO = "/founder.jpg";
const ABOUT = {
  bn: {
    whatH: "খেলা কখন? সম্পর্কে",
    what: [
      "খেলা কখন? (khelakokhon.com) বাংলাদেশের খেলাপ্রেমীদের জন্য বাংলায় বানানো একটি ফুটবল ও ক্রিকেট অ্যাপ। ফুটবলে ইউরোপের বড় লিগ, চ্যাম্পিয়নস লিগ থেকে শুরু করে বাংলাদেশের ঘরোয়া লিগ আর জাতীয় দল, সব খেলার সূচি, লাইভ স্কোর, পয়েন্ট টেবিল আর লাইনআপ এখানে পাওয়া যায় বাংলায়, বাংলাদেশ সময়ে। খেলা রাত একটায় না চারটায়, সেই হিসাব আর মেলাতে হয় না।",
      "প্রিয় দল বেছে নিলে তাদের খেলা থাকে সবার ওপরে। খেলা শুরু থেকে প্রতিটি গোল আর শেষ বাঁশির খবর পৌঁছে যায় ফোনে। খেলা শেষ হলেই পাওয়া যায় বাংলায় ম্যাচ রিপোর্ট।",
      "শুধু খবর দেখাই নয়, খেলায় অংশ নেওয়ারও সুযোগ আছে। ম্যাচের আগে স্কোর প্রেডিক্ট করে পয়েন্ট জেতা যায়, বন্ধুদের নিয়ে নিজেদের লিগ খোলা যায়। প্রতিদিন রাত ১২টায় আসে পাঁচ প্রশ্নের দৈনিক চ্যালেঞ্জ, আর আছে বন্ধুদের সঙ্গে লাইভ স্পোর্টস কুইজ। \"জিজ্ঞেস করুন\"-এ বাংলায় প্রশ্ন করলেই উত্তর মেলে, যেমন কোন দলের পরের খেলা কবে, টেবিলে কে কততম, কোন খেলোয়াড় কত গোল করেছেন।",
      "ক্রিকেট অংশটা পাড়া-মহল্লা আর ক্যাম্পাসের খেলার জন্য। পাড়ার ম্যাচ, অফিসের টুর্নামেন্ট, স্কুল-কলেজ কিংবা বিশ্ববিদ্যালয়ের আন্তঃবিভাগ, আন্তঃহল প্রতিযোগিতা, যেকোনো খেলার প্রতিটি বল ফোনেই স্কোর করা যায়। স্কোরার বল তুললেই মাঠের বাইরে থাকা বন্ধু, পরিবার বা পুরো ক্যাম্পাস লাইভ স্কোর দেখে। খেলা শেষে তৈরি হয় পুরো স্কোরকার্ড, পিডিএফ করে শেয়ারও করা যায়। টুর্নামেন্টের পয়েন্ট টেবিল, পরিসংখ্যান, মৌসুমের পর মৌসুমের রোল অব অনার আর প্রত্যেক খেলোয়াড়ের নিজের ক্যারিয়ার, সব থাকে এক জায়গায়।",
      "অ্যাপটি বানিয়েছেন ক্রীড়া লেখক মাহবুব হাসান তন্ময়। ওয়েবসাইটের পাশাপাশি গুগল প্লে স্টোরেও অ্যাপটি আসছে।",
    ],
    facts: [["১৯", "প্রতিযোগিতা"], ["৯০০+", "দল"], ["প্রতি মিনিটে", "লাইভ হালনাগাদ"]],
    sections: [
      ["লাইভ ম্যাচ সেন্টার", "মিনিট ধরে লাইভ স্কোর, গোলদাতা, কার্ড, বদলি আর বাংলায় কমেন্ট্রি। মাঠের ছবিতে দুই দলের লাইনআপ ও প্লেয়ার রেটিং, ম্যাচের পুরো স্ট্যাটস আর হেড-টু-হেড। নকআউটে অ্যাগ্রিগেট স্কোর আর পুরো রাউন্ডের চিত্র।"],
      ["১৯টি প্রতিযোগিতা", "চ্যাম্পিয়ন্স লিগ, প্রিমিয়ার লিগ, লা লিগা, বুন্দেসলিগা, সিরি আ ও লিগ ওয়ান থেকে শুরু করে ইউরোপা লিগ, কনফারেন্স লিগ, নেশনস লিগ, এফএ কাপ, কোপা দেল রে, সৌদি প্রো লিগ, এমএলএস আর এএফসি চ্যাম্পিয়ন্স লিগ। দেশের ফুটবলে আছে বাংলাদেশ ফুটবল লিগ ও ফেডারেশন কাপ।"],
      ["লিগ, দল ও প্লেয়ার", "খেলা চলাকালেই বদলানো পয়েন্ট টেবিল, হোম-অ্যাওয়ে হিসাব আর শেষ পাঁচ ম্যাচের ফর্ম। প্রতিটি দলের ফিক্সচার, রেজাল্ট ও স্কোয়াড; প্রতিটি প্লেয়ারের সিজনের স্ট্যাটস আর পুরো ক্যারিয়ার।"],
      ["লোকাল ক্রিকেট স্কোরিং", "পাড়ার ম্যাচ থেকে বিশ্ববিদ্যালয়ের টুর্নামেন্ট, প্রতিটি বল ফোনে তুলুন। রান, উইকেট, ওয়াইড, নো বল, বাই আর রান আউটের হিসাব নিজে থেকেই মেলে; ভুল হলে আগের বল মুছে দিলেই ঠিক। দর্শকেরা লিংক খুললেই লাইভ স্কোর দেখেন, খেলা শেষে পুরো স্কোরকার্ড আর ম্যাচের পরিসংখ্যান।"],
      ["টুর্নামেন্ট ও ক্লাব", "নিজের টুর্নামেন্ট খুলে দল যোগ করুন, কোড দিয়ে সবাই খুঁজে পাবে। গ্রুপ পর্ব থেকে ফাইনাল, পয়েন্ট টেবিল আর নেট রান রেট, সেরা ব্যাটার-বোলার, ম্যাচসেরা আর মৌসুমভিত্তিক রোল অব অনার। ক্লাবের পাতায় সব দল আর সব মৌসুমের হিসাব একসাথে।"],
      ["খেলোয়াড়ের ক্যারিয়ার", "দলের কোড দিয়ে খেলোয়াড়েরা নিজের প্রোফাইল যুক্ত করেন। তারপর প্রতিটি ম্যাচের রান, উইকেট, স্ট্রাইক রেট, ইকোনমি, ক্যাচ আর ম্যাচসেরা জমা হয় নিজের ক্যারিয়ারে, টুর্নামেন্ট ধরে আলাদা করেও দেখা যায়।"],
      ["প্রেডিকশন গেম", "খেলা শুরুর আগে স্কোর প্রেডিক্ট করুন। হুবহু মিললে ৩ পয়েন্ট, শুধু রেজাল্ট মিললে ১; নকআউটে টাইব্রেকারের উইনার ঠিক হলে ৪ বা ৫। খেলা চলাকালেই লিডারবোর্ডে বদলায় র‍্যাঙ্কিং। নিজের লিগ খুলে বন্ধুদের সাথেও চলে লড়াই।"],
      ["কুইজ ও দৈনিক চ্যালেঞ্জ", "প্রতিদিন পাঁচটি নতুন প্রশ্নে জ্ঞান ঝালিয়ে নিন, ধরে রাখুন স্ট্রিক, জিতে নিন ব্যাজ। বন্ধুদের সাথে লাইভ স্পোর্টস কুইজও খেলা যায়।"],
      ["জিজ্ঞেস করুন", "বাংলায় প্রশ্ন করলেই উত্তর: পরের ম্যাচ কবে, টেবিলে কততম, কে কত গোল করেছেন, ক্লাব আর জাতীয় দল মিলিয়ে।"],
      ["নোটিফিকেশন", "প্রিয় দলের কিকঅফ, প্রতিটি গোল আর ফুলটাইমের খবর সাথে সাথে। সাথে ম্যাচ ডে, প্রেডিকশন আর দৈনিক চ্যালেঞ্জের রিমাইন্ডার।"],
    ],
    howH: "কীভাবে কাজ করে",
    steps: [
      ["রেজিস্ট্রেশন", "ইমেইল দিয়ে, অথবা এক চাপে Google দিয়ে।"],
      ["দল বাছাই", "সর্বোচ্চ তিনটা প্রিয় দল, তাদের খেলা সবার উপরে।"],
      ["প্রেডিকশন", "কিকঅফের আগ পর্যন্ত যেকোনো ম্যাচের স্কোর প্রেডিক্ট করুন।"],
      ["পয়েন্ট", "হুবহু স্কোরে ৩, শুধু ফল মিললে ১। সব লিগ মিলিয়ে বা আলাদা লিগে লিডারবোর্ডে জায়গা করে নিন।"],
      ["বন্ধুদের লিগ", "নিজের লিগ খুলে লিংক পাঠান, বন্ধুরা যোগ দিলেই নিজেদের মধ্যে লড়াই।"],
      ["স্পোর্টস কুইজ", "১০টা প্রশ্ন, প্রতিটায় ৩০ সেকেন্ড। একা খেলে নিজেকে যাচাই করুন, বা বন্ধুদের সাথে লাইভ।"],
      ["জিজ্ঞেস করুন", "বাংলায় প্রশ্ন করুন: পরের খেলা, টেবিল, ফর্ম, হেড টু হেড, গোল, কোচ।"],
      ["ক্রিকেট ম্যাচ", "নিচের মেনু থেকে ক্রিকেটে গিয়ে \"স্কোর করুন\" চাপুন। দুই দল, ওভার আর একাদশ ঠিক করে টস, তারপর খেলা শুরু।"],
      ["বল ধরে স্কোর", "প্রতি বলে রান বা ঘটনা চাপুন, বাকি হিসাব অ্যাপের। লিংক শেয়ার করলে সবাই লাইভ দেখবে।"],
      ["নিজেদের টুর্নামেন্ট", "টুর্নামেন্ট খুলে কোড ছড়িয়ে দিন। টেবিল, পরিসংখ্যান আর রোল অব অনার নিজে থেকেই তৈরি হয়।"],
    ],
    devH: "ডেভেলপার পরিচিতি",
    devName: "মাহবুব হাসান তন্ময়",
    devRole: "প্রতিষ্ঠাতা ও ডেভেলপার",
    dev: [
      "ক্রীড়া লেখক, খেলার ইতিহাসের অনুরাগী। বাংলা ও ইংরেজিতে লিখেছেন ১,৭০০-র বেশি ক্রীড়া প্রতিবেদন।",
      "২০২২ সালের অমর একুশে বইমেলায় প্রকাশিত হয় তাঁর প্রথম বই ‘ক্রিকেট ৩৬৫’।",
      "প্রোগ্রামিংয়ে প্রাতিষ্ঠানিক পড়াশোনা নেই। এআই-এর সাথে ‘ভাইব কোডিং’ করে নিজেই বানিয়েছেন খেলা কখন?, যাতে বাংলাদেশের ফুটবলপ্রেমীরা নিজের ভাষায়, নিজের সময়ে খেলার সব খবর পান।",
    ],
    devFacts: [["জন্মস্থান", "গাংনী, মেহেরপুর"], ["পড়াশোনা", "বিবিএ (ফাইন্যান্স অ্যান্ড ব্যাংকিং), গোপালগঞ্জ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়"], ["প্রথম বই", "ক্রিকেট ৩৬৫ (২০২২)"], ["আগ্রহ", "খেলার ইতিহাস"]],
    cta: "শুরু করুন",
  },
  en: {
    whatH: "What is Khela Kokhon?",
    what: [
      "Khela Kokhon (khelakokhon.com) is a football and cricket app made in Bangla for sports fans in Bangladesh. In football, from Europe's big leagues and the Champions League to Bangladesh's domestic league and national team, fixtures, live scores, tables and lineups are all here in Bangla and in Bangladesh time. No more working out whether a match is at 1 AM or 4 AM.",
      "Pick your favourite teams and their matches come first. Kick-off, every goal and the final whistle reach your phone, and a Bangla match report is ready as soon as the game ends.",
      "It's not just for following the game but for playing along too. Predict scores before kick-off to earn points, and start a league with your friends. A five-question daily challenge arrives every night at 12, and there's a live sports quiz to play with friends. Ask in Bangla and get an answer: when a team plays next, where it stands in the table, how many goals a player has scored.",
      "The cricket section is for the game in your neighbourhood and on campus. Neighbourhood matches, office tournaments, school and college games or inter-department and inter-hall university competitions: score every ball on your phone. As the scorer records each ball, friends, family or the whole campus follow the live score. When the match ends there's a full scorecard you can share as a PDF. Tournament tables, stats, a season-by-season roll of honour and every player's own career, all in one place.",
      "The app is made by sports writer Mahbub Hasan Tonmoy. Alongside the website, it is coming to the Google Play Store.",
    ],
    facts: [["19", "competitions"], ["900+", "teams"], ["Every minute", "live updates"]],
    sections: [
      ["Live match centre", "Minute-by-minute scores, scorers, cards, substitutions and commentary. Lineups on a pitch with player ratings, full stats and head-to-head history. In knockouts, two-leg aggregates and the whole round at a glance."],
      ["19 competitions", "From the Champions League, Premier League, La Liga, Bundesliga, Serie A and Ligue 1 to the Europa League, Conference League, Nations League, FA Cup, Copa del Rey, Saudi Pro League, MLS and AFC Champions League. At home, the Bangladesh Football League and the Federation Cup."],
      ["Leagues, teams and players", "Tables that update during matches, home and away splits and last-five form. Every team's fixtures, results and squad; every player's season stats and full career."],
      ["Local cricket scoring", "From a neighbourhood match to a university tournament, record every ball on your phone. Runs, wickets, wides, no-balls, byes and run-outs add up on their own; undo the last ball to fix a mistake. Viewers open a link to follow live, and get a full scorecard and match stats at the end."],
      ["Tournaments and clubs", "Create your tournament, add teams and share its code. Group stage to final, points table with net run rate, top batters and bowlers, player of the match and a roll of honour by season. A club page brings all its teams and seasons together."],
      ["Player careers", "Players link their profile with a team code. From then on every run, wicket, strike rate, economy, catch and player-of-the-match award builds their career, also viewable per tournament."],
      ["Prediction game", "Predict the score before kick-off: 3 points for the exact score, 1 for the right result, 4 or 5 for calling a knockout shootout. Leaderboards move as matches play out, and you can start your own league with friends."],
      ["Quiz and daily challenge", "Five new questions every day to sharpen your knowledge, keep your streak and earn badges. Or play a live sports quiz with friends."],
      ["Ask", "Ask in Bangla and get an answer: when the next match is, where a team stands, how many goals a player has, club and country combined."],
      ["Notifications", "Kick-off, every goal and full time for your teams, instantly. Plus match-day, prediction and daily-challenge reminders."],
    ],
    howH: "How it works",
    steps: [
      ["Sign up", "With email, or with Google in one tap."],
      ["Pick teams", "Up to three favourites, shown first."],
      ["Predict", "Guess the score of any match until kickoff."],
      ["Score points", "3 for the exact score, 1 for the right result. Climb the overall or per-league leaderboard."],
      ["Friends' leagues", "Start your own league and share the link."],
      ["Sports quiz", "10 questions, 30 seconds each. Solo, or live with friends."],
      ["Ask", "Ask in Bangla: next match, table, form, head to head, goals, coach."],
      ["Cricket match", "Switch to cricket from the bottom menu and tap Score. Set the two teams, overs and XIs, do the toss and start."],
      ["Ball by ball", "Tap the runs or event for each ball; the app does the rest. Share the link and everyone follows live."],
      ["Your tournament", "Create a tournament and share its code. Table, stats and roll of honour build themselves."],
    ],
    devH: "About the Developer",
    devName: "Mahbub Hasan Tonmoy",
    devRole: "Founder & developer",
    dev: [
      "Sports writer with a passion for sports history, and the author of more than 1,700 sports reports in Bangla and English.",
      "His first book, ‘Cricket 365’, was published at the Ekushey Book Fair in 2022.",
      "With no formal training in programming, he built Khela Kokhon himself through ‘vibe coding’ with AI, so that football fans in Bangladesh can follow every match in their own language and their own time zone.",
    ],
    devFacts: [["Born", "Gangni, Meherpur"], ["Education", "BBA (Finance and Banking), Gopalganj Science and Technology University"], ["First book", "Cricket 365 (2022)"], ["Interest", "Sports history"]],
    cta: "Get started",
  },
};

export { ABOUT, DEV_PHOTO, InfoPage };
