// ═══════════════════════════════════════════════════════════════
//  লোকাল ক্রিকেট: কণ্ঠে ঘোষণা (ফোনের নিজের টেক্সট-টু-স্পিচ, কোনো সার্ভার লাগে না)
//  চার, ছক্কা, আউট, ফিফটি/সেঞ্চুরি, ওভার শেষ, ইনিংস শেষ আর ফল। বাংলা কণ্ঠ না থাকলে ইংরেজিতে বলে।
//  চালু/বন্ধ ফোনে মনে থাকে (kk_lc_voice, শুরুতে বন্ধ)। মাঠে মাইকের পাশে ফোন রাখলে ধারাভাষ্যের কাজ করে।
// ═══════════════════════════════════════════════════════════════
import { bnNum, resultText } from "./cricket.js";

export const voiceOk = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
export const voiceOn = () => { try { return localStorage.getItem("kk_lc_voice") === "1"; } catch { return false; } };
export const setVoice = (on) => { try { localStorage.setItem("kk_lc_voice", on ? "1" : "0"); } catch { /* ignore */ } };

let voices = [];
const loadVoices = () => { try { voices = window.speechSynthesis.getVoices() || []; } catch { voices = []; } };
if (voiceOk()) { loadVoices(); window.speechSynthesis.onvoiceschanged = loadVoices; }
// বাংলা কণ্ঠ: bn-BD আগে, তারপর bn-IN, বা নামে Bangla/Bengali
export const bnVoice = () => voices.find((v) => /^bn[-_]BD/i.test(v.lang)) || voices.find((v) => /^bn/i.test(v.lang)) || voices.find((v) => /bangla|bengali/i.test(v.name)) || null;
const enVoice = () => voices.find((v) => /^en[-_](IN|GB)/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;

export function speak(text, lang = "bn") {
  if (!voiceOk() || !text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    const v = lang === "bn" ? bnVoice() : enVoice();
    if (v) u.voice = v;
    u.lang = v?.lang || (lang === "bn" ? "bn-BD" : "en-IN");
    u.rate = lang === "bn" ? 1.02 : 1.05; u.pitch = 1.05; u.volume = 1;
    window.speechSynthesis.speak(u);
  } catch { /* কণ্ঠ না থাকলে চুপ */ }
}
export const stopVoice = () => { try { window.speechSynthesis.cancel(); } catch { /* ignore */ } };

// একটা বলের পর কী বলা হবে (prev: বলের আগের হিসাব, st: পরের)। বাংলা কণ্ঠ না থাকলে ইংরেজি বাক্য।
export function callOf(m, prev, st, d, nm) {
  if (!d || d.t !== "b") return null;
  const lang = bnVoice() ? "bn" : "en";
  const bn = lang === "bn";
  const N = (n) => bnNum(n, lang);
  const inn = st.inns[(d.i || 1) - 1], pin = prev?.inns[(d.i || 1) - 1];
  if (!inn) return null;
  const team = (s) => (s === "a" ? m.a?.name : m.b?.name) || "";
  const score = bn ? `${team(inn.bat)} ${N(inn.runs)} রানে ${N(inn.wkts)} উইকেট` : `${team(inn.bat)} ${inn.runs} for ${inn.wkts}`;
  const bat = (id) => inn.batters.find((x) => x.id === id);
  const parts = [];
  if (d.w?.k) {
    const o = bat(d.w.out || d.bat);
    parts.push(bn ? `আউট! ${nm(d.w.out || d.bat)}, ${N(o?.r || 0)} রান, ${N(o?.b || 0)} বলে।` : `Out! ${nm(d.w.out || d.bat)}, ${o?.r || 0} off ${o?.b || 0}.`);
    const bw = inn.bowlers.find((x) => x.id === d.bowl), pbw = pin?.bowlers.find((x) => x.id === d.bowl);
    if (bw && (pbw?.w || 0) < 5 && bw.w >= 5) parts.push(bn ? `${nm(d.bowl)} পাঁচ উইকেট পেলেন!` : `Five wickets for ${nm(d.bowl)}!`);
    else if (bw && (pbw?.w || 0) < 3 && bw.w >= 3) parts.push(bn ? `${nm(d.bowl)} তিন উইকেট পেলেন।` : `Three wickets for ${nm(d.bowl)}.`);
    parts.push(score + (bn ? "।" : "."));
  } else if (!d.run && d.x !== "wd" && (d.r === 6 || d.r === 4)) {
    const b = bat(d.bat);
    parts.push(bn ? `${d.r === 6 ? "ছক্কা" : "চার"}! ${nm(d.bat)}, ${N(b?.r || 0)} রানে।` : `${d.r === 6 ? "Six" : "Four"}! ${nm(d.bat)} moves to ${b?.r || 0}.`);
  } else if (d.x === "wd") parts.push(bn ? "ওয়াইড।" : "Wide.");
  else if (d.x === "nb") parts.push(bn ? "নো বল! ফ্রি হিট।" : "No ball! Free hit.");
  // ফিফটি, সেঞ্চুরি
  const nb = bat(d.bat), ob = pin?.batters.find((x) => x.id === d.bat);
  for (const n of [200, 150, 100, 50]) if ((ob?.r || 0) < n && (nb?.r || 0) >= n) { parts.push(bn ? `${n >= 100 ? "সেঞ্চুরি" : "ফিফটি"}! ${nm(d.bat)} ${N(nb.r)} রানে, ${N(nb.b)} বলে।` : `${n >= 100 ? "Century" : "Fifty"} for ${nm(d.bat)}! ${nb.r} off ${nb.b}.`); break; }
  // ফল / ইনিংস শেষ / ওভার শেষ
  if (st.result && !prev?.result) parts.push(resultText(st.result, team, lang) + (bn ? "।" : "."));
  else if (pin && inn.done && !pin.done) parts.push(bn ? `ইনিংস শেষ। ${score}।` : `End of innings. ${score}.`);
  else if (d.x !== "wd" && d.x !== "nb" && inn.legal > 0 && inn.legal % st.S.bpo === 0 && inn.legal !== pin?.legal) {
    const ov = inn.legal / st.S.bpo;
    parts.push(bn ? `${N(ov)} ওভার শেষে ${score}।` : `After ${ov} overs, ${score}.`);
    const c = st.cur;
    if (c?.need != null && c.ballsLeft) parts.push(bn ? `জিততে দরকার ${N(c.need)} রান, ${N(c.ballsLeft)} বলে।` : `They need ${c.need} from ${c.ballsLeft} balls.`);
  }
  return parts.length ? { text: parts.join(" "), lang } : null;
}
