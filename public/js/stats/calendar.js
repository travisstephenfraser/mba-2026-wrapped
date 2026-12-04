// Pure calendar stats. All local-time math uses the calendar's IANA time zone, never the browser's.
const HOUR = 3_600_000;
const MIN = 60_000;
// Class = a weekly cadence (same title on >= 4 distinct weeks, 45 min-6 h sessions) that sounds like a class
// and isn't office hours, a meeting, a club/team/board, prep, a meal or the gym. Travis's direction, 2026-12-02;
// word lists widened after the independent audit (team/board/committee series inflated; social/interview/data
// courses were missed).
const COURSE_CODE = /\b[A-Z]{2,8} ?\d{1,3}[A-Z]{0,2}\b/; // COMPSCI 260A, MBA290N, UGBA 10 (case-sensitive)
const ROOM_CODE = /\b[NSCF]\d{3}[A-Z]?\b/; // Haas rooms: N370, C250, S420K
const CAMPUS = /Chou|Cheit|Spieker|Haas|Koret|Jacobs Hall|Wheeler|Dwinelle|Soda|Gateway|Evans|Etcheverry|Sutardja|Li Ka Shing|Stanley|Moffitt|Valley Life/i;
const SUBJECT = /lecture|discussion|section|seminar|\blab\b|\bclass\b|course|recitation|fundamentals|intro(duction)? to|principles|managing|leading|leadership|strategy|finance|accounting|marketing|negotiat|economics|analytics|operations|entrepreneur|innovation|venture|pricing|ethics|management|policy|statistics|microecon|macroecon|\bdata\b|decisions?|problem (solving|finding)|organizational|behavior|communication|valuation|investing|supply chain|product|sector|corporate|responsibility|impact/i;
const NOT_CLASS = /office hours?|\bOH\b|1:1|one[- ]on[- ]one|\bsync\b|stand-?up|meeting|\bclub\b|\bteam\b|\bboard\b|committee|fellows|study group|workstream|\bproject\b|\bweekly\b|\bgym\b|workout|lunch|dinner|breakfast|happy hour|coffee|\bcall\b|\binterview\b|\bprep\b|\bhold\b|\bblock\b|commute|focus time|\bGBM\b|\bsocial\b(?!\s+(sector|impact|responsibility|enterprise|innovation|entrepreneurship|media))|party|info session|visit(ation)?\b|\btour\b|\bpanel\b|reception|webinar|admissions|open house/i;
const MIN_CLASS_WEEKS = 4;
// "Meetings & coffee chats": real meetings with other people, not just 1:1 coffees (Travis's November calendar
// showed group syncs, organizer-only invites, booking-tool copies and HSA bookings were all being missed).
const MEETING_TITLE = /\b(meeting|sync|check[- ]?in|1:1|one[- ]on[- ]one|chat|call|conversation|interview|coaching|onboarding|catch[- ]?up|coffee|intro|office hours|mentor|advising|stand-?up|debrief|kickoff)\b|<>|\bw\/|\bwith\b|['’]s?\s+schedule\s*\(/i;
const NOT_MEETING = /fireside|webinar|\bpanel\b|info session|keynote|speaker|lecture|tailgate|party|happy hour|reception|\bgame\b|concert|flight|\bgym\b|workout|focus|commute|\bhold\b|\bblock\b|\bstudy\b|out of office|\booo\b|group chat|town hall|leading at the edge/i;
const MAX_MEETING_PEOPLE = 25; // more than this is an event, not a meeting

const r1 = (x) => Math.round(x * 10) / 10;
const dur = (e) => new Date(e.end) - new Date(e.start);

const norm = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, " ");

// The user is plausibly there: not declined, and not an invite they never answered (unless they organized it).
// Not declined and not an unanswered invite: enough for class feeds and Partiful feeds.
export function notDeclined(e) {
  if (e.selfResponse === "declined") return false;
  if (e.selfResponse === "needsAction" && !e.organizerSelf) return false;
  return true;
}

// The user's own meeting: also not a no-response event on someone else's or a subscribed calendar.
export function attending(e) {
  if (!notDeclined(e)) return false;
  if (e.selfResponse == null && e.ownCalendar === false && !e.organizerSelf) return false;
  return true;
}

