// Klik op het extensie-icoon opent het zijpaneel.
import { fetchPending } from "./lib/relay.js";
import { isValidPairing } from "./lib/relay-crypto.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

// Elke minuut kijken of de telefoon iets stuurde terwijl het zijpaneel dicht is;
// dan verschijnt er een teller op het icoon. Het zijpaneel verwerkt de foto's.
chrome.alarms.create("telefoon", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "telefoon") return;
  const { pairing, lastId } = await chrome.storage.local.get(["pairing", "lastId"]);
  if (!isValidPairing(pairing)) return;
  try {
    const messages = await fetchPending(pairing.topic, lastId || "30m");
    const photos = messages.filter((m) => m.attachment).length;
    await chrome.action.setBadgeBackgroundColor({ color: "#2e9e5b" });
    await chrome.action.setBadgeText({ text: photos ? String(photos) : "" });
  } catch {
    // geen internet: volgende minuut opnieuw
  }
});
