import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import raw from "./twiggy_genie_v1/restaurants.json" with { type: "json" };
import dishes from "./twiggy_genie_v1/dishes.json" with { type: "json" };
export const db = new DatabaseSync(process.env.DB || "twiggy.sqlite");
db.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),expires INTEGER)",
);
const restaurants = raw.map(({ description, ...r }) => r);
export const cities = [...new Set(raw.map((r) => r.city))];
const str = z.string(),
  num = z.number(),
  bool = z.boolean(),
  id = str.min(1),
  qty = num.int().min(0).max(99);
const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export const allergens = [...new Set(dishes.flatMap((d) => d.allergens))];
export const normalize = (s) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[- ]/g, "_")
    .replace(/s$/, "")
    .replace(/^(milk|lactose)$/, "dairy")
    .replace(/^(groundnut|moongphali)$/, "peanut")
    .replace(/^(wheat)$/, "gluten");
const allergy = z
  .array(str.transform(normalize).pipe(z.enum([...allergens, "nut"])))
  .default([]);
export const profile = z
  .object({
    diet,
    allergens: allergy,
    city: z.enum(cities),
    budget: num.int().positive().default(500),
    address: id.max(200).default("City centre"),
    lat: num.min(-90).max(90).optional(),
    lng: num.min(-180).max(180).optional(),
  })
  .refine((x) => (x.lat == null) === (x.lng == null));
