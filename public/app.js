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
  $("basket").textContent = c.items.length ? "" : "Your cart is empty.";
  let count = 0;
  for (const d of c.items) {
    count += d.quantity;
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
async function send(text) {
  if (!text.trim() || busy) return;
  busy = true;
  $("message").value = "";
  bubble(text, "me");
  const trace = node("details", "", feed),
    title = node("summary", "Checking…", trace);
  let answer,
    tools = 0;
  try {
    await lines(await api("chat", { message: text }), (x) => {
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
    });
    if (!tools) trace.remove();
    cart(await api("view_cart", {}));
    if ($("speak").checked && window.speechSynthesis)
      speechSynthesis.speak(new SpeechSynthesisUtterance(answer.textContent));
  } catch (e) {
    bubble(e.message);
  } finally {
    busy = false;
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
  mic.onresult = (e) => {
    $("message").value = e.results[0][0].transcript;
  };
  mic.onend = () => {
    $("voice").textContent = "♬ Voice";
  };
  mic.start();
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
    lines(await api("events"), (o) =>
      bubble(
        "● Order " + o.id.slice(0, 6) + " · " + o.status.replaceAll("_", " "),
        "event",
      ),
    ).catch(() => bubble("Live updates paused. Use Track order."));
  } catch {
    token = null;
    settings();
  }
else settings();
