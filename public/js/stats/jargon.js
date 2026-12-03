// Business-speak counter over email subject lines and calendar titles. Runs in the browser; only
// {phrase, count} pairs from this fixed list ever leave it. Email bodies are never read (Travis, 2026-12-02).
const PHRASES = [
  ["circle back", /circl(e|ing|ed) back/i],
  ["touch base", /touch(ing)? base/i],
  ["quick question", /quick (question|q)\b/i],
  ["following up", /follow(ing|s)?[- ]?up/i],
  ["checking in", /\bchecking in\b/i], // not "Hotel check-in" / "Weekly check-in"
  ["catch up", /catch(ing)?[- ]?up/i],
  ["sync", /\bsync\b/i],
  ["quick chat", /quick (chat|call|connect)/i],
  ["deep dive", /deep[- ]dive/i],
  ["looping in", /loop(ing|ed)?[- ]in/i],
  ["bandwidth", /\bbandwidth\b/i],
  ["action items", /action items?/i],
  ["brainstorm", /brainstorm/i],
  ["alignment", /\balign(ment|ing)?\b/i],
  ["grab coffee", /grab(bing)? (a )?coffee/i],
  ["intro", /\bintro(duction)?\b/i],
  ["next steps", /next steps/i],
  ["thoughts?", /\bthoughts\?/i],
  ["urgent", /\burgent\b|\bASAP\b/i],
  ["per my last email", /per my (last|previous) (email|note)/i],
];
const TEMPLATE_SHARE = 0.9; // a phrase in >90% of texts is a template or tag, not the person
const MIN_TEXTS_FOR_TEMPLATE_CHECK = 20;

export function jargonCounts(texts) {
  const counts = new Map();
  for (const t of texts) {
    for (const [phrase, re] of PHRASES) if (re.test(t)) counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  const n = texts.length;
  return [...counts.entries()]
    .filter(([, c]) => !(n >= MIN_TEXTS_FOR_TEMPLATE_CHECK && c / n > TEMPLATE_SHARE))
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
}
