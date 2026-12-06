// ═══════════════════════════════════════════════════════════════
//  Cloudflare Worker: সাইট চালানোর মূল দরজা (Vercel-এর বদলে)
//  - /api/* আর কয়েকটা পাতার পথ: api/ ফোল্ডারের পুরোনো (req, res) হ্যান্ডলারগুলোই চলে,
//    এখানে শুধু Vercel-এর req/res-এর মতো একটা মোড়ক বানানো হয়
//  - বাকি সব: dist/ থেকে স্থির ফাইল, না মিললে index.html (wrangler.jsonc-এর assets)
//  - s-maxage দেওয়া উত্তর Cloudflare-এর ক্যাশে রাখা হয়, যেমন Vercel-এর CDN রাখত
//  - নির্দিষ্ট সময়ের কাজ (cron) wrangler.jsonc-এর triggers থেকে আসে
// ═══════════════════════════════════════════════════════════════
import { als } from "./ctx.js";
import account from "../api/account.js";
import admin from "../api/admin.js";
import extra from "../api/extra.js";
import img from "../api/img.js";
import live from "../api/live.js";
import log from "../api/log.js";
import og from "../api/og.js";
import page from "../api/page.js";
import sync from "../api/sync.js";

const API = { account, admin, extra, img, live, log, og, page, sync };

// vercel.json-এর rewrites
const REWRITES = [
  [/^\/sitemap\.xml$/, () => "/api/page?sitemap=1"],
  [/^\/faq\/?$/, () => "/api/page?p=faq"],
  [/^\/match\/([^/]+)\/?$/, (m) => `/api/page?m=${m[1]}`],
  [/^\/league\/([^/]+)\/?$/, (m) => `/api/page?l=${m[1]}`],
  [/^\/bangladesh\/?$/, () => "/api/page?l=BAN"],
  [/^\/team\/([^/]+)\/?$/, (m) => `/api/page?t=${m[1]}`],
];

// vercel.json-এর crons (সময় UTC)
const CRONS = {
  "0 0 * * *": "/api/sync",
  "0 2 * * *": "/api/sync?mode=tables",
  "0 4 * * *": "/api/sync?mode=scorers",
  "30 1 * * *": "/api/live?mode=leagues",
};

const SELF_HOSTS = new Set(["khelakokhon.com", "www.khelakokhon.com"]);

let ENV = null;

// হ্যান্ডলারগুলো নিজের সাইটেই fetch করে (page.js → /index.html, admin.js → /api/sync…)।
// Worker নিজের ডোমেইনে নিজেকে ডাকলে ঘুরপাক খায়, তাই সেগুলো ভেতরেই সারা হয়।
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input, init) => {
  try {
    const url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url);
    if (ENV && (SELF_HOSTS.has(url.hostname) || url.hostname.endsWith(".workers.dev"))) {
      const req = new Request(input, init);
      return route(req, ENV, null, url);
    }
  } catch { /* সাধারণ fetch */ }
  return realFetch(input, init);
};

function rewrite(url) {
  for (const [re, to] of REWRITES) {
    const m = url.pathname.match(re);
    if (m) {
      const dest = new URL(to(m), url.origin);
      for (const [k, v] of url.searchParams) if (!dest.searchParams.has(k)) dest.searchParams.append(k, v);
      return dest;
    }
  }
  return url;
}

function makeQuery(sp) {
  const q = {};
  for (const [k, v] of sp) {
    if (k in q) q[k] = Array.isArray(q[k]) ? [...q[k], v] : [q[k], v];
    else q[k] = v;
  }
  return q;
}

async function makeReq(request, url) {
  const headers = {};
  request.headers.forEach((v, k) => { headers[k] = v; });
  headers.host = headers.host || url.host;
  headers["x-forwarded-host"] = headers["x-forwarded-host"] || url.host;
  const ip = request.headers.get("cf-connecting-ip");
  if (ip && !headers["x-forwarded-for"]) headers["x-forwarded-for"] = ip;
  let body;
  if (!["GET", "HEAD"].includes(request.method)) {
    const text = await request.text();
    const type = headers["content-type"] || "";
    if (/json/i.test(type)) { try { body = text ? JSON.parse(text) : {}; } catch { body = text; } }
    else if (/x-www-form-urlencoded/i.test(type)) body = makeQuery(new URLSearchParams(text));
    else body = text;
  }
  return { method: request.method, url: url.pathname + url.search, headers, query: makeQuery(url.searchParams), body };
}

const toBytes = (x) => {
  if (x === undefined || x === null) return null;
  if (typeof x === "string") return x;
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  return String(x);
};

