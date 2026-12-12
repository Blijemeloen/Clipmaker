// Tabel met bestelregels in het zijpaneel: bewerken, prijzen en totaal controleren.
import { CATALOG } from "./lib/catalog.js";
import { compareWritten, formatEuro, normalizeCode, orderText, orderWarnings, priceLines, totals } from "./lib/order.js";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export function createOrderUI(root, { getShipping, onChange = () => {} }) {
  let rows = []; // [{ code, aantal, naam, prijs }]
  let written = { aantal: "", bedrag: "" };

  const datalist = el("datalist", { id: "productcodes" });
  for (const p of Object.values(CATALOG)) datalist.append(el("option", { value: p.code, label: p.name }));
  const tbody = el("tbody");
  const table = el(
    "table",
    { className: "bestelling" },
    el("thead", {}, el("tr", {}, ...["Aantal", "Code", "Product", "Prijs", "Totaal", ""].map((t) => el("th", { textContent: t })))),
    tbody,
  );
  const summary = el("div", { className: "totaal" });
  const warnings = el("div");
  const addBtn = el("button", { textContent: "+ Product" });
  const copyBtn = el("button", { textContent: "📋 Kopieer bestelling" });
  root.replaceChildren(datalist, table, el("div", { className: "knoppen" }, addBtn, copyBtn), summary, warnings);

  function rowElement(row, index) {
    const tr = el("tr");
    const aantal = el("input", { type: "number", min: 0, value: row.aantal, className: "aantal" });
    const code = el("input", { value: normalizeCode(row.code), className: "code" });
    row.code = code.value;
    code.setAttribute("list", "productcodes");
    const naam = el("input", { value: row.naam });
    const prijs = el("input", { value: row.prijs, className: "prijs" });
    const sub = el("td", { className: "bedrag" });
    const del = el("button", { textContent: "✕", title: "Verwijderen" });
    tr.append(...[aantal, code, naam, prijs].map((i) => el("td", {}, i)), sub, el("td", {}, del));

    const refresh = () => {
      const [line] = priceLines([row]);
      // Producten uit de lijst: naam en prijs liggen vast.
      naam.readOnly = Boolean(CATALOG[line.code]);
      prijs.readOnly = line.vastePrijs;
      naam.value = CATALOG[line.code] ? line.naam : row.naam;
      prijs.value = line.vastePrijs ? formatEuro(line.prijs) : row.prijs;
      sub.textContent = formatEuro(line.subtotaal);
      tr.classList.toggle("waarschuwing", line.warnings.length > 0);
      tr.title = line.warnings.join(", ");
    };
    aantal.addEventListener("input", () => ((row.aantal = aantal.value), refresh(), update()));
    code.addEventListener("input", () => ((row.code = code.value), refresh(), update()));
    code.addEventListener("change", () => (code.value = row.code = normalizeCode(code.value)));
    naam.addEventListener("input", () => ((row.naam = naam.value), update()));
    prijs.addEventListener("input", () => {
      if (!prijs.readOnly) row.prijs = prijs.value;
      refresh();
      update();
    });
    del.addEventListener("click", () => {
      rows.splice(index, 1);
      render();
    });
    refresh();
    return tr;
  }

  function update() {
    onChange();
    const lines = priceLines(rows);
    const t = totals(lines, getShipping());
    summary.replaceChildren(
      el("div", { textContent: `${t.aantal} product(en): ${formatEuro(t.producten)}` }),
      ...(t.verzending ? [el("div", { textContent: `Verzending: ${formatEuro(t.verzending)}` })] : []),
      el("strong", { textContent: `Totaal: ${formatEuro(t.totaal)}${t.onvolledig ? " (onvolledig)" : ""}` }),
    );
    const msgs = [
      ...lines.flatMap((l) => l.warnings.map((w) => `${l.code || "?"}: ${w}`)),
      ...orderWarnings(lines),
      ...compareWritten(t, written),
    ];
    warnings.replaceChildren(...(msgs.length ? [el("div", { className: "melding info", textContent: `Let op:\n• ${msgs.join("\n• ")}` })] : []));
  }

  function render() {
    tbody.replaceChildren(...rows.map(rowElement));
    update();
  }

  addBtn.addEventListener("click", () => {
    rows.push({ code: "", aantal: 1, naam: "", prijs: "" });
    render();
    tbody.lastElementChild?.querySelector(".code")?.focus();
  });
  copyBtn.addEventListener("click", async () => {
    await navigator.clipboard.writeText(orderText(priceLines(rows)));
    copyBtn.textContent = "✓ Gekopieerd";
    setTimeout(() => (copyBtn.textContent = "📋 Kopieer bestelling"), 1200);
  });

  return {
    set(newRows, newWritten) {
      rows = newRows.map((r) => ({ ...r }));
      written = newWritten || { aantal: "", bedrag: "" };
      render();
    },
    lines: () => priceLines(rows),
    state: () => ({ rows: rows.map((r) => ({ ...r })), written }),
    update,
  };
}
