// Gedeeld door de extensie en de telefoonpagina (zonder bouwstap te laden).
// Foto's gaan versleuteld (AES-GCM) via ntfy.sh van telefoon naar laptop.
// De sleutel staat alleen in de QR-code en op beide apparaten, nooit op de server.

export const NTFY = "https://ntfy.sh";

export function toB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(text) {
  const s = String(text).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function randomId(length) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => alphabet[b % 32]).join("");
}

export function newPairing() {
  return { topic: `bestel-${randomId(24)}`, key: toB64url(crypto.getRandomValues(new Uint8Array(32))) };
}

export function isValidPairing(p) {
  return Boolean(p && /^bestel-[a-z2-7]{24}$/.test(p.topic) && typeof p.key === "string" && fromSafe(p.key)?.length === 32);
}

function fromSafe(key) {
  try {
    return fromB64url(key);
  } catch {
    return null;
  }
}

export function pairingUrl(base, { topic, key }) {
  return `${base}#t=${encodeURIComponent(topic)}&k=${encodeURIComponent(key)}`;
}

export function parsePairing(hash) {
  const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const p = { topic: params.get("t") || "", key: params.get("k") || "" };
  return isValidPairing(p) ? p : null;
}

async function importKey(key) {
  return crypto.subtle.importKey("raw", fromB64url(key), "AES-GCM", false, ["encrypt", "decrypt"]);
}

// Resultaat: 12 bytes IV + versleutelde data.
export async function encryptBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importKey(key), bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

export async function decryptBytes(key, data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 29) throw new Error("bericht te kort");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await importKey(key), bytes.slice(12));
  return new Uint8Array(plain);
}

export function newBatchId() {
  return randomId(10);
}

// Leesbare (niet-geheime) info per foto: bij welke bestelling hij hoort.
export function metaMessage({ batch, index, count }) {
  return JSON.stringify({ v: 1, b: batch, i: index, n: count });
}

export function parseMeta(text) {
  try {
    const m = JSON.parse(text);
    const ok = m?.v === 1 && /^[a-z2-7]{10}$/.test(m.b) && Number.isInteger(m.i) && Number.isInteger(m.n) && m.n >= 1 && m.n <= 10 && m.i >= 0 && m.i < m.n;
    return ok ? { batch: m.b, index: m.i, count: m.n } : null;
  } catch {
    return null;
  }
}

// Verstuurt één versleutelde foto. Zonder eigen headers, zodat de browser
// geen extra CORS-vraag stuurt; bestandsnaam en bericht gaan via de URL.
export async function sendPhoto({ topic, key }, jpegBytes, meta, fetchImpl = fetch) {
  const body = await encryptBytes(key, jpegBytes);
  const url = `${NTFY}/${topic}?filename=foto.bin&message=${encodeURIComponent(metaMessage(meta))}`;
  const res = await fetchImpl(url, { method: "POST", body: new Blob([body]) });
  if (!res.ok) throw new Error(`Versturen mislukt (${res.status})`);
  return res.json();
}