const filters = {
  query: str.optional(),
  cuisine: str.optional(),
  veg: bool.optional(),
  diet: diet.optional(),
  max_price: num.optional(),
  min_rating: num.optional(),
  max_eta: num.optional(),
  min_spice: num.optional(),
  max_spice: num.optional(),
  exclude_allergens: allergy,
};
export const inputs = {
  search_restaurants: {
    ...filters,
    city: str.optional(),
    open_only: bool.default(true),
  },
  get_menu: { restaurant_id: id, ...filters },
  add_to_cart: {
    dish_id: id,
    quantity: qty.default(1),
    max_total: num.nonnegative().optional(),
    replace_dish_id: id.optional(),
    mode: z.enum(["add", "set", "replace"]).default("add"),
    ...filters,
  },
  view_cart: {},
  preview_order: {},
  place_order: { confirmation_id: id, confirm_high_value: bool.default(false) },
  track_order: { order_id: id.optional() },
  cancel_order: { order_id: id },
};
const dish = z.object({
  id: str,
  name: str,
  restaurant_id: str,
  veg_type: str,
  jain_friendly: bool,
  spice_level: num,
  allergens: z.array(str),
  price: num,
  prep_minutes: num,
  rating: num,
  eta: num,
  quantity: num.optional(),
});
const cart = {
  items: z.array(dish),
  total: num,
  budget: num,
  eta: num,
  address: str,
  over_budget: bool,
  high_value: bool,
};
const order = z.object({ ...cart, order_id: str, status: str, created: num });
export const outputs = {
  search_restaurants: {
    restaurants: z.array(
      z.object({
        id: str,
        name: str,
        cuisine: str,
        city: str,
        rating: num,
        is_open: bool,
        open_hours: str,
        price_band: num,
        lat: num,
        lng: num,
        best: dish,
      }),
    ),
  },
  get_menu: { dishes: z.array(dish) },
  add_to_cart: cart,
  view_cart: { ...cart, usual: dish.optional() },
  preview_order: { ...cart, confirmation_id: str, expires_at: num },
  place_order: { order },
  track_order: { order },
  cancel_order: { order },
};
export function check(ok, message) {
  if (!ok) throw Error(message);
}
export function read(uid) {
  return JSON.parse(
    db.prepare("SELECT state FROM users WHERE id=?").get(uid).state,
  );
}
export function update(uid, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const u = read(uid),
      result = fn(u);
    db.prepare("UPDATE users SET state=? WHERE id=?").run(
      JSON.stringify(u),
      uid,
    );
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function status(o, now = Date.now()) {
  return o.cancelled
    ? "CANCELLED"
    : ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"][
        Math.min(4, Math.max(0, Math.floor((now - o.created) / 15000)))
      ];
}
function allowed(d, t) {
  return (
    t === "nonveg" ||
    (t === "eggetarian"
      ? d.veg_type !== "nonveg"
      : d.veg_type === "veg" && (t !== "jain" || d.jain_friendly))
  );
}
export function run(uid, name, args) {
  const a = z.object(inputs[name]).parse(args);
  return update(uid, (u) => {
    const p = u.profile,
      local = restaurants.filter((r) => r.city === p.city);
    const coord = (k) =>
      p[k] ?? local.reduce((s, r) => s + r[k], 0) / local.length;
    const lat = coord("lat"),
      lng = coord("lng");
    const banned = [...p.allergens, ...(a.exclude_allergens || [])];
    const menu = (r, f = {}) => {
      const travel = Math.ceil(
        2 *
          111 *
          Math.hypot(
            lat - r.lat,
            (lng - r.lng) * Math.cos((lat * Math.PI) / 180),
          ),
      );
      return dishes
        .filter(
          (d) =>
            d.restaurant_id === r.id &&
            allowed(d, p.diet) &&
            allowed(d, f.diet || "nonveg") &&
            (!f.veg || d.veg_type === "veg") &&
            !d.allergens.some(
              (x) =>
                banned.includes(x) ||
                (banned.includes("nut") && x.includes("nut")),
            ) &&
            d.price <= (f.max_price ?? Infinity) &&
            d.prep_minutes + travel <= (f.max_eta ?? Infinity) &&
            d.spice_level >= (f.min_spice ?? 1) &&
            d.spice_level <= (f.max_spice ?? 5) &&
            (r.name + " " + r.cuisine + " " + d.name)
              .toLowerCase()
              .includes((f.query || "").toLowerCase()),
        )
        .map((d) => ({ ...d, eta: d.prep_minutes + travel }))
        .sort((x, y) => y.rating - x.rating || x.price - y.price);
    };
    const find = (key, f) => {
      const r = local.find(
        (r) =>
          r.is_open &&
          dishes.some((d) => d.id === key && d.restaurant_id === r.id),
      );
      const d = r && menu(r, f).find((d) => d.id === key);
      check(
        d,
        "Unavailable, closed or conflicts with diet, allergies or filters",
      );
      return d;
    };
    const view = () => {
      const items = Object.entries(u.cart).map(([key, quantity]) => ({
        ...find(key),
        quantity,
      }));
      const total = items.reduce((s, d) => s + d.quantity * d.price, 0);
      return {
        items,
        total,
        eta: Math.max(0, ...items.map((d) => d.eta)),
        address: p.address + ", " + p.city,
        budget: p.budget,
        over_budget: total > p.budget,
        high_value: total > 2000,
      };
    };
    function reviewed() {
      const v = view(),
        excluded = u.filters?.exclude_allergens || [];
      check(
        !v.items.some((d) =>
          d.allergens.some(
            (a) =>
              excluded.includes(a) ||
              (a.includes("nut") && excluded.includes("nut")),
          ),
        ),
        "Remove excluded ingredients before checkout",
      );
      check(
        u.limit == null || v.total <= u.limit,
        "Cart exceeds your explicit limit",
      );
      return v;
    }
    switch (name) {
      case "search_restaurants":
        return {
          restaurants: local
            .filter(
              (r) =>
                (!a.city || a.city === r.city) &&
                (!a.open_only || r.is_open) &&
                r.rating >= (a.min_rating ?? 0) &&
                r.cuisine
                  .toLowerCase()
                  .includes((a.cuisine || "").toLowerCase()),
            )
            .map((r) => ({ ...r, best: menu(r, a)[0] }))
            .filter((r) => r.best)
            .sort((x, y) => y.best.rating - x.best.rating),
        };
      case "get_menu": {
        const r = local.find((r) => r.id === a.restaurant_id);
        check(r, "Outside delivery area");
        return {
          dishes: menu(r, a).filter(
            (d) =>
              d.rating >= (a.min_rating ?? 0) &&
              r.cuisine.toLowerCase().includes((a.cuisine || "").toLowerCase()),
          ),
        };
      }
      case "add_to_cart": {
        const key = a.dish_id;
        if (a.replace_dish_id) {
          check(
            a.mode === "add" &&
              a.quantity > 0 &&
              Object.hasOwn(u.cart, a.replace_dish_id),
            "Choose an existing cart item to swap",
          );
          delete u.cart[a.replace_dish_id];
        }
        if (a.mode === "replace") u.cart = {};
        if (a.quantity) {
          find(key, a);
          u.cart[key] = qty.parse(
            a.quantity + (a.mode === "add" ? u.cart[key] || 0 : 0),
          );
        } else delete u.cart[key];
        if (a.max_total != null)
          check(view().total <= a.max_total, "Cart would exceed your limit");
        u.preview = null;
        u.pending = null;
        u.offers = null;
        return view();
      }
      case "view_cart":
        return {
          ...view(),
          usual: u.orders.find((o) => !o.cancelled)?.items[0],
        };
      case "preview_order": {
        check(Object.keys(u.cart).length, "Empty cart");
        u.preview = {
          confirmation_id: randomUUID(),
          expires_at: Date.now() + 300000,
        };
        return { ...reviewed(), ...u.preview };
      }
      case "place_order": {
        check(
          u.preview?.confirmation_id === a.confirmation_id &&
            Date.now() < u.preview.expires_at,
          "Invalid or expired confirmation",
        );
        const v = reviewed();
        check(
          !v.high_value || a.confirm_high_value,
          "Ask again above ₹2,000 and set confirm_high_value",
        );
        const o = { ...v, order_id: randomUUID(), created: Date.now() };
        u.orders.unshift(o);
        u.cart = {};
        u.preview = null;
        u.pending = null;
        u.offers = null;
        u.group = null;
        u.filters = {};
        u.limit = null;
        return { order: { ...o, status: "PLACED" } };
      }
      default: {
        const o = u.orders.find(
          (o) => !a.order_id || o.order_id === a.order_id,
        );
        check(o, "Order not found");
        if (name === "cancel_order") {
          check(
            ["PLACED", "ACCEPTED"].includes(status(o)),
            "Too late to cancel",
          );
          o.cancelled = true;
        }
        return { order: { ...o, status: status(o) } };
      }
    }
  });
}
