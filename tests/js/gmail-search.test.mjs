// Search-based Gmail: counts come from Gmail search, and only a recent sample of headers is read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PHRASES, gmailSubjectQuery, jargonCounts, jargonFromCounts } from "../../public/js/stats/jargon.js";
import { fetchGmailSignals, SENT_Q } from "../../public/js/google.js";
import { classmateCandidates, topClassmateByCounts, DegenerateStatError } from "../../public/js/stats/people.js";
import { archetype, ARCHETYPES } from "../../public/js/stats/archetype.js";
import { buildStats } from "../../public/js/stats/index.js";
import { ev, who } from "./fixtures/events.mjs";

const ME = "me@berkeley.edu";
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const noSleep = async () => {};
const at = (d, h, mins, extra = {}) => ev({
  start: `2026-03-${d}T${h}:00:00-08:00`,
  end: new Date(Date.parse(`2026-03-${d}T${h}:00:00-08:00`) + mins * 60000).toISOString(), ...extra,
});

// ---- phrase variants: one list drives both the local pattern and the Gmail search ----

test("GS1: every variant of every phrase is matched by that phrase's local pattern", () => {
  for (const p of PHRASES) {
    for (const v of p.variants) {
      for (const text of [v, `Re: ${v.toUpperCase()}`, `Quick note - ${v}!`]) {
        assert.equal(jargonCounts([text]).some((r) => r.phrase === p.phrase), true, `${p.phrase} ⟵ "${text}"`);
      }
    }
  }
});

test("GS1: the Gmail query ORs every variant as an exact subject phrase", () => {
  const p = PHRASES.find((x) => x.phrase === "circle back");
  const q = gmailSubjectQuery(p);
  assert.match(q, /^\{.*\}$/);
  for (const v of p.variants) assert.ok(q.includes(`subject:"${v}"`), v);
});

test("GS1: variants are exhaustive for inflections people actually write", () => {
  const has = (phrase, ...texts) => {
    for (const t of texts) assert.equal(jargonCounts([t]).some((r) => r.phrase === phrase), true, `${phrase} ⟵ ${t}`);
  };
  has("circle back", "Circling back on the deck", "circled back w/ team", "circleback");
  has("following up", "Follow-up from Tuesday", "Followup", "Following up!", "follow ups");
  has("catch up", "Catch-up?", "catchup", "Catching up soon", "caught up");
  has("looping in", "Looping you in", "loop you in", "looped in Sam");
  has("brainstorm", "Brainstorming session", "brainstormed ideas");
  has("alignment", "Aligned on next steps", "Aligning on Q3");
  has("grab coffee", "Grab a coffee?", "grabbing coffee");
  has("intro", "Intro: Sam <> Ana", "Introduction to Bain", "intros");
  has("urgent", "ASAP please", "Time-sensitive", "URGENT");
  has("per my last email", "As per my previous note", "per my last message");
});

test("GS1: near-misses stay out", () => {
  const none = (phrase, ...texts) => {
    for (const t of texts) assert.equal(jargonCounts([t]).some((r) => r.phrase === phrase), false, `${phrase} ✗ ${t}`);
  };
  none("checking in", "Hotel check-in", "Weekly check-in");
  none("sync", "Asynchronous", "syncopated");
  none("intro", "Introvert club", "intrinsic");
});

test("GS2: jargonFromCounts adds sent-thread counts to calendar titles and drops a template phrase", () => {
  const r = jargonFromCounts({ titleTexts: ["Weekly sync", "Team sync", "Deep dive: pricing"], subjectCounts: { sync: 4, "circle back": 9 }, subjectTotal: 30 });
  assert.deepEqual(r.slice(0, 3), [{ phrase: "circle back", count: 9 }, { phrase: "sync", count: 6 }, { phrase: "deep dive", count: 1 }]);
  const tpl = jargonFromCounts({ titleTexts: [], subjectCounts: { "following up": 29 }, subjectTotal: 30 });
  assert.deepEqual(tpl, []);
});

// ---- Gmail signals ----

