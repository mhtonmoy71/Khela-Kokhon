// ═══════════════════════════════════════════════════════════════
//  কোচের নাম হাতে ঠিক করা (অ্যাডমিন প্যানেল → কোচ)
//  উৎস (football-data / API-Football) দেরিতে বদলালে অ্যাডমিন নাম বসিয়ে দেন।
//  জমা থাকে Supabase-এর api_cache-এ, key "coach_fix": { "<দলের id>": { name, name_bn, nationality, at } }
//  দলের তথ্য পাঠানোর আগে /api/extra আর /api/live দুই জায়গাতেই এটা বসানো হয়।
// ═══════════════════════════════════════════════════════════════
const base = () => (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const H = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" });

// প্রথমবার (জমা কিছু না থাকলে) যা থাকবে: ম্যানচেস্টার ইউনাইটেড, ১৮ নভেম্বর ২০২৬ থেকে পচেত্তিনো
const START = { 66: { name: "Mauricio Pochettino", name_bn: "মাউরিসিও পচেত্তিনো", nationality: "Argentina", at: "2026-11-28T16:00:00Z" } };
let memo = null, memoAt = 0;
export async function getCoachFix(fresh = false) {
  if (!fresh && memo && Date.now() - memoAt < 30000) return memo;
  try {
    const r = await fetch(`${base()}/rest/v1/api_cache?key=eq.coach_fix&select=data`, { headers: H() });
    const [row] = r.ok ? await r.json() : [];
    memo = row?.data && typeof row.data === "object" ? row.data : row ? {} : START;
  } catch { memo = memo || {}; }
  memoAt = Date.now();
  return memo;
}

// দলের তথ্যে বসানো কোচ (থাকলে)
export async function withCoachFix(id, data) {
  const fix = (await getCoachFix())[String(id)];
  if (fix?.name && data) data.coach = { name: fix.name, name_bn: fix.name_bn || null, nationality: fix.nationality || null, src: "admin" };
  return data;
}

export async function saveCoachFix(map) {
  const r = await fetch(`${base()}/rest/v1/api_cache?on_conflict=key`, {
    method: "POST", headers: { ...H(), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: "coach_fix", data: map, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`save ${r.status}`);
  memo = map; memoAt = Date.now();
}
