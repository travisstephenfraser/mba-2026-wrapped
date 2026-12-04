import { ARCHETYPES } from "./stats/archetype.js";
import { VIBES } from "./stats/crew.js";
// Card model + DOM render. Copy text arrives with placeholders; names fill in here, locally.
export const CARD_ORDER = [
  "cover", "class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
  "top_classmate", "clique", "jargon", "career_genre", "partiful", "wacky_event", "cohort", "dlp", "share",
];

const FIELD_WORDS = {
  class_hours: "CLASS", coffee_chats: "COFFEE", busiest_week: "GRIND", latest_night: "LATE",
  b2b_streak: "BACK2BACK", top_classmate: "BESTIE", clique: "SQUAD", jargon: "SYNERGY", career_genre: "CAREER", partiful: "PARTY",
  wacky_event: "WILD", cohort: "COHORT",
  dlp: "DLP", share: "GO BEARS",
};

const DEFAULTS = { first_name: "you", top_classmate: "your partner in crime", company_1: "a top firm", company_2: "another firm", company_3: "one more firm" };

export function fillPlaceholders(text, priv) {
  return String(text ?? "").replace(/\{(\w+)\}/g, (_, k) => priv?.[k] || DEFAULTS[k] || "someone");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const num = (x) => (typeof x === "number" && !Number.isInteger(x) ? x.toFixed(1) : Number(x).toLocaleString("en-US"));
export const clock = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const listJoin = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} & ${xs.at(-1)}`);
const MAX_PICK = 60;
const clip = (t) => (t.length > MAX_PICK ? `${t.slice(0, MAX_PICK - 1).trimEnd()}…` : t);

// The partner card's small print: the vibe of your meetings, then the runners-up (names fill in here, locally).
function partnerRoster(t, priv) {
  const roster = [];
  if (VIBES[t.vibe]) roster.push(`Your ${VIBES[t.vibe].partner}`);
  (t.also || []).forEach((p, i) => {
    const name = priv?.also_partners?.[i];
    if (name && VIBES[p.vibe]) roster.push(`Also: ${name}, your ${VIBES[p.vibe].partner}`);
  });
  return roster;
}

function wackyPick(pub, copy) {
  const candidates = pub.wacky_event.candidates;
  return candidates.includes(copy?.wacky_event?.pick) ? copy.wacky_event.pick : candidates[0];
}

// Every number on a card comes from here (the stats), never from Claude's copy.
export function statFor(id, pub, priv, copy) {
  switch (id) {
    case "class_hours": return { value: num(pub.class_hours), label: "hours in class" };
    case "coffee_chats": return { value: num(pub.coffee_chats), label: "meetings & coffee chats" };
    case "busiest_week": return { value: num(pub.busiest_week.hours), label: `hours, week of ${shortDate(pub.busiest_week.week_of)}` };
    case "latest_night": return { value: clock(pub.latest_night.end_local), label: `on ${shortDate(pub.latest_night.date)}` };
    case "b2b_streak": return { value: num(pub.b2b_streak), label: "meetings back to back" };
    case "top_classmate": {
      const t = pub.top_classmate;
      const roster = partnerRoster(t, priv);
      return { value: priv?.top_classmate || DEFAULTS.top_classmate, label: `${num(t.shared_meetings)} meetings · ${num(t.emails)} emails`,
        ...(roster.length ? { roster } : {}) };
    }
    case "clique": {
      const c = pub.clique;
      const names = priv?.clique || [];
      const unnamed = c.size - names.length;
      const value = names.length ? (unnamed > 0 ? `${names.join(", ")} + ${num(unnamed)}` : listJoin(names)) : "Your crew";
      return { value, label: `${num(c.gatherings)} get-togethers · ${num(c.size + 1)} of you`,
        ...(VIBES[c.vibe] ? { roster: [`Your ${VIBES[c.vibe].crew}`] } : {}) };
    }
    case "wacky_event": return { value: `\u201c${clip(wackyPick(pub, copy))}\u201d`, label: "your wackiest calendar event" };
    case "jargon": return { value: `\u201c${pub.jargon.top[0].phrase}\u201d`, label: `${num(pub.jargon.top[0].count)} times` };
    case "career_genre": {
      const g = pub.career_genre;
      const runner = ARCHETYPES[g.runner_up]?.name;
      return { value: ARCHETYPES[g.genre]?.name || cap(g.genre), label: `${num(g.share_pct)}% match${runner ? ` · runner-up: ${runner}` : ""}` };
    }
    case "partiful": return { value: num(pub.partiful.events), label: "Partiful events on your calendar" };
    case "cohort": return copy?.cohort?.match ? { value: copy.cohort.match, label: "cohort energy" } : null;
    case "dlp": return copy?.dlp?.principle ? { value: copy.dlp.principle, label: "your Defining Leadership Principle" } : null;
    default: return null;
  }
}

// The value and label are drawn big above the copy; a headline saying the same thing again reads as a stutter
// ("Sam / Sam"). The server's checker rejects those, and this is the last line of defense.
const plain = (t) => String(t ?? "").toLowerCase().replace(/[^\p{L}\p{N}{}]+/gu, " ").trim().replace(/^the /, "");
export function visibleHeadline(stat, headline) {
  if (!stat) return headline;
  const h = plain(headline);
  return h && (h === plain(stat.value) || h === plain(stat.label)) ? null : headline;
}

const LOCAL = {
  class_hours: ["Time spent in Chou Hall", "You actually went to class", "Chou Hall knows your face, your laptop stickers and your favorite outlet.", "FRONT ROW ENERGY"],
  coffee_chats: ["A perfectly normal amount of coffee", "Meetings, coffee, repeat", "Recruiters, classmates and that alum who 'loves helping Haasies.' You said yes to all of them.", "NETWORKING ATHLETE"],
  busiest_week: ["The week that tried you", "Your busiest week", "Oski would have taken a nap. You took another meeting.", "SURVIVED IT"],
  latest_night: ["Still on the calendar at", "Your latest night", "Nothing good gets scheduled after midnight, and yet here we are.", "NIGHT OWL"],
  b2b_streak: ["Your longest streak", "No breaks were scheduled", "Water, snacks and bathroom breaks were all marked 'optional.'", "IRON BLADDER"],
  top_classmate: ["Your partner in crime", "Group project soulmates", "Shared invites, shared deadlines and probably a Google Doc with too many comments.", "PARTNER IN CRIME"],
  clique: ["Your clique", "Same faces, every invite", "Where one of you went, the rest RSVP'd. The group chat, but on a calendar.", "SQUAD GOALS"],
  jargon: ["Your signature move", "Fluent in corporate", "Consultants everywhere salute you. LinkedIn has been notified.", "SYNERGY"],
  career_genre: ["Your career persona", "Where your year points", "Who you met and what you scheduled, run through a very scientific sorting hat.", "CAREER PERSONA"],
  partiful: ["Partiful, but make it data", "RSVP'd and calendar-blocked", "Your Google Calendar has seen things. Oski approves.", "PARTIFUL ANIMAL"],
  wacky_event: ["Your wackiest event", "Your calendar's plot twist", "Somewhere between case prep and coffee chats, you said yes to this. No notes.", "MAIN CHARACTER"],
};

// Used when /api/copy can't be reached: the wrap still renders, numbers still come from statFor.
export function localCopy(pub) {
  const card = ([kicker, headline, body, sticker], extra = {}) => ({ kicker, headline, body, sticker, ...extra });
  const c = { cover: card(["Unofficially presenting", "{first_name}'s 2026 at Haas", "Tap through. We keep nothing.", "WRAPPED 2026"]) };
  for (const [id, t] of Object.entries(LOCAL)) if (pub[id] !== undefined) c[id] = card(t);
  if (c.wacky_event) c.wacky_event.pick = pub.wacky_event.candidates[0];
  const match = ["Axe", "Blue", "Gold", "Oski"].includes(pub.cohort) ? pub.cohort : "Oski";
  c.cohort = card(["Cohort energy", `Spiritually, you're ${match}`, "The calendar has spoken.", "COHORT ENERGY"], { match });
  c.dlp = card(["Your Defining Leadership Principle", "Forever in the front row", "You showed up, took notes and asked the question everyone was thinking.", "YOUR DLP"], { principle: "Students Always" });
  c.share = card(["That's a wrap on 2026", "Go Bears.", "", ""], { promotion: "Chief Calendar Officer" });
  return c;
}

