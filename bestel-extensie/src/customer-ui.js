// Klantgegevens tonen en bewerken (zijpaneel én telefoonpagina).

function janeeField(f, checked, onChange) {
  const wrap = document.createElement("label");
  wrap.className = "veld janee";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.dataset.key = f.key;
  box.checked = checked === true;
  box.addEventListener("change", onChange);
  wrap.append(box, f.label);
  return wrap;
}

function textField(f, value, onChange) {
  const wrap = document.createElement("div");
  wrap.className = "veld";
  const label = document.createElement("label");
  label.textContent = f.label;
  label.htmlFor = `veld_${f.key}`;
  const input = document.createElement(f.multiline ? "textarea" : "input");
  input.id = `veld_${f.key}`;
  input.dataset.key = f.key;
  input.value = typeof value === "string" ? value : "";
  if (f.multiline) input.rows = Math.max(3, input.value.split("\n").length + 1);
  const mark = () => (input.style.borderColor = input.value.includes("[?]") ? "#d97706" : "");
  mark();
  input.addEventListener("input", () => (mark(), onChange()));
  const copy = document.createElement("button");
  copy.textContent = "📋";
  copy.title = "Kopiëren";
  copy.addEventListener("click", async () => {
    await navigator.clipboard.writeText(input.value);
    copy.textContent = "✓";
    setTimeout(() => (copy.textContent = "📋"), 1200);
  });
  const row = document.createElement("div");
  row.className = "rij";
  row.append(input, copy);
  wrap.append(label, row);
  return wrap;
}

export function renderCustomerFields(box, fields, values, onChange = () => {}) {
  box.replaceChildren(
    ...fields.map((f) => (f.type === "janee" ? janeeField(f, values[f.key], onChange) : textField(f, values[f.key], onChange))),
  );
}

export function readCustomerValues(box) {
  const values = {};
  for (const el of box.querySelectorAll("[data-key]")) {
    values[el.dataset.key] = el.type === "checkbox" ? el.checked : el.value;
  }
  return values;
}

// Verzendkosten volgen de vinkjes "Thuis bezorgen" en "Niet bij buren".
export function shippingFrom(fields, values) {
  const byRole = (role) => fields.some((f) => f.role === role && values[f.key] === true);
  return { thuis: byRole("thuis"), nietBijBuren: byRole("nietBijBuren") };
}
