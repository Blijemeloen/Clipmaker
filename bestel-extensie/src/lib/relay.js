// Ontvangen van foto's die de telefoon via ntfy.sh stuurt.
import { decryptBytes, NTFY, parseMeta } from "./relay-crypto.js";

// Haalt berichten op die al klaarstaan (ntfy bewaart ze ca. 12 uur, foto's ca. 3 uur).
export async function fetchPending(topic, since, fetchImpl = fetch) {
  const res = await fetchImpl(`${NTFY}/${topic}/json?poll=1&since=${encodeURIComponent(since || "3h")}`);
  if (!res.ok) throw new Error(`ophalen mislukt (${res.status})`);
  return parseLines(await res.text());
}

export function parseLines(text) {
  return String(text)
    .split("\n")
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter((m) => m && m.event === "message");
}

// Blijft luisteren naar nieuwe berichten; maakt opnieuw verbinding na een storing.
export function listen(topic, { since, onMessage, onState, fetchImpl = fetch }) {
  let stopped = false;
  let controller = null;
  let last = since;
  (async () => {
    let wait = 2000;
    while (!stopped) {
      controller = new AbortController();
      try {
        const url = `${NTFY}/${topic}/json${last ? `?since=${encodeURIComponent(last)}` : ""}`;
        const res = await fetchImpl(url, { signal: controller.signal });
        if (!res.ok || !res.body) throw new Error(`status ${res.status}`);
        onState?.("verbonden");
        wait = 2000;
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop();
          for (const m of parseLines(lines.join("\n"))) {
            last = m.id;
            await onMessage(m);
          }
        }
      } catch (err) {
        if (stopped) break;
        onState?.("geen verbinding", err);
      }
      if (!stopped) await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 60000);
    }
  })();
  return () => {
    stopped = true;
    controller?.abort();
  };
}

// Haalt de versleutelde foto op en ontsleutelt hem.
export async function downloadPhoto(message, key, fetchImpl = fetch) {
  const url = message?.attachment?.url;
  if (!url || !url.startsWith(`${NTFY}/`)) throw new Error("bericht zonder foto");
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(res.status === 404 ? "foto is verlopen" : `foto ophalen mislukt (${res.status})`);
  return decryptBytes(key, new Uint8Array(await res.arrayBuffer()));
}

// Verzamelt de foto's van één bestelling tot ze allemaal binnen zijn.
export class BatchCollector {
  constructor() {
    this.batches = new Map();
  }

  // Geeft de complete, gesorteerde lijst terug zodra alle foto's binnen zijn.
  add(metaText, photo) {
    const meta = parseMeta(metaText);
    if (!meta) return null;
    const entry = this.batches.get(meta.batch) || { count: meta.count, photos: new Map() };
    entry.photos.set(meta.index, photo);
    this.batches.set(meta.batch, entry);
    if (entry.photos.size < entry.count) return null;
    this.batches.delete(meta.batch);
    return [...entry.photos.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  }
}
