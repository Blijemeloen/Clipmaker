import { loadSettings } from "./lib/fields.js";
import { extractOrder } from "./lib/extract.js";
import { fillPage } from "./lib/fill.js";
import { prepareImage } from "./lib/image.js";
import { createOrderUI } from "./order-ui.js";
import { startPhoneReceiver } from "./phone-receiver.js";

const $ = (id) => document.getElementById(id);
let settings = { apiKey: "", fields: [], autoFill: true };
let images = [];
let currentTab = null;

function showStatus(kind, text) {
  const el = $("status");
  el.className = `melding ${kind}`;
  el.textContent = text;
}
function hideStatus() {
  $("status").className = "melding verborgen";
}

async function refreshSettings() {
  settings = await loadSettings();
  $("geenSleutel").classList.toggle("verborgen", Boolean(settings.apiKey));
}

// Houd het actieve tabblad bij, zodat de toestemming bij "Invullen" direct
// (binnen de klik) gevraagd kan worden.
async function refreshTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  currentTab = tab || null;
}
chrome.tabs.onActivated.addListener(refreshTab);
chrome.tabs.onUpdated.addListener((_id, info) => info.url || info.status === "complete" ? refreshTab() : null);
chrome.windows.onFocusChanged.addListener(refreshTab);

function renderPhotos() {
  const box = $("fotos");
  box.replaceChildren(
    ...images.map((img) => {
      const el = document.createElement("img");
      el.src = img.previewUrl;
      el.alt = "Foto van het blaadje";
      return el;
    }),
  );
  $("uitlezen").disabled = images.length === 0;
}

async function addFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
  if (!files.length) return;
  hideStatus();
  try {
    for (const f of files) images.push(await prepareImage(f));
  } catch (err) {
    showStatus("fout", err.message);
  }
  renderPhotos();
}

// Verzendkosten volgen de vinkjes "Thuis bezorgen" en "Niet bij buren".
function shippingChoice() {
  const values = currentValues();
  const byRole = (role) => settings.fields.some((f) => f.role === role && values[f.key] === true);
  return { thuis: byRole("thuis"), nietBijBuren: byRole("nietBijBuren") };
}
const order = createOrderUI($("bestelling"), { getShipping: shippingChoice });

function janeeField(f, checked) {
  const wrap = document.createElement("label");
  wrap.className = "veld janee";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.dataset.key = f.key;
  box.checked = checked === true;
  box.addEventListener("change", () => order.update());
  wrap.append(box, f.label);
  return wrap;
}

function renderFields(values) {
  const box = $("velden");
  box.replaceChildren(
    ...settings.fields.map((f) => {
      if (f.type === "janee") return janeeField(f, values[f.key]);
      const wrap = document.createElement("div");
      wrap.className = "veld";
      const label = document.createElement("label");
      label.textContent = f.label;
      label.htmlFor = `veld_${f.key}`;
      const input = document.createElement(f.multiline ? "textarea" : "input");
      input.id = `veld_${f.key}`;
      input.dataset.key = f.key;
      input.value = typeof values[f.key] === "string" ? values[f.key] : "";
      if (f.multiline) input.rows = Math.max(3, input.value.split("\n").length + 1);
      if (input.value.includes("[?]")) input.style.borderColor = "#d97706";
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
    }),
  );
  $("formulier").classList.remove("verborgen");
}

function currentValues() {
  const values = {};
  for (const el of $("velden").querySelectorAll("[data-key]")) {
    values[el.dataset.key] = el.type === "checkbox" ? el.checked : el.value;
  }
  return values;
}

async function onExtract() {
  await refreshSettings();
  $("uitlezen").disabled = true;
  showStatus("info", "Bezig met uitlezen… dit duurt meestal 10 tot 30 seconden.");
  try {
    const { values, regels, written, notes } = await extractOrder({ apiKey: settings.apiKey, images, fields: settings.fields });
    renderFields(values);
    order.set(regels, written);
    const hasDoubt =
      Object.values(values).some((v) => typeof v === "string" && v.includes("[?]")) ||
      regels.some((r) => `${r.code}${r.naam}${r.prijs}`.includes("[?]"));
    let msg = "Klaar! Controleer de gegevens hieronder.";
    if (hasDoubt) msg += "\nVelden met [?] waren moeilijk te lezen (oranje rand).";
    if (notes) msg += `\nOpmerking: ${notes}`;
    showStatus(hasDoubt || notes ? "info" : "goed", msg);
    return true;
  } catch (err) {
    showStatus("fout", err.message);
    return false;
  } finally {
    $("uitlezen").disabled = images.length === 0;
  }
}

