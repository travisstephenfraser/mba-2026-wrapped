// People-derived stats. Guards throw DegenerateStatError so a bad stat drops its card instead of lying.
import { INTERNAL_RE, domainOf, isExternal, displayCompany } from "./domains.js";
import { attending } from "./calendar.js";

export class DegenerateStatError extends Error {}

// Lists, groups, and bots: keyword-led local parts, any hyphenated local part, any lists.* domain.
export const LIST_RE = /^(no-?reply|mba|ewmba|ftmba|haas|announce|info|admin|students?|class|program|cohort|club|board|team|office|admissions|staff|council|events?|news|digest|career|calendar|bcourses|group)[\w.-]*@|-(list|all|students|class)@/i;
const LIST_WORDS = /cohort|club|board|noreply|no-reply|bcourses|ftmba|ewmba|announce|digest|newsletter|admissions|council/i;
export const MAX_MEETING = 8;
const MAX_RECIPIENTS = 20;
export const MIN_SCORE = 3;

export const others = (e) => (e.attendees || []).filter((a) => !a.self && !a.resource);
const recipients = (m) => [...(m.to || []), ...(m.cc || [])].map((x) => x.toLowerCase());

export function isListAddress(email) {
  const [local, domain = ""] = email.split("@");
  return LIST_RE.test(email) || /(^|\.)lists\./i.test(domain) || local.includes("-") || LIST_WORDS.test(local);
}

// jsmith@…, jane.smith@…, j.smith@… are the user (needs the user's name; first initial + last name).
export function isSelfAlias(email, selfEmail, selfName) {
  const local = email.split("@")[0].toLowerCase();
  if (email === selfEmail.toLowerCase()) return true;
  const [first = "", ...rest] = String(selfName || "").toLowerCase().split(/\s+/).filter(Boolean);
  const last = rest.at(-1) || "";
  if (last.length < 3 || !first) return false;
  return local.includes(last) && (local.startsWith(first[0]) || local.includes(first));
}

