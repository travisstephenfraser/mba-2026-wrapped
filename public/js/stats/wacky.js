// Wackiest event: a shortlist of the wildest-sounding one-off events you said yes to, judged by title alone.
// Claude picks the winner from this shortlist (the copy schema allows only these titles), and the template copy
// takes the top scorer. Candidates are scrubbed exactly like every calendar title that leaves the browser.
import { attending } from "./calendar.js";
import { SENSITIVE, scrubTitle } from "./scrub.js";

// Unmistakably wacky (+4 each) and merely fun (+2 each). Distinct matches add up: "Pajama karaoke" beats "Karaoke".
const WILD = /goat yoga|murder mystery|escape room|axe[- ]?throw|silent disco|polar plunge|s[ée]ance|drag (show|brunch|queen|bingo)|foam party|\btoga\b|pie[- ]eating|eating contest|hot dog|\bsumo\b|bouncy (castle|house)|ball pit|pillow fight|llamas?|alpacas?|pupp(y|ies)|kittens?|\bgoats?\b|petting zoo|ghost tour|haunted|tarot|psychic|astrology|sound bath|onesie|pajama|pyjama|ugly sweater|white elephant|lip[- ]?sync|dance[- ]?off|talent show|\broast\b|trapeze|circus|clown|rodeo|mechanical bull|cowboy|pirate|zombie|vampire|costume|halloween|karaoke|beer pong|flip cup|kegger|bottomless|tequila|jell-?o shots?|burlesque|cuddle|\brave\b|\bcult\b|ritual|unhinged|feral|chaos|chaotic|goblin|gremlin|wacky|\bweird\b|yacht|paintball|laser tag|go[- ]?karts?|slip ?n ?slide|water balloon|\bnerf\b|tie[- ]?dye|friendship bracelet|crystals?|manifest/gi;
const MILD = /trivia|bingo|bowling|mini[- ]?golf|ice skat|roller|\bdisco\b|\bglow\b|\bneon\b|theme[d]? party|\bprom\b|\bformal\b|\bgala\b|casino|poker|game night|board games?|wine tasting|mimosa|brunch|tailgate|\bbbq\b|barbecue|potluck|cook[- ]?off|bake[- ]?off|\bchili\b|\bwings\b|\btaco|pizza party|ice cream|\bboba\b|camping|\bhike\b|\bski\b|snowboard|\bsurf|kayak|rafting|hot springs|sauna|\bspa\b|improv|comedy|open mic|\bsalsa\b|line danc|square danc|ballet|concert|festival|pumpkin|corn maze|gingerbread|secret santa|party|fiesta|\bluau\b|\btiki\b|bonfire|s'?mores|picnic|\bbeach\b|\bboat\b|\btrek\b|retreat/gi;
// Ordinary business: a karaoke *prep meeting* is still a meeting.
const BORING = /\b(meeting|sync|1:1|office hours?|interview|lecture|class|section|seminar|call|review|prep|ooo|out of office|hold|block(?! party)|focus|commute|flight|deadline|due|stand-?up|check[- ]?in|info session|webinar|recruit(ing)?|career|coffee chat|advising|coaching|exam|midterm|quiz|homework|pset|gbm|orientation|training|onboarding|planning)\b/i;
// The pick is drawn big on a card people screenshot, so a title with someone else's name never makes the shortlist
// ("Priya's goat yoga", "Sam & Ana karaoke"; the scrubber only strips names after "w/"): the user can opt in for
// themselves, not for the classmate. Party titles (beer pong, burlesque) are fine because the whole card is opt-in
// (onboarding, off by default). Birthdays aren't scored at all: they're almost always someone's.
// Possessives in any case ("Johnny's", "JOHNNY'S") and "Sam & Ana" pairs. An all-caps possessive with no apostrophe
// ("JOHNNYS") can't be told from a plural, so the occasions that carry someone's name are skipped outright: a birthday,
// shower or farewell is almost always someone's (escape 2026-12-04: "JOHNNYS BDAY POTLUCK | Partiful").
// The possessive needs no case; the pair does ("Sam & Ana", not "wine and cheese"), so it stays case-sensitive.
const NAMED = /\p{L}+['’][sS]\b|\p{Lu}\p{Ll}+\s*(?:&|\+|<>|\/|\bx\b|\band\b)\s*\p{Lu}\p{Ll}+/u;
// Scripts without letter case (Han, Hangul, Arabic, Devanagari...) give no signal for telling a name from a word,
// and the wild/fun keywords are English anyway: such titles never make the card (Codex review F1).
const UNCASED = /\p{Lo}/u;
const MAX_PICK_LEN = 150; // the server rejects longer candidates
const SOMEONES = /\b(b-?day|bday|birthday|bachelor(ette)?|bridal|shower|wedding|engagement|farewell|going[- ]away|send[- ]?off|housewarming|anniversary|retirement|memorial|funeral)s?\b/i;
const PARTIFUL_SUFFIX = /\s*(?:[|·–-]|\bvia\b)\s*partiful\s*$/i; // "Murder mystery night | Partiful"
const COURSE_CODE = /\b[A-Z]{2,8} ?\d{1,3}[A-Z]{0,2}\b/; // MBA 205, UGBA 10 (case-sensitive)
const EMOJI = /\p{Extended_Pictographic}/gu;
export const MIN_WACKY = 3;
export const MAX_CANDIDATES = 5;
const MAX_REPEATS = 2; // a title on the calendar three or more times is a routine, not a one-off

const distinct = (re, t) => new Set([...t.matchAll(re)].map((m) => m[0].toLowerCase())).size;

export function wackyScore(title) {
  const t = String(title || "");
  let s = 4 * distinct(WILD, t) + 2 * distinct(MILD, t);
  s += 2 * Math.min((t.match(EMOJI) || []).length, 2);
  s += Math.min((t.match(/!/g) || []).length, 2);
  if (/\?/.test(t)) s += 1; // mysterious
  if (/\b[A-Z]{4,}\b/.test(t)) s += 1; // SHOUTING
  if (/(\p{L})\1\1/u.test(t)) s += 2; // "yaaas", "sooo"
  if (BORING.test(t)) s -= 6;
  if (COURSE_CODE.test(t)) s -= 4;
  return s;
}

export function wackyCandidates(events, { limit = MAX_CANDIDATES } = {}) {
  const seen = new Set(); // the same event copied onto two calendars counts once
  const count = new Map();
  for (const e of events) {
    if (!attending(e) || e.recurring || SENSITIVE.test(e.summary || "")) continue;
    const t = scrubTitle(e.summary).replace(PARTIFUL_SUFFIX, "").replace(/\s*\b(w\/|with)$/i, "").trim(); // "Karaoke w/" reads as "Karaoke"
    if (!t || t.length > MAX_PICK_LEN || NAMED.test(t) || SOMEONES.test(t) || UNCASED.test(t)) continue;
    const k = `${e.start}|${e.end}|${t.toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    count.set(t, (count.get(t) || 0) + 1);
  }
  return [...count.entries()]
    .filter(([, n]) => n <= MAX_REPEATS)
    .map(([t]) => [t, wackyScore(t)])
    .filter(([, s]) => s >= MIN_WACKY)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([t]) => t);
}
