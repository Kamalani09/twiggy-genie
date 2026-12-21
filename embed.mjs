import { readFileSync } from "node:fs";
import { join } from "node:path";

let init;
async function prepare() {
  const ort = await import("onnxruntime-node");
  const vocab = new Map(
    readFileSync(join(process.cwd(), "twiggy_genie_v1/vocab.txt"), "utf8")
      .split(/\r?\n/)
      .map((s, i) => [s, i]),
  );
  const session = await ort.InferenceSession.create(
    readFileSync(join(process.cwd(), "twiggy_genie_v1/model_quantized.onnx")),
    { intraOpNumThreads: 1, interOpNumThreads: 1 },
  );
  return { ort, vocab, session };
}
function words(text, vocab) {
  const ids = [101];
  for (const word of text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .match(/[\p{L}\p{N}]+|[^\s]/gu) || []) {
    let pos = 0,
      pieces = [];
    while (pos < word.length) {
      let end = Math.min(word.length, pos + 40);
      while (end > pos && !vocab.has((pos ? "##" : "") + word.slice(pos, end)))
        end--;
      if (end === pos) {
        pieces = [100];
        break;
      }
      pieces.push(vocab.get((pos ? "##" : "") + word.slice(pos, end)));
      pos = end;
    }
    ids.push(...pieces);
    if (ids.length >= 63) break;
  }
  return [...ids.slice(0, 63), 102];
}
async function embed(texts) {
  const { ort, vocab, session } = await (init ??= prepare());
  const rows = texts.map((t) => words(t, vocab)),
    width = Math.max(...rows.map((r) => r.length));
  function tensor(value) {
    return new ort.Tensor(
      "int64",
      BigInt64Array.from(
        rows.flatMap((r) =>
          Array.from({ length: width }, (_, i) => BigInt(value(r, i))),
        ),
      ),
      [rows.length, width],
    );
  }
  const result = await session.run({
    input_ids: tensor((r, i) => r[i] ?? 0),
    attention_mask: tensor((r, i) => (i < r.length ? 1 : 0)),
    token_type_ids: tensor(() => 0),
  });
  const output = result.last_hidden_state;
  return rows.map((row, i) => {
    const v = new Float32Array(384);
    for (let j = 0; j < row.length; j++)
      for (let k = 0; k < v.length; k++)
        v[k] += output.data[(i * width + j) * 384 + k];
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  });
}
const categories = {
  Desserts: "Dessert sweets sweet tooth sugary chocolate treats mithai",
  Healthy: "healthy nutritious protein greens fresh vegetables salad",
  "South Indian": "South Indian breakfast dosa idli sambar fermented crepe",
  "North Indian": "North Indian creamy curry naan roti paneer dal",
  Chinese: "Chinese noodles manchurian stir fried rice",
  Biryani: "aromatic basmati rice biryani dum biriyani",
  Seafood: "seafood fish prawns crab",
  "Street Food": "street snacks chaat crispy pani puri pav bhaji",
};
async function compare(message, labels) {
  const [q, ...vectors] = await embed([message, ...labels]);
  return vectors
    .map((v, i) => ({
      i,
      score: v.reduce((sum, val, k) => sum + val * q[k], 0),
    }))
    .sort((a, b) => b.score - a.score);
}
export async function classify(message, emit) {
  const [a, b] = await compare(message, Object.values(categories));
  if (a.score < 0.23 || a.score - b.score < 0.035) return null;
  const cuisine = Object.keys(categories)[a.i];
  emit({ planner: "MiniLM · " + cuisine });
  return { cuisine, mild: false };
}
export async function matches(message, rows, emit) {
  const scores = await compare(
    message,
    rows.map(({ cuisine, best: d }) => cuisine + " " + d.name),
  );
  const speed = /quick|fast|jaldi/.test(message),
    cheap = /cheap|lowest|sasta/.test(message);
  for (const item of scores) {
    const d = rows[item.i].best;
    item.score +=
      d.rating * 0.04 - (speed ? d.eta / 45 : 0) - (cheap ? d.price / 300 : 0);
  }
  emit({ planner: "MiniLM · ranked menu" });
  return scores.sort((a, b) => b.score - a.score).map((x) => rows[x.i]);
}
