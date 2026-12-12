// Telefoonpagina: foto's maken, zelf uitlezen en invullen via de invulknop,
// of versleuteld naar de gekoppelde laptop sturen.
// Wordt gebundeld naar telefoon/app.js (npm run build).
import { createOrderUI } from "../../src/order-ui.js";
import { readCustomerValues, renderCustomerFields, shippingFrom } from "../../src/customer-ui.js";
import { bookmarkletCode, encodePayload } from "../../src/lib/bookmarklet.js";
import { extractOrder, MAX_IMAGES } from "../../src/lib/extract.js";
import { DEFAULT_FIELDS, normalizeFields } from "../../src/lib/fields.js";
import { fillItems } from "../../src/lib/fill-items.js";
import { prepareImage, resizeToJpeg } from "../../src/lib/image.js";
import { isValidPairing, newBatchId, parsePairing, sendPhoto } from "../../src/lib/relay-crypto.js";

const $ = (id) => document.getElementById(id);
const KEYS = { pairing: "bestel-koppeling", apiKey: "bestel-apikey", result: "bestel-resultaat" };
const fields = normalizeFields(DEFAULT_FIELDS);
let photos = []; // [{ file, url }]
let pending = null; // half gelukte verzending naar de laptop, zodat opnieuw proberen aanvult

const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  },
  set: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
  remove: (key) => localStorage.removeItem(key),
};

function loadPairing() {
  // De koppeling staat in de link uit de QR-code. Die blijft in de adresbalk staan,
  // zodat "Zet op beginscherm" (dat op iPhone eigen opslag heeft) hem ook meeneemt.
  const fromHash = parsePairing(location.hash);
  if (fromHash) {
    store.set(KEYS.pairing, fromHash);
    return fromHash;
  }
  const stored = store.get(KEYS.pairing);
  return isValidPairing(stored) ? stored : null;
}
const pairing = loadPairing();
const apiKey = () => store.get(KEYS.apiKey) || "";

