# Twiggy Genie

Order from 120 restaurants across six Indian cities using a chat interface or an MCP assistant. The demo uses 3,000 dishes from the India AI Open challenge and simulates delivery without charging anyone.

## Run locally

Use Node 22.20+, npm, curl and a ZIP-capable tar. Linux users need bsdtar from libarchive-tools. The seed command fetches the organizer's archive and verifies its checksum.

```sh
npm ci
npm run seed
npm test
npm start
```

Open http://localhost:3000 and choose **Try as guest**. For a demo, use Bengaluru, vegetarian and peanut allergy. Try “spicy under ₹300 in 30 minutes”, “make it two”, then “yes”. Watch the cart total and tracking messages. Try “my usual” for the first item of the latest non-cancelled order. Speech recognition fills the composer for review on supported browsers. Limited Hinglish includes “teekha khana 250 se kam” and “haan”.

## Connect an MCP assistant

Create a fresh test user with this request. Replace the origin with your deployment URL for remote clients.

```sh
curl -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

In MCP Inspector, select Streamable HTTP, URL `http://localhost:3000/mcp`, and set `Authorization: Bearer <token>` using the returned token. List tools. A Cursor server configuration looks like this:

```json
{"mcpServers":{"twiggy":{"url":"http://localhost:3000/mcp","headers":{"Authorization":"Bearer REPLACE_ME"}}}}
```

Keep tokens out of source control. Tokens expire after 24 hours. Supported diets are veg, jain, eggetarian and nonveg. GET /api/options lists cities and allergen labels.

| Tool | Example arguments |
| --- | --- |
| search_restaurants | `{"max_price":350,"max_eta":30,"min_rating":4,"veg":true}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1,"mode":"set"}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"ID_FROM_PREVIEW"}` |
| track_order | `{}` for latest or supply order_id |
| cancel_order | `{"order_id":"ID_FROM_PLACEMENT"}` |

Show the preview and obtain approval before placement. For totals above ₹2,000 ask again and include `"confirm_high_value":true`. Use quantity zero to remove a dish. REST equivalents accept POST /api/<tool_name> with the same JSON and bearer header.

## Evaluation

`npm test` starts an isolated in-memory server on port 31782, creates fresh profiles and runs all 40 supplied rows through chat and the official Streamable HTTP client. Several scenarios repeat across cities. Results from a local Node 22.20 run:

| Metric | Result |
| --- | ---: |
| Task success | 35/40 (87.5%) |
| Measured constraint violations | 0/40 |
| Mean MCP calls per task | 3.525 |
| Mean latency including affirmative follow-ups, excluding signup | 46 ms |
| Model cost per task | $0 |

Genie uses a rules-based planner with no hosted model. Tool events stream as calls finish, followed by chunked reply text. The harness checks declared diet, allergens, explicit totals, premature placement, expected clarifications, refusals and selected dish constraints. It counts unavailable requests as failures when a concrete preview is expected. Separate assertions cover MCP schemas, authentication, user isolation, expiry, stale IDs, replay, closed kitchens, high-value approval, cancellation and quantity edits. The process fails on measured violations or assertion failures. Task misses are reported separately.

**Misses** — Pune had no paneer biryani for intent 5. Chicken biryani requests 15 and 29 and desserts under ₹150 in 20 and 34 also had no compatible local search result. Genie declines instead of silently substituting. Intent 6 names an unknown restaurant, so the test checks clarification. The MCP suite separately checks that injected descriptions stay out of search output.

**Walkthrough** — The Pune miss left the expensive-order flow untested. A separate Bengaluru test now edits a dosa order to 50 portions and verifies that one yes cannot place it. An SDK validation failure also exposed an internal cancellation field. The server now projects results through its declared output schema before returning them.

## Deployment

```sh
docker build -t twiggy-genie .
docker run -p 3000:3000 -v twiggy-data:/data twiggy-genie
```

Run one persistent container behind HTTPS with streaming enabled. Use PORT to change the listen port and DB for the SQLite path. Only simulated orders are supported. The parser handles a limited vocabulary and single-item swaps. Voice depends on browser support. See [architecture and limitations](ARCHITECTURE.md).
