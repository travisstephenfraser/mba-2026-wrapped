// Business-speak counter over email subject lines and calendar titles. Runs in the browser; only
// {phrase, count} pairs from this fixed list ever leave it. Email bodies are never read (Travis, 2026-12-02).
// Every spelling we count, per phrase. This one list builds both the local pattern (calendar titles) and the
// Gmail search (sent subjects), so the two can't drift. Gmail matches whole words, not stems, so each inflection
// and joined/hyphenated form is spelled out ("circleback", "follow-up"). Gmail can't search "?", so the old
// "thoughts?" is "any thoughts".
export const PHRASES = [
  { phrase: "circle back", variants: ["circle back", "circles back", "circling back", "circled back", "circleback"] },
  { phrase: "touch base", variants: ["touch base", "touches base", "touching base", "touched base"] },
  { phrase: "quick question", variants: ["quick question", "quick questions", "quick q", "quick qs", "quick qn"] },
  { phrase: "following up", variants: ["follow up", "follows up", "following up", "followed up", "follow ups", "followup", "followups"] },
  { phrase: "checking in", variants: ["checking in", "just checking in"] }, // not "check-in": hotels, weekly check-ins
  { phrase: "catch up", variants: ["catch up", "catches up", "catching up", "caught up", "catch ups", "catchup", "catchups"] },
  { phrase: "sync", variants: ["sync", "syncs", "syncing", "synced"] },
  { phrase: "quick chat", variants: ["quick chat", "quick chats", "quick call", "quick calls", "quick connect", "quick convo"] },
  { phrase: "deep dive", variants: ["deep dive", "deep dives", "deep diving", "deep dove", "deepdive"] },
  { phrase: "looping in", variants: ["loop in", "loops in", "looping in", "looped in", "loop you in", "looping you in", "looped you in",
    "loop them in", "looping them in", "looped them in"] },
  { phrase: "bandwidth", variants: ["bandwidth"] },
  { phrase: "action items", variants: ["action item", "action items"] },
  { phrase: "brainstorm", variants: ["brainstorm", "brainstorms", "brainstorming", "brainstormed"] },
  { phrase: "alignment", variants: ["align", "aligns", "aligning", "aligned", "alignment", "alignments"] },
  { phrase: "grab coffee", variants: ["grab coffee", "grab a coffee", "grabbing coffee", "grabbing a coffee", "grabbed coffee", "grab coffees"] },
  { phrase: "intro", variants: ["intro", "intros", "introduction", "introductions", "introducing"] },
  { phrase: "next steps", variants: ["next step", "next steps"] },
  { phrase: "any thoughts", variants: ["any thoughts", "thoughts on", "your thoughts", "quick thoughts"] },
  { phrase: "urgent", variants: ["urgent", "asap", "time sensitive"] },
  { phrase: "per my last email", variants: ["per my last email", "per my last note", "per my last message", "per my previous email",
    "per my previous note", "per my previous message"] },
];

// Whole words only; a space in a variant also matches a hyphen or nothing ("follow-up", "followup").
const escape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patternFor = (p) => new RegExp(`(?<![\\p{L}\\p{N}])(${p.variants.map((v) => escape(v).replace(/ /g, "[\\s-]*")).join("|")})(?![\\p{L}\\p{N}])`, "iu");
const PATTERNS = PHRASES.map((p) => [p.phrase, patternFor(p)]);

// Gmail: {a b} is OR; subject:"…" is an exact phrase in the subject.
export const gmailSubjectQuery = (p) => `{${p.variants.map((v) => `subject:"${v}"`).join(" ")}}`;
const TEMPLATE_SHARE = 0.9; // a phrase in >90% of texts is a template or tag, not the person
const MIN_TEXTS_FOR_TEMPLATE_CHECK = 20;

export function jargonCounts(texts) {
  const counts = new Map();
  for (const t of texts) {
    for (const [phrase, re] of PATTERNS) if (re.test(t)) counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  const n = texts.length;
  return [...counts.entries()]
    .filter(([, c]) => !(n >= MIN_TEXTS_FOR_TEMPLATE_CHECK && c / n > TEMPLATE_SHARE))
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
}

// Search path: sent-thread counts from Gmail search plus local calendar-title matches. A thread is a reply chain,
// the same unit the full read deduped to ("Re: Quick question" x12 counts once).
export function jargonFromCounts({ titleTexts, subjectCounts, subjectTotal }) {
  const local = new Map(jargonCountsRaw(titleTexts));
  const n = titleTexts.length + (subjectTotal || 0);
  return PHRASES.map(({ phrase }) => ({ phrase, count: (subjectCounts?.[phrase] || 0) + (local.get(phrase) || 0) }))
    .filter(({ count }) => count > 0 && !(n >= MIN_TEXTS_FOR_TEMPLATE_CHECK && count / n > TEMPLATE_SHARE))
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
}

export function jargonCountsRaw(texts) {
  const counts = new Map();
  for (const t of texts) for (const [phrase, re] of PATTERNS) if (re.test(t)) counts.set(phrase, (counts.get(phrase) || 0) + 1);
  return counts;
}
