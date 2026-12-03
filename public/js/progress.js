// Loading screen: a real progress bar, an honest time estimate, and corporate-speak while you wait.
export const QUIPS = [
  "We'll circle back and double-click on your syncs with stakeholders in Q1…",
  "Leveraging synergies across your calendar…",
  "Taking this offline to deep-dive your coffee chats…",
  "Aligning on next steps with your inbox…",
  "Socializing your 1:1s with key stakeholders…",
  "Boiling the ocean, one calendar invite at a time…",
  "Parking-lotting your Partiful RSVPs…",
  "Running the numbers past Oski…",
  "Moving the needle on your recruiting season…",
  "Opening a ticket with the Chou Hall Wi-Fi…",
];
const PACED_RATE = 40; // reads/s, matches google.js pacing

export const quipAt = (i) => QUIPS[i % QUIPS.length];

export function etaSeconds({ done, total, elapsedMs, tailSec = 0 }) {
  const measured = done >= 50 && elapsedMs > 0 ? done / (elapsedMs / 1000) : PACED_RATE;
  const rate = Math.min(measured, PACED_RATE); // reads are paced; a faster reading is a measurement artifact
  return Math.round(Math.max(0, total - done) / rate + tailSec);
}

export function etaText(sec) {
  if (sec < 15) return "a few seconds left";
  if (sec < 55) return `about ${Math.round(sec / 10) * 10} seconds left`;
  if (sec < 90) return "about a minute left";
  return `about ${Math.round(sec / 60)} minutes left`;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function createProgress(root) {
  const box = el("section", "progress");
  const quip = el("h1", "headline progress-quip", quipAt(0));
  const track = el("div", "progress-track");
  const fill = el("div", "progress-fill");
  track.append(fill);
  const detail = el("p", "body progress-detail", "Getting started…");
  box.append(el("span", "kicker", "Wrapping your 2026"), quip, track, detail);
  root.replaceChildren(box);
  let q = 0;
  const timer = setInterval(() => { quip.textContent = quipAt(++q); }, 3500);
  let phaseStart = Date.now();
  return {
    phase(label, { indeterminate = false } = {}) {
      phaseStart = Date.now();
      track.classList.toggle("indeterminate", indeterminate);
      detail.textContent = label;
    },
    update(label, done, total, tailSec = 15) {
      track.classList.remove("indeterminate");
      fill.style.width = `${total ? Math.min(100, (done / total) * 100) : 0}%`;
      const eta = etaText(etaSeconds({ done, total, elapsedMs: Date.now() - phaseStart, tailSec }));
      detail.textContent = `${label}: ${done.toLocaleString()} of ${total.toLocaleString()} · ${eta}`;
    },
    writing() {
      track.classList.add("indeterminate");
      detail.textContent = "Writing your wrap… pre-reads optional.";
    },
    stop() { clearInterval(timer); },
  };
}