export function cardModels(copy) {
  return CARD_ORDER.filter((id) => copy[id]).map((id) => ({ id, ...copy[id] }));
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function render(root, cards, priv, pub = {}, copy = {}) {
  const first = (priv.first_name || "You").toUpperCase();
  let i = 0;
  root.replaceChildren();
  const deck = el("div", "deck");
  root.append(deck);

  const draw = (dir = 0) => {
    const c = cards[i];
    const theme = i % 2 === 0 ? "field-blue" : "field-gold";
    const card = el("section", `card ${theme}${dir ? " enter" : ""}`);
    const field = el("div", "field");
    const word = c.id === "cover" ? first : FIELD_WORDS[c.id] || first;
    for (let r = 0; r < 4; r++) field.append(el("span", "field-row", `${word} ${word} ${word}`));
    card.append(field);

    const sheet = el("div", "sheet");
    const top = el("header", "topbar");
    const dots = el("div", "dots");
    cards.forEach((_, j) => dots.append(el("span", j === i ? "dot on" : "dot")));
    top.append(dots, el("span", "label", `${first}'S 2026`));
    sheet.append(top);
    if (c.kicker) sheet.append(el("span", "kicker", fillPlaceholders(c.kicker, priv)));
    let stat = null;
    try { stat = statFor(c.id, pub, priv, copy); } catch { stat = null; }
    if (stat) {
      const box = el("div", "stat");
      // Names, personas and phrases run long; numbers stay poster-sized.
      const size = stat.value.length > 24 ? "stat-value longer" : stat.value.length > 9 ? "stat-value long" : "stat-value";
      box.append(el("span", size, stat.value), el("span", "stat-label", stat.label));
      if (stat.roster) {
        const list = el("ul", "roster");
        for (const line of stat.roster) list.append(el("li", "", line));
        box.append(list);
      }
      sheet.append(box);
    }
    const headline = visibleHeadline(stat, fillPlaceholders(c.headline, priv));
    if (headline) sheet.append(el("h1", "headline", headline));
    if (c.body) sheet.append(el("p", "body", fillPlaceholders(c.body, priv)));
    if (c.sticker) sheet.append(el("span", "sticker", fillPlaceholders(c.sticker, priv)));
    if (c.id === "share" && c.promotion) sheet.append(el("div", "promo", fillPlaceholders(c.promotion, priv)));
    if (c.id === "share") {
      const lab = el("label", "ob-row");
      const box = el("input");
      box.type = "checkbox";
      box.checked = root.dataset.includeNames === "1";
      box.onchange = () => { root.dataset.includeNames = box.checked ? "1" : ""; };
      lab.append(box, document.createTextNode(" Include names on the image"));
      sheet.append(lab);
    }

    const nav = el("nav", "controls");
    const prev = el("button", "btn", "←");
    const share = el("button", "btn share", "Share");
    const next = el("button", "btn", i === cards.length - 2 ? "One last thing →" : "→");
    prev.disabled = i === 0;
    next.disabled = i === cards.length - 1;
    prev.onclick = () => go(-1);
    next.onclick = () => go(1);
    share.onclick = () => root.dispatchEvent(new CustomEvent("share", { detail: { includeNames: root.dataset.includeNames === "1" } }));
    nav.append(prev, share, next);
    sheet.append(nav);
    card.append(sheet);

    const old = deck.firstChild;
    if (old && dir) {
      old.classList.remove("enter"); // .card.enter would otherwise outrank the turn animation (2nd turn onward)
      old.classList.add("curl-out");
      const drop = () => old.remove();
      old.addEventListener("animationend", drop, { once: true });
      setTimeout(drop, 900); // fallback if animationend never fires (tab hidden, rapid taps)
      deck.append(card);
    } else {
      deck.replaceChildren(card);
    }
  };

  const go = (d) => {
    const n = i + d;
    if (n < 0 || n >= cards.length) return;
    i = n;
    draw(d);
  };

  document.onkeydown = (e) => {
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  };
  // Swipe to turn pages, as in every story deck. A mostly-vertical drag is a scroll and is left alone.
  let touch = null;
  deck.addEventListener("touchstart", (e) => { touch = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  deck.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    if (!touch || !t) return;
    const dx = t.clientX - touch.clientX, dy = t.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  draw();
}
