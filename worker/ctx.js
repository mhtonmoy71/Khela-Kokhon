// প্রতিটা অনুরোধের Cloudflare ctx (waitUntil-এর জন্য)
import { AsyncLocalStorage } from "node:async_hooks";
export const als = new AsyncLocalStorage();
