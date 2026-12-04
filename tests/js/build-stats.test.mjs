import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStats, EMAIL_RE } from "../../public/js/stats/index.js";
import { ev, who } from "./fixtures/events.mjs";

const ME = "me@berkeley.edu";
const base = { selfEmail: ME, firstName: "Travis", tz: "America/Los_Angeles", cohort: "Gold" };
const at = (d, h, mins, extra = {}) => ev({ start: `2026-03-${d}T${h}:00:00-08:00`, end: new Date(Date.parse(`2026-03-${d}T${h}:00:00-08:00`) + mins * 60000).toISOString(), ...extra });

function fixture() {
  return [
    ...["02", "09", "16", "23"].map((d) => at(d, "09", 90, { summary: "MBA 205 Leading People", recurring: true })),
    at("03", "10", 30, { summary: "Coffee w/ a@mckinsey.com", attendees: [who("a@mckinsey.com")] }),
    at("04", "11", 60, { summary: "Case prep", attendees: [who("ana.lee@berkeley.edu"), who("b@bain.com")] }),
    at("05", "12", 30, { summary: "Catch up", attendees: [who("ana.lee@berkeley.edu")] }),
  ];
}
const sent = [{ date: "2026-03-01T00:00:00Z", to: ["ana.lee@berkeley.edu"], cc: [] }];

test("public stats carry no emails, company domains, or classmate name outside titles", () => {
  const r = buildStats({ ...base, events: fixture(), sent });
  const { titles, ...rest } = r.public;
  const s = JSON.stringify(r.public);
  assert.equal(EMAIL_RE.test(s), false);
  assert.equal(/mckinsey\.com|bain\.com/.test(JSON.stringify(rest)), false);
  assert.equal(/Ana/i.test(JSON.stringify(rest)), false);
  assert.ok(titles.includes("Coffee w/"));
  assert.equal(r.private.top_classmate, "Ana");
  assert.deepEqual([r.private.company_1, r.private.company_2].sort(), ["Bain", "McKinsey"]);
});

test("titles are deduped and capped at 300", () => {
  const events = Array.from({ length: 400 }, (_, i) => at("10", "09", 30, { summary: `Thing ${i % 350}` }));
  const r = buildStats({ ...base, events, sent: [] });
  assert.equal(r.public.titles.length, 300);
  assert.equal(new Set(r.public.titles).size, 300);
});

test("declined events contribute no titles", () => {
  const r = buildStats({ ...base, events: [at("10", "09", 30, { summary: "Skipped thing", selfResponse: "declined" })], sent: [] });
  assert.deepEqual(r.public.titles, []);
});

test("no classes means class_hours is absent and recorded as dropped", () => {
  const events = fixture().filter((e) => !e.recurring);
  const r = buildStats({ ...base, events, sent });
  assert.equal("class_hours" in r.public, false);
  assert.ok(r.dropped.some((d) => d.card === "class_hours"));
});

test("sent=null drops top_classmate but keeps career_genre", () => {
  const r = buildStats({ ...base, events: fixture(), sent: null });
  assert.equal("top_classmate" in r.public, false);
  assert.deepEqual(r.dropped.find((d) => d.card === "top_classmate"), { card: "top_classmate", reason: "gmail_not_granted" });
  assert.ok(r.public.career_genre);
  assert.equal(r.public.totals.sent_emails, null);
});

test("public stats use snake_case shapes the copy API expects", () => {
  const r = buildStats({ ...base, events: fixture(), sent });
  assert.equal(r.public.class_hours, 6.0);
  assert.equal(r.public.coffee_chats, 3);
  assert.deepEqual(Object.keys(r.public.busiest_week).sort(), ["hours", "week_of"]);
  assert.deepEqual(Object.keys(r.public.latest_night).sort(), ["date", "end_local"]);
  assert.equal(typeof r.public.career_genre.share_pct, "number");
  assert.equal(r.public.cohort, "Gold");
});