function gmailFake({ ids = ["m1", "m2", "m3", "m4", "m5"], threads = 4, phraseHits = {}, toHits = {}, failPhrases = false } = {}) {
  const log = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const q = u.searchParams.get("q") || "";
    log.push({ path: u.pathname, q, pageToken: u.searchParams.get("pageToken") });
    if (u.pathname.endsWith("/messages") && q === SENT_Q) {
      const page = u.searchParams.get("pageToken") ? 1 : 0;
      const half = Math.ceil(ids.length / 2);
      return res(page === 0 ? { messages: ids.slice(0, half).map((id) => ({ id })), nextPageToken: "p2" } : { messages: ids.slice(half).map((id) => ({ id })) });
    }
    if (u.pathname.endsWith("/threads") && q === SENT_Q) return res({ threads: Array.from({ length: threads }, (_, i) => ({ id: `t${i}` })) });
    if (u.pathname.endsWith("/threads") && q.includes("subject:")) {
      if (failPhrases) return res({ error: { errors: [{ reason: "forbidden" }] } }, 403);
      const hit = Object.entries(phraseHits).find(([p]) => q.includes(`subject:"${p}"`));
      return res({ threads: Array.from({ length: hit ? hit[1] : 0 }, (_, i) => ({ id: `x${i}` })) });
    }
    if (u.pathname.endsWith("/messages") && q.includes("to:")) {
      const hit = Object.entries(toHits).find(([e]) => q.includes(`to:${e}`));
      return res({ messages: Array.from({ length: hit ? hit[1] : 0 }, (_, i) => ({ id: `y${i}` })) });
    }
    if (/\/messages\/m\d+$/.test(u.pathname)) {
      return res({ payload: { headers: [{ name: "To", value: "a@bain.com" }, { name: "Subject", value: "Case prep" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetchImpl, log };
}

test("GS3: signals count via search and read only the newest sample of headers", async () => {
  const { fetchImpl, log } = gmailFake({ phraseHits: { "circle back": 3 }, toHits: { "ana.lee@berkeley.edu": 7 } });
  const s = await fetchGmailSignals("tok", { candidates: ["ana.lee@berkeley.edu"], sampleSize: 2, fetchImpl, sleep: noSleep, minIntervalMs: 0 });
  assert.equal(s.sentTotal, 5);
  assert.equal(s.sentThreadTotal, 4);
  assert.equal(s.phraseThreads["circle back"], 3);
  assert.equal(s.phraseThreads.sync, 0);
  assert.equal(Object.keys(s.phraseThreads).length, PHRASES.length);
  assert.deepEqual(s.candidateEmails, { "ana.lee@berkeley.edu": 7 });
  assert.equal(s.sample.length, 2);
  assert.deepEqual(log.filter((l) => /\/messages\/m/.test(l.path)).map((l) => l.path.split("/").pop()), ["m1", "m2"], "newest first");
  const toQ = log.find((l) => l.q.includes("to:"))?.q;
  assert.equal(toQ, `${SENT_Q} {to:ana.lee@berkeley.edu cc:ana.lee@berkeley.edu}`);
  assert.deepEqual(s.failed, []);
});

test("GS3: a failed phrase search marks phrases failed instead of reporting zeros", async () => {
  const { fetchImpl } = gmailFake({ failPhrases: true });
  const s = await fetchGmailSignals("tok", { candidates: [], sampleSize: 2, fetchImpl, sleep: noSleep, minIntervalMs: 0 });
  assert.equal(s.phraseThreads, null);
  assert.deepEqual(s.failed, ["phrases"]);
});

// ---- top classmate: shared meetings AND emails ----

const meetWith = (d, email) => at(d, "10", 30, { summary: "Case prep", attendees: [who(email)] });

test("GS4: candidates are classmates you share meetings with, most meetings first", () => {
  const events = [meetWith("02", "ana.lee@berkeley.edu"), meetWith("03", "ana.lee@berkeley.edu"), meetWith("04", "sam.k@berkeley.edu"), meetWith("05", "x@bain.com")];
  assert.deepEqual(classmateCandidates(events, ME), ["ana.lee@berkeley.edu", "sam.k@berkeley.edu"]);
});

test("GS4: top classmate needs both meetings and emails, and the highest combined score wins", () => {
  const events = [meetWith("02", "ana.lee@berkeley.edu"), meetWith("03", "ana.lee@berkeley.edu"), meetWith("04", "sam.k@berkeley.edu")];
  const t = topClassmateByCounts(events, { "ana.lee@berkeley.edu": 1, "sam.k@berkeley.edu": 9 }, ME);
  assert.equal(t.email, "sam.k@berkeley.edu");
  assert.equal(t.sharedMeetings, 1);
  assert.equal(t.emails, 9);
  assert.throws(() => topClassmateByCounts(events, { "ana.lee@berkeley.edu": 0, "sam.k@berkeley.edu": 0 }, ME), DegenerateStatError);
});

// ---- archetypes ----

test("GS5: five personas, scored from companies and keywords, with a runner-up", () => {
  assert.equal(Object.keys(ARCHETYPES).length, 5);
  const consulting = [...["02", "03", "04"].map((d) => at(d, "10", 30, { summary: "Coffee", attendees: [who(`p${d}@mckinsey.com`)] })),
    at("05", "11", 60, { summary: "Case prep w/ Consulting Club" }), at("06", "11", 60, { summary: "PM interview prep" })];
  const r = archetype({ events: consulting, sample: [] });
  assert.equal(r.genre, "deck_doctor");
  assert.equal(r.runner_up, "roadmap_whisperer");
  assert.ok(r.share_pct > 50 && r.share_pct <= 100);
});

test("GS5: startup domains and founder keywords point to the Garage Genius; .org to the World Fixer", () => {
  const founder = [at("02", "10", 30, { summary: "Investor pitch practice", attendees: [who("ceo@tinyco.ai")] }), at("03", "10", 30, { summary: "SkyDeck office hours" }),
    at("04", "10", 30, { summary: "Cofounder sync" })];
  assert.equal(archetype({ events: founder, sample: [{ to: ["x@seedco.io"], cc: [], subject: "Fundraising deck" }] }).genre, "garage_genius");
  const impact = [at("02", "10", 30, { summary: "Climate tech panel", attendees: [who("a@edf.org")] }), at("03", "10", 30, { summary: "Nonprofit board prep", attendees: [who("b@ca.gov")] })];
  assert.equal(archetype({ events: impact, sample: [] }).genre, "world_fixer");
});

test("GS5: too little signal drops the card instead of guessing", () => {
  assert.throws(() => archetype({ events: [at("02", "10", 30, { summary: "Lunch" })], sample: [] }), DegenerateStatError);
});

// ---- buildStats on the search path ----

test("GS6: buildStats uses search counts for jargon, classmate and sent total, and a persona for career", () => {
  const events = [meetWith("02", "ana.lee@berkeley.edu"), meetWith("03", "ana.lee@berkeley.edu"), meetWith("04", "ana.lee@berkeley.edu"),
    ...["09", "10", "11"].map((d) => at(d, "10", 30, { summary: "Coffee chat", attendees: [who(`p${d}@bcg.com`)] }))];
  const gmail = { sentTotal: 812, sentThreadTotal: 500, phraseThreads: Object.fromEntries(PHRASES.map((p) => [p.phrase, p.phrase === "circle back" ? 14 : 0])),
    candidateEmails: { "ana.lee@berkeley.edu": 6 }, sample: [{ to: ["z@bain.com"], cc: [], subject: "Case interview prep" }], failed: [] };
  const r = buildStats({ events, gmail, selfEmail: ME, firstName: "T", tz: "America/Los_Angeles" });
  assert.equal(r.public.totals.sent_emails, 812);
  assert.deepEqual(r.public.jargon.top[0], { phrase: "circle back", count: 14 });
  assert.deepEqual(r.public.top_classmate, { shared_meetings: 3, emails: 6, vibe: "recruiting", also: [] }); // shared "Case prep"s
  assert.equal(r.private.top_classmate, "Ana");
  assert.equal(r.public.career_genre.genre, "deck_doctor");
});

test("GS6: a failed phrase search drops the jargon card with a reason rather than undercounting", () => {
  const gmail = { sentTotal: 10, sentThreadTotal: 8, phraseThreads: null, candidateEmails: {}, sample: [], failed: ["phrases"] };
  const r = buildStats({ events: [at("02", "10", 30, { summary: "Weekly sync" })], gmail, selfEmail: ME, firstName: "T", tz: "America/Los_Angeles" });
  assert.equal(r.public.jargon, undefined);
  assert.equal(r.dropped.find((d) => d.card === "jargon")?.reason, "gmail_incomplete");
});

// ---- ?debug=1: search path vs full read, side by side ----
import { methodComparison } from "../../public/js/debug.js";

test("GS7: the calibration view lines up search-path and full-read numbers, and flags mismatches", () => {
  const events = [meetWith("02", "ana.lee@berkeley.edu"), meetWith("03", "ana.lee@berkeley.edu")];
  const sent = [
    { to: ["ana.lee@berkeley.edu"], cc: [], subject: "Circling back" },
    { to: ["ana.lee@berkeley.edu"], cc: [], subject: "Re: Circling back" },
    { to: ["z@bain.com"], cc: [], subject: "Case prep" },
  ];
  const gmail = { sentTotal: 3, sentThreadTotal: 2, phraseThreads: Object.fromEntries(PHRASES.map((p) => [p.phrase, p.phrase === "circle back" ? 1 : 0])),
    candidateEmails: { "ana.lee@berkeley.edu": 1 }, sample: sent.slice(0, 1), failed: [] };
  const c = methodComparison({ events, gmail, sent, selfEmail: ME, fullDiag: { listed: 3, read: 3, failed: 0 } });
  assert.deepEqual(c.totals[0], { check: "sent emails", search: 3, full: 3, same: true });
  assert.deepEqual(c.jargon.find((r) => r.phrase === "circle back"), { phrase: "circle back", search: 1, full: 1, same: true });
  assert.deepEqual(c.classmates, [{ email: "ana.lee@berkeley.edu", search: 1, full: 2, fullNoCap: 2, same: false }]);
  assert.equal(c.persona.full.genre, "deck_doctor");
});

test("GS7: sent emails compares list to list; messages the full read failed to fetch are shown, not counted as a mismatch", () => {
  const gmail = { sentTotal: 2931, sentThreadTotal: 2000, phraseThreads: {}, candidateEmails: {}, sample: [], failed: [] };
  const sent = Array.from({ length: 2925 }, () => ({ to: [], cc: [], subject: "" }));
  const c = methodComparison({ events: [], gmail, sent, selfEmail: ME, fullDiag: { listed: 2931, read: 2925, failed: 6 } });
  assert.deepEqual(c.totals[0], { check: "sent emails", search: 2931, full: 2931, same: true });
  assert.deepEqual(c.totals[1], { check: "full read: fetched / failed", search: "", full: "2925 / 6", same: true });
});

test("GS7: classmate rows also show the full read without its 20-recipient cap, to explain search-vs-full gaps", () => {
  const blast = { to: Array.from({ length: 30 }, (_, i) => `p${i}@berkeley.edu`).concat("ana.lee@berkeley.edu"), cc: [], subject: "Club update" };
  const gmail = { sentTotal: 2, sentThreadTotal: 2, phraseThreads: {}, candidateEmails: { "ana.lee@berkeley.edu": 2 }, sample: [], failed: [] };
  const sent = [blast, { to: ["ana.lee@berkeley.edu"], cc: [], subject: "Hi" }];
  assert.deepEqual(methodComparison({ events: [], gmail, sent, selfEmail: ME }).classmates[0],
    { email: "ana.lee@berkeley.edu", search: 2, full: 1, fullNoCap: 2, same: false });
});
