// People-derived stats. Guards throw DegenerateStatError so a bad stat drops its card instead of lying.
import { INTERNAL_RE, bucketFor, domainOf, isExternal, displayCompany } from "./domains.js";

export class DegenerateStatError extends Error {}

export const LIST_RE = /^(no-?reply|mba|ewmba|haas|announce|info|admin|students?|class|program)[\w.-]*@|-(list|all|students|class)@/i;
const MAX_MEETING = 8;
const MAX_RECIPIENTS = 20;

const others = (e) => (e.attendees || []).filter((a) => !a.self && !a.resource);
const recipients = (m) => [...(m.to || []), ...(m.cc || [])].map((x) => x.toLowerCase());

// All eligible classmates, best first. topClassmate takes the head; the debug view shows the top 5.
export function classmateScores(events, sent, selfEmail) {
  const me = selfEmail.toLowerCase();
  const score = new Map();
  const bump = (email, key) => {
    const s = score.get(email) || { email, name: null, sharedMeetings: 0, emails: 0 };
    s[key] += 1;
    score.set(email, s);
  };
  const eligible = (email) => INTERNAL_RE.test(domainOf(email)) && email !== me && !LIST_RE.test(email);

  for (const e of events) {
    if (e.selfResponse === "declined" || (e.attendees || []).length > MAX_MEETING) continue;
    for (const a of others(e)) {
      const email = a.email.toLowerCase();
      if (eligible(email)) bump(email, "sharedMeetings");
    }
  }
  for (const m of sent || []) {
    const rs = recipients(m);
    if (rs.length > MAX_RECIPIENTS) continue;
    for (const email of new Set(rs)) if (eligible(email)) bump(email, "emails");
  }

  return [...score.values()].sort((a, b) => (b.sharedMeetings + b.emails) - (a.sharedMeetings + a.emails));
}

export function topClassmate(events, sent, selfEmail) {
  const me = selfEmail.toLowerCase();
  const best = classmateScores(events, sent, selfEmail)[0] || null;
  if (!best) throw new DegenerateStatError("no classmate candidates");
  if (best.email === me || LIST_RE.test(best.email)) throw new DegenerateStatError(`degenerate winner ${best.email}`);
  return best;
}

export function careerGenre(events, sent, coffeeEvents) {
  const domains = [];
  for (const e of events) for (const a of others(e)) domains.push(domainOf(a.email));
  for (const m of sent || []) for (const r of recipients(m)) domains.push(domainOf(r));
  const ext = domains.filter(isExternal);
  if (ext.length === 0) throw new DegenerateStatError("no external domains");

  const counts = { consulting: 0, tech: 0, finance: 0, other: 0 };
  for (const d of ext) counts[bucketFor(d)] += 1;
  const [genre, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];

  const company = new Map();
  for (const e of coffeeEvents || []) {
    for (const a of others(e)) {
      const d = domainOf(a.email);
      if (!isExternal(d)) continue;
      const name = displayCompany(d);
      company.set(name, (company.get(name) || 0) + 1);
    }
  }
  const topCompanies = [...company.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
  return { genre, share: Math.round((n / ext.length) * 100) / 100, topCompanies };
}