export function firstNameFrom(displayName) {
  const w = String(displayName || "").trim().split(/\s+/)[0];
  return w && /^[A-Za-zÀ-ÿ'’-]+$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : null;
}

// A classmate: a berkeley.edu person who isn't the user (or an alias) and isn't a list, group or bot.
export function eligibleClassmate(email, selfEmail, selfName = "") {
  return INTERNAL_RE.test(domainOf(email)) && !isSelfAlias(email, selfEmail.toLowerCase(), selfName) && !isListAddress(email);
}

// All eligible classmates, best first. topClassmate takes the head; the debug view shows the top 5.
export function classmateScores(events, sent, selfEmail, { selfName = "" } = {}) {
  const me = selfEmail.toLowerCase();
  const score = new Map();
  const bump = (email, key, name) => {
    const s = score.get(email) || { email, name: null, sharedMeetings: 0, emails: 0 };
    s[key] += 1;
    if (!s.name && name) s.name = name;
    score.set(email, s);
  };
  const eligible = (email) => eligibleClassmate(email, me, selfName);

  const seriesSeen = new Set(); // a weekly recurring 1:1 counts once per person, not every week
  for (const e of events) {
    if (!attending(e) || e.allDay || (e.attendees || []).length > MAX_MEETING) continue; // treks, OOO blocks
    for (const a of others(e)) {
      const email = a.email.toLowerCase();
      if (!eligible(email)) continue;
      if (e.recurring) {
        const k = `${String(e.summary || "").toLowerCase()}|${email}`;
        if (seriesSeen.has(k)) continue;
        seriesSeen.add(k);
      }
      bump(email, "sharedMeetings", firstNameFrom(a.name));
    }
  }
  for (const m of sent || []) {
    const rs = recipients(m);
    if (rs.length > MAX_RECIPIENTS) continue;
    for (const email of new Set(rs)) if (eligible(email)) bump(email, "emails", null);
  }
  return [...score.values()].sort((a, b) => (b.sharedMeetings + b.emails) - (a.sharedMeetings + a.emails));
}

export function topClassmate(events, sent, selfEmail, opts = {}) {
  const best = classmateScores(events, sent, selfEmail, opts)[0] || null;
  if (!best) throw new DegenerateStatError("no classmate candidates");
  if (best.sharedMeetings + best.emails < MIN_SCORE) throw new DegenerateStatError(`top classmate score below ${MIN_SCORE}`);
  if (isSelfAlias(best.email, selfEmail, opts.selfName) || isListAddress(best.email)) {
    throw new DegenerateStatError(`degenerate winner ${best.email}`);
  }
  return best;
}

// Search path. Candidates are classmates you share meetings with (calendar), most first; their email counts then
// come from one exact Gmail search each. Needing both is the filter: a classmate you only email, or only sit in
// meetings with, isn't your partner in crime.
export const MAX_CANDIDATES = 10;

export function classmateCandidates(events, selfEmail, { selfName = "", limit = MAX_CANDIDATES } = {}) {
  return classmateScores(events, [], selfEmail, { selfName })
    .filter((s) => s.sharedMeetings >= 1)
    .sort((a, b) => b.sharedMeetings - a.sharedMeetings || a.email.localeCompare(b.email))
    .slice(0, limit)
    .map((s) => s.email);
}

function countsPool(events, emailCounts, selfEmail, selfName) {
  return classmateScores(events, [], selfEmail, { selfName })
    .map((s) => ({ ...s, emails: emailCounts?.[s.email] || 0 }))
    .filter((s) => s.sharedMeetings >= 1 && s.emails >= 1)
    .sort((a, b) => (b.sharedMeetings + b.emails) - (a.sharedMeetings + a.emails) || a.email.localeCompare(b.email));
}

export function topClassmateByCounts(events, emailCounts, selfEmail, { selfName = "" } = {}) {
  const best = countsPool(events, emailCounts, selfEmail, selfName)[0];
  if (!best) throw new DegenerateStatError("no classmate with both shared meetings and emails");
  if (best.sharedMeetings + best.emails < MIN_SCORE) throw new DegenerateStatError(`top classmate score below ${MIN_SCORE}`);
  return best;
}

// Partners in crime, best first: everyone who clears the same bar as the top classmate (search path: both shared
// meetings and emails). The top one is topClassmateByCounts's winner; the next ones are the runners-up on the card.
export function partnersByCounts(events, emailCounts, selfEmail, { selfName = "" } = {}) {
  return countsPool(events, emailCounts, selfEmail, selfName).filter((s) => s.sharedMeetings + s.emails >= MIN_SCORE);
}

// Reference path (every sent header read): the same ranking topClassmate uses.
export function partners(events, sent, selfEmail, { selfName = "" } = {}) {
  return classmateScores(events, sent, selfEmail, { selfName }).filter((s) => s.sharedMeetings + s.emails >= MIN_SCORE);
}

// External domains the user actually dealt with: attended small meetings and sent mail, once per event/message.
export function externalDomains(events, sent) {
  const domains = [];
  for (const e of events) {
    if (!attending(e) || e.allDay || (e.attendees || []).length > MAX_MEETING) continue; // declined or mass invites say nothing about you
    for (const d of new Set(others(e).map((a) => domainOf(a.email)))) domains.push(d);
  }
  for (const m of sent || []) for (const d of new Set(recipients(m).map(domainOf))) domains.push(d);
  return domains.filter(isExternal);
}

// Company placeholders ({company_1..3}) for the copy: the outside companies you actually had meetings with.
export function topCompanies(coffeeEvents) {
  const company = new Map();
  for (const e of coffeeEvents || []) {
    for (const d of new Set(others(e).map((a) => domainOf(a.email)))) {
      if (!isExternal(d)) continue;
      const name = displayCompany(d);
      company.set(name, (company.get(name) || 0) + 1);
    }
  }
  return [...company.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([name]) => name);
}
