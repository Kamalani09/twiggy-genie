import { read, update, allergens } from "./commerce.mjs";
import dishes from "./twiggy_genie_v1/dishes.json" with { type: "json" };
import restaurants from "./twiggy_genie_v1/restaurants.json" with { type: "json" };
const names = [
  ...new Set(dishes.map((d) => d.name.toLowerCase().split(" (")[0])),
].sort((a, b) => b.length - a.length);
const ask = "What would you like to eat — a dish, cuisine or spice level?";
export async function chat(uid, message, call) {
  const t = message
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/biryanis/g, "biryani");
  const { pending, profile, filters = {} } = read(uid);
  const save = (x) => update(uid, (u) => Object.assign(u, x));
  save({ pending: null });
  if (/^(yes|haan|ha|confirm|yes please|place it)$/.test(t)) {
    if (!pending) return "Please ask for a fresh preview first.";
    if (pending.high_value && !pending.second) {
      save({ pending: { ...pending, second: true } });
      return (
        "This exceeds ₹2,000. Confirm ₹" + pending.total + " again with “yes”?"
      );
    }
    const { order } = await call("place_order", {
      confirmation_id: pending.confirmation_id,
      confirm_high_value: !!pending.second,
    });
    save({ filters: {} });
    return (
      "Order placed for ₹" + order.total + ". I’ll post live updates here."
    );
  }
  if (/^(no|nah|nahi|stop)$/.test(t))
    return "No order placed. Your cart is saved.";
  if (/track|status|cancel/.test(t)) {
    let { order } = await call("track_order");
    if (t.includes("cancel"))
      ({ order } = await call("cancel_order", { order_id: order.order_id }));
    return "Latest order · " + order.status;
  }
  const cart = await call("view_cart");
  const current = cart.items.at(-1);
  async function preview() {
    const p = await call("preview_order");
    save({ pending: p });
    return (
      p.items.map((d) => d.quantity + " × " + d.name).join(", ") +
      " · ₹" +
      p.total +
      " · " +
      p.eta +
      " min to " +
      p.address +
      ". " +
      (p.over_budget ? "Above your ₹" + p.budget + " budget. " : "") +
      (p.high_value ? "Above ₹2,000. I’ll ask twice. " : "") +
      "Place this order? Reply yes or no."
    );
  }
  if (/^(preview|checkout|show cart|cart|order now)$/.test(t))
    return current ? preview() : ask;
  const q = Number(
    t.match(/(?:make it |for |^|order |add |x)(\d+)\b/)?.[1] ||
      (/\b(two|do plate|for 2)\b/.test(t)
        ? 2
        : /\b(three|teen)\b/.test(t)
          ? 3
          : 1),
  );
  if (!Number.isInteger(q) || q < 1 || q > 99)
    return "How many portions from 1 to 99?";
  if (/make it|remove|clear cart|^double/.test(t)) {
    if (!current) return ask;
    const target =
      cart.items.find((d) =>
        t
          .split(" ")
          .some((w) => w.length > 3 && d.name.toLowerCase().includes(w)),
      ) || (cart.items.length === 1 ? current : null);
    if (!target && !t.includes("clear"))
      return "Which cart item should I change?";
    const v = await call("add_to_cart", {
      dish_id: (target || current).id,
      quantity: /remove|clear/.test(t) ? 0 : q,
      mode: t.includes("clear") ? "replace" : "set",
    });
    return v.items.length ? preview() : "Cart cleared.";
  }
  const swap = /swap|instead|less spicy|replace/.test(t);
  if (swap && cart.items.length !== 1)
    return "Which single dish should I replace?";
  if (/usual|again/.test(t)) {
    if (!cart.usual) return "No previous order yet. " + ask;
    await call("add_to_cart", {
      dish_id: cart.usual.id,
      quantity: cart.usual.quantity,
      mode: "replace",
    });
    return preview();
  }
  const f = swap ? { ...filters } : {};
  const cap = t.match(
    /(?:under|below|within|budget|upto|up to)\s*₹?\s*(\d+)|(\d+)\s*(?:ke andar|se kam)/,
  );
  if (cap)
    f.max_price = Math.floor(
      (Number(cap[1] || cap[2]) - (swap ? 0 : cart.total)) / q,
    );
  const eta = t.match(/(\d+)\s*min/);
  if (eta) f.max_eta = Number(eta[1]);
  if (/less spicy|mild|not spicy|kam teekha|light/.test(t)) {
    delete f.min_spice;
    f.max_spice = swap ? current.spice_level - 1 : 2;
  } else if (/spicy|teekha|tikha/.test(t)) f.min_spice = 4;
  if (/jain/.test(t)) f.diet = "jain";
  else if (/\bveg(etarian)?\b/.test(t) && !/non[ -]?veg/.test(t)) f.veg = true;
  const excluded = allergens.filter((a) =>
    new RegExp(
      "(?:no |without |allergic to |avoid |bina )" +
        a.replace("_", "[ _]") +
        "|" +
        a +
        "[ -]free",
    ).test(t),
  );
  if (/no milk|without milk/.test(t)) excluded.push("dairy");
  if (/no nuts|nut.free/.test(t)) excluded.push("nut");
  f.exclude_allergens = [
    ...new Set([...(filters.exclude_allergens || []), ...excluded]),
  ];
  if (excluded.length)
    save({ filters: { ...filters, exclude_allergens: f.exclude_allergens } });
  const restaurant = restaurants.find((r) => t.includes(r.name.toLowerCase()));
  const text = swap ? t.split(/\bwith\b|\bfor\b/).at(-1) : t;
  const query =
    names.find((n) => text.includes(n)) ||
    text.match(
      /\b(chicken biryani|paneer|dosa|biryani|chicken|salad|rice|noodles|thali|prawn|fish|idli|pizza|burger|pasta)\b/,
    )?.[0];
  const cuisine = t.match(
    /chinese|south indian|north indian|dessert|street food|healthy|seafood/,
  )?.[0];
  delete f.query;
  if (restaurant) f.query = restaurant.name;
  else if (t.includes("from "))
    return "I couldn’t identify that restaurant. Which local restaurant should I search?";
  else if (query) f.query = query;
  if (cuisine) f.cuisine = cuisine;
  if (
    !swap &&
    !query &&
    !restaurant &&
    !cuisine &&
    !cap &&
    !eta &&
    !/spicy|mild|jain|dinner|lunch|breakfast|teekha|tikha|recommend/.test(t)
  )
    return ask;
  const { restaurants: matches } = await call("search_restaurants", f);
  const count = swap ? current.quantity : q;
  const remaining = profile.budget - (swap ? 0 : cart.total);
  const sorted = matches.sort(
    (a, b) =>
      Number(a.best.price * count > remaining) -
        Number(b.best.price * count > remaining) || a.best.price - b.best.price,
  );
  for (const r of sorted) {
    const { dishes } = await call("get_menu", { ...f, restaurant_id: r.id });
    const d = dishes
      .filter(
        (d) =>
          (!swap || d.id !== current.id) &&
          (!restaurant || !query || d.name.toLowerCase().includes(query)),
      )
      .sort(
        (a, b) =>
          Number(a.price * count > remaining) -
            Number(b.price * count > remaining) || b.rating - a.rating,
      )[0];
    if (!d) continue;
    await call("add_to_cart", {
      ...f,
      dish_id: d.id,
      quantity: count,
      mode: swap ? "replace" : "add",
    });
    save({ filters: f });
    return (
      r.name +
      " · ★ " +
      d.rating +
      " · Spice " +
      d.spice_level +
      "/5\n" +
      (await preview())
    );
  }
  return (
    "No safe match for that request in " +
    profile.city +
    ". I kept your cart unchanged. Would you like a different dish?"
  );
}