// Vercel/Express ধাঁচের res: status, setHeader, json, send, write, end, redirect
function makeRes() {
  let done;
  const ready = new Promise((r) => { done = r; });
  const headers = new Headers();
  let stream = null, writer = null, ended = false;
  const enc = new TextEncoder();
  const res = {
    statusCode: 200,
    headersSent: false,
    status(n) { res.statusCode = n; return res; },
    setHeader(k, v) { headers.set(k, Array.isArray(v) ? v.join(", ") : String(v)); return res; },
    getHeader(k) { return headers.get(k); },
    removeHeader(k) { headers.delete(k); },
    writeHead(n, h) { res.statusCode = n; if (h) for (const [k, v] of Object.entries(h)) res.setHeader(k, v); return res; },
    write(chunk) {
      if (ended) return false;
      if (!stream) {
        stream = new TransformStream();
        writer = stream.writable.getWriter();
        res.headersSent = true;
        done(new Response(stream.readable, { status: res.statusCode, headers }));
      }
      const b = toBytes(chunk);
      if (b !== null) writer.write(typeof b === "string" ? enc.encode(b) : b).catch(() => {});
      return true;
    },
    end(chunk) {
      if (ended) return res;
      if (stream) {
        if (chunk !== undefined && chunk !== null) res.write(chunk);
        ended = true;
        writer.close().catch(() => {});
        return res;
      }
      ended = true;
      res.headersSent = true;
      const b = toBytes(chunk);
      const empty = [204, 304].includes(res.statusCode);
      done(new Response(empty ? null : b, { status: res.statusCode, headers }));
      return res;
    },
    send(x) {
      if (x !== null && typeof x === "object" && !(x instanceof Uint8Array) && !(x instanceof ArrayBuffer)) return res.json(x);
      if (typeof x === "string" && !headers.has("content-type")) headers.set("content-type", "text/html; charset=utf-8");
      if (x instanceof Uint8Array && !headers.has("content-type")) headers.set("content-type", "application/octet-stream");
      return res.end(x);
    },
    json(o) {
      if (!headers.has("content-type")) headers.set("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify(o));
    },
    redirect(a, b) {
      const [code, loc] = typeof a === "number" ? [a, b] : [307, a];
      res.statusCode = code; headers.set("location", loc);
      return res.end();
    },
  };
  return { res, ready, isEnded: () => ended };
}

const sMaxAge = (cc) => { const m = /s-maxage=(\d+)/i.exec(cc || ""); return m ? Number(m[1]) : 0; };

async function runApi(name, request, url, ctx) {
  const handler = API[name];
  if (!handler) return new Response(JSON.stringify({ ok: false, error: "not found" }), { status: 404, headers: { "content-type": "application/json" } });

  // CDN ক্যাশ: শুধু লগইন ছাড়া GET
  const cacheable = request.method === "GET" && !request.headers.has("authorization") && ctx;
  const cache = cacheable ? caches.default : null;
  const key = cacheable ? new Request(url.toString(), { method: "GET" }) : null;
  if (cache) {
    const hit = await cache.match(key).catch(() => null);
    if (hit) {
      const r = new Response(hit.body, hit);
      const cc = r.headers.get("x-kk-cc");
      if (cc) { r.headers.set("cache-control", cc); r.headers.delete("x-kk-cc"); }
      r.headers.set("x-kk-cache", "HIT");
      return r;
    }
  }

  const req = await makeReq(request, url);
  const { res, ready, isEnded } = makeRes();
  const job = (async () => {
    try { await handler(req, res); }
    catch (e) {
      console.error(name, e);
      if (!res.headersSent) res.status(500).json({ ok: false, error: String(e?.message || e).slice(0, 200) });
    }
    if (!isEnded()) res.end();
  })();
  if (ctx) ctx.waitUntil(job);
  const out = await Promise.race([ready, job.then(() => ready)]);

  if (cache && out.status === 200 && out.body && !out.headers.has("set-cookie")) {
    const cc = out.headers.get("cache-control") || "";
    const ttl = sMaxAge(cc);
    if (ttl > 0 && !/no-store|private/i.test(cc)) {
      const [a, b] = out.body.tee();
      const stored = new Response(a, out);
      stored.headers.set("x-kk-cc", cc);
      stored.headers.set("cache-control", `public, max-age=${ttl}`);
      ctx.waitUntil(cache.put(key, stored).catch(() => {}));
      return new Response(b, out);
    }
  }
  return out;
}

async function route(request, env, ctx, url0) {
  let url = url0 || new URL(request.url);
  if (url.hostname === "www.khelakokhon.com" && ctx) {
    url.hostname = "khelakokhon.com";
    return Response.redirect(url.toString(), 301);
  }
  url = rewrite(url);
  const m = url.pathname.match(/^\/api\/([a-z-]+)\/?$/);
  if (m) return runApi(m[1], request, url, ctx);
  if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
  // স্থির ফাইল (index.html-সহ)
  return env.ASSETS.fetch(new Request(url.toString(), request));
}

export default {
  async fetch(request, env, ctx) {
    ENV = env;
    return als.run({ ctx }, () => route(request, env, ctx));
  },
  async scheduled(event, env, ctx) {
    ENV = env;
    const path = CRONS[event.cron];
    if (!path) return;
    const url = new URL(path, "https://khelakokhon.com");
    const request = new Request(url, { headers: { authorization: `Bearer ${env.CRON_SECRET || ""}`, "user-agent": "cloudflare-cron" } });
    await als.run({ ctx }, async () => {
      const r = await runApi(url.pathname.split("/")[2], request, url, null);
      console.log(path, r.status, (await r.text()).slice(0, 300));
    });
  },
};
