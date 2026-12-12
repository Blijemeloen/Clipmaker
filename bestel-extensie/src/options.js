import { DEFAULT_FIELDS, loadSettings, normalizeFields, saveSettings } from "./lib/fields.js";

const $ = (id) => document.getElementById(id);

function cellInput(value, placeholder) {
  const td = document.createElement("td");
  const input = document.createElement("input");
  input.value = value || "";
  input.placeholder = placeholder || "";
  td.append(input);
  return td;
}

function addRow(field = {}) {
  const tr = document.createElement("tr");
  tr.append(
    cellInput(field.label, "bijv. Naam"),
    cellInput(field.hint, "wat staat er op het blaadje?"),
    cellInput((field.keywords || []).join(", "), "naam, klant"),
    cellInput(field.selector, "#naam"),
  );
  const checkCell = (checked, cls) => {
    const td = document.createElement("td");
    td.className = "smal";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = cls;
    check.style.width = "auto";
    check.checked = Boolean(checked);
    td.append(check);
    return td;
  };
  tr.dataset.role = field.role || "";
  const tdDel = document.createElement("td");
  tdDel.className = "smal";
  const del = document.createElement("button");
  del.textContent = "✕";
  del.title = "Verwijderen";
  del.addEventListener("click", () => tr.remove());
  tdDel.append(del);
  tr.append(checkCell(field.type === "janee", "janee"), checkCell(field.multiline, "groot"), tdDel);
  $("rijen").append(tr);
}

function readRows() {
  return [...$("rijen").querySelectorAll("tr")].map((tr) => {
    const [label, hint, keywords, selector] = [...tr.querySelectorAll("input:not([type=checkbox])")].map((i) => i.value);
    return {
      label,
      hint,
      keywords,
      selector,
      type: tr.querySelector("input.janee").checked ? "janee" : "tekst",
      multiline: tr.querySelector("input.groot").checked,
      role: tr.dataset.role,
    };
  });
}

function render(fields) {
  $("rijen").replaceChildren();
  fields.forEach(addRow);
}

function showStatus(kind, text) {
  $("status").className = `melding ${kind}`;
  $("status").textContent = text;
}

$("toevoegen").addEventListener("click", () => addRow());
$("standaard").addEventListener("click", () => render(normalizeFields(DEFAULT_FIELDS)));
$("opslaan").addEventListener("click", async () => {
  const apiKey = $("apiKey").value.trim();
  const fields = normalizeFields(readRows());
  if (apiKey && !apiKey.startsWith("sk-ant-")) {
    showStatus("fout", "Dit lijkt geen geldige API-sleutel. Hij begint met sk-ant-.");
    return;
  }
  if (!fields.length) {
    showStatus("fout", "Er moet minstens één veld zijn.");
    return;
  }
  await saveSettings({ apiKey, fields });
  render(fields);
  showStatus("goed", "Opgeslagen.");
});

const settings = await loadSettings();
$("apiKey").value = settings.apiKey;
render(settings.fields);
