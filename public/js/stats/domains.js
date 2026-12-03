// Domain → career bucket. Matched on the domain or any parent (us.mckinsey.com → mckinsey.com).
const seed = {
  consulting: "mckinsey.com bain.com bcg.com deloitte.com accenture.com kearney.com oliverwyman.com lek.com strategyand.pwc.com pwc.com ey.com kpmg.com alvarezandmarsal.com zs.com roland-berger.com simon-kucher.com putassoc.com",
  tech: "google.com apple.com meta.com fb.com amazon.com microsoft.com salesforce.com adobe.com nvidia.com netflix.com uber.com airbnb.com stripe.com linkedin.com openai.com anthropic.com intuit.com doordash.com",
  finance: "goldmansachs.com gs.com jpmorgan.com jpmchase.com morganstanley.com blackstone.com kkr.com carlyle.com apollo.com sequoiacap.com a16z.com accel.com lightspeedvp.com bain-capital.com baincapital.com evercore.com lazard.com citi.com bofa.com tpg.com generalatlantic.com",
};
export const BUCKETS = Object.fromEntries(
  Object.entries(seed).flatMap(([genre, list]) => list.split(" ").map((d) => [d, genre])),
);
export const PERSONAL = new Set(["gmail.com", "yahoo.com", "icloud.com", "outlook.com", "hotmail.com", "me.com", "googlemail.com", "aol.com", "proton.me", "protonmail.com"]);
export const INTERNAL_RE = /(^|\.)berkeley\.edu$/i;

export const domainOf = (email) => String(email).split("@")[1]?.toLowerCase() || "";

// Unknown domains fall back to patterns; a hand-built list can't cover every student's world
// (Travis's run: only 6% of outside domains were on the list, 2026-12-02).
const FINANCE_NAME = /capital|ventures?|\bvc\b|partners|invest|fund|equity|asset|securities|bank/i;
const CONSULT_NAME = /consult|advisory|advisors/i;
const TECH_TLD = /\.(ai|io|dev|app|tech|so|xyz)$/i;
const FINANCE_TLD = /\.(vc|capital|fund|partners|ventures)$/i;

export function classifyDomain(domain) {
  const parts = domain.toLowerCase().split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const d = parts.slice(i).join(".");
    if (BUCKETS[d]) return { bucket: BUCKETS[d], via: "list" };
  }
  const name = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  if (FINANCE_TLD.test(domain) || FINANCE_NAME.test(name)) return { bucket: "finance", via: "pattern" };
  if (CONSULT_NAME.test(name)) return { bucket: "consulting", via: "pattern" };
  if (TECH_TLD.test(domain)) return { bucket: "tech", via: "pattern" };
  return { bucket: "other", via: "unknown" };
}

export const bucketFor = (domain) => classifyDomain(domain).bucket;

const NOT_A_COMPANY = /calendar\.google\.com$|resource\.calendar|googlegroups\.com$|\.edu$/i;

export function isExternal(domain) {
  return !!domain && !INTERNAL_RE.test(domain) && !PERSONAL.has(domain) && !NOT_A_COMPANY.test(domain);
}

const DISPLAY = {
  mckinsey: "McKinsey", bcg: "BCG", bain: "Bain", deloitte: "Deloitte", ey: "EY", kpmg: "KPMG", pwc: "PwC", zs: "ZS",
  goldmansachs: "Goldman Sachs", gs: "Goldman Sachs", jpmorgan: "J.P. Morgan", jpmchase: "J.P. Morgan", morganstanley: "Morgan Stanley",
  kkr: "KKR", tpg: "TPG", a16z: "a16z", bofa: "Bank of America", sequoiacap: "Sequoia", baincapital: "Bain Capital",
  generalatlantic: "General Atlantic", lightspeedvp: "Lightspeed", openai: "OpenAI", doordash: "DoorDash", linkedin: "LinkedIn",
};

// "us.mckinsey.com" → "McKinsey"; unknown names are title-cased.
export function displayCompany(domain) {
  const parts = domain.split(".");
  const name = (parts.length >= 2 ? parts[parts.length - 2] : parts[0]).toLowerCase();
  return DISPLAY[name] || name.charAt(0).toUpperCase() + name.slice(1);
}