// The same event copied onto several calendars (distinct UIDs) counts once.
function uniq(events) {
  const seen = new Set();
  return events.filter((e) => {
    const k = `${e.start}|${e.end}|${norm(e.summary)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Meetings-like events: timed, attended, 10 min to 4 h (shorter = reminders/due dates, longer = travel/blocks).
export function countable(events) {
  return uniq(events).filter((e) => attending(e) && !e.allDay && dur(e) >= 10 * MIN && dur(e) <= 4 * HOUR);
}

// Total time covered by intervals, overlaps counted once.
function unionMs(events) {
  const iv = events.map((e) => [new Date(e.start).getTime(), new Date(e.end).getTime()]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur = null;
  for (const [s, en] of iv) {
    if (!cur || s > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [s, en];
    } else cur[1] = Math.max(cur[1], en);
  }
  if (cur) total += cur[1] - cur[0];
  return total;
}

const fmtCache = new Map();
// Google can hand back Windows-style zones ("Pacific Standard Time") on events imported from Outlook.
const validZone = (tz) => {
  try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); return true; } catch { return false; }
};
function local(iso, tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }));
  }
  const p = Object.fromEntries(fmtCache.get(tz).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hh: +p.hour, mm: +p.minute, weekday: p.weekday };
}

function mondayOf(dateStr, weekday) {
  const back = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[weekday];
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export const localDateOf = (iso, tz) => local(iso, tz).date;
export function weekKey(iso, tz) {
  const l = local(iso, tz);
  return mondayOf(l.date, l.weekday);
}

function soundsLikeClass(e) {
  const t = e.summary || "";
  const loc = e.location || "";
  return COURSE_CODE.test(t) || ROOM_CODE.test(loc) || ROOM_CODE.test(t) || CAMPUS.test(loc) || SUBJECT.test(t);
}

// Every title that repeats, with whether it counted as class and, if not, why. classEvents and the
// ?debug=1 view both read this, so the debug view explains exactly what the stat did.
export function classDiagnosis(events, tz) {
  const groups = new Map();
  const base = uniq(events).filter((e) => notDeclined(e) && !e.allDay && dur(e) > 0); // bCourses feeds count
  for (const e of base) {
    const key = norm(e.summary);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const out = [];
  for (const all of groups.values()) {
    if (all.length < 2) continue;
    const g = all.filter((e) => dur(e) / MIN >= 45 && dur(e) / MIN <= 360);
    const weeks = new Set(g.map((e) => weekKey(e.start, tz))).size;
    let reason = "counted";
    if (NOT_CLASS.test(all[0].summary)) reason = "not a class (office hours, meeting, club, team, board, prep, meal, gym…)";
    else if (g.length === 0) reason = "sessions aren't 45 min–6 h";
    else if (!g.some(soundsLikeClass)) reason = "doesn't sound like a class (no course code, room, building, or subject word)";
    else if (weeks < MIN_CLASS_WEEKS) reason = `only ${weeks} weeks (needs ${MIN_CLASS_WEEKS})`;
    const counted = reason === "counted";
    out.push({ title: all[0].summary, sessions: g.length, weeks, hours: r1(g.reduce((s, e) => s + dur(e), 0) / HOUR),
      counted, reason, events: counted ? g : all });
  }
  return out.sort((a, b) => (b.counted - a.counted) || (b.sessions - a.sessions));
}

export function classEvents(events, tz) {
  // Two counted series in the same slot (bCourses feed + your own copy, different titles) count once.
  const seen = new Set();
  return classDiagnosis(events, tz).filter((g) => g.counted).flatMap((g) => g.events).filter((e) => {
    const k = `${e.start}|${e.end}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function classHours(events, tz) {
  return r1(classEvents(events, tz).reduce((s, e) => s + dur(e), 0) / HOUR);
}

export function meetingHours(events, tz) {
  return r1(unionMs(countable(events)) / HOUR);
}

// Attended, 10 min-4 h, not class/Partiful/an event/a personal block, and involving other people: listed
// attendees (<= 25), someone else organized it, or the title says it's a meeting.
export function coffeeChats(events, tz) {
  const classSlots = new Set(classEvents(events, tz).map((e) => `${e.start}|${e.end}`));
  const hits = countable(events).filter((e) => {
    const t = e.summary || "";
    if (classSlots.has(`${e.start}|${e.end}`) || isPartiful(e) || NOT_MEETING.test(t)) return false;
    const others = (e.attendees || []).filter((a) => !a.self && !a.resource);
    if (others.length > MAX_MEETING_PEOPLE) return false;
    return others.length >= 1 || e.organizerSelf === false || MEETING_TITLE.test(t);
  });
  return { count: hits.length, events: hits };
}

// An event that runs past Monday midnight (local) belongs to two weeks. Countable events are at most 4 h, so there is
// at most one boundary; find its minute by binary search instead of formatting every minute.
function splitAtWeek(e, tz) {
  const a = Date.parse(e.start), b = Date.parse(e.end);
  const first = weekKey(e.start, tz);
  if (weekKey(new Date(b - 1).toISOString(), tz) === first) return [[first, e]];
  let lo = a, hi = b - 1; // weekKey(lo) is first, weekKey(hi) is not
  while (hi - lo > 60000) {
    const mid = lo + Math.max(60000, Math.floor((hi - lo) / 120000) * 60000); // always moves: lo < mid < hi
    if (weekKey(new Date(mid).toISOString(), tz) === first) lo = mid; else hi = mid;
  }
  const cut = new Date(Math.ceil(hi / 60000) * 60000).toISOString();
  return [[first, { ...e, end: cut }], [weekKey(cut, tz), { ...e, start: cut }]];
}

export function busiestWeek(events, tz) {
  const weeks = new Map();
  for (const e of countable(events)) {
    for (const [wk, part] of splitAtWeek(e, tz)) {
      if (!weeks.has(wk)) weeks.set(wk, []);
      weeks.get(wk).push(part);
    }
  }
  let best = null;
  for (const [weekOf, evs] of weeks) {
    const ms = unionMs(evs);
    if (!best || ms > best.ms) best = { weekOf, ms };
  }
  return best ? { hours: r1(best.ms / HOUR), weekOf: best.weekOf } : null;
}

export function latestNight(events, tz) {
  let best = null;
  for (const e of countable(events)) {
    // Your own event abroad is judged in its zone; someone else's invite in yours (its zone is the organizer's).
    const l = local(e.end, e.organizerSelf && e.timeZone && validZone(e.timeZone) ? e.timeZone : tz);
    const score = (l.hh * 60 + l.mm - 300 + 1440) % 1440; // minutes since 05:00
    if (!best || score > best.score) best = { score, l };
  }
  if (!best) return null;
  const pad = (x) => String(x).padStart(2, "0");
  return { endLocal: `${pad(best.l.hh)}:${pad(best.l.mm)}`, date: best.l.date };
}

export function b2bStreak(events, tz) {
  const byDay = new Map();
  for (const e of countable(events)) {
    const d = local(e.start, tz).date;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  }
  let best = 0;
  for (const day of byDay.values()) {
    day.sort((a, b) => new Date(a.start) - new Date(b.start));
    let run = 1;
    let end = new Date(day[0].end);
    best = Math.max(best, 1);
    for (let i = 1; i < day.length; i++) {
      const s = new Date(day[i].start);
      if (s < end) {
        end = new Date(Math.max(end, new Date(day[i].end))); // overlap = same slot, not another meeting
      } else if (s - end <= 10 * MIN) {
        run += 1;
        end = new Date(Math.max(end, new Date(day[i].end)));
      } else {
        run = 1;
        end = new Date(day[i].end);
      }
      best = Math.max(best, run);
    }
  }
  return best;
}

const PARTIFUL_LINK = /partiful\.com\/e\//i;
const PARTIFUL_WORD = /partiful/i;

// Partiful has no API; its events show up on Google Calendar with an RSVP link. Descriptions are only
// pattern-tested here and never leave the browser. Parties can be all-day or long, so no 4 h cap.
// No "hosted" count: "Add to calendar" from Partiful makes the user the organizer of their copy,
// so organizer.self can't tell a party you threw from one you saved (54 vs ~2 on Travis's account).
const PARTIFUL_NOT = /planning|\bsync\b|meeting/i;

export function isPartiful(e) {
  if (!notDeclined(e)) return false; // Partiful's own feed is a subscribed calendar of your invites
  if (PARTIFUL_LINK.test(e.description || "")) return true;
  const word = PARTIFUL_WORD.test(e.summary || "") || PARTIFUL_WORD.test(e.location || "");
  return word && !PARTIFUL_NOT.test(e.summary || "");
}

export function partifulEvents(events) {
  return { events: uniq(events).filter(isPartiful).length };
}
