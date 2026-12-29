// Unit tests for what the app keeps: library, history, Continue Watching.
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "tests", "out", "unit");
mkdirSync(out, { recursive: true });
buildSync({ entryPoints: [join(root, "src", "store.ts")], outfile: join(out, "store.mjs"), format: "esm", bundle: true });

const mem = {};
globalThis.window = { localStorage: { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => (mem[k] = String(v)) } };
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "test" }, configurable: true });
const store = await import(pathToFileURL(join(out, "store.mjs")).href);

const meta = (id) => ({ id, type: "series", name: id, poster: "", posterShape: "poster", background: "", logo: "", description: "x".repeat(900), releaseInfo: "", imdbRating: "", genres: ["a", "b", "c", "d", "e"] });

test("defaults: torrents and uploading off, no server (torrents play in the page)", () => {
  const s = store.settings();
  assert.equal(s.playTorrents, false);
  assert.equal(s.uploadToPeers, false);
  assert.equal(s.streamingServer, "");
});

test("library toggles and keeps cards small", () => {
  assert.equal(store.toggleLibrary(meta("a")), true);
  assert.equal(store.inLibrary("a"), true);
  assert.equal(store.library()[0].description.length, 400);
  assert.equal(store.library()[0].genres.length, 4);
  assert.equal(store.toggleLibrary(meta("a")), false);
  assert.equal(store.inLibrary("a"), false);
});

test("Continue Watching: newest episode per show, watched ones left out", () => {
  store.clearHistory();
  const at = (videoId, metaId, updated, watched = false) => store.saveProgress({ meta: meta(metaId), videoId, label: videoId, position: 10, duration: 100, watched, updated });
  at("s1:1:1", "s1", 1);
  at("s1:1:2", "s1", 3);
  at("s2:1:1", "s2", 2);
  at("s3:1:1", "s3", 4, true);
  assert.deepEqual(store.continueWatching().map((p) => p.videoId), ["s1:1:2", "s2:1:1"]);
  store.setWatched(meta("s1"), "s1:1:2", "", true);
  assert.equal(store.progressFor("s1:1:2").watched, true);
});

test("history off saves nothing new", () => {
  store.clearHistory();
  store.saveSettings({ keepHistory: false });
  store.saveProgress({ meta: meta("x"), videoId: "x", label: "", position: 1, duration: 2, watched: false, updated: 1 });
  assert.equal(store.history().length, 0);
  store.saveSettings({ keepHistory: true });
});
