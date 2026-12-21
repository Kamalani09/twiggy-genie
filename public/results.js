const el = id => document.getElementById(id);
function cell(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}
try {
  const response = await fetch("/benchmark.json");
  if (!response.ok) throw Error();
  const r = await response.json();
  el("stamp").textContent = new Date(r.timestamp).toLocaleString() +
    " · Deterministic chat, including follow-ups. Excludes signup and cloud inference.";
  for (const [name, value] of [
    ["Tasks passed", r.success + "/" + r.rows.length],
    ["Violations", r.violations], ["Mean calls", r.avgCalls.toFixed(1)],
    ["Mean time", r.avgMs + " ms"], ["Model cost", "$0"]
  ]) {
    const card = cell("div", name);
    card.append(cell("strong", value));
    el("metrics").append(card);
  }
  el("extra").textContent = "Separate checks blocked " + r.rejected +
    " unsafe additions. When a requested dish was unavailable, Genie offered alternatives in " +
    r.alternatives + " cases and asked about budget in " + r.clarifications +
    ". These still count as misses.";
  function render() {
    const filter = el("filter").value;
    el("cases").replaceChildren();
    for (const row of r.rows) {
      if (filter !== "all" && row.ok !== (filter === "pass")) continue;
      const tr = document.createElement("tr");
      for (const value of [row.id, row.city, row.diet, row.calls, row.ms + " ms",
        row.unsafe ? "Violation" : row.ok ? "Pass" : "Miss"])
        tr.append(cell("td", value));
      tr.classList.toggle("miss", !row.ok);
      el("cases").append(tr);
    }
  }
  el("filter").onchange = render;
  render();
} catch {
  el("stamp").textContent = "Report unavailable. You can still run the live checks above.";
  el("filter").disabled = true;
}
