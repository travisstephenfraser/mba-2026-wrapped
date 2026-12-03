// Card model + DOM render. Copy text arrives with placeholders; names fill in here, locally.
export const CARD_ORDER = [
  "cover", "class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
  "top_classmate", "jargon", "career_genre", "partiful", "cohort", "dlp", "share",
];

const FIELD_WORDS = {
  class_hours: "CLASS", coffee_chats: "COFFEE", busiest_week: "GRIND", latest_night: "LATE",
  b2b_streak: "BACK2BACK", top_classmate: "BESTIE", jargon: "SYNERGY", career_genre: "CAREER", partiful: "PARTY", cohort: "COHORT",
  dlp: "DLP", share: "GO BEARS",
};

export function fillPlaceholders(text, priv) {
  return String(text ?? "").replace(/\{(\w+)\}/g, (_, k) => (priv?.[k] ? priv[k] : "someone"));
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

export function render(root, cards, priv) {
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
    sheet.append(el("h1", "headline", fillPlaceholders(c.headline, priv)));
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
  draw();
}
