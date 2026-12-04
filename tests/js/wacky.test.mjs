import { test } from "node:test";
import assert from "node:assert/strict";
import { wackyScore, wackyCandidates, MAX_CANDIDATES } from "../../public/js/stats/wacky.js";
import { ev } from "./fixtures/events.mjs";

let day = 1;
const at = (summary, extra = {}) => {
  const d = String(day++).padStart(2, "0");
  return ev({ start: `2026-06-${d}T19:00:00-07:00`, end: `2026-06-${d}T21:00:00-07:00`, summary, ...extra });
};

test("wackyScore rewards wild themes, emoji and enthusiasm, and punishes ordinary business", () => {
  assert.ok(wackyScore("Goat yoga 🐐") > wackyScore("Trivia night"));
  assert.ok(wackyScore("Trivia night") > wackyScore("Dinner"));
  assert.ok(wackyScore("Murder mystery dinner party!!") > wackyScore("Murder mystery dinner party"));
  assert.ok(wackyScore("Karaoke prep meeting") < wackyScore("Karaoke"));
  assert.ok(wackyScore("MBA 205 Leading People") < 0);
  assert.ok(wackyScore("Weekly sync") < 0);
  assert.ok(wackyScore("Block party") > 0 && wackyScore("Focus block") < 0);
  assert.ok(wackyScore("Oh no, a costume party") >= 3);
});

test("wackyCandidates shortlists the wildest one-offs you said yes to, best first", () => {
  const events = [
    at("Goat yoga 🐐"), at("Silent disco on the roof"), at("Trivia night"), at("Coffee chat"), at("Weekly sync"),
    at("Polar plunge (Ocean Beach)"),
    at("Pajama karaoke", { selfResponse: "declined" }),
    at("Haunted house", { selfResponse: "needsAction" }),
  ];
  const c = wackyCandidates(events);
  assert.equal(c[0], "Goat yoga 🐐");
  assert.ok(c.includes("Silent disco on the roof"));
  assert.ok(c.includes("Polar plunge"), "scrubbed like every title that leaves the browser");
  for (const bad of ["Pajama karaoke", "Haunted house", "Coffee chat", "Weekly sync"]) assert.equal(c.includes(bad), false, bad);
});

test("wackyCandidates scrubs names, emails and links, and drops sensitive events", () => {
  const c = wackyCandidates([
    at("Karaoke w/ Sarah Chen"), at("Costume party https://example.com/x"), at("Escape room jane@berkeley.edu"),
    at("Ugly sweater party at the dentist"),
  ]);
  const joined = c.join(" | ");
  for (const leak of ["Sarah", "Chen", "example.com", "jane", "dentist"]) assert.equal(joined.includes(leak), false, leak);
  assert.ok(c.includes("Karaoke"), "a dangling w/ is trimmed off");
});

test("wackyCandidates skips recurring and repeated titles: wacky means a one-off", () => {
  const events = [
    ...[1, 2, 3, 4].map(() => at("Karaoke Tuesdays", { recurring: true })),
    ...[1, 2, 3].map(() => at("Bowling league")),
    at("Mechanical bull riding"),
  ];
  assert.deepEqual(wackyCandidates(events), ["Mechanical bull riding"]);
});

test("wackyCandidates is empty when nothing is wacky, and capped otherwise", () => {
  assert.deepEqual(wackyCandidates([at("Coffee chat"), at("Strategy class"), at("Lunch")]), []);
  const many = ["Goat yoga", "Silent disco", "Escape room", "Polar plunge", "Axe throwing", "Murder mystery", "Drag brunch"].map((t) => at(t));
  assert.equal(wackyCandidates(many).length, MAX_CANDIDATES);
});

test("wackyCandidates is deterministic and the same event copied onto two calendars counts once", () => {
  const a = at("Llama trek");
  const events = [at("Goat yoga"), a, { ...a, id: "copy", iCalUID: "copy" }, at("Silent disco")];
  assert.deepEqual(wackyCandidates(events), wackyCandidates([...events].reverse()));
  assert.ok(wackyCandidates(events).includes("Llama trek"));
});

test("a title with someone's name in it never makes the shortlist: it would be shown big on a shareable card", () => {
  const titles = wackyCandidates([at("Priya's goat yoga 🐐"), at("Sam & Ana karaoke!!"), at("Goat yoga 🐐")]);
  assert.deepEqual(titles, ["Goat yoga 🐐"]);
});

test("birthdays don't score: they are almost always someone's", () => {
  assert.ok(wackyScore("Birthday dinner") < wackyScore("Trivia dinner"));
});

test("party titles are fair game once the user opts in: drinking and risqué events score as wild", () => {
  for (const t of ["Beer pong tournament", "Kegger", "Burlesque show", "Bottomless brunch", "Flip cup finals"]) {
    assert.ok(wackyScore(t) >= 3, t);
  }
  assert.deepEqual(wackyCandidates([at("Kegger 🍺"), at("Priya's kegger")]), ["Kegger 🍺"], "names stay out either way");
});

// Escape 2026-12-04: "JOHNNYS BDAY POTLUCK | Partiful" reached a real wacky card. All caps with no apostrophe slipped
// past the possessive check, and a birthday title qualified on other words.
test("someone's event never makes the shortlist: birthdays, showers, farewells, any-case possessives", () => {
  const titles = wackyCandidates(["JOHNNYS BDAY POTLUCK | Partiful", "JOHNNY'S POTLUCK!!", "johnny’s goat yoga", "B-day karaoke!!",
    "Baby shower karaoke", "Bachelorette goat yoga", "Going away party 🎉", "Goat yoga 🐐"].map((t) => at(t)));
  assert.deepEqual(titles, ["Goat yoga 🐐"]);
});

test("the Partiful suffix is dropped from the title shown on the card", () => {
  assert.deepEqual(wackyCandidates([at("Murder mystery night | Partiful")]), ["Murder mystery night"]);
});
