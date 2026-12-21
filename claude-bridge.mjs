import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const base = new URL(process.env.TWIGGY_URL || "http://127.0.0.1:3000");
if (
  base.protocol !== "https:" &&
  !["127.0.0.1", "localhost"].includes(base.hostname)
)
  throw Error("Remote MCP requires HTTPS");
const guest = await fetch(new URL("/api/eval/token", base), {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
    budget: 500,
  }),
  signal: AbortSignal.timeout(30000),
});
if (!guest.ok) throw Error("Twiggy guest session unavailable");
const { token } = await guest.json();
const remote = new Client({ name: "twiggy-desktop", version: "1.0.0" });
await remote.connect(
  new StreamableHTTPClientTransport(new URL("/mcp", base), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }),
);
const bridge = new Server(
  { name: "Twiggy Genie", version: "1.0.0" },
  { capabilities: { tools: {} } },
);
bridge.setRequestHandler(ListToolsRequestSchema, () => remote.listTools());
bridge.setRequestHandler(CallToolRequestSchema, (req) =>
  remote.callTool(req.params),
);
bridge.onclose = async () => {
  await remote.close();
};
await bridge.connect(new StdioServerTransport());
