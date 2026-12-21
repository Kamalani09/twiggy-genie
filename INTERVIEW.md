# Twiggy Genie walkthrough

## Two-minute demo

1. Open [Genie](https://twiggy-genie-kamalani09.vercel.app/) as a guest. Check city, diet, allergens and budget in the cart panel.
2. Ask “Find a vegetarian dish under ₹300 in Bengaluru.” Inspect the tool trace. If Genie asks a question, specify dosa. Choose a dish and review the total.
3. Say “make it two”. Check the total again. If it exceeds the cap, keep the cap and request one portion. Only approve the final simulated preview.
4. Open [live checks](https://twiggy-genie-kamalani09.vercel.app/judges.html). Run them and scroll to the recorded misses. Explain why the two test sets have different purposes.
5. In Claude Desktop, ask “Use Twiggy search_restaurants to find vegetarian options under ₹300 in Bengaluru. Show price and ETA. Leave the cart unchanged.” Expand the tool call.

## Questions to rehearse

**Why keep confirmation in code?**

An assistant can skip a prompt or reuse a stale answer. The server checks the authenticated owner, current preview and expiry before committing an order. A cart edit invalidates the old approval. On Neon a row lock serializes competing requests for one user. A second request cannot spend the same confirmation. External clients still control how they collect consent.

**When does Genie ask a question?**

A clear request with a safe match can proceed to preview. An unclear edit needs a specific target. If the requested cuisine is missing, the agent can present choices and wait for a selection. Above ₹2,000 chat requires a second approval. A default budget warning differs from an explicit cap in a request.

**What did a failing test change?**

Intent 5 asked for paneer biryani in Pune. The catalogue had no matching restaurant. Counting a substitute as success would hide the miss. We retained the failure and tested an opt-in alternative path separately. Four misses yielded alternatives and one required a budget question. We also tested high-value approval independently in Bengaluru so the unavailable dish could not mask a checkout bug.

**How do you contain prompt injection?**

Treat descriptions as untrusted text. Exclude them from ranking inputs and verify search output. The commerce layer checks diet and declared allergens on addition even for direct MCP calls. Missing ingredient data and cross-contact remain limitations.

**What does the AI do?**

Hosted MiniLM ranks eligible menu options. Deterministic logic controls edits and checkout. Optional NVIDIA classification or ranking requires opt-in and gateway access. The local benchmark measures the deterministic path. It cannot establish cloud model accuracy or hosted latency.

**Why two transports?**

External clients use authenticated Streamable HTTP. The desktop bridge translates stdio. Hosted Genie uses an in-process MCP client to avoid a recursive serverless invocation. All three paths reach the same tools. Local tracking uses SSE and hosted tracking polls.
