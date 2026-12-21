import { chromium } from "playwright";
import assert from "node:assert/strict";

process.env.PORT = "31812";
process.env.DB = ":memory:";
delete process.env.OLLAMA_MODEL;
await import("./server.mjs");
const browser = await chromium.launch({
  channel: process.env.GITHUB_ACTIONS ? "chrome" : undefined,
});
const { mkdirSync } = await import("node:fs");
mkdirSync("previews", { recursive: true });
let failed = false;
try {
  for (const width of [360, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto("http://127.0.0.1:31812/");
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Page overflows at " + width,
      );
    await page.getByText("Try as guest").waitFor();
    await fits();
    await page.getByText("Try as guest").click();
    await page.locator("#explore .dish").first().waitFor();
    await fits();
    await page.screenshot({ path: "previews/chat-" + width + ".png", animations: "disabled" });
    await page.locator("#explore .dish").first().click();
    await page.locator(".actions .primary").waitFor();
    await page.locator("#send:enabled").waitFor();
    await page.locator("#jump").click();
    await page
      .getByRole("button", { name: /^Increase / })
      .first()
      .click();
    await page.getByText("2 ITEMS", { exact: true }).waitFor();
    await page.locator("#send:enabled").waitFor();
    await fits();
    await page.locator(".actions .primary").click();
    await page.getByText(/Order placed for/).waitFor();
    await page.locator("#progress strong").waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await page.goto("http://127.0.0.1:31812/judges.html");
    await page.locator("#run").click();
    await page.getByText(/6 checks passed/).waitFor();
    await fits();
    await page.locator("#filter").selectOption("all");
    await page.locator("#cases tr").nth(39).waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Chromium checkout passed at " + width + " px");
  }
} catch (e) {
  console.error(e);
  console.error("::error::" + String(e).slice(0, 1200).replaceAll("\n", " "));
  failed = true;
} finally {
  await browser.close();
  process.exit(failed ? 1 : 0);
}
