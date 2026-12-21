import { unzipSync } from "fflate";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const url =
  "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip";
let archive;
if (existsSync("data.zip")) archive = readFileSync("data.zip");
else {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw Error("Seed download failed " + response.status);
  archive = new Uint8Array(await response.arrayBuffer());
}
if (
  createHash("sha256").update(archive).digest("hex") !==
  "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f"
)
  throw Error("Dataset checksum mismatch");
const files = unzipSync(archive);
mkdirSync("twiggy_genie_v1", { recursive: true });
for (const file of [
  "restaurants.json",
  "dishes.json",
  "intents.json",
  "README.md",
  "dishes.csv",
  "restaurants.csv",
]) {
  const path = "twiggy_genie_v1/" + file;
  writeFileSync(path, files[path]);
}
console.log("Twiggy v1 ready");
