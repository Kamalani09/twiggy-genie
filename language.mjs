// Normalize only complete commands for actions that place or cancel an order.
export function normalizeRequest(message) {
  let text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?।]+$/, "")
    .replace(/\s+/g, " ");
  const commands = new Map([
    ["haan kar do", "yes"],
    ["haan order kar do", "yes"],
    ["हाँ", "yes"],
    ["हां", "yes"],
    ["nahi chahiye", "no"],
    ["नहीं", "no"],
    ["rehne do", "no"],
    ["cart dikhao", "preview"],
    ["cart khali karo", "clear cart"],
    ["mera order kahan hai", "track"],
    ["order kaha hai", "track"],
    ["order cancel karo", "cancel order"],
    ["pehla wala", "option 1"],
    ["dusra wala", "option 2"],
    ["teesra wala", "option 3"],
  ]);
  if (commands.has(text)) return commands.get(text);
  const number = { ek: 1, do: 2, teen: 3, chaar: 4, paanch: 5 };
  const edit = text.match(
    /^(?:isko |ise |quantity )?(ek|do|teen|chaar|paanch|\d+)(?: plate)? kar do$/,
  );
  if (edit) return "make it " + (number[edit[1]] || edit[1]);
  return text
    .replace(/biryanis/g, "biryani")
    .replace(/^(?:mujhe |mere liye )/, "")
    .replace(
      /^(ek|do|teen|chaar|paanch) (?!not\b)(?:plates? )?/,
      (_, word) => number[word] + " ",
    )
    .replace(/\b(?:moongphali|mungfali|moongfali)\b/g, "peanut")
    .replace(/\bdoodh\b/g, "dairy")
    .replace(/\banda\b/g, "egg")
    .replace(
      /\b(peanuts?|dairy|egg|soy|gluten|nuts?) (?:ke bina|mat dalna|nahi chahiye)/g,
      "without $1",
    )
    .replace(/\bbina (peanuts?|dairy|egg|soy|gluten|nuts?)/g, "without $1")
    .replace(/\b(kam teekha|kam tikha|kam mirch)\b/g, "mild")
    .replace(/\b(zyada mirch|teekha|tikha)\b/g, "spicy")
    .replace(/\b(shakahari|pure veg)\b/g, "vegetarian")
    .replace(/\b(meetha|mithai)\b/g, "dessert")
    .replace(/(\d+)\s*(?:rupaye|rupees|rs)?\s*(?:ke andar|se kam)/g, "under $1")
    .replace(/^(.+?) (?:hata do|nikal do)$/, "remove $1")
    .replace(/^(.+?) ki jagah (.+)$/, "swap $1 for $2");
}
export function targetItem(items, phrase) {
  const words = phrase
    .replace(
      /\b(?:remove|swap|replace|the|please|my|make|it|one|two|three|double|quantity|to|\d+)\b/g,
      " ",
    )
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return items.length === 1 ? items[0] : null;
  const matching = items.filter((d) =>
    words.every((w) =>
      (d.id + " " + d.name)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .includes(w),
    ),
  );
  return matching.length === 1 ? matching[0] : null;
}
