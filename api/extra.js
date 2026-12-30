import { createHash } from "node:crypto";
import { askAI } from "./_ask-ai.js";
import { withCoachFix } from "./_coachfix.js";
import { aiMatchReport } from "./_match-report.js";
import { chat } from "./_chat.js";
import { lcPush } from "./_lcpush.js";
// ═══════════════════════════════════════════════════════════════
//  /api/extra — দরকার পড়লে football-data.org থেকে আনে, তারপর Supabase-এ জমিয়ে রাখে
//    ?type=team&id=86        → দলের খেলোয়াড় তালিকা, কোচ, মাঠ (১ দিন জমা থাকে)
//    ?type=h2h&match=123456  → দুই দলের আগের মুখোমুখি লড়াই (৩ দিন জমা থাকে)
//    ?type=crest&u=<লিংক>    → দলের লোগো নিজের ঠিকানা দিয়ে (শেয়ার-কার্ডের ছবির জন্য)
//    ?type=player&id=44      → খেলোয়াড়ের পরিচয় আর এই মৌসুমের হিসাব (১ দিন জমা থাকে)
//    ?type=photos&team=86    → স্কোয়াডের সবার ছোট ছবি; ?type=photos&ids=1,2 → নির্দিষ্ট খেলোয়াড়দের
//    ?type=players           → ছয় লিগের সব খেলোয়াড়ের তালিকা (সার্চের জন্য, দুই দিনে একবার নতুন)
//    ?type=quizseed          → কুইজের প্রশ্ন ডেটাবেসে তোলে (আগে থাকলে কিছু বদলায় না)
//    ?type=ask (POST)        → জিজ্ঞেস করুন: আগের কথা মিলিয়ে প্রশ্ন বোঝা (_ask-ai.js)
//    ?type=report&id=123     → খেলা শেষের AI ম্যাচ রিপোর্ট (_match-report.js)
//    ?type=lcpush&id=<uuid> → লোকাল ক্রিকেটের ফলো করা ম্যাচের নোটিফিকেশন (_lcpush.js)
//    ?type=site              → সাইটের সাধারণ সেটিং (ফুটবল বন্ধ কিনা), ৩০ সেকেন্ড জমা
//    ?type=chat (POST)       → জিজ্ঞেস করুন: Sonnet 5.5 + যন্ত্র দিয়ে আসল চ্যাট (_chat.js), NDJSON স্ট্রিম
//  একই জিনিস বারবার চাইলে football-data-এ আর যায় না, তাই ফ্রি সীমার মধ্যে থাকে।
// ═══════════════════════════════════════════════════════════════
const FD = "https://api.football-data.org/v4";
const DAY = 86400000;

async function sb(path, { method = "GET", body, prefer } = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(process.env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + path, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`supabase ${r.status} ${method} ${path.split("?")[0]} ${(await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 100)}`);
  return r.status === 204 || method !== "GET" ? null : r.json();
}

const trimTeam = (d) => ({
  id: d.id, name: d.name, venue: d.venue || null, founded: d.founded || null, clubColors: d.clubColors || null, website: d.website || null,
  coach: d.coach?.name ? { name: d.coach.name, nationality: d.coach.nationality || null } : null,
  squad: (d.squad || []).map((p) => ({ id: p.id, name: p.name, position: p.position || null, dateOfBirth: p.dateOfBirth || null, nationality: p.nationality || null })),
});

const side = (t) => (t ? { id: t.id, name: t.name, shortName: t.shortName || null, crest: t.crest || null } : null);
const trimH2H = (d) => ({
  aggregates: d.aggregates ? {
    numberOfMatches: d.aggregates.numberOfMatches, totalGoals: d.aggregates.totalGoals,
    homeTeam: d.aggregates.homeTeam && { id: d.aggregates.homeTeam.id, wins: d.aggregates.homeTeam.wins, draws: d.aggregates.homeTeam.draws, losses: d.aggregates.homeTeam.losses },
    awayTeam: d.aggregates.awayTeam && { id: d.aggregates.awayTeam.id, wins: d.aggregates.awayTeam.wins, draws: d.aggregates.awayTeam.draws, losses: d.aggregates.awayTeam.losses },
  } : null,
  matches: (d.matches || []).map((m) => ({
    id: m.id, utcDate: m.utcDate, status: m.status,
    competition: m.competition ? { code: m.competition.code, name: m.competition.name } : null,
    homeTeam: side(m.homeTeam), awayTeam: side(m.awayTeam),
    score: { home: m.score?.fullTime?.home ?? null, away: m.score?.fullTime?.away ?? null },
  })),
});

