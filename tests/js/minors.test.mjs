// Regression tests for the code-review minors deferred on 2026-12-02 (ledger "Final: minor (deferred)").
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStats, cleanTitles, EMAIL_RE } from "../../public/js/stats/index.js";
import { latestNight } from "../../public/js/stats/calendar.js";
import { classmateScores, externalDomains } from "../../public/js/stats/people.js";
import { shareTiles } from "../../public/js/share.js";
import { ev, who } from "./fixtures/events.mjs";

const TZ = "America/Los_Angeles";
const ME = "me@berkeley.edu";
const at = (d, h, mins, extra = {}) => ev({
  start: `2026-03-${d}T${h}:00:00-08:00`,
  end: new Date(Date.parse(`2026-03-${d}T${h}:00:00-08:00`) + mins * 60000).toISOString(), ...extra,
});

test("CR-M1: revoke resolves even if Google never calls back", async () => {
  globalThis.window = { google: { accounts: { oauth2: { revoke: () => {} } } } }; // callback never fires
  const { revoke } = await import("../../public/js/auth.js");
  const t0 = Date.now();
  await revoke("tok", { timeoutMs: 50 });
  assert.ok(Date.now() - t0 < 1000);
  delete globalThis.window;
});

test("CR-M2: a stat that throws outside a card never loses the whole wrap", () => {
  // An unusable primary zone makes the weekly-series check throw inside coffeeChats; buildStats must still return.
  const events = ["02", "09", "16", "23"].map((d) => at(d, "09", 90, { summary: "MBA 205 Leading People", recurring: true }));
  const r = buildStats({ events, sent: [], selfEmail: ME, firstName: "T", tz: "Not/AZone" });
  assert.match(r.dropped.find((d) => d.card === "coffee_chats")?.reason || "", /time zone/i);
  assert.deepEqual(r.public.titles, ["MBA 205 Leading People"]);
});

test("CR-M3: a non-IANA event time zone falls back to the primary zone instead of throwing", () => {
  const e = { ...at("03", "23", 60, { summary: "Late thing" }), organizerSelf: true, timeZone: "Pacific Standard Time" };
  assert.deepEqual(latestNight([e], TZ), { endLocal: "00:00", date: "2026-03-04" });
});

test("CR-M4: all-day events don't feed people stats", () => {
  const trek = ev({ start: "2026-04-13", end: "2026-04-16", summary: "Trek: NYC", allDay: true,
    attendees: [who("ana.lee@berkeley.edu"), who("b@bain.com")] });
  assert.deepEqual(classmateScores([trek], [], ME), []);
  assert.deepEqual(externalDomains([trek], []), []);
});

test("CR-M8: the share tile shows the same clock as the card (1:30 AM, not 01:30)", () => {
  const tiles = shareTiles({ latest_night: { end_local: "01:30", date: "2026-03-04" } }, {}, null);
  assert.equal(tiles[0].big, "1:30 AM");
});

test("CR-M9: underscores in a domain are scrubbed client-side, as the server's \\w would reject them", () => {
  assert.ok(EMAIL_RE.test("x@a_b.com"));
  assert.deepEqual(cleanTitles([at("03", "10", 30, { summary: "Sync x@a_b.com" })]), ["Sync"]);
});
