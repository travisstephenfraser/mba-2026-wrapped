// Pure calendar stats. All local-time math uses the calendar's IANA time zone, never the browser's.
const HOUR = 3_600_000;
const MIN = 60_000;
// Class = a weekly cadence (same title on >= 4 distinct weeks, 45 min-4 h sessions) that sounds like a class
// and isn't office hours, a meeting, a club, prep, a meal or the gym. Travis's direction, 2026-12-02.
const COURSE_CODE = /\b[A-Z]{2,8} ?\d{1,3}[A-Z]{0,2}\b/; // COMPSCI 260A, MBA290N, UGBA 10 (case-sensitive)
const ROOM_CODE = /\b[NSCF]\d{3}[A-Z]?\b/; // Haas rooms: N370, C250, S420K
const CAMPUS = /Chou|Cheit|Spieker|Haas|Koret|Jacobs Hall|Wheeler|Dwinelle|Soda|Gateway|Evans|Etcheverry|Sutardja|Li Ka Shing|Stanley|Moffitt|Valley Life/i;
const SUBJECT = /lecture|discussion|section|seminar|\blab\b|\bclass\b|course|recitation|fundamentals|intro(duction)? to|principles|managing|leading|leadership|strategy|finance|accounting|marketing|negotiat|economics|analytics|operations|entrepreneur|innovation|venture|pricing|ethics|management|policy|statistics|microecon|macroecon/i;
const NOT_CLASS = /office hours?|\bOH\b|1:1|one[- ]on[- ]one|\bsync\b|stand-?up|meeting|\bclub\b|\bgym\b|workout|lunch|dinner|breakfast|happy hour|coffee|\bcall\b|interview|\bprep\b|\bhold\b|\bblock\b|commute|focus time|\bGBM\b|social|party|info session|visit(ation)?\b|\btour\b|\bpanel\b|reception|webinar|admissions|open house/i;
const MIN_CLASS_WEEKS = 4;
const COFFEE_TITLE = /coffee|chat|catch ?up/i;

const r1 = (x) => Math.round(x * 10) / 10;
const dur = (e) => new Date(e.end) - new Date(e.start);

export function countable(events) {
  return events.filter((e) => !e.allDay && e.selfResponse !== "declined" && dur(e) > 0 && dur(e) <= 4 * HOUR);
}

const fmtCache = new Map();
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
  for (const e of countable(events)) {
    const key = String(e.summary || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const out = [];
  for (const all of groups.values()) {
    if (all.length < 2) continue;
    const g = all.filter((e) => dur(e) / MIN >= 45 && dur(e) / MIN <= 240);
    const weeks = new Set(g.map((e) => weekKey(e.start, tz))).size;
    let reason = "counted";
    if (NOT_CLASS.test(all[0].summary)) reason = "not a class (office hours, meeting, club, prep, meal, gym…)";
    else if (g.length === 0) reason = "sessions aren't 45 min–4 h";
    else if (!g.some(soundsLikeClass)) reason = "doesn't sound like a class (no course code, room, building, or subject word)";
    else if (weeks < MIN_CLASS_WEEKS) reason = `only ${weeks} weeks (needs ${MIN_CLASS_WEEKS})`;
    const counted = reason === "counted";
    out.push({ title: all[0].summary, sessions: g.length, weeks, hours: r1(g.reduce((s, e) => s + dur(e), 0) / HOUR),
      counted, reason, events: counted ? g : all });
  }
  return out.sort((a, b) => (b.counted - a.counted) || (b.sessions - a.sessions));
}

export function classEvents(events, tz) {
  return classDiagnosis(events, tz).filter((g) => g.counted).flatMap((g) => g.events);
}

export function classHours(events, tz) {
  return r1(classEvents(events, tz).reduce((s, e) => s + dur(e), 0) / HOUR);
}

export function meetingHours(events, tz) {
  return r1(countable(events).reduce((s, e) => s + dur(e), 0) / HOUR);
}

export function coffeeChats(events, tz) {
  const hits = countable(events).filter((e) => {
    const m = dur(e) / MIN;
    if (m < 15 || m > 45) return false;
    const others = (e.attendees || []).filter((a) => !a.self && !a.resource);
    return others.length === 1 || COFFEE_TITLE.test(e.summary || "");
  });
  return { count: hits.length, events: hits };
}

export function busiestWeek(events, tz) {
  const weeks = new Map();
  for (const e of countable(events)) {
    const l = local(e.start, tz);
    const wk = mondayOf(l.date, l.weekday);
    weeks.set(wk, (weeks.get(wk) || 0) + dur(e));
  }
  let best = null;
  for (const [weekOf, ms] of weeks) if (!best || ms > best.ms) best = { weekOf, ms };
  return best ? { hours: r1(best.ms / HOUR), weekOf: best.weekOf } : null;
}

export function latestNight(events, tz) {
  let best = null;
  for (const e of countable(events)) {
    const l = local(e.end, tz);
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
      if (s - end <= 10 * MIN) {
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
export function isPartiful(e) {
  if (e.selfResponse === "declined") return false;
  return PARTIFUL_LINK.test(e.description || "") || PARTIFUL_WORD.test(e.summary || "") || PARTIFUL_WORD.test(e.location || "");
}

export function partifulEvents(events) {
  return { events: events.filter(isPartiful).length };
}
