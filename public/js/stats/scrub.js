// Title scrubbing. Calendar titles go to Claude, so strip what identifies people or is sensitive before they leave.
// Shared by cleanTitles (every title sent) and the wacky-event shortlist, so both scrub exactly the same way.

// Unicode-aware so josé@berkeley.edu is caught here exactly as Python's \w catches it server-side.
// Must match a superset of the server's [\w-] domain, or a title passes here and 400s there (x@a_b.com).
export const EMAIL_RE = /[\p{L}\p{M}\p{N}._%+-]+@[\p{L}\p{M}\p{N}_-]+(\.[\p{L}\p{M}\p{N}_-]+)+/u;
const EMAIL_RE_G = new RegExp(EMAIL_RE.source, "gu");
export const SENSITIVE = /therap|counsel|psychiatr|\bdr\.?\s|doctor|dentist|medical|clinic|\bhealth\b|ob-?gyn|surgery|hospital|pregnan|immigration|visa\b|lawyer|attorney|\bappt\b|appointment/i;
const SCRUB = [
  /https?:\/\/\S+/gi,                                                         // links (zoom, docs)
  /\S+\s*(\[at\]|\(at\)|\sat\s)\s*\S+\s*(\[dot\]|\(dot\)|\sdot\s)\s*\S+/gi,           // jane[at]berkeley[dot]edu
  /\b(pw|pwd|password|passcode|pin)\b\s*[:#]?\s*\S+/gi,                         // passwords
  /\+?\d[\d\s().-]{7,}\d/g,                                                     // phone numbers
  /\d{5,}/g,                                                                   // meeting ids, long digit runs
  /\([^)]*\)/g,                                                                // parentheticals: "(McKinsey)"
];
const WITH_NAME = /\b(w\/\s*|with\s+)[^,;|()\-–:]+/gi;                         // "Coffee w/ Sarah Chen", "w/Sarah" -> "Coffee w/"

export function scrubTitle(summary) {
  let t = String(summary || "").replace(EMAIL_RE_G, "");
  for (const re of SCRUB) t = t.replace(re, " ");
  return t.replace(WITH_NAME, (_, w) => w.trim()).replace(/\s+/g, " ").trim();
}
