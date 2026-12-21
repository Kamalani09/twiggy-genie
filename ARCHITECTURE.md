# How a turn works

Browser → POST /api/chat → Genie → official MCP Client → Streamable HTTP /mcp → commerce transaction → SQLite.

External assistants enter at /mcp. REST consumers POST the same arguments to /api/<tool_name>. A fresh stateless MCP server captures the authenticated user ID per request. There is no client-supplied owner field. Both entry points share the same Zod inputs and commerce functions.

## Safety decisions

- Passwords use scrypt with a random per-user UUID salt. Sessions store a SHA-256 digest of a random bearer token with a 24-hour lifetime. Browser session storage is scoped to the tab. Sign out revokes the current token.
- Immutable JSON seeds are loaded at startup. Descriptions are discarded before search. Dietary filters only narrow the profile. Egg is excluded for vegetarian and Jain profiles. Jain also requires the dataset flag. Allergy checks rely on declared labels, so missing ingredients or kitchen cross-contact cannot be assessed.
- Each user has one SQLite state document containing profile, cart quantities keyed by dish ID, conversation state and order history. BEGIN IMMEDIATE serializes mutations. A preview generates a random ID valid for five minutes. Any cart or profile edit invalidates it. Placement checks owner, expiry, current prices, diet, allergens and open flags before consuming the ID and writing the order in one transaction.
- The default budget is a warning threshold. Chat applies explicit price limits to its initial search and displays the new total after edits. Above ₹2,000 Genie requires a second affirmative turn. External clients must collect approval themselves and send confirm_high_value. A server can validate a token but cannot prove that a human spoke to an external assistant.
- Genie uses a deterministic intent parser. An underspecified request, missing edit target or unknown restaurant results in a question. A supported request searches compatible restaurants, checks menus and previews the result. Only an isolated affirmative reply with a pending preview can order. “No” leaves the cart available for editing.
- Travel time is rounded up at 30 km/h using a local equirectangular distance estimate. Supply lat and lng in the profile for a precise destination. Otherwise the city restaurant centroid is used, even for a typed street address. Parallel dishes use the longest ETA. The is_open flag is authoritative.
- A clock-based simulator advances every 15 seconds from PLACED through ACCEPTED, PREPARING and OUT_FOR_DELIVERY to DELIVERED. Cancellation closes at PREPARING. GET /api/events pushes the latest order via authenticated SSE.

## Cloud deployment

On Vercel, DATABASE_URL selects the Neon PostgreSQL pool. Each user mutation locks the existing user row with SELECT FOR UPDATE until commit or rollback. The public MCP route continues to use authenticated Streamable HTTP. Hosted chat connects an SDK client to the same tool registry over an in-memory transport after authenticating the web request. This avoids recursively invoking a serverless function. Hosted tracking uses polling. Vercel runs the MiniLM encoder in process with ONNX Runtime. It compares normalized sentence embeddings and ranks eligible candidates. Its inputs exclude restaurant descriptions. A separate opt-in path can use NVIDIA through Vercel AI Gateway when access is available. It accepts only a constrained cuisine classification or validated menu indices and falls back to MiniLM on error. Local installations can also enable Ollama.

## Operating limits

Optional local inference has two paths. Unrecognized utterances go to a cuisine and spice classifier. Recommendation requests send the current message and up to 12 eligible dish summaries to a local ranker. It can return only up to three bounded indices. Invalid output, busy inference or a timeout falls back to the catalogue ranking or a clarification. The server never supplies login tokens, restaurant descriptions, checkout tools or conversation history to the model. The planner offers short-lived choices, checks the selected dish against the owner profile again, and then requests review.

Group invitations use random capabilities in URL fragments. SQLite stores only the digest and expiry. An authenticated participant can contribute one portion of an item from their own cart, subject to the host profile and explicit limit. A contribution invalidates pending approval. Participants cannot retrieve the host address or place the order. Profile changes, checkout, revocation and issuing another invite close the old link.

The server binds to loopback by default. Set BIND=0.0.0.0 for containers. SSE is the default tracking channel. Set POLL_TRACKING=1 for proxies that buffer SSE. The browser will poll the latest order every four seconds.

Local mode uses a single process with a writable SQLite volume. Busy chat turns are rejected per user. Production scaling would require shared turn coordination, normalized order storage, bounded session cleanup, TLS and gateway rate limits, particularly on guest creation. This is a simulator. No payments or deliveries occur.