test("partiful counts go public but descriptions never do", () => {
  const p = at("20", "20", 120, { summary: "Pregame" });
  p.description = "SECRET-DESC details at https://partiful.com/e/EXAMPLEaaaa1111bbbb";
  p.organizerSelf = true;
  const r = buildStats({ ...base, events: [...fixture(), p], sent });
  assert.deepEqual(r.public.partiful, { events: 1 });
  assert.equal(JSON.stringify(r.public).includes("SECRET-DESC"), false);
  assert.equal(JSON.stringify(r.public).includes("partiful.com"), false);
});

test("no partiful events means the card is dropped", () => {
  const r = buildStats({ ...base, events: fixture(), sent });
  assert.equal("partiful" in r.public, false);
  assert.ok(r.dropped.some((d) => d.card === "partiful"));
});

test("jargon counts go public from subjects and titles; subject text never does", () => {
  const s = [{ date: "2026-03-01T00:00:00Z", to: ["ana.lee@berkeley.edu"], cc: [], subject: "SECRET-SUBJ circle back" },
    { date: "2026-03-02T00:00:00Z", to: ["ana.lee@berkeley.edu"], cc: [], subject: "circling back again" }];
  const r = buildStats({ ...base, events: fixture(), sent: s });
  assert.deepEqual(r.public.jargon.top.find((t) => t.phrase === "circle back"), { phrase: "circle back", count: 2 });
  assert.equal(JSON.stringify(r.public).includes("SECRET-SUBJ"), false);
});

test("calendar titles alone can carry the jargon card when gmail isn't granted", () => {
  const evs = [...fixture(), at("12", "15", 30, { summary: "Quick sync" }), at("13", "15", 30, { summary: "Touch base" }), at("14", "15", 30, { summary: "Touch base" })];
  const r = buildStats({ ...base, events: evs, sent: null });
  assert.deepEqual(r.public.jargon.top[0], { phrase: "touch base", count: 2 });
});

test("no jargon drops the card", () => {
  const r = buildStats({ ...base, events: fixture().map((e) => ({ ...e, summary: "MBA 205" })), sent: [] });
  assert.equal("jargon" in r.public, false);
  assert.ok(r.dropped.some((d) => d.card === "jargon"));
});

test("an incomplete Gmail read drops email-based cards with an honest reason", () => {
  const r = buildStats({ ...base, events: fixture(), sent, sentIncomplete: true });
  assert.equal("top_classmate" in r.public, false);
  assert.deepEqual(r.dropped.find((d) => d.card === "top_classmate"), { card: "top_classmate", reason: "gmail_incomplete" });
  assert.equal(r.public.totals.sent_emails, null);
});

// Partners in crime, clique, wackiest event (synthetic names only).
const people = ["ana.lee@berkeley.edu", "bo.kim@berkeley.edu", "cy.diaz@berkeley.edu"];
const crewFixture = () => [
  ...fixture(),
  at("16", "18", 60, { summary: "Strategy project sync", attendees: people.map(who) }),
  at("17", "18", 60, { summary: "Group project deck review", attendees: people.map(who) }),
  at("18", "18", 60, { summary: "Project crunch", attendees: people.map(who) }),
  at("19", "12", 30, { summary: "Coffee", attendees: [who("bo.kim@berkeley.edu")] }),
  at("20", "19", 120, { summary: "Goat yoga 🐐", organizerSelf: true }),
  at("21", "19", 120, { summary: "Murder mystery w/ Dana Park" }),
];
const crewSent = [...sent, ...people.flatMap((p) => [1, 2].map(() => ({ date: "2026-03-01T00:00:00Z", to: [p], cc: [] })))];