// ── খেলোয়াড় ──
const COMPS = "CL,PL,PD,BL1,SA,FL1";
const seasonStart = () => { const d = new Date(); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}-07-01`; };
const today = () => new Date().toISOString().slice(0, 10);

// ── খেলোয়াড়ের ছবি: Wikidata-য় নাম দিয়ে খুঁজে জন্মতারিখ মিলিয়ে Wikimedia Commons-এর ছবি ──
const WD = "https://www.wikidata.org/w/api.php";
const UA = { headers: { "User-Agent": "KhelaKokhon/1.0 (https://khelakokhon.com)" } };
// সরাসরি Wikimedia-র ছবির সার্ভারের লিংক (মাঝের রিডাইরেক্ট ছাড়া), প্রচলিত মাপে (১২০/৩৩০) — আগে থেকে বানানো থাকে, তাই দ্রুত
function thumbUrl(file, w) {
  let name = file.replace(/ /g, "_");
  name = name.charAt(0).toUpperCase() + name.slice(1);
  const h = createHash("md5").update(name).digest("hex");
  const enc = encodeURIComponent(name);
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${enc}/${w}px-${enc}${/\.svg$/i.test(name) ? ".png" : ""}`;
}
// আগে জমা হওয়া Special:FilePath লিংক থেকে ফাইলের নাম
const fileOf = (ph) => ph?.file || (ph?.url && /Special:FilePath\/([^?]+)/.test(ph.url) ? decodeURIComponent(ph.url.match(/Special:FilePath\/([^?]+)/)[1]) : null);
const photoOf = (file) => ({
  file,
  url: thumbUrl(file, 330),
  small: thumbUrl(file, 120),
  page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`,
});
const wdJson = (url) => fetch(url, UA).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// একসাথে n-টা করে চালানো
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// অনেক খেলোয়াড়ের ছবি একবারে: Wikidata-য় নাম দিয়ে খুঁজে, জন্মতারিখ মিললে তবেই ছবি (P18)
// players: [{ id, name, dateOfBirth, firstName?, lastName? }] → { id: {url, page} | null }
async function findPhotos(players) {
  const res = {};
  let todo = players.filter((p) => p.dateOfBirth && p.name);
  for (const round of [0, 1, 2]) {
    if (!todo.length) break;
    const query = (p) => round === 0 ? p.name : round === 1 ? [p.firstName, p.lastName].filter(Boolean).join(" ") : (p.lastName || p.name.split(" ").slice(-1)[0]);
    const found = await pool(todo, 8, async (p) => {
      const qq = query(p);
      if (!qq || qq.length < 3 || (round > 0 && qq === p.name)) return [];
      return ((await wdJson(`${WD}?action=wbsearchentities&search=${encodeURIComponent(qq)}&language=en&type=item&limit=7&format=json`))?.search || []).map((x) => x.id);
    });
    const ents = {};
    await pool(chunks([...new Set(found.flat())], 50), 4, async (ids) => Object.assign(ents, (await wdJson(`${WD}?action=wbgetentities&ids=${ids.join("|")}&props=claims&format=json`))?.entities || {}));
    const left = [];
    todo.forEach((p, k) => {
      const hit = found[k].map((id) => ents[id]?.claims || {})
        .find((c) => (c.P569?.[0]?.mainsnak?.datavalue?.value?.time || "").slice(1, 11) === p.dateOfBirth && c.P18?.[0]?.mainsnak?.datavalue?.value);
      if (hit) res[p.id] = photoOf(hit.P18[0].mainsnak.datavalue.value); else left.push(p);
    });
    todo = left;
  }
  for (const p of players) if (!(p.id in res)) res[p.id] = null;
  return res;
}
const findPhoto = async (p) => (await findPhotos([p]))[p.id];

// ?type=photos&team=86 (পুরো স্কোয়াড) বা ?type=photos&ids=1,2,3 → { id: ছবির লিংক }
// পাওয়া ছবি ৬০ দিন, না-পাওয়া ১৪ দিন জমা থাকে (ph:<id>)
async function photos(req, res) {
  const q = req.query || {};
  let players = [];
  if (/^\d{1,7}$/.test(q.team || "")) {
    const [c] = await sb(`api_cache?key=eq.team%3A${q.team}&select=data`);
    players = (c?.data?.squad || []).map((p) => ({ id: p.id, name: p.name, dateOfBirth: p.dateOfBirth }));
  } else if (/^\d{1,9}(,\d{1,9}){0,11}$/.test(q.ids || "")) {
    const ids = [...new Set(q.ids.split(",").map(Number))];
    players = (await Promise.all(ids.map(async (id) => {
      const [sq] = await sb(`api_cache?key=like.team%3A*&data->squad=cs.${encodeURIComponent(JSON.stringify([{ id }]))}&select=data->squad&limit=1`);
      const p = (sq?.squad || []).find((x) => x.id === id);
      return p ? { id, name: p.name, dateOfBirth: p.dateOfBirth } : null;
    }))).filter(Boolean);
  } else return res.status(400).json({ ok: false, error: "bad request" });
  if (!players.length) return res.status(200).json({ ok: true, data: {} });

  const keys = players.map((p) => `"ph:${p.id}"`).join(",");
  const cached = Object.fromEntries((await sb(`api_cache?key=in.(${encodeURIComponent(keys)})&select=key,data,updated_at`)).map((r) => [r.key.slice(3), r]));
  const out = {}, missing = [];
  for (const p of players) {
    const c = cached[p.id];
    const age = c ? Date.now() - new Date(c.updated_at).getTime() : Infinity;
    if (c && age < (c.data?.url ? 60 : 14) * DAY) out[p.id] = fileOf(c.data) ? thumbUrl(fileOf(c.data), 120) : null;
    else missing.push(p);
  }
  if (missing.length) {
    // সময়ের মধ্যে যতটা হয় (বাকিরা পরের বার)
    const found = await Promise.race([findPhotos(missing.slice(0, 40)), new Promise((r) => setTimeout(() => r(null), 8000))]);
    if (found) {
      const rows = Object.entries(found).map(([id, ph]) => ({ key: `ph:${id}`, data: ph || {}, updated_at: new Date().toISOString() }));
      for (const [id, ph] of Object.entries(found)) out[id] = ph?.small || null;
      if (rows.length) await sb("api_cache?on_conflict=key", { method: "POST", body: rows, prefer: "resolution=merge-duplicates,return=minimal" }).catch(() => {});
    }
  }
  // সব ছবি পাওয়া গেলে এক দিন CDN-এ জমা; কিছু বাকি থাকলে অল্প সময়
  res.setHeader("Cache-Control", missing.length ? "public, s-maxage=60" : "public, s-maxage=86400, stale-while-revalidate=604800");
  return res.status(200).json({ ok: true, data: out });
}

async function fetchPlayer(id, club) {
  const h = { headers: { "X-Auth-Token": process.env.FD_KEY } };
  const r = await fetch(`${FD}/persons/${id}`, h);
  if (!r.ok) return { status: r.status };
  const p = await r.json();
  // এই মৌসুমে সাইটের ৬টা প্রতিযোগিতায় হিসাব; না পেলে শুধু পরিচয় দেখাবে
  // ফ্রি টায়ারে মৌসুমের যোগফল (গোল, মিনিট, কার্ড) নেই — শুধু কয়টা ম্যাচে ছিল সেটা পাওয়া যায়।
  // resultSet.count ফেরত আসা ম্যাচ গোনে, তাই limit বড় রাখতে হয়
  let stats = null;
  try {
    const from = seasonStart(), to = today();
    const m = await fetch(`${FD}/persons/${id}/matches?competitions=${COMPS}&dateFrom=${from}&dateTo=${to}&limit=200`, h);
    if (m.ok) {
      const rs = (await m.json()).resultSet || {};
      if (rs.count != null) stats = { from, to, matches: rs.count, competitions: rs.competitions || null };
    }
  } catch { /* হিসাব ছাড়াই চলবে */ }
  // আন্তর্জাতিক বিরতিতে currentTeam জাতীয় দল হতে পারে; সাইটের জানা ক্লাব থাকলে সেটাই দেখাই
  let t = p.currentTeam;
  if (club && (!t || t.id !== club.id)) t = { id: club.id, name: club.name, shortName: club.shortName || null, crest: club.crest || null };
  return {
    data: {
      id: p.id, name: p.name, firstName: p.firstName || null, lastName: p.lastName || null,
      dateOfBirth: p.dateOfBirth || null, nationality: p.nationality || null,
      position: p.position || p.section || null, shirtNumber: p.shirtNumber ?? null,
      team: t ? { id: t.id, name: t.name, shortName: t.shortName || null, crest: t.crest || null, contractUntil: t.contract?.until || null } : null,
      stats,
      photo: await findPhoto(p).catch(() => null),
    },
  };
}

// ── ছয় লিগের সব খেলোয়াড় (সার্চের জন্য) ──
// football-data-র /competitions/{code}/teams একবারেই লিগের সব দল আর পুরো স্কোয়াড দেয়: মোট ৬টা অনুরোধ।
// তালিকা দুই দিনে একবার নতুন করে বানানো হয় (কেউ সার্চ খুললে); সঙ্গে প্রতিটা দলের স্কোয়াডও জমা হয় (team:<id>)।
const ALL_COMPS = ["PL", "PD", "BL1", "SA", "FL1", "CL"];
async function allPlayers(req, res) {
  const [c] = await sb(`api_cache?key=eq.players%3Aall&select=data,updated_at`);
  const send = (data, fresh) => {
    res.setHeader("Cache-Control", fresh ? "public, s-maxage=21600, stale-while-revalidate=604800" : "public, s-maxage=300");
    return res.status(200).json({ ok: true, data });
  };
  if (c && Date.now() - new Date(c.updated_at).getTime() < 2 * DAY) return send(c.data, true);

  const h = { headers: { "X-Auth-Token": process.env.FD_KEY } };
  const results = await Promise.all(ALL_COMPS.map((code) => fetch(`${FD}/competitions/${code}/teams`, h).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  const teams = new Map();
  for (const d of results) for (const t of d?.teams || []) if ((t.squad || []).length && !teams.has(t.id)) teams.set(t.id, t);
  if (!teams.size) return c ? send(c.data, false) : res.status(503).json({ ok: false, error: "source unavailable" });

  const now = new Date().toISOString();
  // আগে API-Football থেকে আনা কোচ থাকলে সেটা রাখা (football-data-র কোচ দেরিতে বদলায়)
  const prev = await sb(`api_cache?key=like.team%3A*&select=key,coach:data->coach,checked:data->coachChecked`).catch(() => []);
  const keep = Object.fromEntries(prev.filter((x) => x.checked === 2).map((x) => [x.key, x]));
  const rows = [...teams.values()].map((t) => {
    const d = trimTeam(t), k = `team:${t.id}`;
    if (keep[k]) { if (keep[k].coach?.src === "af") d.coach = keep[k].coach; d.coachChecked = keep[k].checked; }
    return { key: k, data: d, updated_at: now };
  });
  for (let i = 0; i < rows.length; i += 40)
    await sb("api_cache?on_conflict=key", { method: "POST", body: rows.slice(i, i + 40), prefer: "resolution=merge-duplicates,return=minimal" }).catch(() => {});

  // [id, নাম, দলের id, পজিশন]; কোনো লিগ আনা না গেলে আগের তালিকা থেকে সেই দলগুলোর খেলোয়াড় রাখা
  const seen = new Set(), data = [];
  for (const t of teams.values()) for (const p of t.squad) if (!seen.has(p.id)) { seen.add(p.id); data.push([p.id, p.name, t.id, p.position || null]); }
  if (results.some((r) => !r) && Array.isArray(c?.data)) for (const x of c.data) if (!seen.has(x[0]) && !teams.has(x[2])) { seen.add(x[0]); data.push(x); }
  await sb("api_cache?on_conflict=key", { method: "POST", body: { key: "players:all", data, updated_at: now }, prefer: "resolution=merge-duplicates,return=minimal" }).catch(() => {});
  return send(data, !results.some((r) => !r));
}

async function crest(req, res) {
  let url;
  try { url = new URL(String(req.query.u || "")); } catch { return res.status(400).send("bad url"); }
  // শুধু দলের লোগো আর খেলোয়াড়ের ছবির দুই উৎস (শেয়ার-কার্ডের ছবি আর অন্য কাজে নিজের ঠিকানা দিয়ে)
  if (url.protocol !== "https:" || !["crests.football-data.org", "media.api-sports.io"].includes(url.hostname)) return res.status(400).send("not allowed");
  const r = await fetch(url.toString()).catch(() => null);
  if (!r || !r.ok) return res.status(404).send("not found");
  const type = r.headers.get("content-type") || (url.pathname.endsWith(".svg") ? "image/svg+xml" : "image/png");
  if (!/^image\//.test(type)) return res.status(400).send("not an image");
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "public, max-age=604800, s-maxage=2592000");
  return res.status(200).send(Buffer.from(await r.arrayBuffer()));
}

// কুইজের প্রশ্ন: শুধু রিপোজিটরির নির্দিষ্ট প্রশ্নগুলোই তোলে, একই id আবার এলে বাদ দেয়
async function quizSeed(req, res) {
  const { default: QS } = await import("./_quiz-questions.js");
  for (let i = 0; i < QS.length; i += 100)
    await sb("quiz_questions?on_conflict=id", { method: "POST", body: QS.slice(i, i + 100), prefer: "resolution=ignore-duplicates,return=minimal" });
  const r = await fetch(process.env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/quiz_questions?select=id", {
    method: "HEAD", headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, Prefer: "count=exact" } });
  res.status(200).json({ ok: true, sent: QS.length, total: Number((r.headers.get("content-range") || "/0").split("/")[1]) });
}


// ── API-Football থেকে দলের এখনকার কোচ (নাম আর দেশ মিলিয়ে দল খুঁজে; না মিললে null) ──
const AFB = "https://v3.football.api-sports.io";
async function afGet(path) {
  if (!process.env.APIF_KEY) return [];
  const r = await fetch(AFB + path, { headers: { "x-apisports-key": process.env.APIF_KEY } });
  if (!r.ok) return [];
  const d = await r.json();
  const errs = d.errors && (Array.isArray(d.errors) ? d.errors : Object.values(d.errors));
  return errs && errs.length ? [] : d.response || [];
}
const plainName = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(fc|cf|afc|sc|ac|ssc|as|ss|club|de|futbol|football)\b/g, "").replace(/[^a-z0-9]/g, "");
async function afCoach(fd) {
  const clean = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(FC|CF|AFC|SC|AC|SSC|SAD|CD|UD|SD)\b\.?/g, "").replace(/[^A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const want = plainName(fd.name), wantShort = plainName(fd.shortName);
  let pick = null;
  for (const term of [...new Set([clean(fd.name), clean(fd.shortName)])].filter((t) => t.length >= 3)) {
    const list = await afGet(`/teams?search=${encodeURIComponent(term)}`);
    const cands = list.filter((x) => !x.team?.national && !/\b(W|U\d{2}|II|B)$/.test(x.team?.name || "") && (!fd.area?.name || x.team?.country === fd.area.name));
    pick = cands.find((x) => plainName(x.team.name) === want || plainName(x.team.name) === wantShort)
      || cands.find((x) => fd.founded && x.team.founded === fd.founded) || (cands.length === 1 ? cands[0] : null);
    if (pick) break;
  }
  if (!pick) return null;
  const id = pick.team.id;
  const coaches = await afGet(`/coachs?team=${id}`);
  let best = null, bestStart = "";
  for (const c of coaches) for (const j of c.career || []) {
    if (j.team?.id === id && !j.end && String(j.start || "") > bestStart) { best = c; bestStart = String(j.start || ""); }
  }
  if (!best) return null;
  // একই মানুষ হলে football-data-র ছোট, পরিচিত নামটাই ("José Mourinho", "José dos Santos Mourinho Félix" নয়)
  const full = `${best.firstname || ""} ${best.lastname || ""} ${best.name || ""}`;
  const fdName = fd.coach?.name || "";
  const same = fdName && plainName(fdName).length && fdName.split(/\s+/).some((w) => w.length > 3 && plainName(full).includes(plainName(w)));
  // API-Football-এর "M. Pochettino" থেকে পদবি, firstname-এর প্রথম শব্দ: "Mauricio Pochettino"
  const surname = String(best.name || "").replace(/^([A-Z]\.\s*)+/, "").trim();
  const short = best.firstname && surname ? `${best.firstname.split(" ")[0]} ${surname}` : best.name;
  return { name: same ? fdName : short, nationality: best.nationality || fd.coach?.nationality || null, src: "af" };
}

export default async function handler(req, res) {
  const q = req.query || {};
  if (q.type === "chat") {
    if (req.method !== "POST") return res.status(405).json({ ok: false });
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    return chat(req, res, b);
  }
  if (q.type === "site") {
    const r = await sb("api_cache?key=eq.site_flags&select=data").catch(() => null);
    const d = r?.[0]?.data || {};
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=300, max-age=30");
    return res.status(200).json({ ok: true, football_off: !!d.football_off });
  }
  if (q.type === "lcpush") return lcPush(req, res, sb);
  if (q.type === "ask") return askAI(req, res);
  if (q.type === "report") {
    // খেলা শেষের AI ম্যাচ রিপোর্ট (প্রতি ম্যাচে একবার লেখা, তারপর জমা থেকে)
    const id = parseInt(q.id, 10);
    if (!(id > 0)) return res.status(400).json({ ok: false });
    const r = await aiMatchReport(id).catch(() => null);
    if (!r) { res.setHeader("Cache-Control", "public, s-maxage=300"); return res.status(200).json({ ok: false }); }
    res.setHeader("Cache-Control", "public, s-maxage=86400, max-age=600");   // ফোনে ১০ মিনিট; রিপোর্ট বদলালে client-এর v= বাড়ালেই নতুন
    return res.status(200).json({ ok: true, title: r.title, paras: r.paras });
  }
  if (q.type === "crest") return crest(req, res);
  if (q.type === "players") return allPlayers(req, res).catch((e) => res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 120) }));
  if (q.type === "quizseed") return quizSeed(req, res).catch((e) => res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 120) }));
  if (q.type === "photos") return photos(req, res).catch((e) => res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 120) }));

  let cacheKey, fdPath, maxAge, trim, check;
  if (q.type === "team" && /^\d{1,7}$/.test(q.id || "")) {
    cacheKey = `team:${q.id}`; fdPath = `/teams/${q.id}`; maxAge = DAY; trim = trimTeam; check = `teams?id=eq.${q.id}&select=id`;  // কোচ বদল এক দিনের মধ্যে ধরা পড়ে
  } else if (q.type === "player" && /^\d{1,9}$/.test(q.id || "")) {
    cacheKey = `player7:${q.id}`; maxAge = DAY;
    // সাইটে দেখা খেলোয়াড় হলেই: গোলদাতার তালিকায় আছে, বা কোনো দলের জমা স্কোয়াডে আছে
    check = [`scorers?player_id=eq.${q.id}&select=player_id&limit=1`,
      `api_cache?key=like.team%3A*&data->squad=cs.${encodeURIComponent(JSON.stringify([{ id: +q.id }]))}&select=key&limit=1`];
  } else if (q.type === "h2h" && /^\d{1,9}$/.test(q.match || "")) {
    cacheKey = `h2h:${q.match}`; fdPath = `/matches/${q.match}/head2head?limit=10`; maxAge = 3 * DAY; trim = trimH2H; check = `matches?id=eq.${q.match}&select=id`;
  } else {
    return res.status(400).json({ ok: false, error: "bad request" });
  }

  try {
    const [cached] = await sb(`api_cache?key=eq.${encodeURIComponent(cacheKey)}&select=data,updated_at`);
    // দলের তথ্যে API-Football-এর কোচ মিলিয়ে দেখা না হয়ে থাকলে একবার নতুন করে আনা
    if (cached && Date.now() - new Date(cached.updated_at).getTime() < maxAge && (q.type !== "team" || cached.data?.coachChecked === 2)) {
      res.setHeader("Cache-Control", "public, s-maxage=600");
      if (q.type === "team") await withCoachFix(q.id, cached.data);
      return res.status(200).json({ ok: true, data: cached.data });
    }
    // শুধু সাইটের ডাটাবেসে থাকা দল বা ম্যাচের জন্যই football-data-তে যাবে
    let found = false, club = null;
    if (q.type === "player") {
      const [sq] = await sb(`api_cache?key=like.team%3A*&data->squad=cs.${encodeURIComponent(JSON.stringify([{ id: +q.id }]))}&select=data->id,data->name&limit=1`);
      const [sc] = await sb(`scorers?player_id=eq.${q.id}&select=team_id&limit=1`);
      const clubId = sq?.id ?? sc?.team_id;
      found = Boolean(sq || sc);
      if (clubId) {
        const [tm] = await sb(`teams?id=eq.${clubId}&select=id,name_en,short_en,crest`);
        club = { id: clubId, name: tm?.name_en || sq?.name || null, shortName: tm?.short_en || null, crest: tm?.crest || null };
      }
    } else {
      for (const c of [].concat(check)) { if ((await sb(c)).length) { found = true; break; } }
    }
    if (!found) return res.status(404).json({ ok: false, error: "not found" });

    let data;
    if (q.type === "player") {
      const out = await fetchPlayer(q.id, club);
      if (!out.data) {
        if (cached) return res.status(200).json({ ok: true, data: cached.data, stale: true });
        return res.status(out.status === 429 ? 503 : 502).json({ ok: false, error: `source ${out.status}` });
      }
      data = out.data;
    } else {
      const r = await fetch(FD + fdPath, { headers: { "X-Auth-Token": process.env.FD_KEY } });
      if (!r.ok) {
        if (cached) return res.status(200).json({ ok: true, data: cached.data, stale: true });
        return res.status(r.status === 429 ? 503 : 502).json({ ok: false, error: `source ${r.status}` });
      }
      const raw = await r.json();
      data = trim(raw);
      // কোচ: football-data অনেক সময় দেরিতে বদলায়, তাই API-Football-এর এখনকার কোচ পেলে সেটাই
      if (q.type === "team") {
        const c = await afCoach(raw).catch(() => null); if (c) data.coach = c; data.coachChecked = 2;
      }
    }
    // জমা রাখতে না পারলেও উত্তর দেওয়া (জমা রাখা ব্যর্থ হলে কারণ হেডারে)
    await sb("api_cache?on_conflict=key", { method: "POST", body: { key: cacheKey, data, updated_at: new Date().toISOString() }, prefer: "resolution=merge-duplicates,return=minimal" })
      .catch((e) => res.setHeader("X-Cache-Write", String(e.message || e).slice(0, 160)));
    res.setHeader("Cache-Control", "public, s-maxage=600");
    if (q.type === "team") await withCoachFix(q.id, data);
    return res.status(200).json({ ok: true, data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 120) });
  }
}
