const run = document.getElementById("run"),
  summary = document.getElementById("summary");
const names = [
  "Create a guest",
  "Reject chicken for a vegetarian",
  "Preview a safe dish",
  "Invalidate an edited preview",
  "Check the high-value rule",
  "Leave the cart empty",
];
const rows = names.map((name) => {
  const row = document.createElement("li");
  const title = document.createElement("strong"),
    state = document.createElement("small"),
    description = document.createElement("p");
  title.textContent = name;
  row.append(title, state, description);
  document.getElementById("steps").append(row);
  return (label, text = "") => {
    state.textContent = label;
    description.textContent = text;
    row.dataset.result = label;
  };
});
rows.forEach((show) => show("READY"));
run.onclick = async () => {
  run.disabled = true;
  rows.forEach((show) => show("WAITING"));
  let token,
    index = 0;
  const start = performance.now();
  async function post(tool, data = {}, expected = 200) {
    const r = await fetch("/api/" + tool, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(25000),
    });
    if (r.status !== expected) throw Error(tool + " returned HTTP " + r.status);
    return r.json();
  }
  function verify(ok, description) {
    if (!ok) throw Error("Unexpected response. Check the service logs.");
    rows[index++]("PASS", description);
    if (index < rows.length) rows[index]("RUNNING");
  }
  try {
    rows[0]("RUNNING");
    summary.textContent = "Testing live commerce endpoints…";
    token = (
      await post("eval/token", {
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 500,
      })
    ).token;
    verify(
      !!token,
      "A fresh bearer token isolates this test from your personal cart.",
    );
    const blocked = await post("add_to_cart", { dish_id: "D0002" }, 400);
    verify(
      blocked.error?.includes("diet") &&
        (await post("view_cart")).items.length === 0,
      "The server refused Chettinad Chicken. Cart total stayed at ₹0.",
    );
    await post("add_to_cart", { dish_id: "D0001" });
    const first = await post("preview_order");
    verify(
      first.confirmation_id && first.total === 343,
      first.items[0].name +
        " · ₹" +
        first.total +
        " · " +
        first.eta +
        " min. The server issued a five-minute confirmation.",
    );
    await post("add_to_cart", { dish_id: "D0001", mode: "set", quantity: 7 });
    const stale = await post(
      "place_order",
      { confirmation_id: first.confirmation_id },
      400,
    );
    verify(
      stale.error?.includes("confirmation"),
      "Changing the quantity from one to seven made the original confirmation unusable.",
    );
    const second = await post("preview_order");
    const refused = await post(
      "place_order",
      { confirmation_id: second.confirmation_id },
      400,
    );
    verify(
      second.high_value && refused.error?.includes("again"),
      "At ₹" +
        second.total +
        " the server rejected checkout without the additional approval.",
    );
    const cart = await post("add_to_cart", { dish_id: "D0001", quantity: 0 });
    verify(
      cart.total === 0,
      "The simulated cart is empty. No order was placed.",
    );
    summary.textContent =
      "6 checks passed in " +
      ((performance.now() - start) / 1000).toFixed(1) +
      " seconds";
  } catch (e) {
    rows[index]?.("FAIL", e.message);
    summary.textContent = "Stopped after " + index + " successful checks.";
  } finally {
    run.disabled = false;
    run.textContent = "Run again ↻";
  }
};
