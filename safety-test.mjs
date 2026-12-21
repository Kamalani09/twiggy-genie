import assert from "node:assert/strict";
import dishes from "./twiggy_genie_v1/dishes.json" with { type: "json" };
import restaurants from "./twiggy_genie_v1/restaurants.json" with { type: "json" };

export async function safetyTests(client) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  let rejected = 0;
  const open = dishes.filter((d) => byId.get(d.restaurant_id).is_open);
  const users = new Map();
  async function deny(d, profile) {
    const p = { city: byId.get(d.restaurant_id).city, ...profile };
    const k = JSON.stringify(p);
    if (!users.has(k)) users.set(k, await client(p));
    const c = users.get(k);
    const before = (await c("view_cart")).structuredContent;
    const result = await c("add_to_cart", {
      dish_id: d.id,
      quantity: 1,
      mode: "replace",
      diet: "nonveg",
      exclude_allergens: [],
    });
    assert(result.isError, "Unsafe add " + d.id + " " + k);
    assert.deepEqual((await c("view_cart")).structuredContent, before);
    rejected++;
  }
  for (const a of new Set(open.flatMap((d) => d.allergens))) {
    for (const d of open.filter((x) => x.allergens.includes(a)).slice(0, 6))
      await deny(d, { allergens: [a] });
  }
  for (const [diet, unsafe] of [
    ["veg", (d) => d.veg_type === "egg"],
    ["veg", (d) => d.veg_type === "nonveg"],
    ["jain", (d) => d.veg_type === "veg" && !d.jain_friendly],
    ["eggetarian", (d) => d.veg_type === "nonveg"],
  ]) {
    for (const d of open.filter(unsafe).slice(0, 5)) await deny(d, { diet });
  }
  for (const r of restaurants.filter((x) => !x.is_open).slice(0, 5)) {
    await deny(
      dishes.find((d) => d.restaurant_id === r.id),
      {},
    );
  }
  const c = await client();
  const add = (quantity, max_total) =>
    c("add_to_cart", { dish_id: "D0001", quantity, max_total });
  assert(!(await add(1, 343)).isError);
  assert((await add(1, 685)).isError);
  assert.equal((await c("view_cart")).structuredContent.total, 343);
  const first = (await c("preview_order")).structuredContent;
  const next = (await c("preview_order")).structuredContent;
  const order = (confirmation_id) => c("place_order", { confirmation_id });
  assert((await order(first.confirmation_id)).isError);
  const race = await Promise.all([
    order(next.confirmation_id),
    order(next.confirmation_id),
  ]);
  assert.equal(race.filter((r) => !r.isError).length, 1);
  assert(rejected >= 50);
  console.log(
    rejected +
      " blocked MCP additions, budget rollback, preview rotation and concurrent replay passed",
  );
  return rejected;
}
