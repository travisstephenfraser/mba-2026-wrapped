import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStats, cleanTitles, jargonTexts, EMAIL_RE } from "../../public/js/stats/index.js";
import { jargonCounts } from "../../public/js/stats/jargon.js";
import { isGmailIncomplete } from "../../public/js/google.js";
import { ev, who } from "./fixtures/events.mjs";

const at = (summary, extra = {}) => ev({ start: "2026-03-03T10:00:00-08:00", end: "2026-03-03T10:30:00-08:00", summary, ...extra });

test("F4: titles lose names after w/ or with, parentheticals, phones, passwords, links and emails of every shape", () => {
  const out = cleanTitles([at("Coffee w/ Sarah Chen (McKinsey)"), at("Quick chat with Sam"), at("Zoom 415-555-0199 pw 8812"),
    at("Sync https://zoom.us/j/91410978568"), at("Ping jane[at]berkeley[dot]edu"), at("Email sarah at berkeley dot edu"),
    at("Lunch josé@berkeley.edu"), at("Room 1234567 hold")]);
  const joined = out.join(" | ");
  for (const leak of ["Sarah", "Chen", "McKinsey", "Sam", "415", "8812", "zoom.us", "jane", "sarah", "josé", "1234567"]) {
    assert.equal(joined.includes(leak), false, `${leak} leaked: ${joined}`);
  }
  assert.ok(out.includes("Coffee w/"));
  assert.ok(out.includes("Quick chat with"));
});

test("F4: sensitive events are dropped from titles entirely", () => {
  const out = cleanTitles([at("Therapy - Dr. Patel"), at("Dentist"), at("Immigration lawyer call"), at("Leading People")]);
  assert.deepEqual(out, ["Leading People"]);
});

test("F4: EMAIL_RE matches non-ASCII addresses like the server does", () => {
  assert.ok(EMAIL_RE.test("josé@berkeley.edu"));
});

test("F7: the user's name reaches the alias check through buildStats", () => {
  const sent = Array.from({ length: 10 }, () => ({ date: "2026-03-01T00:00:00Z", to: ["jane.smith@haas.berkeley.edu"], cc: [], subject: "" }));
  const r = buildStats({ events: [], sent, selfEmail: "jsmith01@berkeley.edu", firstName: "Travis", selfName: "Jane Smith", tz: "America/Los_Angeles" });
  assert.equal("top_classmate" in r.public, false);
});

test("F7: an opaque address with no display name gives no first name", () => {
  const sent = Array.from({ length: 5 }, () => ({ date: "2026-03-01T00:00:00Z", to: ["jdoe@berkeley.edu"], cc: [], subject: "" }));
  const r = buildStats({ events: [], sent, selfEmail: "me@berkeley.edu", firstName: "A", selfName: "A B", tz: "America/Los_Angeles" });
  assert.ok(r.public.top_classmate);
  assert.equal(r.private.top_classmate, null);
});

test("F9: a reply chain counts once; Re:/Fwd: prefixes are ignored", () => {
  const sent = Array.from({ length: 12 }, (_, i) => ({ subject: `${i ? "Re: " : ""}Quick question`, to: [], cc: [] }));
  const top = jargonCounts(jargonTexts([], sent));
  assert.deepEqual(top.find((t) => t.phrase === "quick question"), { phrase: "quick question", count: 1 });
});

test("F9: hotel/flight/weekly check-ins are not 'checking in'", () => {
  const top = jargonCounts(["Hotel check-in", "Check in: UA 123", "Weekly check-in", "Just checking in"]);
  assert.deepEqual(top.filter((t) => t.phrase === "checking in"), [{ phrase: "checking in", count: 1 }]);
});

test("F12: Gmail is incomplete at 2% failed reads, including exactly 5%", () => {
  assert.equal(isGmailIncomplete({ listed: 1000, failed: 50 }), true);
  assert.equal(isGmailIncomplete({ listed: 1000, failed: 20 }), true);
  assert.equal(isGmailIncomplete({ listed: 1000, failed: 19 }), false);
  assert.equal(isGmailIncomplete({}), false);
});

test("CR-R3: 'w/Name' without a space is scrubbed too", () => {
  assert.equal(cleanTitles([at("Coffee w/Sarah")]).join(" ").includes("Sarah"), false);
});

test("CR-R4: titles from unanswered invites and from others' calendars never leave the browser", () => {
  const unanswered = at("Spam webinar invite", { selfResponse: "needsAction" });
  const shared = at("Partner's dentist"); shared.ownCalendar = false; shared.selfResponse = null;
  const theirMeeting = at("Their board meeting"); theirMeeting.ownCalendar = false; theirMeeting.selfResponse = null;
  assert.deepEqual(cleanTitles([unanswered, theirMeeting, at("Leading People")]), ["Leading People"]);
});
