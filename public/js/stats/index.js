// Splits stats into what may leave the browser (public) and what fills placeholders locally (private).
import { classHours, coffeeChats, busiestWeek, latestNight, b2bStreak, meetingHours, countable, partifulEvents, attending } from "./calendar.js";
import { topClassmate, careerGenre } from "./people.js";
import { jargonCounts } from "./jargon.js";

// Unicode-aware so josé@berkeley.edu is caught here exactly as Python's \w catches it server-side.
// Must match a superset of the server's [\w-] domain, or a title passes here and 400s there (x@a_b.com).
export const EMAIL_RE = /[\p{L}\p{M}\p{N}._%+-]+@[\p{L}\p{M}\p{N}_-]+(\.[\p{L}\p{M}\p{N}_-]+)+/u;
const EMAIL_RE_G = new RegExp(EMAIL_RE.source, "gu");
// Calendar titles go to Claude, so strip what identifies people or is sensitive before they leave.
const SENSITIVE = /therap|counsel|psychiatr|\bdr\.?\s|doctor|dentist|medical|clinic|\bhealth\b|ob-?gyn|surgery|hospital|pregnan|immigration|visa\b|lawyer|attorney|\bappt\b|appointment/i;
const SCRUB = [
  /https?:\/\/\S+/gi,                                                         // links (zoom, docs)
  /\S+\s*(\[at\]|\(at\)|\sat\s)\s*\S+\s*(\[dot\]|\(dot\)|\sdot\s)\s*\S+/gi,           // jane[at]berkeley[dot]edu
  /\b(pw|pwd|password|passcode|pin)\b\s*[:#]?\s*\S+/gi,                         // passwords
  /\+?\d[\d\s().-]{7,}\d/g,                                                     // phone numbers
  /\d{5,}/g,                                                                   // meeting ids, long digit runs
  /\([^)]*\)/g,                                                                // parentheticals: "(McKinsey)"
];
const WITH_NAME = /\b(w\/\s*|with\s+)[^,;|()\-–:]+/gi;                         // "Coffee w/ Sarah Chen", "w/Sarah" -> "Coffee w/"
const MAX_TITLES = 300;

const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
// Only first.last / first_last addresses yield a name; "jdoe" would show as "Jdoe", so it yields none.
export const nameFromEmail = (email) => {
  const local = email.split("@")[0];
  return /[._]/.test(local) && /^[a-z]+$/i.test(local.split(/[._]/)[0]) ? titleCase(local.split(/[._]/)[0]) : null;
};

// Texts for the jargon count: sent subjects plus calendar titles. A recurring series counts once;
// separate one-off events ("Touch base" with two different people) each count.
const normSubject = (s) => String(s || "").replace(/^\s*((re|fwd?|aw)\s*:\s*)+/i, "").trim().toLowerCase();

export function jargonTexts(events, sent) {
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
    let t = String(e.summary || "").replace(EMAIL_RE_G, "");
    for (const re of SCRUB) t = t.replace(re, " ");
    t = t.replace(WITH_NAME, (_, w) => w.trim()).replace(/\s+/g, " ").trim();
    if (t) freq.set(t, (freq.get(t) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_TITLES).map(([t]) => t);
}

export function buildStats({ events, sent, selfEmail, firstName, selfName = "", tz, cohort = null, sentIncomplete = false }) {
  const gmailReason = sentIncomplete ? "gmail_incomplete" : "gmail_not_granted";
  if (sentIncomplete) sent = null; // undercounted mail would make email-based cards quietly wrong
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

  if (sent === null) {
    dropped.push({ card: "top_classmate", reason: gmailReason });
  } else {
    attempt("top_classmate", () => {
      const t = topClassmate(events, sent, selfEmail, { selfName });
      priv.top_classmate = t.name || nameFromEmail(t.email);
      return { shared_meetings: t.sharedMeetings, emails: t.emails };
    });
  }

  attempt("career_genre", () => {
    const g = careerGenre(events, sent, coffee.events);
    g.topCompanies.forEach((c, i) => { priv[`company_${i + 1}`] = c; });
    return { genre: g.genre, share_pct: Math.round(g.share * 100) };
  });

  attempt("jargon", () => {
    const texts = jargonTexts(events, sent);
    const top = jargonCounts(texts).slice(0, 5);
    return top.length && top[0].count >= 2 ? { top, scanned: texts.length } : null;
  });

  attempt("partiful", () => {
    const p = partifulEvents(events);
    return p.events > 0 ? p : null;
  });

  pub.totals = {
    events: safe(() => countable(events).length, null),
    meeting_hours: safe(() => meetingHours(events, tz), null),
    sent_emails: sent === null ? null : sent.length,
  };
  pub.cohort = cohort;
  pub.titles = safe(() => cleanTitles(events), []);
  return { public: pub, private: priv, dropped };
}
