import { read, update } from "./storage.mjs";
import { allergens } from "./commerce.mjs";
import { normalizeRequest, targetItem } from "./language.mjs";
import { interpret, rank } from "./planner.mjs";
import dishes from "./twiggy_genie_v1/dishes.json" with { type: "json" };
import restaurants from "./twiggy_genie_v1/restaurants.json" with { type: "json" };
const names = [
  ...new Set(dishes.map((d) => d.name.toLowerCase().split(" (")[0])),
].sort((a, b) => b.length - a.length);
const ask = "What would you like to eat — a dish, cuisine or spice level?";
export async function chat(
  uid,
  message,
  call,
  emit = () => {},
  consent = false,
) {
  const t = normalizeRequest(message);
  const { pending, profile, filters = {}, offers, limit } = await read(uid);
  const save = (x) => update(uid, (u) => Object.assign(u, x));
  await save({ pending: null, offers: null });
  if (/^(yes|haan|ha|confirm|yes please|place it)$/.test(t)) {
    if (!pending) return "Please ask for a fresh preview first.";
    if (pending.high_value && !pending.second) {
      await save({ pending: { ...pending, second: true } });
      return (
        "This exceeds ₹2,000. Confirm ₹" + pending.total + " again with “yes”?"
      );
    }
    const { order } = await call("place_order", {
      confirmation_id: pending.confirmation_id,
      confirm_high_value: !!pending.second,
    });
    await save({ filters: {}, limit: null });
    return (
      "Order placed for ₹" + order.total + ". I’ll post live updates here."
    );
  }
  if (/^(no|nah|nahi|stop)$/.test(t))
    return "No order placed. Your cart is saved.";
  if (/^(track|status|cancel)( (my |the )?(latest )?order)?$/.test(t)) {
    let { order } = await call("track_order");
    if (t.includes("cancel"))
      ({ order } = await call("cancel_order", { order_id: order.order_id }));
    return "Latest order · " + order.status;
  }
  const cart = await call("view_cart");
  let current = cart.items.at(-1);
  if (/\b(?:mat karo|mat karna|order mat|cancel mat|add mat)\b/.test(t))
    return "No changes made.";
  const step = t.match(/^quantity (d\d{4}) (\d{1,2})$/);
  if (step) {
    const item = cart.items.find((d) => d.id === step[1].toUpperCase());
    if (!item) return "That item is no longer in your cart.";
    const quantity = Number(step[2]);
    if (
      limit != null &&
      quantity > item.quantity &&
      cart.total + (quantity - item.quantity) * item.price > limit
    )
      return "That exceeds your ₹" + limit + " cart limit.";
    const changed = await call("add_to_cart", {
      dish_id: item.id,
      quantity,
      mode: "set",
    });
    if (!changed.items.length) {
      await save({ filters: {}, limit: null });
      return "Cart cleared.";
    }
    return preview();
  }
  if (/(?:don't|do not|never|mat karo|no)\s+(?:order|place|add|cancel)/.test(t))
    return "I left your cart and orders unchanged.";
  if (/^(?:set |change )?(?:my )?budget (?:to )?₹?\d+$/.test(t)) {
    const amount = Number(t.match(/\d+$/)[0]);
    if (!amount || amount < cart.total)
      return "That is below your cart total. Which item should I remove?";
    await save({ limit: amount });
    return "Cart limit updated to ₹" + amount + ". What would you like next?";
  }
  async function preview() {
    const p = await call("preview_order");
    await save({ pending: p });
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
  const direct = t.match(/^add dish (d\d{4})$/);
  if (direct) {
    await call("add_to_cart", {
      dish_id: direct[1].toUpperCase(),
      quantity: 1,
      max_total: limit ?? undefined,
      exclude_allergens: filters.exclude_allergens || [],
      veg: filters.veg,
      diet: filters.diet,
    });
    return preview();
  }
  const pick = t.match(/^option ([123])$/);
  if (pick) {
    const item = offers?.[Number(pick[1]) - 1];
    if (!item || item.until < Date.now())
      return "Those suggestions expired. What would you like instead?";
    await call("add_to_cart", item.args);
    await save({ filters: item.filters, limit: item.limit });
    return preview();
  }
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
  if (/make it (?:\d+|one|two|three)|remove|clear cart|^double/.test(t)) {
    if (!current) return ask;
    const target = targetItem(cart.items, t);
    if (!target && !t.includes("clear"))
      return "Which cart item should I change?";
    const amount = /remove|clear/.test(t)
      ? 0
      : t.startsWith("double")
        ? target.quantity * 2
        : q;
    if (
      amount &&
      limit &&
      cart.total + (amount - target.quantity) * target.price > limit
    )
      return (
        "That exceeds your ₹" +
        limit +
        " limit. What new total budget should I use?"
      );
    const v = await call("add_to_cart", {
      dish_id: (target || current).id,
      quantity: amount,
      mode: t.includes("clear") ? "replace" : "set",
    });
    if (!v.items.length) await save({ filters: {}, limit: null });
    return v.items.length ? preview() : "Cart cleared.";
  }
  const swap = /swap|instead|less spicy|replace/.test(t);
  if (swap) {
    const source = t.match(/^(?:swap|replace) (.+?) (?:for|with) /)?.[1] || "";
    current = targetItem(cart.items, source);
    if (!current)
      return "Which single dish should I replace? Please include the dish name or ID.";
  }
  const subtotal = cart.total - (swap ? current.price * current.quantity : 0);
  if (/usual|again/.test(t)) {
    if (!cart.usual) return "No previous order yet. " + ask;
    if (current) return "Please clear the cart before reordering your usual.";
    await call("add_to_cart", {
      exclude_allergens: filters.exclude_allergens || [],
      max_total: limit ?? undefined,
      dish_id: cart.usual.id,
      quantity: cart.usual.quantity,
      mode: "replace",
    });
    return preview();
  }
  const f = swap ? { ...filters } : { diet: filters.diet, veg: filters.veg };
  const cap = t.match(
    /(?:under|below|within|budget|upto|up to)\s*₹?\s*(\d+)|(\d+)\s*(?:ke andar|se kam)/,
  );
  const count = swap ? current.quantity : q;
  const ceiling = cap ? Number(cap[1] || cap[2]) : limit;
  if (ceiling != null) f.max_price = Math.floor((ceiling - subtotal) / count);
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
  if (/no milk|without milk|lactose|milk.free/.test(t)) excluded.push("dairy");
  if (/groundnut|moongphali/.test(t)) excluded.push("peanut");
  if (/allerg|without|avoid|free of|\bno\b/.test(t)) {
    for (const a of allergens)
      if (t.replaceAll(" ", "_").includes(a)) excluded.push(a);
  }
  if (/no nuts|nut.free/.test(t)) excluded.push("nut");
  f.exclude_allergens = [
    ...new Set([...(filters.exclude_allergens || []), ...excluded]),
  ];
  if (excluded.length) {
    await save({
      preview: null,
      filters: { ...filters, exclude_allergens: f.exclude_allergens },
    });
    if (
      cart.items.some((d) =>
        d.allergens.some(
          (a) =>
            f.exclude_allergens.includes(a) ||
            (a.includes("nut") && f.exclude_allergens.includes("nut")),
        ),
      )
    )
      return "Your cart contains an ingredient you just excluded. Please clear the cart before continuing.";
  }
  const restaurant = restaurants.find((r) =>
    (t + " ").includes(r.name.toLowerCase() + " "),
  );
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
  if (swap) delete f.cuisine;
  if (restaurant) f.query = restaurant.name;
  else if (t.includes("from "))
    return "I couldn’t identify that restaurant. Which local restaurant should I search?";
  else if (query) f.query = query;
  if (cuisine) f.cuisine = cuisine;
  async function suggest(options, lead) {
    let { restaurants: results } = await call("search_restaurants", options);
    const ingredient = query?.match(/^(paneer|chicken) biryani$/)?.[1];
    if (ingredient && !options.query && results.length) {
      const closer = await call("search_restaurants", {
        ...options,
        query: ingredient,
      });
      results = [...closer.restaurants, ...results];
    }
    const ranked =
      /^(recommend|suggest|what should i eat|surprise me|show|compare)/.test(t)
        ? await rank(t, results.slice(0, 12), emit, consent)
        : results;
    const shortlist = ranked
      .filter(
        (r, i, list) =>
          list.findIndex((x) => x.best.name === r.best.name) === i,
      )
      .slice(0, 3);
    if (!shortlist.length) {
      if (ceiling != null && !options.cuisine && !options.query)
        return (
          "No safe match in " +
          profile.city +
          " within ₹" +
          ceiling +
          ". I kept your cart unchanged. What total budget would you like to try?"
        );
      return lead + " Would you like a different dish?";
    }
    await save({
      offers: shortlist.map(({ best }) => ({
        args: {
          ...options,
          dish_id: best.id,
          quantity: count,
          mode: "add",
          replace_dish_id: swap ? current.id : undefined,
          max_total: ceiling ?? undefined,
        },
        filters: options,
        limit: ceiling,
        until: Date.now() + 300000,
      })),
    });
    emit({
      choices: shortlist.map(({ best, name, cuisine }) => ({
        ...best,
        restaurant: name,
        cuisine,
        quantity: count,
      })),
    });
    return (
      lead +
      "\n" +
      shortlist
        .map(
          ({ best }, i) =>
            i +
            1 +
            ". " +
            count +
            " × " +
            best.name +
            " · ₹" +
            best.price * count +
            " · " +
            best.eta +
            " min",
        )
        .join("\n") +
      "\nWhich would you like? Reply with “option” and its number."
    );
  }
  if (
    /^(recommend|suggest|what should i eat|surprise me|show|compare)/.test(t)
  ) {
    const hour = Number(
      new Date().toLocaleString("en-GB", {
        hour: "2-digit",
        timeZone: "Asia/Kolkata",
      }),
    );
    const meal =
      hour < 11
        ? "breakfast"
        : hour < 16
          ? "lunch"
          : hour < 19
            ? "snack"
            : "dinner";
    return suggest(
      {
        ...f,
        max_price: f.max_price ?? profile.budget,
        ...(hour < 11 && !f.min_spice && !f.max_spice ? { max_spice: 2 } : {}),
      },
      "My " + meal + " picks for " + profile.city,
    );
  }
  if (
    !swap &&
    !query &&
    !restaurant &&
    !cuisine &&
    !/spicy|mild|jain|dinner|lunch|breakfast|teekha|tikha|recommend/.test(t)
  ) {
    if (/^(something nice|make it|hello|hi)$/.test(t)) return ask;
    const plan = await interpret(t, emit, consent);
    if (!plan) return ask;
    return suggest(
      { ...f, cuisine: plan.cuisine, ...(plan.mild ? { max_spice: 2 } : {}) },
      "I’d suggest " + plan.cuisine + ".",
    );
  }
  const { restaurants: matches } = await call("search_restaurants", f);
  const remaining = profile.budget - subtotal;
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
      mode: "add",
      replace_dish_id: swap ? current.id : undefined,
      max_total: ceiling ?? undefined,
    });
    await save({ filters: f, limit: ceiling });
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
  const { query: unused, cuisine: missing, ...safe } = f;
  return suggest(
    safe,
    "No safe match in " +
      profile.city +
      ". Your cart is unchanged. Alternatives:",
  );
}
