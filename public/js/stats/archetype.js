// Career persona: five archetypes scored from who you deal with (company domains in small meetings and sent mail)
// and what you schedule and write about (keywords in calendar titles and sent subjects). Shares are among the five,
// so the answer is "where you most likely land", not a claim about any one company.
import { classifyDomain } from "./domains.js";
import { attending } from "./calendar.js";
import { DegenerateStatError, externalDomains } from "./people.js";

export const ARCHETYPES = {
  deck_doctor: {
    name: "The Deck Doctor", // consulting
    keywords: /\bcase (prep|interview|practice|comp|competition|study|book|partner)s?\b|\bcasing\b|\bMBB\b|\bconsult(ing|ant|ants)?\b|\bengagement manager\b/i,
  },
  spreadsheet_sniper: {
    name: "The Spreadsheet Sniper", // banking, PE, VC, public markets
    keywords: /superday|model{1,2}ing test|\bLBO\b|\bDCF\b|investment bank|\bbanking\b|\bIB\b|private equity|hedge fund|stock pitch|\bvaluation\b|investment (club|committee|team)|venture capital|\bVC\b|sales (and|&) trading/i,
  },
  roadmap_whisperer: {
    name: "The Roadmap Whisperer", // tech and product
    // Never a bare "PM": titles are full of "3 PM".
    keywords: /\bproduct (sense|management|manager|strategy|review|case|interview|club)\b|\bPM (interview|recruiting|case|role|internship)s?\b|\bAPM\b|\bPRD\b|\broadmap|user research|\bUX\b|\btech (club|trek|recruiting)\b|\bdata science\b/i,
  },
  garage_genius: {
    name: "The Garage Genius", // founders
    keywords: /(?<!stock )\bpitch\b|\binvestors?\b|fundrais|\bco-?founders?\b|skydeck|\bYC\b|y combinator|demo day|\bMVP\b|\bstart-?ups?\b|accelerator|venture lab|\b(pre-)?seed round\b|berkeley launch/i,
  },
  world_fixer: {
    name: "The World Fixer", // impact, climate, public sector
    keywords: /\bimpact\b|climate|sustainab|clean ?tech|\benergy\b|non-?profit|social (enterprise|sector|venture|impact)|public (sector|policy|service)|\bpolicy\b|philanthrop|\bESG\b|net[- ]zero|\bcarbon\b|health equity|\bNGO\b/i,
  },
};
const IMPACT_DOMAIN = /\.(org|gov)$|climate|energy|solar|carbon|sustain|impact|foundation/i;
const MIN_SIGNAL = 3; // fewer typed signals than this and any answer would be a guess

export function personaForDomain(domain) {
  const { bucket, via } = classifyDomain(domain);
  if (bucket === "consulting") return "deck_doctor";
  if (bucket === "finance") return "spreadsheet_sniper";
  if (bucket === "tech") return via === "list" ? "roadmap_whisperer" : "garage_genius"; // .ai/.io etc. are mostly startups
  return IMPACT_DOMAIN.test(domain) ? "world_fixer" : null;
}

// Calendar titles (a recurring series once) and sent subjects (a reply chain once).
function texts(events, sample) {
  const seen = new Set();
  const out = [];
  for (const e of events) {
    const t = String(e.summary || "").trim();
    if (!t || !attending(e) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  for (const m of sample || []) {
    const k = String(m.subject || "").replace(/^\s*((re|fwd?|aw)\s*:\s*)+/i, "").trim().toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); out.push(k); }
  }
  return out;
}

export function archetypeScores(events, sample) {
  const score = Object.fromEntries(Object.keys(ARCHETYPES).map((id) => [id, 0]));
  for (const d of externalDomains(events, sample)) {
    const id = personaForDomain(d);
    if (id) score[id] += 1;
  }
  for (const t of texts(events, sample)) {
    for (const [id, a] of Object.entries(ARCHETYPES)) if (a.keywords.test(t)) score[id] += 1;
  }
  return score;
}

export function archetype({ events, sample }) {
  const score = archetypeScores(events, sample);
  const total = Object.values(score).reduce((a, b) => a + b, 0);
  if (total < MIN_SIGNAL) throw new DegenerateStatError(`only ${total} career signals`);
  const [[genre, top], [second, next]] = Object.entries(score).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { genre, share_pct: Math.round((top / total) * 100), runner_up: next > 0 ? second : null };
}