// auto = na ontvangst van foto's van de telefoon, zonder klik.
async function onFill({ auto = false } = {}) {
  const tab = currentTab;
  const prefix = auto ? `${$("status").textContent}\n\n` : "";
  if (!tab?.id || !/^https?:/.test(tab.url || "")) {
    showStatus(auto ? "info" : "fout", `${prefix}Open de bestelpagina van de website in het actieve tabblad en klik op "Invullen op deze pagina".`);
    return;
  }
  const vals = currentValues();
  const unsure = settings.fields.filter((f) => typeof vals[f.key] === "string" && vals[f.key].includes("[?]"));
  if (unsure.length && !auto) {
    showStatus("fout", `Controleer eerst de velden met [?] en haal het [?] weg:\n${unsure.map((f) => `• ${f.label}`).join("\n")}`);
    return;
  }
  const origin = `${new URL(tab.url).origin}/*`;
  // Bij een klik moet dit de eerste aanroep zijn, anders weigert Chrome de vraag.
  // Automatisch kan alleen als de toestemming er al is.
  const granted = auto
    ? await chrome.permissions.contains({ origins: [origin] })
    : await chrome.permissions.request({ origins: [origin] });
  if (!granted) {
    showStatus(
      auto ? "info" : "fout",
      auto
        ? `${prefix}Klik één keer op "Invullen op deze pagina" om de extensie toestemming te geven voor deze website. Daarna gaat het vanzelf.`
        : "Zonder toestemming voor deze website kan de extensie niets invullen.",
    );
    return;
  }
  const values = currentValues();
  const skip = new Set(unsure.map((f) => f.key)); // twijfelgevallen niet automatisch invullen
  const items = settings.fields.map((f) => ({
    label: f.label,
    keywords: f.keywords,
    selector: f.selector,
    type: f.type,
    value: skip.has(f.key) ? "" : values[f.key] ?? "",
  }));
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fillPage, args: [items] });
    const done = result.filter((r) => r.status === "ingevuld").length;
    const missing = result.filter((r) => r.status === "niet gevonden" || r.status === "fout");
    let msg = `${prefix}${done} veld(en) ingevuld (groen omrand op de pagina).`;
    if (skip.size) msg += `\nNiet ingevuld wegens twijfel [?]: ${unsure.map((f) => f.label).join(", ")}.`;
    if (missing.length) {
      msg += "\nNiet gevonden, vul deze zelf in of kopieer ze met 📋:\n";
      msg += missing.map((r) => `• ${r.label}${r.detail ? ` (${r.detail})` : ""}`).join("\n");
    }
    msg += "\nDe producten vul je nog zelf in; gebruik daarvoor 📋 Kopieer bestelling.";
    msg += "\nControleer alles en klik daarna zelf op versturen.";
    showStatus(missing.length ? "info" : "goed", msg);
  } catch (err) {
    showStatus("fout", `Invullen lukte niet: ${err.message}`);
  }
}

function reset() {
  for (const img of images) URL.revokeObjectURL(img.previewUrl);
  images = [];
  renderPhotos();
  $("formulier").classList.add("verborgen");
  order.set([], null);
  $("velden").replaceChildren();
  $("bestand").value = "";
  hideStatus();
}

const drop = $("drop");
drop.addEventListener("click", () => $("bestand").click());
$("bestand").addEventListener("change", (e) => addFiles(e.target.files));
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  addFiles(e.dataTransfer.files);
});
document.addEventListener("paste", (e) => {
  if (e.target.closest?.("input, textarea")) return;
  addFiles(e.clipboardData.files);
});
$("uitlezen").addEventListener("click", onExtract);
$("invullen").addEventListener("click", () => onFill());
$("opnieuw").addEventListener("click", reset);
const openOptions = (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
};
$("instellingen").addEventListener("click", openOptions);
$("naarInstellingen").addEventListener("click", openOptions);
chrome.storage.onChanged.addListener(refreshSettings);

// Foto's van de telefoon: automatisch uitlezen en (als dat aan staat) invullen.
const PHONE_STATES = {
  verbonden: "📱 Klaar om foto's van je telefoon te ontvangen.",
  "geen verbinding": "📱 Geen verbinding met de telefoondienst, opnieuw proberen…",
  "niet gekoppeld": "",
};
startPhoneReceiver({
  onState: (state, err) => {
    const el = $("telefoon");
    if (state === "fout") {
      el.textContent = `📱 Foto van telefoon kon niet worden gelezen (${err?.message || "onbekend"}).`;
    } else {
      el.textContent = PHONE_STATES[state] ?? "";
    }
    el.classList.toggle("verborgen", !el.textContent);
  },
  onBatch: async (photos) => {
    reset();
    images = photos;
    renderPhotos();
    await refreshTab();
    if ((await onExtract()) && settings.autoFill) await onFill({ auto: true });
  },
});

refreshSettings();
refreshTab();
