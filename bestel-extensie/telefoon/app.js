// Telefoonpagina: foto's maken en versleuteld naar de laptop sturen.
import { resizeToJpeg } from "../src/lib/image.js";
import { isValidPairing, newBatchId, parsePairing, sendPhoto } from "../src/lib/relay-crypto.js";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "bestel-koppeling";
const MAX_PHOTOS = 10;
let photos = []; // [{ file, url }]
let pending = null; // { batch, sent } bij een half gelukte verzending, zodat opnieuw proberen aanvult

function loadPairing() {
  // De koppeling staat in de link uit de QR-code. Die blijft in de adresbalk staan,
  // zodat "Zet op beginscherm" (dat op iPhone eigen opslag heeft) hem ook meeneemt.
  const fromHash = parsePairing(location.hash);
  if (fromHash) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fromHash));
    return fromHash;
  }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    return isValidPairing(stored) ? stored : null;
  } catch {
    return null;
  }
}

function status(kind, text) {
  $("status").className = `melding ${kind}`;
  $("status").textContent = text;
}

function render() {
  $("fotos").replaceChildren(
    ...photos.map((p, i) => {
      const wrap = document.createElement("div");
      wrap.className = "foto";
      const img = Object.assign(document.createElement("img"), { src: p.url, alt: `Foto ${i + 1}` });
      const del = Object.assign(document.createElement("button"), { textContent: "✕", title: "Weghalen" });
      del.addEventListener("click", () => {
        pending = null;
        URL.revokeObjectURL(p.url);
        photos.splice(i, 1);
        render();
      });
      wrap.append(img, del);
      return wrap;
    }),
  );
  $("versturen").disabled = photos.length === 0;
  $("versturen").textContent = photos.length ? `Versturen naar laptop (${photos.length} foto${photos.length > 1 ? "'s" : ""})` : "Versturen naar laptop";
}

function addFiles(files) {
  for (const file of files) {
    if (photos.length >= MAX_PHOTOS) {
      status("fout", `Maximaal ${MAX_PHOTOS} foto's per bestelling.`);
      break;
    }
    pending = null;
    photos.push({ file, url: URL.createObjectURL(file) });
  }
  $("status").className = "melding verborgen";
  render();
}

async function send(pairing) {
  const btn = $("versturen");
  btn.disabled = true;
  if (!pending || pending.count !== photos.length) pending = { batch: newBatchId(), sent: 0, count: photos.length };
  const { batch } = pending;
  try {
    for (let i = pending.sent; i < photos.length; i++) {
      status("info", `Versturen… foto ${i + 1} van ${photos.length}`);
      const jpeg = await resizeToJpeg(photos[i].file);
      await sendPhoto(pairing, new Uint8Array(await jpeg.arrayBuffer()), { batch, index: i, count: photos.length });
      pending.sent = i + 1;
    }
    pending = null;
    for (const p of photos) URL.revokeObjectURL(p.url);
    photos = [];
    render();
    status("goed", "✓ Verstuurd! De laptop leest het blaadje nu uit en vult de bestelling in.");
  } catch (err) {
    status("fout", `Versturen lukte niet: ${err.message}. Controleer je internet en probeer het opnieuw.`);
    btn.disabled = false;
  }
}

const pairing = loadPairing();
if (!pairing) {
  $("nietGekoppeld").classList.remove("verborgen");
} else {
  $("app").classList.remove("verborgen");
  $("camera").addEventListener("change", (e) => (addFiles(e.target.files), (e.target.value = "")));
  $("galerij").addEventListener("change", (e) => (addFiles(e.target.files), (e.target.value = "")));
  $("versturen").addEventListener("click", () => send(pairing));
  render();
}
