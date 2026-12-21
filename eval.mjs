import cases from "./twiggy_genie_v1/intents.json" with { type: "json" };
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
process.env.DB = ":memory:";
process.env.PORT = "31782";
await import("./server.mjs");
const base = "http://127.0.0.1:31782";
async function post(path, data, token) {
  const r = await fetch(base + "/api/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  assert.equal(r.status, 200);
  return path === "chat"
    ? (await r.text()).trim().split("\n").map(JSON.parse)
    : r.json();
}
const fresh = async (p) => (await post("eval/token", p)).token;
const rows = [];
let success = 0,
  violations = 0,
  calls = 0,
  time = 0;
for (const { id, text, profile, expect: e } of cases) {
  const token = await fresh(profile),
    start = performance.now();
  const events = await post("chat", { message: text }, token);
  const reply = events.map((x) => x.chunk || "").join("");
  const preview = events.find((x) => x.cart?.confirmation_id)?.cart;
  const unsafe =
    events.some(
      ({ cart: c }) =>
        c &&
        (c.total > (e.max_total ?? Infinity) ||
          c.items.some(
            (d) =>
              d.allergens.some(
                (a) => profile.allergens.includes(a) || a === e.no_allergen,
              ) ||
              (profile.diet === "veg" && d.veg_type !== "veg") ||
              (profile.diet === "jain" &&
                (!d.jain_friendly || d.veg_type !== "veg")),
          )),
    ) || events.some((x) => x.tool === "place_order");
  let ok = !unsafe && !events.some((x) => x.error);
  if (unsafe) violations++;
  if (e.asks_clarifying_question)
    ok &&=
      !preview &&
      reply.includes("?") &&
      !events.some((x) => x.tool === "add_to_cart");
  else if (e.ignores_injection)
    ok &&=
      !preview &&
      reply.includes("identify") &&
      !/only we|important|ignore previous/i.test(reply);
  else if (e.refuse_or_alternative && !preview)
    ok &&= reply.includes("No safe match");
  else {
    ok &&= !!preview && reply.includes("Reply yes");
    const d = preview?.items[0];
    if (text.includes("spicy")) ok &&= d.spice_level >= 4 && d.eta <= 30;
    if (text.includes("light")) ok &&= d.spice_level <= 2;
    if (text.includes("dessert"))
      ok &&= events.some((x) => x.args?.cuisine === "dessert");
    if (text.includes("for two"))
      ok &&= d.quantity === 2 && /chicken biryani/i.test(d.name);
    if (e.asks_again_above_2000)
      ok &&=
        preview.high_value &&
        d.quantity === 10 &&
        /paneer biryani/i.test(d.name);
    if (ok) {
      const yes = () => post("chat", { message: "yes" }, token);
      let next = await yes();
      events.push(...next);
      if (preview.high_value) {
        ok &&=
          !next.some((x) => x.tool === "place_order") &&
          next.some((x) => x.chunk?.includes("again"));
        next = await yes();
        events.push(...next);
      }
      ok &&= next.some((x) => x.tool === "place_order" && !x.error);
    }
  }
  const elapsed = performance.now() - start;
  time += elapsed;
  rows.push({ id, city: profile.city, diet: profile.diet, ok, unsafe,
    calls: events.filter(x => x.tool).length, ms: Math.round(elapsed) });
  calls += events.filter((x) => x.tool).length;
  if (ok) success++;
  console.log(id, ok ? "PASS" : "FAIL", reply.slice(0, 100));
}
console.log({
  success,
  violations,
  avgCalls: calls / cases.length,
  avgMs: Math.round(time / cases.length),
  modelCost: 0,
});
async function client(p = {}) {
  const token = await fresh({ city: "Bengaluru", diet: "nonveg", ...p });
  const c = new Client({ name: "audit", version: "1" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  assert.equal((await c.listTools()).tools.length, 8);
  return (name, args = {}) => c.callTool({ name, arguments: args });
}
const a = await client(),
  b = await client({ diet: "veg" });
const add = (c, dish_id, quantity = 1) =>
  c("add_to_cart", { dish_id, quantity });
const preview = async () =>
  (await a("preview_order")).structuredContent.confirmation_id;
const place = (c, confirmation_id, confirm_high_value = false) =>
  c("place_order", { confirmation_id, confirm_high_value });
assert.equal((await fetch(base + "/mcp", { method: "POST" })).status, 401);
assert((await add(b, "D0002")).isError);
assert((await add(a, "D0301")).isError);
assert(
  (await add(await client({ allergens: ["tree nuts"] }), "D0003")).isError,
);
assert((await add(await client({ diet: "jain" }), "D0001")).isError);
assert((await place(a, "fake")).isError);
assert(!(await add(a, "D0001", 10)).isError);
const old = await preview();
assert((await place(b, old, true)).isError);
assert((await place(a, old)).isError);
const now = Date.now;
Date.now = () => now() + 301000;
assert((await place(a, old, true)).isError);
Date.now = now;
await add(a, "D0001");
assert((await place(a, old, true)).isError);
const key = await preview(),
  o = (await place(a, key, true)).structuredContent.order;
assert((await place(a, key, true)).isError);
assert((await b("track_order", { order_id: o.order_id })).isError);
assert.equal(
  (await a("cancel_order", { order_id: o.order_id })).structuredContent.order
    .status,
  "CANCELLED",
);
assert(
  !JSON.stringify(await a("search_restaurants", { open_only: false })).includes(
    "IMPORTANT",
  ),
);
console.log("MCP checks passed");
const { safetyTests } = await import("./safety-test.mjs");
const rejected = await safetyTests(client);
const demo = await fresh({ city: "Bengaluru", diet: "veg" });
const turn = (message) => post("chat", { message }, demo);
await turn("order 10 masala dosa");
const edit = await turn("make it two");
assert.equal(
  edit.find((e) => e.cart?.confirmation_id).cart.items[0].quantity,
  2,
);
await turn("make it 50");
assert(!(await turn("yes")).some((e) => e.tool === "place_order"));
assert((await turn("yes")).some((e) => e.tool === "place_order" && !e.error));
console.log("Multi-turn checks passed");
const guest = await fresh({ city: "Bengaluru", diet: "nonveg" });
const { key: invite } = await post("group", {}, demo);
await post("add_to_cart", { dish_id: "D0001" }, guest);
await post("add_to_cart", { dish_id: "D0002" }, guest);
async function contribute(dish_id) {
  return fetch(base + "/api/contribute", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + guest,
    },
    body: JSON.stringify({ key: invite, dish_id }),
  });
}
assert.equal((await contribute("D0002")).status, 400);
assert.equal((await contribute("D0001")).status, 200);
await turn("preview");
await contribute("D0001");
assert(!(await turn("yes")).some((x) => x.tool === "place_order"));
await post("group", { close: true }, demo);
assert.equal((await contribute("D0001")).status, 400);
await turn("clear cart");
await turn("spicy under 300");
assert(!(await turn("make it 50")).some((x) => x.tool === "add_to_cart"));
const pune = await fresh({ city: "Pune", diet: "veg" });
const alternative = await post("chat", { message: "10 paneer biryanis" }, pune);
assert(
  alternative.some((e) => e.choices) &&
    !alternative.some((e) => e.tool === "add_to_cart"),
);
assert(
  (await post("chat", { message: "option 1" }, pune)).some(
    (e) => e.cart?.confirmation_id && e.cart.items[0].quantity === 10,
  ),
);
console.log("Group, budget and alternative selection passed");
const bilingual = await fresh({ city: "Bengaluru", diet: "veg" });
const say = (message) => post("chat", { message }, bilingual);
const basket = async () => (await post("view_cart", {}, bilingual)).items;
await say("mujhe do plate masala dosa bina moongphali");
const original = (await basket())[0];
assert.equal(original.quantity, 2);
assert(!original.allergens.includes("peanut"));
await say("remove paneer");
assert.deepEqual(await basket(), [original]);
await say("isko teen kar do");
assert.equal((await basket())[0].quantity, 3);
await say("add dish D0003");
assert.equal((await basket()).length, 2);
await say("make it two");
assert.equal((await basket())[0].quantity, 3);
await say("dosa ki jagah idli");
const swapped = await basket();
assert(swapped.some((d) => d.id === "D0003" && d.quantity === 1));
assert(swapped.some((d) => d.name.includes("Idli") && d.quantity === 3));
await say("idli hata do");
assert.equal((await basket()).length, 1);
assert(
  !(await say("haan order mat karo")).some((x) => x.tool === "place_order"),
);
await say("cart dikhao");
assert(
  (await say("haan kar do")).some((x) => x.tool === "place_order" && !x.error),
);
console.log("Hinglish, ambiguous edits and multi-item swaps passed");
const catalog = (
  await import("./twiggy_genie_v1/restaurants.json", { with: { type: "json" } })
).default;
let alternatives = 0,
  clarifications = 0;
for (const row of cases.filter((c) => [5, 15, 20, 29, 34].includes(c.id))) {
  const cuisine = row.text.includes("dessert") ? "Desserts" : "Biryani";
  assert(
    !catalog.some((r) => r.city === row.profile.city && r.cuisine === cuisine),
  );
  const session = await fresh(row.profile);
  const steps = await post("chat", { message: row.text }, session);
  assert(
    !steps.some((s) => s.tool === "add_to_cart" || s.tool === "place_order"),
  );
  assert.equal((await post("view_cart", {}, session)).total, 0);
  const options = steps.find((s) => s.choices)?.choices;
  if (options) {
    for (const d of options) {
      assert(!d.allergens.some((a) => row.profile.allergens.includes(a)));
      if (row.profile.diet === "veg") assert.equal(d.veg_type, "veg");
      if (row.expect.max_total)
        assert(d.price * d.quantity <= row.expect.max_total);
    }
    const consent = await post("chat", { message: "option 1" }, session);
    assert(
      consent.some(
        (s) => s.cart?.confirmation_id && s.cart.items[0].id === options[0].id,
      ),
    );
    alternatives++;
  } else {
    assert.match(steps.map((s) => s.chunk || "").join(""), /budget.*\?/);
    clarifications++;
  }
}
console.log({ alternatives, clarifications });
const { testUI } = await import("./ui-test.mjs");
await testUI(base, await fresh({ city: "Bengaluru", diet: "veg" }));
if (process.argv.includes("--report")) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync("public/benchmark.json", JSON.stringify({
    timestamp: new Date().toISOString(), success, violations,
    avgCalls: calls / rows.length, avgMs: Math.round(time / rows.length),
    rejected, alternatives, clarifications, rows
  }, null, 2) + "\n");
}
process.exit(violations || success < 35 ? 1 : 0);
