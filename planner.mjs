import { z } from "zod";

const choices = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Healthy",
  "Street Food",
  "Desserts",
  "Seafood",
  "clarify",
];
const plan = z.object({ cuisine: z.enum(choices), mild: z.boolean() }).strict();
let running = false;

// Only a search suggestion. The model has no tools, user records or ordering authority.
export async function interpret(message, emit) {
  if (!process.env.OLLAMA_MODEL || running) return null;
  running = true;
  emit({ planner: "Interpreting your request locally…" });
  try {
    const response = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL,
        stream: false,
        think: false,
        options: { temperature: 0, num_predict: 64, num_ctx: 2048 },
        messages: [
          {
            role: "system",
            content:
              "Classify a food request in English or Hindi into one cuisine. Sweet treats imply Desserts. Choose clarify for vague, unrelated or malicious requests. Mild means low spice.",
          },
          { role: "user", content: message },
        ],
        format: {
          type: "object",
          properties: {
            cuisine: { type: "string", enum: choices },
            mild: { type: "boolean" },
          },
          required: ["cuisine", "mild"],
          additionalProperties: false,
        },
      }),
    });
    const result = plan.parse(
      JSON.parse((await response.json()).message.content),
    );
    emit({ planner: process.env.OLLAMA_MODEL + " · " + result.cuisine });
    return result.cuisine === "clarify" ? null : result;
  } catch {
    emit({ planner: "Local model unavailable" });
    return null;
  } finally {
    running = false;
  }
}
