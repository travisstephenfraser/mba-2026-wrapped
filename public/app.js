import { cardModels, render } from "./js/cards.js";

const root = document.getElementById("app");

async function getCopy(publicStats) {
  const r = await fetch("/api/copy", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(publicStats),
  });
  if (!r.ok) throw new Error(`copy ${r.status}`);
  return (await r.json()).copy;
}

async function main() {
  const params = new URLSearchParams(location.search);
  if (!params.has("fixture")) {
    root.innerHTML = "";
    const p = document.createElement("p");
    p.className = "loading";
    p.textContent = "Sign-in arrives in a later build. Add ?fixture=1 to preview.";
    root.append(p);
    return;
  }
  const { public: pub, private: priv } = await (await fetch("/fixtures/stats.json")).json();
  const copy = await getCopy(pub);
  render(root, cardModels(copy), priv);
}

main().catch((e) => { root.textContent = `Something broke: ${e.message}`; });
