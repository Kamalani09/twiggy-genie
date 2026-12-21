import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const client = new Client({ name: "desktop-check", version: "1" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./claude-bridge.mjs", import.meta.url))],
    env: { TWIGGY_URL: process.env.TWIGGY_URL || "http://127.0.0.1:3000" },
  }),
);
try {
  assert.equal((await client.listTools()).tools.length, 8);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  assert((await call("add_to_cart", { dish_id: "D0002" })).isError);
  assert.equal(
    (await call("add_to_cart", { dish_id: "D0001" })).structuredContent.total,
    343,
  );
  assert((await call("place_order", { confirmation_id: "invalid" })).isError);
  assert((await call("preview_order")).structuredContent.confirmation_id);
  console.log("Desktop stdio to Streamable HTTP passed");
} finally {
  await client.close();
}
