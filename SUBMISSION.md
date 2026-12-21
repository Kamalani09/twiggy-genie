# Twiggy Genie | AI Engineer Build

Live app https://twiggy-genie-kamalani09.vercel.app/

Live checks and recorded results https://twiggy-genie-kamalani09.vercel.app/judges.html

Public repository https://github.com/Kamalani09/twiggy-genie

MCP endpoint https://twiggy-genie-kamalani09.vercel.app/mcp

Twiggy Genie lets you search 3,000 dishes from 120 restaurants in six cities, edit a cart conversationally and track a simulated delivery. I verified restaurant search from Claude Desktop. The web agent and external clients share eight MCP tools. The backend enforces diet and allergen restrictions, rejects stale approvals and requires extra confirmation above ₹2,000.

Try guest mode, ask for a vegetarian dosa, then say “make it two”. Review the updated total before confirming. For external tests, POST a profile to /api/eval/token and use the returned bearer token. The README includes a runnable example.

The recorded local run passed 35 of 40 supplied intents with zero measured constraint violations, 4.0 mean tool calls, 26 ms mean task latency excluding signup and $0 model cost. All five unavailable requests remain misses. Separate tests verified four alternative flows and one budget clarification. The live checks run against the deployed service.

Built with Node.js, the official MCP SDK, MiniLM, Vercel and Neon PostgreSQL. Includes Hinglish, browser voice controls, group invites and simulated order tracking. No real payments or restaurant orders.
