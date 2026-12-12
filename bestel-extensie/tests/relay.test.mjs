import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decryptBytes, encryptBytes, fromB64url, isValidPairing, metaMessage, newBatchId, newPairing,
  NTFY, pairingUrl, parseMeta, parsePairing, sendPhoto, toB64url,
} from "../src/lib/relay-crypto.js";
import { BatchCollector, downloadPhoto, fetchPending, listen, parseLines } from "../src/lib/relay.js";

const pairing = newPairing();

test("pairing: random, valid, survives the QR link", () => {
  assert.ok(isValidPairing(pairing));
  assert.notEqual(newPairing().topic, pairing.topic);
  const url = pairingUrl("https://example.org/telefoon/", pairing);
  assert.deepEqual(parsePairing(new URL(url).hash), pairing);
  assert.equal(parsePairing("#t=bestel-x&k=abc"), null);
  assert.deepEqual([...fromB64url(toB64url(new Uint8Array([0, 250, 255, 1])))], [0, 250, 255, 1]);
});

test("encryption round-trips and rejects a wrong key or tampering", async () => {
  const data = new TextEncoder().encode("Anna de Vries, 2x G30");
  const ct = await encryptBytes(pairing.key, data);
  assert.notDeepEqual(ct.slice(12, 12 + data.length), data);
  assert.deepEqual(await decryptBytes(pairing.key, ct), data);
  await assert.rejects(decryptBytes(newPairing().key, ct));
  ct[20] ^= 1;
  await assert.rejects(decryptBytes(pairing.key, ct));
});

test("meta messages are validated", () => {
  const batch = newBatchId();
  assert.deepEqual(parseMeta(metaMessage({ batch, index: 1, count: 2 })), { batch, index: 1, count: 2 });
  assert.equal(parseMeta("hallo"), null);
  assert.equal(parseMeta(metaMessage({ batch, index: 2, count: 2 })), null);
  assert.equal(parseMeta(metaMessage({ batch: "../x", index: 0, count: 1 })), null);
});

test("sendPhoto posts ciphertext without custom headers; download decrypts it", async () => {
  let sent;
  const fakeFetch = async (url, opts) => {
    sent = { url, opts };
    return { ok: true, json: async () => ({ id: "m1" }) };
  };
  const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  await sendPhoto(pairing, jpeg, { batch: "abcdefghij", index: 0, count: 1 }, fakeFetch);
  const u = new URL(sent.url);
  assert.equal(`${u.origin}${u.pathname}`, `${NTFY}/${pairing.topic}`);
  assert.equal(u.searchParams.get("filename"), "foto.bin");
  assert.deepEqual(parseMeta(u.searchParams.get("message")), { batch: "abcdefghij", index: 0, count: 1 });
  assert.equal(sent.opts.method, "POST");
  assert.equal(sent.opts.headers, undefined, "geen headers = geen CORS-preflight");
  assert.equal(sent.opts.body.type, "");

  const body = new Uint8Array(await sent.opts.body.arrayBuffer());
  const msg = { id: "m1", event: "message", attachment: { url: `${NTFY}/file/m1.bin` } };
  const got = await downloadPhoto(msg, pairing.key, async () => ({ ok: true, arrayBuffer: async () => body.buffer }));
  assert.deepEqual(got, jpeg);
  await assert.rejects(downloadPhoto({ attachment: { url: "https://evil.example/x" } }, pairing.key), /zonder foto/);
  await assert.rejects(downloadPhoto(msg, pairing.key, async () => ({ ok: false, status: 404 })), /verlopen/);
});

test("parseLines keeps only messages; fetchPending polls since last id", async () => {
  const text = ['{"event":"open"}', '{"id":"a","event":"message"}', "garbage", '{"event":"keepalive"}', ""].join("\n");
  assert.deepEqual(parseLines(text).map((m) => m.id), ["a"]);
  let url;
  const res = await fetchPending("bestel-x", "abc", async (u) => ((url = u), { ok: true, text: async () => text }));
  assert.equal(res.length, 1);
  assert.equal(url, `${NTFY}/bestel-x/json?poll=1&since=abc`);
});

test("BatchCollector returns photos in order once complete", () => {
  const c = new BatchCollector();
  const b = "abcdefghij";
  assert.equal(c.add(metaMessage({ batch: b, index: 1, count: 2 }), "p2"), null);
  assert.equal(c.add("rommel", "x"), null);
  assert.deepEqual(c.add(metaMessage({ batch: b, index: 0, count: 2 }), "p1"), ["p1", "p2"]);
  assert.deepEqual(c.add(metaMessage({ batch: "bbbbbbbbbb", index: 0, count: 1 }), "q"), ["q"]);
});

test("listen streams messages split across chunks and stops cleanly", async () => {
  const chunks = ['{"event":"open"}\n{"id":"m1","event":"mes', 'sage","message":"x"}\n{"id":"m2","event":"message"}\n'];
  const got = [];
  const states = [];
  let calledUrl;
  let resolveDone;
  const done = new Promise((r) => (resolveDone = r));
  const fakeFetch = async (url, { signal }) => {
    calledUrl = url;
    const body = new ReadableStream({
      start(ctrl) {
        for (const c of chunks) ctrl.enqueue(new TextEncoder().encode(c));
        signal.addEventListener("abort", () => ctrl.error(new Error("aborted")));
      },
    });
    return { ok: true, body };
  };
  const stop = listen("bestel-x", {
    since: "30m",
    fetchImpl: fakeFetch,
    onState: (s) => states.push(s),
    onMessage: async (m) => {
      got.push(m.id);
      if (got.length === 2) resolveDone();
    },
  });
  await done;
  stop();
  assert.deepEqual(got, ["m1", "m2"]);
  assert.equal(calledUrl, `${NTFY}/bestel-x/json?since=30m`);
  assert.deepEqual(states, ["verbonden"]);
});
