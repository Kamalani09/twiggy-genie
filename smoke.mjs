import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const base = new URL(process.argv[2] || "http://127.0.0.1:3000");
const headers = { "Content-Type": "application/json" };
async function request(path, data) {
  const response = await fetch(new URL(path, base), {
    headers,
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(60000),
  });
  assert(response.ok, path + " " + response.status);
  return response;
}
assert.match(await (await request("/")).text(), /Twiggy/);
const { token } = await (
  await request("/api/eval/token", {
    diet: "veg",
    city: "Bengaluru",
    allergens: ["peanut"],
    budget: 500,
  })
).json();
headers.Authorization = "Bearer " + token;
const client = new Client({ name: "deployment-check", version: "1" });
await client.connect(
  new StreamableHTTPClientTransport(new URL("/mcp", base), {
    requestInit: { headers },
  }),
);
assert.equal((await client.listTools()).tools.length, 8);
const call = async (name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  assert(!result.isError, name);
  return result.structuredContent;
};
await call("add_to_cart", { dish_id: "D0001" });
const { confirmation_id } = await call("preview_order");
const { order } = await call("place_order", { confirmation_id });
assert.equal(
  (await call("cancel_order", { order_id: order.order_id })).order.status,
  "CANCELLED",
);
await client.close();
console.log("Web, auth, 8 tools and simulated checkout passed");
if ((await (await request("/health")).json()).model) {
  const events = (
    await (
      await request("/api/chat", { message: "I have a sweet tooth" })
    ).text()
  )
    .trim()
    .split("\n")
    .map(JSON.parse);
  console.log(events.filter((e) => e.planner));
  assert(events.some((e) => e.args?.cuisine === "Desserts"));
  assert(events.some((e) => e.choices));
  assert(!events.some((e) => e.tool === "add_to_cart"));
  console.log("Model-assisted suggestions passed");
  const ranked = (
    await (
      await request("/api/chat", { message: "Compare quick meals under 450" })
    ).text()
  )
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert(ranked.some((e) => e.planner?.includes("ranked menu")));
  const cards = ranked.find((e) => e.choices).choices;
  assert(
    cards.length &&
      cards.every(
        (d) =>
          d.price <= 450 &&
          d.veg_type === "veg" &&
          !d.allergens.includes("peanut"),
      ),
  );
  console.log("Model-ranked cards passed");
}