test("partners in crime: the top one gets a meeting vibe and runners-up are named locally, never sent", () => {
  const r = buildStats({ ...base, events: crewFixture(), sent: crewSent });
  const t = r.public.top_classmate;
  assert.equal(r.private.top_classmate, "Ana");
  assert.equal(t.vibe, "group_project");
  assert.equal(t.also.length, 2);
  assert.ok(t.also.every((p) => typeof p.vibe === "string" && p.shared_meetings >= 1));
  assert.deepEqual(r.private.also_partners, ["Bo", "Cy"]);
  assert.equal(/Ana|Bo\b|Cy\b|lee|kim|diaz/i.test(JSON.stringify({ ...r.public, titles: [] })), false);
});

test("partners in crime on the search path take runners-up from the same both-signals pool", () => {
  const gmail = { candidateEmails: { "ana.lee@berkeley.edu": 5, "bo.kim@berkeley.edu": 1, "cy.diaz@berkeley.edu": 0 },
    phraseThreads: {}, sentThreadTotal: 0, sentTotal: 9, sample: [], failed: [] };
  const r = buildStats({ ...base, events: crewFixture(), gmail });
  assert.equal(r.private.top_classmate, "Ana");
  assert.deepEqual(r.private.also_partners, ["Bo"], "Cy has no emails, so isn't a partner on the search path");
  assert.equal(r.public.top_classmate.also.length, 1);
});

test("clique: counts and vibe go public, names stay private", () => {
  const r = buildStats({ ...base, events: crewFixture(), sent: crewSent });
  assert.deepEqual(r.public.clique, { size: 3, gatherings: 3, vibe: "group_project" });
  assert.deepEqual(r.private.clique, ["Ana", "Bo", "Cy"]);
});

test("clique works without Gmail and drops with a reason when no group meets often", () => {
  assert.ok(buildStats({ ...base, events: crewFixture(), sent: null }).public.clique);
  const r = buildStats({ ...base, events: fixture(), sent });
  assert.equal("clique" in r.public, false);
  assert.ok(r.dropped.some((d) => d.card === "clique"));
});

test("wacky event is opt-in: off by default, nothing is shortlisted or sent", () => {
  const r = buildStats({ ...base, events: crewFixture(), sent: crewSent });
  assert.equal("wacky_event" in r.public, false);
  assert.deepEqual(r.dropped.find((d) => d.card === "wacky_event"), { card: "wacky_event", reason: "not_opted_in" });
});

test("wacky event: a scrubbed shortlist goes public, with names stripped", () => {
  const r = buildStats({ ...base, events: crewFixture(), sent: crewSent, includeWacky: true });
  assert.deepEqual(r.public.wacky_event.candidates, ["Goat yoga 🐐", "Murder mystery"]);
  assert.equal(JSON.stringify(r.public.wacky_event).includes("Dana"), false);
  const none = buildStats({ ...base, events: fixture(), sent, includeWacky: true });
  assert.equal("wacky_event" in none.public, false);
  assert.ok(none.dropped.some((d) => d.card === "wacky_event"));
});

test("a runner-up partner needs at least two shared meetings, not just a meeting and a couple of emails", () => {
  // Dee outranks Bo and Cy on emails but shares only one meeting; Ana stays the clear top classmate.
  const gmail = { candidateEmails: { "ana.lee@berkeley.edu": 50, "bo.kim@berkeley.edu": 1, "cy.diaz@berkeley.edu": 1, "dee.ray@berkeley.edu": 20 },
    phraseThreads: {}, sentThreadTotal: 0, sentTotal: 9, sample: [], failed: [] };
  const events = [...crewFixture(), at("22", "12", 30, { summary: "Coffee", attendees: [who("dee.ray@berkeley.edu")] })];
  const r = buildStats({ ...base, events, gmail });
  assert.equal(r.private.top_classmate, "Ana");
  assert.deepEqual(r.private.also_partners, ["Bo", "Cy"], "one shared meeting is not enough, however many emails");
  assert.ok(r.public.top_classmate.also.every((p) => p.shared_meetings >= 2));
});
