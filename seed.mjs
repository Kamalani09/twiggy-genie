import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
if (!existsSync("data.zip"))
  execFileSync("curl", [
    "-fsSL",
    "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip",
    "-o",
    "data.zip",
  ]);
if (
  createHash("sha256").update(readFileSync("data.zip")).digest("hex") !==
  "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f"
)
  throw Error("Dataset checksum mismatch");
execFileSync(process.platform === "linux" ? "bsdtar" : "tar", [
  "-xf",
  "data.zip",
]);
console.log("Twiggy v1 ready");
