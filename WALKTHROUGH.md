# Three-minute judge walkthrough

Use a new guest in Bengaluru with a vegetarian diet, peanut allergy and ₹500 budget. Use fictional address details.

## First minute — browse and negotiate

1. Show the local picks and the profile. Ask “Compare quick meals under 450”. Expand the trace to show MCP search and, when enabled, the local model ranking.
2. Select a suggestion. Show the dish, price, ETA, listed allergens and checkout preview.
3. Send “make it 50”. The explicit ₹450 limit should prevent the edit. Send “no” and clear the cart.

## Second minute — approve and track

1. Send “order 50 masala dosa”. Point out the default budget warning and high-value threshold.
2. Reply “yes” once. Show that no order was placed. Reply “yes” again and show the placement call.
3. Watch the progress bar. A simulated order advances every 15 seconds. Use “track” for the current status. The simulator uses no money.

## Third minute — interoperability and safety

1. Show the MCP endpoint, eval token request and the eight tool schemas. Run the deployment check from the README.
2. Explain why the confirmation lives in code. The server checks the owner, ID, expiration and current cart inside a serialized transaction. A cart mutation invalidates the preview and a successful placement consumes it. External assistants must collect human approval. The server cannot verify a human conversation outside Genie.
3. Explain when Genie asks. Ambiguous input or an unavailable dish leads to a question. Exact supported requests can prepare a cart. Only a separate approval turn can place the order.
4. Explain the Pune failure. The city has no biryani restaurant. A requested dish cannot be fabricated. Genie now offers alternatives for selection and the suite tests expensive-order approval separately with an available Bengaluru dish. The original case still counts as a miss.

## Backup if inference is slow

Use “spicy under 300 in 30 minutes” for the deterministic path. Local model speed varies with hardware and cold starts. The benchmark excludes inference latency.
