// ═══════════════════════════════════════════════════════════════
//  কিউআর কোড: ম্যাচ বা টুর্নামেন্টের লাইভ স্কোর (মাঠের পোস্টারে ছাপার মতো ছবি), আর স্কোরার যোগের আমন্ত্রণ
//  qrcode প্যাকেজ দরকার হলে তখনই নামে
// ═══════════════════════════════════════════════════════════════
import { useEffect, useRef, useState } from "react";
import { CARD_FONT, clockLogo } from "./App.jsx";
import { shareImage } from "./localCard.js";

// পোস্টার: ১০৮০×১৩৫০, সাদা পটভূমি, ওপরে খেলা কখন?, মাঝে বড় কিউআর, নিচে শিরোনাম আর নির্দেশনা
async function poster({ url, title, sub, note, bn }) {
  const QR = (await import("qrcode")).default;
  try { await Promise.all([document.fonts.load(`700 60px ${CARD_FONT}`, "খেলা০১২৩"), document.fonts.load(`500 40px ${CARD_FONT}`, "খেলা০১২৩")]); } catch { /* ছাড়া */ }
  const W = 1080, H = 1350;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  // পটভূমি
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#064e3b"); g.addColorStop(1, "#022c22");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // ব্র্যান্ড
  clockLogo(x, 120, 112, 46);
  x.textBaseline = "middle"; x.fillStyle = "#fff"; x.font = `700 52px ${CARD_FONT}`; x.textAlign = "left";
  x.fillText(bn ? "খেলা কখন?" : "Khela Kokhon", 186, 116);
  // শিরোনাম
  x.textAlign = "center";
  let s = 64; do { x.font = `700 ${s}px ${CARD_FONT}`; s -= 2; } while (x.measureText(title).width > W - 120 && s > 30);
  x.fillText(title, W / 2, 250);
  if (sub) { x.font = `500 36px ${CARD_FONT}`; x.fillStyle = "#a7f3d0"; x.fillText(sub, W / 2, 316); }
  // কিউআর (সাদা কার্ডে)
  const q = document.createElement("canvas");
  await QR.toCanvas(q, url, { width: 620, margin: 0, errorCorrectionLevel: "M", color: { dark: "#06201a", light: "#ffffff" } });
  const cx = (W - 700) / 2, cy = 380;
  x.fillStyle = "#fff"; x.beginPath(); if (x.roundRect) x.roundRect(cx, cy, 700, 700, 36); else x.rect(cx, cy, 700, 700); x.fill();
  x.drawImage(q, cx + 40, cy + 40, 620, 620);
  // নির্দেশনা
  x.fillStyle = "#fff"; x.font = `700 42px ${CARD_FONT}`;
  x.fillText(note, W / 2, 1160);
  x.font = `500 28px ${CARD_FONT}`; x.fillStyle = "#6ee7b7";
  x.fillText(url.replace(/^https?:\/\//, ""), W / 2, 1230);
  return c;
}

export function QrSheet({ url, title, sub, note, file = "khela-kokhon-qr.png", onClose, toast, bn, extra }) {
  const [img, setImg] = useState(null);
  const blob = useRef(null);
  useEffect(() => {
    let a = true;
    poster({ url, title, sub, note, bn }).then((c) => { if (!a) return; setImg(c.toDataURL("image/png")); c.toBlob((b) => { blob.current = b; }, "image/png"); })
      .catch(() => a && setImg(false));
    return () => { a = false; };
  }, [url]);
  const L = (b, e) => (bn ? b : e);
  const save = () => blob.current && shareImage(blob.current, file, `${title}\n${url}`, toast, bn);
  const copy = () => navigator.clipboard?.writeText(url).then(() => toast?.(L("লিংক কপি হয়েছে", "Link copied"))).catch(() => window.prompt(L("কপি করুন:", "Copy:"), url));
  return (
    <div className="veil" onClick={onClose}>
      <div className="sheet qr-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <div className="qr-h"><b>{L("কিউআর কোড", "QR code")}</b><button className="link" onClick={onClose}>{L("বন্ধ", "Close")}</button></div>
        <div className="qr-img">{img ? <img src={img} alt={title} /> : img === false ? <p className="muted">{L("কিউআর তৈরি করা গেল না", "Couldn't create the QR code")}</p> : <div className="qr-wait" />}</div>
        {extra}
        <div className="qr-act">
          <button className="btn" disabled={!img} onClick={save}>{L("ছবি সেভ / শেয়ার", "Save / share image")}</button>
          <button className="btn ghost" onClick={copy}>{L("লিংক কপি", "Copy link")}</button>
        </div>
      </div>
    </div>
  );
}
