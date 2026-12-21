import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
export async function testUI(base, token) {
  const { window } = new JSDOM(await (await fetch(base)).text(), { url: base });
  const original = global.fetch;
  const saved = {};
  for (const key of [
    "window",
    "document",
    "sessionStorage",
    "Option",
    "location",
    "FormData",
  ]) {
    saved[key] = global[key];
    global[key] = window[key];
  }
  const stream = new AbortController();
  global.fetch = (path, init) =>
    String(path).startsWith("/")
      ? original(base + path, { ...init, signal: stream.signal })
      : original(path, init);
  try {
    sessionStorage.token = token;
    await import("./public/app.js");
    const el = (id) => document.getElementById(id);
    assert(el("locationBtn").textContent.includes("Bengaluru"));
    el("chips").querySelector("button").click();
    for (let i = 0; i < 100 && el("send").disabled; i++) await wait(50);
    assert.match(el("basket").textContent, /D\d{4}/, el("feed").textContent);
    assert.match(el("feed").textContent, /Reply yes/);
    el("feed").querySelector(".actions button").click();
    for (let i = 0; i < 100 && el("send").disabled; i++) await wait(50);
    assert.match(el("feed").textContent, /Order placed/);
    assert.match(el("count").textContent, /0 ITEMS/);
    const pick = el("explore").querySelector(".dish");
    assert(pick);
    const shown = pick.querySelector("strong").textContent;
    pick.click();
    for (let i = 0; i < 100 && el("send").disabled; i++) await wait(50);
    assert(el("basket").textContent.includes(shown));
    assert(el("feed").querySelector(".actions button"));
    el("basket").querySelector('[aria-label^="Increase"]').click();
    for (let i = 0; i < 100 && el("send").disabled; i++) await wait(50);
    assert.match(el("count").textContent, /2 ITEMS/);
    console.log("DOM checkout and quantity controls passed");
  } finally {
    stream.abort();
    global.fetch = original;
    for (const [key, value] of Object.entries(saved)) global[key] = value;
    window.close();
  }
}
