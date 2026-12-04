// Who you ran with: what kind of meetings you shared with each partner in crime (their "vibe"), and your clique,
// the small group that keeps turning up together in group meetings. Calendar only; names never leave the browser,
// only vibe ids and counts do.
import { attending } from "./calendar.js";
import { eligibleClassmate, firstNameFrom, others, DegenerateStatError, MAX_MEETING } from "./people.js";

// Vibe ids are duplicated in api/_vibes.py (the server validates them and writes copy about them); a test keeps the
// two lists identical. Keep each entry on one line in this exact shape, which that test parses.
export const VIBES = {
  group_project: { partner: "group-project foxhole buddy", crew: "group-project war room" },
  recruiting: { partner: "case-prep sparring partner", crew: "recruiting support group" },
  study: { partner: "study-session co-sufferer", crew: "study-group survivors" },
  club: { partner: "club co-conspirator", crew: "club shadow cabinet" },
  social: { partner: "official plus-one", crew: "party crew" },
  coffee: { partner: "coffee-chat regular", crew: "standing coffee order" },
  mystery: { partner: "co-conspirator in meetings of mysterious purpose", crew: "secret society" },
};

// First match wins, so the most specific kinds come first ("Case prep coffee" is recruiting, not coffee).
const KINDS = [
  ["recruiting", /\bcase (prep|practice|interview|drill)|\bcasing\b|\bmock\b|interview|recruit|resume|superday|behavioral|networking|cover letter/i],
  ["study", /\bstudy\b|\bexam\b|midterm|final exam|\bpsets?\b|problem set|homework|\bhw\b|review session|\bquiz|\bclass\b|lecture|\bsection\b/i],
  ["group_project", /project|\bgroup\b|\bteam\b|deliverable|\bdeck\b|workstream|case comp|presentation|\bpaper\b|\bpitch\b|\bdraft\b|\bmemo\b/i],
  ["club", /\bclub\b|\bboard\b|\bgbm\b|committee|\bexec\b|council|officers?\b|cabinet|\bvps?\b|planning/i],
  ["social", /party|pregame|happy hour|\bdrinks?\b|tailgate|birthday|bday|\btrip\b|\btrek\b|\bbar\b|karaoke|\bsocial\b|partiful|\bwine\b|\bbeers?\b|game night|\bski\b|concert|\bhike\b|trivia|dinner party/i],
  ["coffee", /coffee|\bchat\b|catch[- ]?up|lunch|dinner|breakfast|brunch|boba|\bwalk\b|\btea\b|1:1|one[- ]on[- ]one|check[- ]?in/i],
];

export function meetingKind(title) {
  const t = String(title || "");
  return KINDS.find(([, re]) => re.test(t))?.[0] || null;
}

// The most common kind; ties go to the more specific kind. Nothing recognizable at all is a "mystery".
export function vibeOf(titles) {
  const n = new Map();
  for (const t of titles) {
    const k = meetingKind(t);
    if (k) n.set(k, (n.get(k) || 0) + 1);
  }
  let best = "mystery";
  let top = 0;
  for (const [k] of KINDS) if ((n.get(k) || 0) > top) { best = k; top = n.get(k); }
  return best;
}

// Small meetings you actually attended: the same events classmateScores counts as shared meetings.
const small = (e) => attending(e) && !e.allDay && (e.attendees || []).length <= MAX_MEETING;
const norm = (t) => String(t || "").trim().toLowerCase();

export function sharedMeetingTitles(events, email) {
  const seriesSeen = new Set(); // a weekly series counts once, as it does for the shared-meeting count
  const titles = [];
  for (const e of events) {
    if (!small(e) || !others(e).some((a) => a.email.toLowerCase() === email)) continue;
    if (e.recurring) {
      if (seriesSeen.has(norm(e.summary))) continue;
      seriesSeen.add(norm(e.summary));
    }
    titles.push(e.summary);
  }
  return titles;
}

export const partnerVibe = (events, email) => vibeOf(sharedMeetingTitles(events, email));

export const MIN_GATHERINGS = 3;
export const MAX_CLIQUE = 5; // classmates, not counting you

// Group meetings (you plus at least two classmates, at most MAX_MEETING people). Every meeting counts, including each
// week of a series: a core team that meets weekly is exactly the clique this card is for. Keyed by iCalUID + start, so
// the same meeting copied onto two calendars counts once and two groups' same-titled series stay apart.
function gatherings(events, selfEmail, selfName) {
  const out = new Map();
  const names = new Map();
  for (const e of events) {
    if (!small(e)) continue;
    const crew = new Set();
    for (const a of others(e)) {
      const email = a.email.toLowerCase();
      if (!eligibleClassmate(email, selfEmail, selfName)) continue;
      crew.add(email);
      if (!names.get(email)) names.set(email, firstNameFrom(a.name));
    }
    if (crew.size < 2) continue;
    const key = `${e.iCalUID || norm(e.summary)}|${e.start}`;
    if (!out.has(key)) out.set(key, { title: e.summary, crew });
  }
  return { list: [...out.values()], names };
}

// Greedy: start from the pair seen together most often, then keep adding whoever shows up with the whole group
// most, while the full group still met MIN_GATHERINGS times. Ties break alphabetically, so it's deterministic.
export function clique(events, selfEmail, { selfName = "" } = {}) {
  const { list, names } = gatherings(events, selfEmail, selfName);
  const pairs = new Map();
  for (const g of list) {
    const c = [...g.crew].sort();
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
      const k = `${c[i]}|${c[j]}`;
      pairs.set(k, (pairs.get(k) || 0) + 1);
    }
  }
  let best = null;
  for (const [k, n] of pairs) if (!best || n > best[1] || (n === best[1] && k < best[0])) best = [k, n];
  if (!best || best[1] < MIN_GATHERINGS) throw new DegenerateStatError(`no group met ${MIN_GATHERINGS}+ times`);

  const members = best[0].split("|");
  const together = (ms) => list.filter((g) => ms.every((m) => g.crew.has(m)));
  while (members.length < MAX_CLIQUE) {
    const pool = together(members);
    const counts = new Map();
    for (const g of pool) for (const p of g.crew) if (!members.includes(p)) counts.set(p, (counts.get(p) || 0) + 1);
    let next = null;
    for (const [p, n] of counts) if (!next || n > next[1] || (n === next[1] && p < next[0])) next = [p, n];
    if (!next || next[1] < MIN_GATHERINGS) break;
    members.push(next[0]);
  }
  const met = together(members);
  return {
    members: members.sort().map((email) => ({ email, name: names.get(email) || null })),
    gatherings: met.length,
    vibe: vibeOf(met.map((g) => g.title)),
  };
}
