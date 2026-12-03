import { cardModels, render, localCopy } from "./js/cards.js";
import { signIn, revoke, fetchProfile } from "./js/auth.js";
import { fetchCalendarEvents, fetchSentHeaders, isGmailIncomplete } from "./js/google.js";
import { buildStats } from "./js/stats/index.js";
import { shareTiles, downloadShare } from "./js/share.js";
import { calibrationReport, renderDebug } from "./js/debug.js";
import { createProgress } from "./js/progress.js";

const root = document.getElementById("app");

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

// Never lose a finished scan to the copy endpoint: any failure (429, 400, 500, offline) renders local copy.
async function getCopy(publicStats) {
  try {
    const r = await fetch("/api/copy", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(publicStats),
    });
    if (!r.ok) throw new Error(`copy ${r.status}`);
    return (await r.json()).copy;
  } catch {
    return localCopy(publicStats);
  }
}

let shareHandler = null;
function showDeck(pub, priv, copy) {
  if (shareHandler) root.removeEventListener("share", shareHandler);
  shareHandler = (e) => downloadShare(shareTiles(pub, priv, copy, { includeNames: !!e.detail?.includeNames }), priv.first_name || "You");
  root.addEventListener("share", shareHandler);
  render(root, cardModels(copy), priv, pub, copy);
}

function status(text) {
  root.replaceChildren(el("p", "loading", text));
}

const ONBOARD = [
  ["What we read", "Your Google Calendar events, and the To / Cc / Date / Subject of emails you sent in 2026. Read-only. Never email bodies, never received mail."],
  ["Where it goes", "Stats are computed in your browser. Subject lines never leave it; they're only scanned for business-speak, and just the counts go out. Calendar event titles (email addresses removed) and totals go to Claude, Anthropic's AI, once, to write your cards. We store nothing, and your Google access is revoked when your wrap is done."],
  ["Limits", "Unofficial student project, not endorsed by Haas. Heuristics can miscount. Partiful only shows up if the event made it onto your Google Calendar. Google will call this an internal Berkeley app."],
];

function onboarding() {
  const card = el("section", "onboard");
  card.append(el("span", "kicker", "Unofficially presenting"), el("h1", "headline", "MBA 2026 Wrapped"));
  for (const [h, p] of ONBOARD) {
    const block = el("div", "ob-block");
    block.append(el("h2", "ob-h", h), el("p", "body", p));
    card.append(block);
  }
  const cohortLabel = el("label", "ob-row", "Your cohort ");
  const cohort = el("select", "ob-select");
  for (const [v, t] of [["", "Prefer not to say"], ["Axe", "Axe"], ["Blue", "Blue"], ["Gold", "Gold"], ["Oski", "Oski"], ["EWMBA", "EWMBA"]]) {
    const o = el("option", "", t);
    o.value = v;
    cohort.append(o);
  }
  cohortLabel.append(cohort);
  const consentLabel = el("label", "ob-row");
  const consent = el("input");
  consent.type = "checkbox";
  consentLabel.append(consent, document.createTextNode(" I get what's read, where it goes, and the limits."));
  const go = el("button", "btn share", "Sign in with Google");
  go.disabled = true;
  consent.onchange = () => { go.disabled = !consent.checked; };
  go.onclick = () => run(cohort.value || null);
  card.append(cohortLabel, consentLabel, go);
  root.replaceChildren(card);
}

async function run(cohort) {
  let token = null;
  let progress = null;
  try {
    const { client_id: clientId } = await (await fetch("/api/health")).json();
    if (!clientId) throw new Error("Google client is not configured");
    const auth = await signIn(clientId);
    token = auth.token;
    if (!auth.granted.calendar) throw new Error("Calendar access is needed for a wrap. Try again and leave Calendar ticked.");
    progress = createProgress(root);
    progress.phase("Reading your calendar…", { indeterminate: true });
    const profile = await fetchProfile(token);
    const { events, tz } = await fetchCalendarEvents(token, {
      onProgress: (n) => progress.phase(`Reading your calendar… ${n.toLocaleString()} events`, { indeterminate: true }),
    });
    let sent = null;
    const gmailDiag = {};
    let gmailFailed = false;
    if (auth.granted.gmail) {
      progress.phase("Listing the emails you sent…", { indeterminate: true });
      try {
        sent = await fetchSentHeaders(token, { diag: gmailDiag, onProgress: (n, total) => progress.update("Reading who you emailed", n, total) });
      } catch {
        gmailFailed = true; // a Gmail list error costs the email cards, not the whole wrap
      }
    }
    const sentIncomplete = gmailFailed || isGmailIncomplete(gmailDiag);
    await revoke(token);
    token = null;
    progress.writing();
    const stats = buildStats({ events, sent, selfEmail: profile.email, firstName: profile.firstName, selfName: profile.fullName,
      tz, cohort, sentIncomplete });
    const copyPromise = getCopy(stats.public);
    if (new URLSearchParams(location.search).has("debug")) {
      const report = { ...calibrationReport({ events, sent, selfEmail: profile.email, tz, dropped: stats.dropped }), gmailDiag };
      renderDebug(root, report, async () => showDeck(stats.public, stats.private, await copyPromise));
      return;
    }
    showDeck(stats.public, stats.private, await copyPromise);
  } catch (e) {
    progress?.stop();
    status(`Something went wrong: ${e.message}`);
  } finally {
    progress?.stop();
    if (token) revoke(token).catch(() => {});
  }
}

async function main() {
  if (new URLSearchParams(location.search).has("fixture")) {
    const { public: pub, private: priv } = await (await fetch("/fixtures/stats.json")).json();
    showDeck(pub, priv, await getCopy(pub));
    return;
  }
  onboarding();
}

main().catch((e) => { root.textContent = `Something broke: ${e.message}`; });
