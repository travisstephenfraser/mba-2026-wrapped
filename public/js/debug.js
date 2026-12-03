// ?debug=1 calibration view. Renders the user's own events in their own browser; nothing here is posted.
import { countable, classEvents, classDiagnosis, coffeeChats, busiestWeek, localDateOf, weekKey, isPartiful } from "./stats/calendar.js";
import { classmateScores, externalDomains } from "./stats/people.js";
import { classifyDomain } from "./stats/domains.js";
import { jargonCounts } from "./stats/jargon.js";
import { jargonTexts } from "./stats/index.js";

const HOUR = 3_600_000;
const r1 = (x) => Math.round(x * 10) / 10;
const hours = (e) => r1((new Date(e.end) - new Date(e.start)) / HOUR);
const row = (e, tz) => ({ date: localDateOf(e.start, tz), summary: e.summary, hours: hours(e) });

export function calibrationReport({ events, sent, selfEmail, tz, dropped }) {
  const classByMonth = {};
  for (const e of classEvents(events, tz)) {
    const m = localDateOf(e.start, tz).slice(0, 7);
    classByMonth[m] ??= { hours: 0, events: [] };
    classByMonth[m].events.push(row(e, tz));
    classByMonth[m].hours = r1(classByMonth[m].hours + hours(e));
  }
  const coffeeByMonth = {};
  for (const e of coffeeChats(events, tz).events) {
    const m = localDateOf(e.start, tz).slice(0, 7);
    coffeeByMonth[m] ??= { count: 0, events: [] };
    coffeeByMonth[m].count += 1;
    coffeeByMonth[m].events.push(row(e, tz));
  }
  const bw = busiestWeek(events, tz);
  const weekEvents = bw ? countable(events).filter((e) => weekKey(e.start, tz) === bw.weekOf).map((e) => row(e, tz)) : [];
  const byTitle = (list) => {
    const m = new Map();
    for (const e of list) m.set(e.summary, (m.get(e.summary) || 0) + 1);
    return [...m.entries()].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  };
  const coffeeByTitle = byTitle(coffeeChats(events, tz).events);
  const partifulByTitle = byTitle(events.filter(isPartiful));
  const diagnosis = classDiagnosis(events, tz).map(({ events: _e, ...g }) => g);
  let candidates = [];
  try { candidates = classmateScores(events, sent || [], selfEmail).slice(0, 5); } catch { /* shown as empty */ }
  const jargon = jargonCounts(jargonTexts(events, sent));
  const dCount = new Map();
  for (const d of externalDomains(events, sent)) dCount.set(d, (dCount.get(d) || 0) + 1);
  const domains = [...dCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20)
    .map(([domain, count]) => ({ domain, count, ...classifyDomain(domain) }));
  return { domains, jargon, classByMonth, coffeeByMonth, coffeeByTitle, partifulByTitle, classDiagnosis: diagnosis,
    busiestWeek: bw ? { ...bw, events: weekEvents } : null, candidates, dropped };
}

function el(tag, text) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  return n;
}

function table(headers, rows) {
  const t = el("table");
  const hr = el("tr");
  headers.forEach((h) => hr.append(el("th", h)));
  t.append(hr);
  for (const r of rows) {
    const tr = el("tr");
    r.forEach((c) => tr.append(el("td", String(c))));
    t.append(tr);
  }
  return t;
}

export function renderDebug(root, report, onContinue) {
  const wrap = el("section");
  wrap.className = "debug";
  wrap.append(el("h1", "Calibration view (local only, never sent)"));
  const go = el("button", "Show my wrap →");
  go.className = "btn share";
  go.onclick = onContinue;
  wrap.append(go);

  if (report.gmailDiag?.listed !== undefined) {
    const g = report.gmailDiag;
    const fmtCounts = (o) => Object.entries(o || {}).map(([k, n]) => `${k}×${n}`).join(", ") || "none";
    wrap.append(el("h2", "Gmail read"), table(["listed", "read", "failed", "retries", "error statuses", "Google reasons"],
      [[g.listed, g.read, g.failed, g.retries, fmtCounts(g.statuses), fmtCounts(g.reasons)]]));
  }
  wrap.append(el("h2", "Dropped cards"), table(["card", "reason"], report.dropped.map((d) => [d.card, d.reason])));
  wrap.append(el("h2", "Class check: every repeated title"),
    table(["title", "counted?", "sessions", "weeks", "hours", "why"],
      report.classDiagnosis.map((g) => [g.title, g.counted ? "yes" : "no", g.sessions, g.weeks, g.hours, g.reason])));
  wrap.append(el("h2", "Coffee chats & meetings by title"), table(["title", "count"], report.coffeeByTitle.map((r) => [r.title, r.count])));
  wrap.append(el("h2", "Business-speak (email subjects + calendar titles)"), table(["phrase", "count"], report.jargon.map((r) => [r.phrase, r.count])));
  wrap.append(el("h2", "Top outside domains (career genre input)"),
    table(["domain", "count", "bucket", "how"], report.domains.map((d) => [d.domain, d.count, d.bucket, d.via])));
  wrap.append(el("h2", "Partiful events by title"), table(["title", "count"], report.partifulByTitle.map((r) => [r.title, r.count])));
  wrap.append(el("h2", "Class hours by month"),
    table(["month", "hours", "events"], Object.entries(report.classByMonth).sort().map(([m, v]) => [m, v.hours, v.events.length])));
  for (const [m, v] of Object.entries(report.classByMonth).sort()) {
    const d = el("details");
    d.append(el("summary", `${m}: ${v.hours} h`), table(["date", "event", "hours"], v.events.map((e) => [e.date, e.summary, e.hours])));
    wrap.append(d);
  }
  wrap.append(el("h2", "Coffee chats & meetings by month"),
    table(["month", "count"], Object.entries(report.coffeeByMonth).sort().map(([m, v]) => [m, v.count])));
  for (const [m, v] of Object.entries(report.coffeeByMonth).sort()) {
    const d = el("details");
    d.append(el("summary", `${m}: ${v.count}`), table(["date", "event", "hours"], v.events.map((e) => [e.date, e.summary, e.hours])));
    wrap.append(d);
  }
  if (report.busiestWeek) {
    wrap.append(el("h2", `Busiest week: ${report.busiestWeek.weekOf} (${report.busiestWeek.hours} h)`),
      table(["date", "event", "hours"], report.busiestWeek.events.map((e) => [e.date, e.summary, e.hours])));
  }
  wrap.append(el("h2", "Top classmate candidates"),
    table(["email", "small meetings", "emails"], report.candidates.map((c) => [c.email, c.sharedMeetings, c.emails])));
  root.replaceChildren(wrap);
}
