import { test } from "node:test";
import assert from "node:assert/strict";
import { getCopy } from "../../public/js/copy.js";

const PUB = { coffee_chats: 3, totals: {}, cohort: null, titles: [] };

test("CR2: getCopy falls back to local copy when the endpoint hangs past the timeout", async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  const c = await getCopy(PUB, { fetchImpl: hang, timeoutMs: 20 });
  assert.ok(c.coffee_chats && c.cover);
});

test("CR2: getCopy falls back on non-200 and on invalid JSON", async () => {
  assert.ok((await getCopy(PUB, { fetchImpl: async () => ({ ok: false, status: 429 }) })).cover);
  assert.ok((await getCopy(PUB, { fetchImpl: async () => ({ ok: true, json: async () => { throw new Error("bad json"); } }) })).cover);
});

test("CR2: getCopy returns server copy when it arrives in time", async () => {
  const c = await getCopy(PUB, { fetchImpl: async () => ({ ok: true, json: async () => ({ copy: { cover: { headline: "from server" } } }) }) });
  assert.equal(c.cover.headline, "from server");
});

test("the client waits 45 s for copy: a copy call that needs a retry took 28.6 s, too close to the old 30 s", async () => {
  const { COPY_TIMEOUT_MS } = await import("../../public/js/copy.js");
  assert.equal(COPY_TIMEOUT_MS, 45000);
});
