// ═══════════════════════════════════════════════════════════════
//  /api/log — ইউজারের ব্রাউজারে সাইটের কোনো ভুল (এরর) হলে এখানে আসে (main.jsx পাঠায়)
//  client_errors টেবিলে জমা; নতুন ভুল হলে আর ১০, ১০০ বার হলে অ্যাডমিনের ফোনে নোটিফিকেশন;
//  পাতা ভেঙে গেলে (src "render") দিনে একবার করে সবসময়
// ═══════════════════════════════════════════════════════════════
import { createHash } from "crypto";

// ব্রাউজার এক্সটেনশন, নেটওয়ার্ক বা পুরনো সংস্করণের ভুল: আমাদের কোডের সমস্যা না
const NOISE = /^Script error\.?$|ResizeObserver loop|extension:\/\/|Failed to fetch|NetworkError|Load failed|dynamically imported module|Importing a module script failed|AbortError|The operation was aborted|Non-Error promise rejection|cancelled|webkit-masked-url/i;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  try {
    let b = req.body;
    if (typeof b === "string") b = JSON.parse(b || "{}");
    if (b?.kind === "feedback") return feedback(req, res, b);
    const msg = String(b?.msg || "").slice(0, 500);
    const stack = String(b?.stack || "").slice(0, 2000);
    const src = String(b?.src || "");
    // পাতা ভেঙে "গোলমাল হয়েছে" দেখানো (main.jsx-এর Guard): কখনো বাদ নয়, পুরোনো সংস্করণের ভুল হলেও
    const crash = src === "render" || src === "render-chunk";
    if (!msg || (!crash && (NOISE.test(msg) || NOISE.test(stack.split("\n").slice(0, 3).join(" "))))) return res.status(204).end();
    // ছাপ: বার্তা + প্রথম কোডের জায়গা (ফাইলের হ্যাশ বাদ দিয়ে, যাতে নতুন সংস্করণেও একই ভুল একসাথে গোনে)
    const frame = (stack.split("\n").find((l) => /\/assets\//.test(l)) || b?.src || "").replace(/index-[A-Za-z0-9_-]+\.js/, "index.js").replace(/:\d+:\d+/, "");
    const fp = createHash("sha1").update(msg.replace(/\d+/g, "#") + "|" + frame).digest("hex").slice(0, 16);
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const r = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/rpc/log_client_error`, {
      method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p: { fp, msg, src: String(b?.src || "").slice(0, 300), stack, url: String(b?.url || "").slice(0, 300), ua: String(req.headers["user-agent"] || "").slice(0, 300), build: String(b?.build || "").slice(0, 40) } }),
    });
    const n = r.ok ? await r.json() : 0;
    const where = String(b?.url || "").replace(/^https?:\/\/[^/]+/, "") || "/";
    if (crash) {
      // ভাঙা পাতা: একই ভুল দিনে একবার (বাংলাদেশের তারিখ), কতবার হলো সেটাসহ
      const { adminAlert } = await import("./live.js");
      const day = new Date(Date.now() + 6 * 3600000).toISOString().slice(0, 10);
      await adminAlert(`crash:${fp}:${day}`, src === "render-chunk" ? "নতুন সংস্করণে যাওয়ার সময় কারও পাতা ভেঙেছে" : "কারও পাতা ভেঙে গেছে",
        `${msg.slice(0, 100)} · ${where}${n > 1 ? ` · মোট ${n} বার` : ""}`, "/admin").catch(() => {});
    } else if (n === 1 || n === 10 || n === 100 || n === 1000) {
      const { adminAlert } = await import("./live.js");
      await adminAlert(`err:${fp}:${n}`, n === 1 ? "সাইটে নতুন একটা ভুল ধরা পড়েছে" : `একই ভুল ${n} বার হয়েছে`, `${msg.slice(0, 110)} · ${where}`, "/").catch(() => {});
    }
    return res.status(204).end();
  } catch {
    return res.status(204).end();
  }
}

// ── মতামত দিন: feedback টেবিলে জমা, অ্যাডমিনের ফোনে নোটিফিকেশন ──
async function feedback(req, res, b) {
  const body = String(b?.body || "").trim().slice(0, 1500);
  if (body.length < 3) return res.status(400).json({ ok: false });
  const kind = ["bug", "idea", "like"].includes(b?.type) ? b.type : "idea";
  const uid = /^[0-9a-f-]{36}$/i.test(String(b?.uid || "")) ? b.uid : null;
  const row = { kind, body, contact: String(b?.contact || "").trim().slice(0, 120) || null, user_id: uid, name: String(b?.name || "").slice(0, 80) || null,
    via: b?.via === "app" ? "app" : "web", url: String(b?.url || "").slice(0, 300), ua: String(req.headers["user-agent"] || "").slice(0, 300), build: String(b?.build || "").slice(0, 40) };
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/feedback`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(row),
  });
  if (!r.ok) return res.status(500).json({ ok: false });
  const [x] = await r.json().catch(() => [{}]);
  const { adminAlert } = await import("./live.js");
  const label = { bug: "সমস্যা", idea: "পরামর্শ", like: "ভালো লাগা" }[kind];
  await adminAlert(`fb:${x?.id || Date.now()}`, `নতুন মতামত (${label}${row.via === "app" ? ", অ্যাপ" : ""})`, body.slice(0, 120), "/admin").catch(() => {});
  return res.status(200).json({ ok: true });
}
