// Share image: a collage of scalloped stamp tiles on a 1080x1920 canvas. Names are off unless the user opts in.
import { clock, listJoin } from "./cards.js";
import { ARCHETYPES } from "./stats/archetype.js";
const BLUE = "#003057";
const GOLD = "#FDB515";
const PAPER = "#F2F2F2";
const W = 1080;
const H = 1920;
const MAX_TILES = 7;

const fmt = (x) => (typeof x === "number" && !Number.isInteger(x) ? x.toFixed(1) : Number(x).toLocaleString("en-US"));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Mirrors api/_copy_check.py JOB_TITLE: the promotion is on the image by default, so only a short job title gets drawn.
const JOB_TITLE = /\b(chief|officer|vp|vice president|head|director|lead|manager|president|captain|czar|guru|wizard|ninja|champion|commissioner|ambassador|minister|dean|chair|principal|partner|ceo|coo|cfo|cto|cmo|founder|executive|strategist|architect|specialist|curator|whisperer|overlord|maestro)\b/i;
const titleShaped = (p) => p.length <= 40 && p.split(/\s+/).length <= 6 && JOB_TITLE.test(p);

export function shareTiles(pub, priv, copy, { includeNames = false } = {}) {
  const tiles = [];
  const add = (big, label) => tiles.push({ big: String(big), label });
  if (copy?.share?.promotion) {
    // Only {first_name} is filled on the image; other placeholders are dropped so names stay off unless opted in.
    const promo = copy.share.promotion.replace(/\{first_name\}/g, priv?.first_name || "You").replace(/\{\w+\}/g, "")
      .replace(/\s+([,.!?])/g, "$1").replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim();
    if (promo && titleShaped(promo)) add(promo, "YOUR UNOFFICIAL PROMOTION");
  }
  if (pub.coffee_chats) add(fmt(pub.coffee_chats), "MEETINGS & COFFEE CHATS");
  if (pub.partiful?.events) add(fmt(pub.partiful.events), "PARTIFUL EVENTS");
  if (pub.jargon?.top?.[0]) add(`\u201c${pub.jargon.top[0].phrase}\u201d`, `YOUR SIGNATURE PHRASE \u00b7 ${fmt(pub.jargon.top[0].count)}x`);
  if (pub.class_hours) add(fmt(pub.class_hours), "HOURS IN CLASS");
  if (pub.top_classmate && includeNames && priv?.top_classmate) add(priv.top_classmate, "PARTNER IN CRIME");
  if (pub.clique && includeNames && priv?.clique?.length >= 2) add(listJoin(priv.clique), "YOUR CLIQUE");
  if (pub.b2b_streak) add(fmt(pub.b2b_streak), "MEETINGS BACK TO BACK");
  if (pub.latest_night?.end_local) add(clock(pub.latest_night.end_local), "LATEST CALENDAR EXIT");
  if (copy?.cohort?.match) add(copy.cohort.match, "COHORT ENERGY");
  if (pub.career_genre?.genre) add(ARCHETYPES[pub.career_genre.genre]?.name || cap(pub.career_genre.genre), "CAREER PERSONA");
  if (pub.busiest_week?.hours) add(fmt(pub.busiest_week.hours), "HOURS IN YOUR WORST WEEK");
  const colors = [GOLD, PAPER]; // never blue: the canvas background is Haas Blue
  return tiles.filter((t) => t.big !== "0").slice(0, MAX_TILES).map((t, i) => ({ ...t, bg: colors[i % 2] }));
}

function scallop(ctx, x, y, w, h, r) {
  // Postage-stamp edge: semicircle bites every 2r along each side.
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let cx = x; cx < x + w; cx += 2 * r) ctx.arc(cx + r, y, r, Math.PI, 0, true);
  for (let cy = y; cy < y + h; cy += 2 * r) ctx.arc(x + w, cy + r, r, -Math.PI / 2, Math.PI / 2, true);
  for (let cx = x + w; cx > x; cx -= 2 * r) ctx.arc(cx - r, y + h, r, 0, Math.PI, true);
  for (let cy = y + h; cy > y; cy -= 2 * r) ctx.arc(x, cy - r, r, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
}

function fitText(ctx, text, maxW, size, weight, family) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    s -= 4;
  } while (ctx.measureText(text).width > maxW && s > 24);
}

export function drawShare(canvas, tiles, firstName) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = BLUE;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = GOLD;
  ctx.textBaseline = "alphabetic";
  fitText(ctx, `${firstName.toUpperCase()}'S 2026`, W - 120, 150, 900, '"Barlow Condensed", Arial');
  ctx.fillText(`${firstName.toUpperCase()}'S 2026`, 60, 210);
  ctx.font = '700 40px "Barlow Condensed", Arial';
  ctx.fillStyle = PAPER;
  ctx.fillText("MBA 2026 WRAPPED (UNOFFICIAL)", 64, 270);

  const pad = 40;
  const colW = (W - 60 * 2 - pad) / 2;
  const rowH = 330;
  let y = 340;
  tiles.forEach((t, i) => {
    const wide = i === 0; // promotion spans both columns
    const col = wide ? 0 : (i - 1) % 2;
    if (!wide && col === 0 && i > 1) y += rowH + pad;
    if (i === 1) y += rowH + pad;
    const x = 60 + col * (colW + pad);
    const w = wide ? W - 120 : colW;
    ctx.save();
    ctx.translate(x + w / 2, y + rowH / 2);
    ctx.rotate(((i % 2 ? 1 : -1) * (1 + (i % 3))) * Math.PI / 180);
    ctx.translate(-(x + w / 2), -(y + rowH / 2));
    scallop(ctx, x, y, w, rowH, 12);
    ctx.fillStyle = t.bg;
    ctx.fill();
    const ink = t.bg === BLUE ? GOLD : BLUE;
    ctx.fillStyle = ink;
    fitText(ctx, t.big, w - 60, wide ? 96 : 120, 800, '"Barlow", Arial');
    ctx.fillText(t.big, x + 30, y + rowH / 2 + 30);
    ctx.font = '700 28px "Barlow Condensed", Arial';
    ctx.fillText(t.label, x + 30, y + rowH - 36);
    ctx.restore();
  });

  ctx.fillStyle = "#808080";
  ctx.font = '400 26px Inter, Arial';
  ctx.fillText("Unofficial, student-made. Not affiliated with or endorsed by UC Berkeley Haas.", 60, H - 60);
}

export async function downloadShare(tiles, firstName) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  drawShare(canvas, tiles, firstName);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "mba-2026-wrapped.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
