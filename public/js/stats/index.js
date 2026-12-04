// Splits stats into what may leave the browser (public) and what fills placeholders locally (private).
import { classHours, coffeeChats, busiestWeek, latestNight, b2bStreak, meetingHours, countable, partifulEvents, attending } from "./calendar.js";
import { topClassmate, topClassmateByCounts, topCompanies, partners, partnersByCounts } from "./people.js";
import { clique, partnerVibe } from "./crew.js";
import { wackyCandidates } from "./wacky.js";
import { jargonCounts, jargonFromCounts } from "./jargon.js";
import { archetype } from "./archetype.js";

import { EMAIL_RE, SENSITIVE, scrubTitle } from "./scrub.js";
export { EMAIL_RE };
const MAX_TITLES = 300;
// The server rejects any string over 150 characters or a body over 64 KB, which would cost the whole deck its Claude
// copy. Never send what it will reject (Codex review F8).
export const MAX_TITLE_LEN = 150;
const PAYLOAD_BUDGET = 56 * 1024;
export const clip = (t, n = MAX_TITLE_LEN) => (t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`);
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;

const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
// Only first.last / first_last addresses yield a name; "jdoe" would show as "Jdoe", so it yields none.
export const nameFromEmail = (email) => {
  const local = email.split("@")[0];
  return /[._]/.test(local) && /^[a-z]+$/i.test(local.split(/[._]/)[0]) ? titleCase(local.split(/[._]/)[0]) : null;
};

// Texts for the jargon count: sent subjects plus calendar titles. A recurring series counts once;
// separate one-off events ("Touch base" with two different people) each count.
const normSubject = (s) => String(s || "").replace(/^\s*((re|fwd?|aw)\s*:\s*)+/i, "").trim().toLowerCase();

export function calendarTitleTexts(events) {
  const seriesSeen = new Set();
  const titles = [];
  for (const e of events) {
    const t = String(e.summary || "").trim();
    if (!t || e.selfResponse === "declined") continue;
    if (e.recurring) {
      if (seriesSeen.has(t)) continue;
      seriesSeen.add(t);
    }
    titles.push(t);
  }
  return titles;
}

export function jargonTexts(events, sent) {
  const titles = calendarTitleTexts(events);
  const subjects = new Map(); // one reply chain ("Re: Quick question" x12) counts once
  for (const m of sent || []) {
    const k = normSubject(m.subject);
    if (k && !subjects.has(k)) subjects.set(k, m.subject);
  }
  return [...subjects.values(), ...titles];
}

export function cleanTitles(events) {
  const freq = new Map();
  for (const e of events) {
    if (!attending(e) || SENSITIVE.test(e.summary || "")) continue; // never send others' or unanswered titles
    const t = clip(scrubTitle(e.summary));
    if (t) freq.set(t, (freq.get(t) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_TITLES).map(([t]) => t);
}

// Mail comes one of two ways. `gmail` (search path): signals from fetchGmailSignals, counts by search plus a recent
// header sample. `sent` (reference path): every sent message's headers, used by ?debug=1 to check the search path.
export function buildStats({ events, sent = null, gmail = null, selfEmail, firstName, selfName = "", tz, cohort = null, sentIncomplete = false,
  includeWacky = false }) {
  const gmailReason = sentIncomplete ? "gmail_incomplete" : "gmail_not_granted";
  if (sentIncomplete) { sent = null; gmail = null; } // undercounted mail would make email-based cards quietly wrong
  const failed = new Set(gmail?.failed || []);
  const pub = {};
  const priv = { first_name: firstName, top_classmate: null };
  const dropped = [];

  const attempt = (card, fn) => {
    try {
      const v = fn();
      if (v === null || v === undefined || v === 0) dropped.push({ card, reason: "empty" });
      else pub[card] = v;
      return v;
    } catch (err) {
      dropped.push({ card, reason: err.message || String(err) });
      return null;
    }
  };

  // For values computed outside a card: a throw costs that value, never the whole wrap.
  const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

  attempt("class_hours", () => classHours(events, tz));
  let coffee = { count: 0, events: [] };
  attempt("coffee_chats", () => { coffee = coffeeChats(events, tz); return coffee.count; });
  attempt("busiest_week", () => {
    const w = busiestWeek(events, tz);
    return w && { hours: w.hours, week_of: w.weekOf };
  });
  attempt("latest_night", () => {
    const l = latestNight(events, tz);
    return l && { end_local: l.endLocal, date: l.date };
  });
  attempt("b2b_streak", () => b2bStreak(events, tz));

  // Partners in crime: the top classmate plus up to two runners-up who clear the same bar, each with the vibe of the
  // meetings you shared. Vibes and counts go public; names stay here. A runner-up with no usable name is skipped.
  const MAX_ALSO = 2;
  const MIN_ALSO_MEETINGS = 2; // a meeting and a couple of emails isn't a partner in crime
  const classmate = (t, pool) => {
    priv.top_classmate = t.name || nameFromEmail(t.email);
    const also = [];
    priv.also_partners = [];
    for (const p of safe(pool, [])) {
      const name = p.name || nameFromEmail(p.email);
      if (p.email === t.email || !name || p.sharedMeetings < MIN_ALSO_MEETINGS || also.length >= MAX_ALSO) continue;
      also.push({ shared_meetings: p.sharedMeetings, emails: p.emails, vibe: safe(() => partnerVibe(events, p.email), "mystery") });
      priv.also_partners.push(name);
    }
    return { shared_meetings: t.sharedMeetings, emails: t.emails, vibe: safe(() => partnerVibe(events, t.email), "mystery"), also };
  };
  if (gmail) {
    if (failed.has("candidates") || !gmail.candidateEmails) dropped.push({ card: "top_classmate", reason: "gmail_incomplete" });
    else attempt("top_classmate", () => classmate(topClassmateByCounts(events, gmail.candidateEmails, selfEmail, { selfName }),
      () => partnersByCounts(events, gmail.candidateEmails, selfEmail, { selfName })));
  } else if (sent === null) {
    dropped.push({ card: "top_classmate", reason: gmailReason });
  } else {
    attempt("top_classmate", () => classmate(topClassmate(events, sent, selfEmail, { selfName }),
      () => partners(events, sent, selfEmail, { selfName })));
  }

  // Clique: calendar only, so it doesn't need Gmail. Members without a usable name still count in size.
  attempt("clique", () => {
    const c = clique(events, selfEmail, { selfName });
    priv.clique = c.members.map((m) => m.name || nameFromEmail(m.email)).filter(Boolean);
    return { size: c.members.length, gatherings: c.gatherings, vibe: c.vibe };
  });

  attempt("career_genre", () => {
    topCompanies(coffee.events).forEach((c, i) => { priv[`company_${i + 1}`] = c; });
    const sample = gmail ? (failed.has("sample") ? [] : gmail.sample) : sent || []; // a broken sample: calendar alone
    return archetype({ events, sample });
  });

  const jargonCard = (top, scanned) => (top.length && top[0].count >= 2 ? { top: top.slice(0, 5), scanned } : null);
  if (gmail && (failed.has("phrases") || !gmail.phraseThreads)) {
    dropped.push({ card: "jargon", reason: "gmail_incomplete" });
  } else if (gmail) {
    attempt("jargon", () => {
      const titleTexts = calendarTitleTexts(events);
      const top = jargonFromCounts({ titleTexts, subjectCounts: gmail.phraseThreads, subjectTotal: gmail.sentThreadTotal });
      return jargonCard(top, titleTexts.length + gmail.sentThreadTotal);
    });
  } else {
    attempt("jargon", () => {
      const texts = jargonTexts(events, sent);
      return jargonCard(jargonCounts(texts), texts.length);
    });
  }

  attempt("partiful", () => {
    const p = partifulEvents(events);
    return p.events > 0 ? p : null;
  });

  // Opt-in (onboarding, off by default): it can surface party titles. Off means nothing is shortlisted or sent.
  if (!includeWacky) dropped.push({ card: "wacky_event", reason: "not_opted_in" });
  else attempt("wacky_event", () => {
    const candidates = wackyCandidates(events);
    return candidates.length ? { candidates } : null;
  });

  pub.totals = {
    events: safe(() => countable(events).length, null),
    meeting_hours: safe(() => meetingHours(events, tz), null),
    sent_emails: gmail ? gmail.sentTotal : sent === null ? null : sent.length,
  };
  pub.cohort = cohort;
  pub.titles = safe(() => cleanTitles(events), []);
  // Least frequent titles go first if the payload would be too big for the server.
  let over = bytes(pub) - PAYLOAD_BUDGET;
  while (over > 0 && pub.titles.length) over -= bytes(pub.titles.pop()) + 1;
  return { public: pub, private: priv, dropped };
}
