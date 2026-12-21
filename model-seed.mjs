import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
const root =
  "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9/";
for (const [name, hash] of Object.entries({
  "vocab.txt":
    "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
  "onnx/model_quantized.onnx":
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
})) {
  const response = await fetch(root + name, {
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw Error("Model download " + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw Error("Model checksum failed");
  writeFileSync("twiggy_genie_v1/" + name.split("/").pop(), bytes);
}
