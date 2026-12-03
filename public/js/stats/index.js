// Splits stats into what may leave the browser (public) and what fills placeholders locally (private).
import { classHours, coffeeChats, busiestWeek, latestNight, b2bStreak, meetingHours, countable, partifulEvents } from "./calendar.js";
import { topClassmate, careerGenre } from "./people.js";
import { jargonCounts } from "./jargon.js";

export const EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const EMAIL_RE_G = new RegExp(EMAIL_RE.source, "g");
const MAX_TITLES = 300;

const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
export const nameFromEmail = (email) => titleCase(email.split("@")[0].split(/[._]/)[0]);

// Texts for the jargon count: sent subjects plus calendar titles. A recurring series counts once;
// separate one-off events ("Touch base" with two different people) each count.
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
  return [...(sent || []).map((m) => m.subject || "").filter(Boolean), ...titles];
}

function cleanTitles(events) {
  const freq = new Map();
  for (const e of events) {
    if (e.selfResponse === "declined") continue;
    const t = String(e.summary || "").replace(EMAIL_RE_G, "").replace(/\s+/g, " ").trim();
    if (t) freq.set(t, (freq.get(t) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_TITLES).map(([t]) => t);
}

export function buildStats({ events, sent, selfEmail, firstName, tz, cohort = null, sentIncomplete = false }) {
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

  attempt("class_hours", () => classHours(events, tz));
  const coffee = coffeeChats(events, tz);
  attempt("coffee_chats", () => coffee.count);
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
      const t = topClassmate(events, sent, selfEmail);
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
    events: countable(events).length,
    meeting_hours: meetingHours(events, tz),
    sent_emails: sent === null ? null : sent.length,
  };
  pub.cohort = cohort;
  pub.titles = cleanTitles(events);
  return { public: pub, private: priv, dropped };
}
