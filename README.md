# Twiggy Genie

[Open Genie](https://twiggy-genie-kamalani09.vercel.app/) · [Live safety walkthrough](https://twiggy-genie-kamalani09.vercel.app/judges.html) · [Interview notes](WALKTHROUGH.md)

Production runs on Vercel and Neon PostgreSQL. No local process is required. The hosted chat uses MiniLM semantic search for unfamiliar requests and menu ranking. Code enforces the profile and checkout rules. Local installations can optionally use Ollama. The public MCP URL is `https://twiggy-genie-kamalani09.vercel.app/mcp`.

![Desktop guest view with menu suggestions and cart](docs/chat-1440.png)

[Mobile screenshot](docs/chat-360.png) · [Submission summary](SUBMISSION.md)

## How a request reaches checkout

```mermaid
flowchart TD
  Claude[Claude Desktop] -->|stdio| Bridge[Guest bridge]
  Bridge --> Remote[Authenticated HTTP /mcp]
  External[Remote MCP client] --> Remote
  Remote --> Tools[Eight MCP tools]
  Chat[Hosted Genie] -->|In-process MCP| Tools
  Chat --> Rank[MiniLM menu ranking]
  Tools --> Guard[Profile checks and confirmation]
  Guard --> DB[(Neon hosted or SQLite local)]
  DB --> Simulator[Simulated delivery status]
```

[Architecture](ARCHITECTURE.md) · [Demo script and interview Q&A](INTERVIEW.md) · [Recorded walkthrough workflow](https://github.com/Kamalani09/twiggy-genie/actions/runs/50866161091)

### Claude Desktop

Run `npm ci`, then add an entry under mcpServers with command set to your Node executable, args containing the absolute path to claude-bridge.mjs, and env.TWIGGY_URL set to the production origin above. Fully quit and reopen Claude Desktop. The bridge starts a fresh Bengaluru vegetarian guest with peanut exclusion and ₹500 default budget on each launch. It exposes the eight tools over stdio and forwards calls to the authenticated HTTP endpoint. Without TWIGGY_URL it connects to localhost port 3000. Run `node bridge-test.mjs` with the same environment to verify the bridge.

Order from 120 restaurants across six Indian cities using a chat interface or an MCP assistant. The demo uses 3,000 dishes from the India AI Open challenge and simulates delivery without charging anyone.

## Run locally

Use Node 22.20+ and npm. The seed command fetches the organizer's archive and verifies its checksum.

```sh
npm ci
npm run seed
npm test
npm start
```

Open http://localhost:3000 and choose **Try as guest**. For a demo, use Bengaluru, vegetarian and peanut allergy. Try “spicy under ₹300 in 30 minutes”, “make it two”, then “yes”. Watch the cart total and tracking messages. Try “my usual” for the first item of the latest non-cancelled order. Speech recognition fills the composer for review on supported browsers. Limited Hinglish includes “teekha khana 250 se kam” and “haan”.

## Try the advanced flows

* **Local AI** — With Ollama running and qwen3.5:4b installed, set `$env:OLLAMA_MODEL="qwen3.5:4b"` in PowerShell before starting. Try “I have a sweet tooth” for intent classification or “Compare quick meals under 450” for ranked menu cards. The model only ranks compatible results. Select a dish before it enters the cart. Direct dish requests and checkout use deterministic logic.
* **Local picks** — Select a card to add the displayed dish by ID. Prices, ETA, ratings and declared allergens come from the catalogue. AI-generated cuisine photos illustrate categories and do not represent an exact dish or its ingredients.
* **Share a meal** — Create an invite from Group order. Open the link in another browser profile, choose the same city and build a guest cart. Send a portion to the host. Both profiles must allow it. The host reviews the updated total before checkout. Invites expire after 30 minutes.
* **Time of day** — “Suggest a meal” uses Indian local time and the profile budget. Breakfast suggestions prioritize mild food.
* **Explicit budgets** — Try “spicy under ₹300”, then “make it 50”. To change the ceiling, say “budget 500”. Profile defaults trigger warnings, while explicit cart limits block checkout.
* **Deployment test** — Run `node smoke.mjs https://your-domain` against your own simulator. It creates a guest, lists tools, places and cancels one simulated order, and checks model suggestions when enabled.

## Editing an order

Try “mujhe do plate masala dosa bina moongphali”, “isko teen kar do”, then “cart dikhao”. To swap a single item in a mixed cart, use “dosa ki jagah idli” or “swap dosa for idli”. Name the specific item or ID when more than one dish matches. A separate “haan kar do” approves the latest preview. Use the quantity buttons to change individual lines without typing.

The MCP add_to_cart tool accepts an optional replace_dish_id in add mode. Validation and replacement run in the same transaction so an unavailable replacement cannot remove the old item. The Chromium regression suite runs via `node browser-test.mjs` after `npx playwright install chromium` and checks the guest checkout flow at 360, 768 and 1440 pixels.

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

[Inspect every recorded outcome or run six live checks](https://twiggy-genie-kamalani09.vercel.app/judges.html). Run `node eval.mjs --report` to refresh `public/benchmark.json` locally. Ordinary tests leave the snapshot unchanged.

`npm test` starts an isolated in-memory server on port 31782, creates fresh profiles and runs all 40 supplied rows through chat and the official Streamable HTTP client. Several scenarios repeat across cities. Results from a local Node 22.20 run:

| Metric | Result |
| --- | ---: |
| Task success | 35/40 (87.5%) |
| Measured constraint violations | 0/40 |
| Mean MCP calls per task | 4.0 |
| Mean latency including affirmative follow-ups, excluding signup | 26 ms |
| Model cost per task | $0 |

The benchmark uses deterministic routing with Ollama disabled. Latency excludes model inference and public network time. Tool events stream as calls finish, followed by chunked reply text. The harness checks declared diet, allergens, explicit totals, premature placement, expected clarifications, refusals and selected dish constraints. It counts unavailable requests as failures when a concrete preview is expected. Separate assertions cover the DOM checkout flow in jsdom, group invites, budget edits, alternative consent, MCP schemas, authentication, user isolation, expiry, stale IDs, replay, closed kitchens, double approval and cancellation. CI fails on a measured violation, failed assertion or fewer than 35 successful tasks.

**Misses** — Pune had no paneer biryani for intent 5. Chicken biryani requests 15 and 29 and desserts under ₹150 in 20 and 34 also had no compatible local search result. Genie declines instead of silently substituting. Intent 6 names an unknown restaurant, so the test checks clarification. The MCP suite separately checks that injected descriptions stay out of search output.

**Walkthrough** — The Pune miss left the expensive-order flow untested. A separate Bengaluru test now edits a dosa order to 50 portions and verifies that one yes cannot place it. An SDK validation failure also exposed an internal cancellation field. The server now projects results through its declared output schema before returning them.

**Additional regression suite** — 67 direct MCP attempts to add blocked dishes, including egg, non-vegetarian, Jain, allergen and closed-kitchen cases. Each rejection must preserve the original cart. Two simultaneous placement requests with the same confirmation must create exactly one order. These checks are separate from the 40 supplied rows. See the [demo walkthrough](WALKTHROUGH.md).

## Hosted inference and recovery tests

The default hosted model is [all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2). The Vercel build downloads checksum-verified ONNX weights. The server embeds food requests and compares them with cuisine descriptions or eligible dishes. It falls back to a clarification or catalogue order when uncertain or unavailable. Run node model-seed.mjs after npm run seed and set MINILM=1 to exercise this path locally.

The optional NVIDIA language model through Vercel AI Gateway requires a checked consent box and a provider account with free inference access. The account returned customer_verification_required during testing. The interface falls back to MiniLM. Only the current food request and candidate summaries go to the external model. Keep personal details out of food requests. The server checks the advertised input and output prices before enabling this route.

The original 35/40 result remains unchanged. An additional test found compatible alternatives in four of the five unavailable cases and verified that selecting one produces the expected preview. Hyderabad had no compatible vegetarian item within ₹150, so Genie asked about the budget. These tests do not count as original task successes.

To reproduce the demo, use the Record Twiggy walkthrough workflow in GitHub Actions. It creates a timed MP4 from isolated browser captures. All accounts and orders are simulated.

## Deployment

```sh
docker build -t twiggy-genie .
docker run -p 3000:3000 -v twiggy-data:/data twiggy-genie
```

Run one persistent container behind HTTPS with streaming enabled. Use PORT to change the listen port and DB for the SQLite path. Only simulated orders are supported. The parser handles a limited vocabulary and single-item swaps. Voice depends on browser support. See [architecture and limitations](ARCHITECTURE.md).
