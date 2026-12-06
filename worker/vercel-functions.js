// @vercel/functions-এর waitUntil-এর বদলে: Cloudflare-এর ctx.waitUntil
import { als } from "./ctx.js";
export function waitUntil(p) {
  const ctx = als.getStore()?.ctx;
  if (ctx) ctx.waitUntil(Promise.resolve(p).catch(() => {}));
  else Promise.resolve(p).catch(() => {});
}
