// Luistert in het zijpaneel naar foto's van de gekoppelde telefoon.
import { imageFromBytes } from "./lib/image.js";
import { BatchCollector, downloadPhoto, listen } from "./lib/relay.js";
import { isValidPairing } from "./lib/relay-crypto.js";

export function startPhoneReceiver({ onBatch, onState }) {
  let stop = null;
  let key = "";

  async function restart() {
    stop?.();
    stop = null;
    const { pairing, lastId } = await chrome.storage.local.get(["pairing", "lastId"]);
    if (!isValidPairing(pairing)) {
      onState("niet gekoppeld");
      return;
    }
    key = `${pairing.topic}:${pairing.key}`;
    const collector = new BatchCollector();
    stop = listen(pairing.topic, {
      // Zonder eerdere bestelling: pak ook wat de laatste 30 minuten is binnengekomen.
      since: lastId || "30m",
      onState,
      onMessage: async (m) => {
        try {
          const img = await imageFromBytes(await downloadPhoto(m, pairing.key));
          const batch = collector.add(m.message, img);
          if (batch) {
            // Pas opslaan als de hele bestelling binnen is, zodat niets half verloren gaat.
            await chrome.storage.local.set({ lastId: m.id });
            chrome.action.setBadgeText({ text: "" });
            await onBatch(batch);
          }
        } catch (err) {
          onState("fout", err);
        }
      },
    });
  }

  chrome.storage.onChanged.addListener(async (changes) => {
    if (!changes.pairing) return;
    const p = changes.pairing.newValue;
    if (`${p?.topic}:${p?.key}` !== key) {
      await chrome.storage.local.remove("lastId");
      restart();
    }
  });
  restart();
}