function status(kind, text) {
  $("status").className = `melding ${kind}`;
  $("status").textContent = text;
  if (kind) $("status").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
const hideStatus = () => ($("status").className = "melding verborgen");

// --- Foto's ---
function renderPhotos() {
  $("fotos").replaceChildren(
    ...photos.map((p, i) => {
      const wrap = document.createElement("div");
      wrap.className = "foto";
      const img = Object.assign(document.createElement("img"), { src: p.url, alt: `Foto ${i + 1}` });
      const del = Object.assign(document.createElement("button"), { textContent: "✕", title: "Weghalen" });
      del.addEventListener("click", () => {
        URL.revokeObjectURL(p.url);
        photos.splice(i, 1);
        pending = null;
        renderPhotos();
      });
      wrap.append(img, del);
      return wrap;
    }),
  );
  const n = photos.length;
  const label = n ? ` (${n} foto${n > 1 ? "'s" : ""})` : "";
  $("uitlezen").disabled = $("versturen").disabled = n === 0;
  $("uitlezen").textContent = `Uitlezen op deze telefoon${label}`;
  $("versturen").textContent = `Naar laptop sturen${label}`;
}

function addFiles(files) {
  for (const file of files) {
    if (photos.length >= MAX_IMAGES) {
      status("fout", `Maximaal ${MAX_IMAGES} foto's per bestelling.`);
      break;
    }
    pending = null;
    photos.push({ file, url: URL.createObjectURL(file) });
  }
  renderPhotos();
}

function clearPhotos() {
  for (const p of photos) URL.revokeObjectURL(p.url);
  photos = [];
  pending = null;
  renderPhotos();
}

// --- Naar de laptop sturen ---
async function sendToLaptop() {
  $("versturen").disabled = true;
  if (!pending || pending.count !== photos.length) pending = { batch: newBatchId(), sent: 0, count: photos.length };
  const { batch } = pending;
  try {
    for (let i = pending.sent; i < photos.length; i++) {
      status("info", `Versturen… foto ${i + 1} van ${photos.length}`);
      const jpeg = await resizeToJpeg(photos[i].file);
      await sendPhoto(pairing, new Uint8Array(await jpeg.arrayBuffer()), { batch, index: i, count: photos.length });
      pending.sent = i + 1;
    }
    clearPhotos();
    status("goed", "✓ Verstuurd! De laptop leest het blaadje nu uit en vult de bestelling in.");
  } catch (err) {
    status("fout", `Versturen lukte niet: ${err.message}. Controleer je internet en probeer het opnieuw.`);
    $("versturen").disabled = false;
  }
}

// --- Zelf uitlezen ---
const order = createOrderUI($("bestelling"), {
  getShipping: () => shippingFrom(fields, readCustomerValues($("velden"))),
  onChange: () => saveResult(),
});

function saveResult() {
  if ($("resultaat").classList.contains("verborgen")) return;
  const { rows, written } = order.state();
  store.set(KEYS.result, { values: readCustomerValues($("velden")), regels: rows, written });
}

function showResult({ values, regels, written }) {
  $("resultaat").classList.remove("verborgen");
  renderCustomerFields($("velden"), fields, values, () => order.update());
  order.set(regels, written);
  saveResult();
}

async function readHere() {
  if (!apiKey()) {
    $("instellingen").open = true;
    status("fout", "Vul eerst je API-sleutel in bij Instellingen (onderaan).");
    return;
  }
  $("uitlezen").disabled = true;
  status("info", "Bezig met uitlezen… dit duurt meestal 10 tot 30 seconden. Blijf op deze pagina.");
  try {
    const images = [];
    for (const p of photos) images.push(await prepareImage(p.file));
    const result = await extractOrder({ apiKey: apiKey(), images, fields });
    for (const img of images) URL.revokeObjectURL(img.previewUrl);
    showResult(result);
    clearPhotos();
    const doubt = JSON.stringify(result.values).includes("[?]") || JSON.stringify(result.regels).includes("[?]");
    let msg = "Klaar! Controleer de bestelling hieronder.";
    if (doubt) msg += "\nVelden met [?] waren moeilijk te lezen (oranje rand).";
    if (result.notes) msg += `\nOpmerking: ${result.notes}`;
    status(doubt || result.notes ? "info" : "goed", msg);
    $("resultaat").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    status("fout", err.message);
    $("uitlezen").disabled = photos.length === 0;
  }
}

async function copyForFilling() {
  const { items, unsure } = fillItems(fields, readCustomerValues($("velden")));
  if (unsure.length) {
    status("fout", `Controleer eerst de velden met [?] en haal het [?] weg:\n${unsure.map((f) => `• ${f.label}`).join("\n")}`);
    return;
  }
  try {
    const lines = order.lines().map(({ code, naam, aantal }) => ({ code, naam, aantal }));
    await navigator.clipboard.writeText(encodePayload(items, lines));
    status("goed", "✓ Gekopieerd. Open nu de bestelpagina in Safari en tik op de bladwijzer 'Bestelling invullen'.");
  } catch (err) {
    status("fout", `Kopiëren lukte niet (${err.message}). Probeer het nog een keer.`);
  }
}

// --- Instellingen ---
function refreshSetup() {
  const hasKey = Boolean(apiKey());
  $("uitlezen").classList.toggle("verborgen", !hasKey && Boolean(pairing));
  $("versturen").classList.toggle("verborgen", !pairing);
  $("opzet").classList.toggle("verborgen", hasKey || Boolean(pairing));
  $("koppelInfo").textContent = pairing
    ? "✓ Gekoppeld met de laptop: je kunt foto's ook naar de laptop sturen."
    : "Niet gekoppeld. Scan de QR-code in de instellingen van de extensie om foto's naar de laptop te kunnen sturen.";
  $("apiKey").value = apiKey();
}

$("sleutelOpslaan").addEventListener("click", () => {
  const key = $("apiKey").value.trim();
  if (key && !key.startsWith("sk-ant-")) {
    $("sleutelStatus").textContent = "Dit lijkt geen geldige sleutel (begint met sk-ant-).";
    return;
  }
  if (key) store.set(KEYS.apiKey, key);
  else store.remove(KEYS.apiKey);
  $("sleutelStatus").textContent = "✓ Opgeslagen";
  refreshSetup();
});
$("kopieerBladwijzer").addEventListener("click", async (e) => {
  try {
    await navigator.clipboard.writeText(bookmarkletCode());
    e.target.textContent = "✓ Gekopieerd, plak hem in de bladwijzer";
  } catch (err) {
    e.target.textContent = `Kopiëren lukte niet (${err.message}), probeer opnieuw`;
  }
});
$("camera").addEventListener("change", (e) => (addFiles(e.target.files), (e.target.value = "")));
$("galerij").addEventListener("change", (e) => (addFiles(e.target.files), (e.target.value = "")));
$("uitlezen").addEventListener("click", readHere);
$("versturen").addEventListener("click", sendToLaptop);
$("kopieerInvullen").addEventListener("click", copyForFilling);
$("nieuw").addEventListener("click", () => {
  store.remove(KEYS.result);
  $("resultaat").classList.add("verborgen");
  order.set([], null);
  clearPhotos();
  hideStatus();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

refreshSetup();
renderPhotos();
// Na wisselen van app/tabblad kan Safari de pagina herladen: laatste bestelling terugzetten.
const saved = store.get(KEYS.result);
if (saved?.values) showResult(saved);
