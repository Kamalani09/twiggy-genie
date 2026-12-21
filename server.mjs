import { model } from "./planner.mjs";
import { read, update, query, groupHost, cloud } from "./storage.mjs";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import express from "express";
import {
  randomUUID,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  profile,
  inputs,
  outputs,
  run,
  cities,
  allergens,
  status,
} from "./commerce.mjs";
import { chat } from "./genie.mjs";
const app = express(),
  port = Number(process.env.PORT || 3000);
const hash = (x) => createHash("sha256").update(x).digest("hex");
const derive = (pw, salt) => promisify(scrypt)(pw, salt, 64);
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  if (
    req.method === "POST" &&
    ["/api/chat", "/api/login", "/api/signup", "/api/eval/token"].includes(
      req.path,
    )
  ) {
    const key = req.ip + req.path;
    hits.set(key, (hits.get(key) || 0) + 1);
    if (hits.get(key) > (req.path === "/api/login" ? 30 : 240))
      return res.status(429).json({ error: "Please wait a minute." });
  }
  next();
});
app.use(express.json({ limit: "16kb" }), express.static("public"));
app.get("/", (_, res) => res.redirect(302, "/index.html"));
app.get("/health", (_, res) => res.json({ ok: true, model: model || null }));
app.get("/api/options", (_, res) =>
  res.json({
    cities,
    allergens,
    cloudAI: Boolean(process.env.VERCEL && model),
    poll: cloud || process.env.POLL_TRACKING === "1",
  }),
);
app.post(["/api/eval/token", "/api/signup", "/api/login"], async (req, res) => {
  const guest = req.path.endsWith("token"),
    login = req.path.endsWith("login");
  const email = guest
    ? null
    : z.string().email().parse(req.body.email).toLowerCase();
  const pw = guest ? null : z.string().min(8).max(200).parse(req.body.password);
  let uid = randomUUID();
  if (login) {
    const row = await query("SELECT * FROM users WHERE email=?", email);
    const key = await derive(pw, row?.id || uid);
    if (!row || !timingSafeEqual(key, Buffer.from(row.password, "hex")))
      return res.sendStatus(401);
    uid = row.id;
  } else {
    const p = profile.parse(req.body);
    await query(
      "INSERT INTO users VALUES(?,?,?,?)",
      uid,
      email,
      guest ? null : (await derive(pw, uid)).toString("hex"),
      JSON.stringify({ profile: p, cart: {}, orders: [] }),
    );
  }
  const token = randomBytes(32).toString("hex");
  await query(
    "INSERT INTO sessions VALUES(?,?,?)",
    hash(token),
    uid,
    Date.now() + 86400000,
  );
  res.json({ token });
});
app.use(async (req, res, next) => {
  const auth = req.headers.authorization || "";
  const row =
    auth.startsWith("Bearer ") &&
    (await query(
      "SELECT uid FROM sessions WHERE hash=? AND expires>?",
      hash(auth.slice(7)),
      Date.now(),
    ));
  if (!row) return res.set("WWW-Authenticate", "Bearer").sendStatus(401);
  req.uid = row.uid;
  next();
});
app.get("/api/profile", async (req, res) =>
  res.json((await read(req.uid)).profile),
);
app.put("/api/profile", async (req, res) =>
  res.json(
    await update(req.uid, (u) => {
      u.cart = {};
      u.preview = null;
      u.filters = {};
      u.offers = null;
      u.limit = null;
      u.group = null;
      u.pending = null;
      return (u.profile = profile.parse(req.body));
    }),
  ),
);
app.post("/api/logout", async (req, res) => {
  await query(
    "DELETE FROM sessions WHERE hash=?",
    hash(req.headers.authorization.slice(7)),
  );
  res.sendStatus(204);
});
const descriptions = [
  "Search local restaurants and matching dishes. Prices INR. ETA minutes. Open only by default.",
  "List dishes compatible with your profile.",
  "Add quantity, set absolute quantity (zero removes), or replace whole cart. For an atomic swap use mode add with replace_dish_id set to the old line. Invalidates preview.",
  "Review cart and most recent non-cancelled first item.",
  "Show user full preview and ask for explicit yes. Warn over budget. Ask twice above 2000. Valid five minutes.",
  "Only after user approval of preview. Set confirm_high_value only after second approval above INR 2000.",
  "Track by id or most recent order.",
  "Cancel before preparation begins.",
];
function makeServer(uid) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });
  Object.entries(inputs).forEach(([name, inputSchema], i) => {
    server.registerTool(
      name,
      {
        description: descriptions[i],
        inputSchema,
        outputSchema: outputs[name],
      },
      async (a) => {
        const result = z.object(outputs[name]).parse(await run(uid, name, a));
        return {
          structuredContent: result,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      },
    );
  });
  return server;
}
app.post("/mcp", async (req, res) => {
  const server = makeServer(req.uid);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (_, res) => res.sendStatus(405));
for (const name of Object.keys(inputs))
  app.post("/api/" + name, async (req, res) =>
    res.json(await run(req.uid, name, req.body)),
  );
app.post("/api/group", async (req, res) => {
  const key = randomUUID();
  await update(req.uid, (u) => {
    u.group = req.body.close
      ? null
      : { hash: hash(key), expires: Date.now() + 1800000 };
  });
  res.json({ key: req.body.close ? null : key });
});
app.post("/api/contribute", async (req, res) => {
  const { key, dish_id } = z
    .object({ key: z.string().uuid(), dish_id: z.string().regex(/^D\d{4}$/) })
    .parse(req.body);
  const host = await groupHost(hash(key));
  if (!host || host.id === req.uid)
    return res
      .status(400)
      .json({ error: "Use an active invite from another account." });
  if (!(await read(req.uid)).cart[dish_id])
    return res.status(400).json({ error: "Choose a dish in your cart." });
  const owner = await read(host.id);
  await run(host.id, "add_to_cart", {
    dish_id,
    quantity: 1,
    exclude_allergens: owner.filters?.exclude_allergens || [],
    max_total: owner.limit ?? undefined,
  });
  res.json({ added: dish_id });
});
app.get("/api/latest", async (req, res) => {
  const o = (await read(req.uid)).orders[0];
  res
    .set("Cache-Control", "no-store")
    .json(o ? { id: o.order_id, status: status(o) } : null);
});
app.get("/api/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
  });
  let last = "";
  async function tick() {
    const o = (await read(req.uid)).orders[0];
    if (o && last !== o.order_id + status(o)) {
      last = o.order_id + status(o);
      res.write(
        "data: " +
          JSON.stringify({ id: o.order_id, status: status(o) }) +
          "\n\n",
      );
    } else res.write(": live\n\n");
  }
  const sendTick = () => tick().catch(() => res.end());
  sendTick();
  const timer = setInterval(sendTick, 2000);
  res.on("close", () => clearInterval(timer));
});
const busy = new Set();
app.post("/api/chat", async (req, res) => {
  const uid = req.uid,
    message = z.string().trim().min(1).max(600).parse(req.body.message);
  if (busy.has(uid)) return res.sendStatus(409);
  busy.add(uid);
  res.set({
    "Content-Type": "application/x-ndjson",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = (x) => res.write(JSON.stringify(x) + "\n");
  const client = new Client({ name: "genie", version: "1.0.0" });
  try {
    if (cloud || process.env.MEMORY_MCP) {
      const [a, b] = InMemoryTransport.createLinkedPair();
      const server = makeServer(uid);
      await server.connect(a);
      await client.connect(b);
    } else
      await client.connect(
        new StreamableHTTPClientTransport(
          new URL("http://127.0.0.1:" + port + "/mcp"),
          {
            requestInit: {
              headers: { Authorization: req.headers.authorization },
            },
          },
        ),
      );
    async function call(name, args = {}) {
      const start = Date.now();
      const r = await client.callTool({ name, arguments: args });
      emit({ tool: name, args, ms: Date.now() - start, error: !!r.isError });
      if (r.isError) throw Error(r.content[0].text);
      if (r.structuredContent.items) emit({ cart: r.structuredContent });
      return r.structuredContent;
    }
    const reply = await chat(
      uid,
      message,
      call,
      emit,
      req.body.cloudAI === true,
    );
    for (const chunk of reply.match(/.{1,22}(?:\s|$)|\S+/gs) || [])
      emit({ chunk });
  } catch (e) {
    emit({ error: true, chunk: e.message });
  } finally {
    busy.delete(uid);
    res.end();
    await client.close();
  }
});
app.use((e, req, res, next) =>
  res.status(400).json({
    error:
      e instanceof z.ZodError
        ? "Check profile, password or tool fields"
        : e.code
          ? "Request failed or email already registered"
          : e.message,
  }),
);
export default app;
if (!process.env.VERCEL)
  app.listen(port, process.env.BIND || "127.0.0.1", () =>
    console.log("Twiggy listening on " + port),
  );
