const $ = (id) => document.getElementById(id);
let token = sessionStorage.token,
  busy = false;
const account = $("account"),
  fields = account.elements;
async function api(path, data, method = data ? "POST" : "GET") {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "Please check your login or sign in again."
        : (await r.json()).error,
    );
  return ["chat", "events"].includes(path)
    ? r
    : r.status === 204
      ? null
      : r.json();
}
function node(tag, text, parent, cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
const opts = await api("options");
$("permission").hidden = !opts.cloudAI;
for (const city of opts.cities) fields.city.add(new Option(city, city));
for (const a of opts.allergens) {
  const label = node("label", "", $("avoid")),
    input = node("input", "", label);
  input.type = "checkbox";
  input.name = "allergens";
  input.value = a;
  label.append(a.replace("_", " "));
}
function settings() {
  $("actions").hidden = $("credentials").hidden = !!token;
  $("signed").hidden = $("closeBtn").hidden = !token;
  $("settings").showModal();
}
$("settings").oncancel = (e) => {
  if (!token) e.preventDefault();
};
$("locationBtn").onclick = $("edit").onclick = settings;
$("closeBtn").onclick = () => $("settings").close();
account.onsubmit = async (e) => {
  e.preventDefault();
  const data = new FormData(account),
    path = e.submitter.value;
  const body = {
    ...Object.fromEntries(data),
    budget: Number(fields.budget.value),
    allergens: data.getAll("allergens"),
  };
  if (path === "eval/token" || path === "profile") {
    delete body.email;
    delete body.password;
  }
  try {
    const r = await api(path, body, path === "profile" ? "PUT" : "POST");
    if (path === "logout") sessionStorage.removeItem("token");
    else if (r.token) sessionStorage.token = r.token;
    location.reload();
  } catch (err) {
    $("warning").textContent = err.message;
  }
};
function cart(c) {
  $("jump").textContent = "Cart · ₹" + c.total;
  $("basket").textContent = c.items.length ? "" : "Your cart is empty.";
  let count = 0;
  for (const d of c.items) {
    count += d.quantity;
    const adjust = node("div", "", $("basket"), "stepper");
    for (const delta of [-1, 1]) {
      const quantity = d.quantity + delta;
      const button = node("button", delta < 0 ? "−" : "+ ", adjust);
      button.setAttribute(
        "aria-label",
        (delta < 0 ? "Decrease " : "Increase ") + d.name,
      );
      button.disabled = quantity > 99;
      button.onclick = () =>
        send(
          "quantity " + d.id + " " + quantity,
          quantity ? "Set " + d.name + " to " + quantity : "Remove " + d.name,
        );
      if (delta < 0) node("strong", d.quantity, adjust);
    }
    const row = node("div", "", $("basket"), "line");
    node("div", d.quantity + " × " + d.name, row);
    node("strong", "₹" + d.quantity * d.price, row);
    node(
      "small",
      d.id + " · " + d.eta + " MIN · " + d.veg_type.toUpperCase(),
      $("basket"),
    );
  }
  $("count").textContent = count + " ITEMS";
  $("total").textContent = "₹" + c.total;
  $("budget").textContent =
    (c.over_budget ? "Above budget · " : "Budget · ") + "₹" + c.budget;
  $("review").disabled = !count;
}
const feed = $("feed");
const cuisines = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Healthy",
  "Street Food",
  "Desserts",
  "Seafood",
];
function card(parent, d, onClick) {
  const btn = node("button", "", parent, "dish");
  const photo = node(
    "div",
    "",
    btn,
    "photo cuisine" + cuisines.indexOf(d.cuisine),
  );
  photo.title = "Illustrative " + d.cuisine + " cuisine photo";
  node("small", d.cuisine + " · ★ " + d.rating, btn);
  node("strong", d.name, btn);
  node("div", d.restaurant, btn, "restaurant");
  node(
    "div",
    "₹" + d.price * (d.quantity || 1) + " · " + d.eta + " min",
    btn,
    "price",
  );
  node(
    "div",
    d.veg_type +
      " · " +
      (d.allergens.length ? d.allergens.join(", ") : "No allergens listed"),
    btn,
    "ingredients",
  );
  btn.onclick = onClick;
}
async function explore() {
  const { restaurants } = await api("search_restaurants", {});
  const seen = new Set();
  const picks = restaurants
    .filter((r) => !seen.has(r.cuisine) && seen.add(r.cuisine))
    .slice(0, 3);
  if (!picks.length) return;
  node("small", "LOCAL PICKS · CUISINE PHOTOS ARE ILLUSTRATIVE", $("explore"));
  const grid = node("div", "", $("explore"), "grid");
  for (const r of picks)
    card(grid, { ...r.best, restaurant: r.name, cuisine: r.cuisine }, () =>
      send("Add dish " + r.best.id),
    );
}
const invite = new URLSearchParams(location.hash.slice(1)).get("join");
let polling;
async function share(close) {
  try {
    const { key } = await api("group", { close });
    clearInterval(polling);
    $("link").hidden = close;
    $("groupStatus").textContent = close
      ? "Invite ended."
      : "Copy this link for your friends.";
    if (key) {
      $("link").value = location.origin + "/#join=" + key;
      $("link").select();
      polling = setInterval(async () => {
        try {
          cart(await api("view_cart", {}));
        } catch {
          clearInterval(polling);
        }
      }, 5000);
    }
  } catch (e) {
    $("groupStatus").textContent = e.message;
  }
}
$("invite").onclick = () => share(false);
$("revoke").onclick = () => share(true);
if (invite) {
  $("group").hidden = true;
  bubble(
    "Group invite · Build your own cart in the host’s city, then share one portion. The host reviews checkout.",
    "event",
  );
  const contribute = node(
    "button",
    "Send last dish to host",
    $("basket").parentElement,
  );
  contribute.onclick = async () => {
    try {
      const last = (await api("view_cart", {})).items.at(-1);
      if (!last) return bubble("Add a dish first.");
      await api("contribute", { key: invite, dish_id: last.id });
      bubble("Sent one " + last.name + " to the host.", "event");
    } catch (e) {
      bubble(e.message);
    }
  };
}
function bubble(t, cls = "genie") {
  const n = node("div", t, feed, "bubble " + cls);
  feed.scrollTop = feed.scrollHeight;
  return n;
}
async function lines(r, fn) {
  let buf = "";
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    buf += part;
    const rows = buf.split("\n");
    buf = rows.pop();
    for (const row of rows)
      if (row && row[0] !== ":") fn(JSON.parse(row.replace(/^data: /, "")));
  }
}
async function send(text, label = text) {
  if (!text.trim() || busy) return;
  busy = true;
  $("send").disabled = true;
  document.querySelectorAll(".actions").forEach((el) => el.remove());
  $("message").value = "";
  bubble(label, "me");
  const trace = node("details", "", feed),
    title = node("summary", "Checking…", trace);
  let answer,
    choices,
    tools = 0;
  try {
    await lines(
      await api("chat", { message: text, cloudAI: $("cloudAI").checked }),
      (x) => {
        if (x.choices) choices = x.choices;
        if (x.planner) {
          title.textContent = x.planner;
          node("div", x.planner, trace);
        }
        if (x.tool) {
          title.textContent =
            ++tools + " tool calls · " + x.tool.replaceAll("_", " ");
          delete x.args.confirmation_id;
          node(
            "div",
            (x.error ? "× " : "✓ ") +
              x.tool +
              " · " +
              x.ms +
              " ms " +
              JSON.stringify(x.args),
            trace,
          );
        }
        if (x.cart) cart(x.cart);
        if (x.chunk) {
          answer ??= bubble("");
          answer.textContent += x.chunk;
        }
        feed.scrollTop = feed.scrollHeight;
      },
    );
    if (!tools) trace.remove();
    const buttons = node("div", "", feed, "actions");
    if (choices) {
      const grid = node("div", "", buttons, "grid");
      choices.forEach((d, i) => {
        if (typeof d === "string")
          node("button", d, grid).onclick = () => send("option " + (i + 1));
        else card(grid, d, () => send("option " + (i + 1)));
      });
    }
    if (
      answer?.textContent.includes("Reply yes") ||
      answer?.textContent.includes("again with")
    ) {
      node("button", "Yes, confirm", buttons, "primary").onclick = () =>
        send("yes");
      node("button", "No, keep cart", buttons).onclick = () => send("no");
    }
    feed.scrollTop = feed.scrollHeight;
    cart(await api("view_cart", {}));
    if ($("speak").checked && window.speechSynthesis)
      speechSynthesis.speak(new SpeechSynthesisUtterance(answer.textContent));
  } catch (e) {
    bubble(e.message);
  } finally {
    busy = false;
    $("send").disabled = false;
  }
}
$("compose").onsubmit = (e) => {
  e.preventDefault();
  send($("message").value);
};
$("message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send(e.target.value);
  }
};
$("chips").onclick = (e) => {
  if (e.target.tagName === "BUTTON") send(e.target.textContent);
};
$("review").onclick = () => send("preview");
$("clear").onclick = () => send("clear cart");
$("track").onclick = () => send("track");
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
$("voice").hidden = !Recognition;
$("voice").onclick = () => {
  const mic = new Recognition();
  mic.lang = "en-IN";
  $("voice").disabled = true;
  mic.onerror = () =>
    bubble("Voice input unavailable. Type your request below.");
  mic.onresult = (e) => {
    $("message").value = e.results[0][0].transcript;
  };
  mic.onend = () => {
    $("voice").disabled = false;
    $("voice").textContent = "♬ Voice";
  };
  try {
    mic.start();
  } catch {
    $("voice").disabled = false;
    return bubble("Voice input could not start.");
  }
  $("voice").textContent = "Listening…";
};
if (token)
  try {
    const p = await api("profile");
    for (const k of ["city", "address", "diet", "budget"])
      fields[k].value = p[k];
    for (const el of fields.allergens)
      el.checked = p.allergens.includes(el.value);
    $("locationBtn").textContent = "⌖ " + p.city + " · " + p.diet + " ▾";
    $("summary").textContent = [
      p.address,
      p.city,
      p.diet,
      ...p.allergens.map((a) => "No " + a),
    ].join(" · ");
    cart(await api("view_cart", {}));
    explore().catch(() => {});
    const notifyOrder = (o) => {
      const panel = $("progress");
      panel.hidden = false;
      panel.replaceChildren();
      const stages = [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
      ];
      node("small", "SIMULATED DELIVERY · " + o.id.slice(0, 6), panel);
      node("strong", o.status.replaceAll("_", " "), panel);
      if (o.status !== "CANCELLED") {
        const track = node("div", "", panel, "route");
        stages.forEach(
          (s, i) =>
            (node(
              "div",
              "",
              track,
              i <= stages.indexOf(o.status) ? "done" : "",
            ).title = s),
        );
      }
      bubble(
        "● Order " + o.id.slice(0, 6) + " · " + o.status.replaceAll("_", " "),
        "event",
      );
    };
    if (opts.poll) {
      let last = "";
      const poll = setInterval(async () => {
        try {
          const o = await api("latest");
          if (o && last !== o.id + o.status) {
            last = o.id + o.status;
            notifyOrder(o);
          }
        } catch {
          clearInterval(poll);
        }
      }, 4000);
    } else
      lines(await api("events"), notifyOrder).catch(() =>
        bubble("Live updates paused. Use Track order."),
      );
  } catch {
    token = null;
    settings();
  }
else settings();
