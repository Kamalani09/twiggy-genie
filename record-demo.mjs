import { chromium } from "playwright";
import { setTimeout as pause } from "node:timers/promises";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
process.env.DB = ":memory:";
process.env.PORT = "31815";
delete process.env.OLLAMA_MODEL;
await import("./server.mjs");
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const base = "http://127.0.0.1:31815";
mkdirSync("demo-take", { recursive: true });
let frame = 0;
async function hold(seconds) {
  const path = "demo-take/" + String(++frame).padStart(3, "0") + ".png";
  await page.screenshot({ path });
  console.log("file '" + path + "'\nduration " + seconds);
}
async function ask(text, expected) {
  const msg = page.locator("#message");
  await msg.fill(text);
  await hold(2);
  await msg.press("Enter");
  await page.locator("#send:enabled").waitFor();
  await page.getByText(expected).last().waitFor();
  await hold(4);
}
try {
  await page.goto(base);
  await page.getByLabel("peanut", { exact: true }).check();
  await hold(3);
  await page.getByText("Try as guest").click();
  await page.locator("#explore .dish").first().waitFor();
  await page.waitForLoadState("networkidle");
  await hold(4);
  await ask("Something spicy under 300 in 30 minutes, no peanuts", /Reply yes/);
  await page.locator("#feed details summary").last().click();
  await hold(4);
  await ask("make it 50", /exceeds your/);
  await ask("clear cart", /Cart cleared/);
  await ask("mujhe do plate masala dosa", /Reply yes/);
  await ask("isko teen kar do", /3 ×/);
  await ask("yes", /Order placed for/);
  await page.locator("#progress strong").waitFor();
  await hold(3);
  await page.goto(base + "/judges.html");
  await page.waitForLoadState("networkidle");
  await hold(3);
  await page.locator("#run").click();
  await page.getByText(/6 checks passed/).waitFor();
  await page.locator("footer").scrollIntoViewIfNeeded();
  await hold(6);
  assert(frame >= 15);
  console.log("file 'demo-take/" + String(frame).padStart(3, "0") + ".png'");
  await browser.close();
  process.exit(0);
} catch (e) {
  console.error(e);
  await browser.close();
  process.exit(1);
}
