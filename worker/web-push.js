// web-push-এর বদলে: এনক্রিপশন আর VAPID আসল লাইব্রেরিই করে, পাঠানো হয় fetch দিয়ে
// (Cloudflare Worker-এ node:https-এর চেয়ে fetch নির্ভরযোগ্য)
import real from "web-push/src/index.js";

let vapid = null;
async function sendNotification(subscription, payload, options = {}) {
  const d = real.generateRequestDetails(subscription, payload, { vapidDetails: vapid, ...options });
  const r = await fetch(d.endpoint, { method: d.method, headers: d.headers, body: d.body });
  const body = await r.text().catch(() => "");
  const headers = Object.fromEntries(r.headers);
  if (r.status < 200 || r.status > 299) throw new real.WebPushError("Received unexpected response code", r.status, headers, body, d.endpoint);
  return { statusCode: r.status, body, headers };
}

const webpush = {
  ...real,
  setVapidDetails(subject, publicKey, privateKey) {
    real.setVapidDetails(subject, publicKey, privateKey);
    vapid = { subject, publicKey, privateKey };
  },
  sendNotification,
};
export default webpush;
export const { generateVAPIDKeys, generateRequestDetails, WebPushError } = real;
export const setVapidDetails = webpush.setVapidDetails;
export { sendNotification };
