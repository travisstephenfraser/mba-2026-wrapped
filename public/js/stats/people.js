// People-derived stats. Guards throw DegenerateStatError so a bad stat drops its card instead of lying.
import { INTERNAL_RE, bucketFor, domainOf, isExternal, displayCompany } from "./domains.js";
import { attending } from "./calendar.js";

export class DegenerateStatError extends Error {}

// Lists, groups, and bots: keyword-led local parts, any hyphenated local part, any lists.* domain.
export const LIST_RE = /^(no-?reply|mba|ewmba|ftmba|haas|announce|info|admin|students?|class|program|cohort|club|board|team|office|admissions|staff|council|events?|news|digest|career|calendar|bcourses|group)[\w.-]*@|-(list|all|students|class)@/i;
const LIST_WORDS = /cohort|club|board|noreply|no-reply|bcourses|ftmba|ewmba|announce|digest|newsletter|admissions|council/i;
const MAX_MEETING = 8;
const MAX_RECIPIENTS = 20;
const MIN_SCORE = 3;
const MIN_GENRE_SHARE = 0.15;

const others = (e) => (e.attendees || []).filter((a) => !a.self && !a.resource);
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

function firstNameFrom(displayName) {
  const w = String(displayName || "").trim().split(/\s+/)[0];
  return w && /^[A-Za-zÀ-ÿ'’-]+$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : null;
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
  const eligible = (email) => INTERNAL_RE.test(domainOf(email)) && !isSelfAlias(email, me, selfName) && !isListAddress(email);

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

export function careerGenre(events, sent, coffeeEvents) {
  const ext = externalDomains(events, sent);
  if (ext.length === 0) throw new DegenerateStatError("no external domains");

  const counts = { consulting: 0, tech: 0, finance: 0 };
  for (const d of ext) {
    const b = bucketFor(d);
    if (b in counts) counts[b] += 1;
  }
  const [genre, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const share = Math.round((n / ext.length) * 100) / 100;
  if (share < MIN_GENRE_SHARE) throw new DegenerateStatError(`no clear career genre (top named share ${share})`);

  const company = new Map();
  for (const e of coffeeEvents || []) {
    for (const d of new Set(others(e).map((a) => domainOf(a.email)))) {
      if (!isExternal(d)) continue;
      const name = displayCompany(d);
      company.set(name, (company.get(name) || 0) + 1);
    }
  }
  const topCompanies = [...company.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([name]) => name);
  return { genre, share, topCompanies };
}
