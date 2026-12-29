// Unit tests for in-app torrents: which file plays and the magnet link.
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "tests", "out", "unit");
mkdirSync(out, { recursive: true });
buildSync({ entryPoints: [join(root, "src", "webtorrent.ts")], outfile: join(out, "webtorrent.mjs"), format: "esm", bundle: true });
const wt = await import(pathToFileURL(join(out, "webtorrent.mjs")).href);

const stream = (o) => Object.assign({ addonName: "", name: "", title: "", url: "", infoHash: "ab".repeat(20), fileIdx: -1, trackers: [], fileMustInclude: [], needsHeaders: false }, o);
const files = [{ path: "x/sample.mkv", length: 10 }, { path: "x/Show.S01E02.mkv", length: 500 }, { path: "x/Show.S01E03.mkv", length: 900 }, { path: "x/notes.txt", length: 9999 }];

test("the add-on's file index wins", () => assert.equal(wt.pickFile(files, stream({ fileIdx: 1 })), 1));
test("else the biggest video", () => assert.equal(wt.pickFile(files, stream()), 2));
test("fileMustInclude narrows it", () => assert.equal(wt.pickFile(files, stream({ fileMustInclude: ["s01e02"] })), 1));
test("no video file", () => assert.equal(wt.pickFile([{ path: "a.txt", length: 1 }], stream()), -1));
test("magnet keeps add-on trackers and adds browser trackers", () => {
  const m = wt.magnetFor(stream({ trackers: ["tracker:udp://t:1", "dht:x"] }));
  assert.ok(m.startsWith("magnet:?xt=urn:btih:" + "ab".repeat(20)));
  assert.ok(m.includes("tr=udp%3A%2F%2Ft%3A1"));
  assert.ok(m.includes("tr=wss%3A%2F%2Ftracker.openwebtorrent.com"));
  assert.ok(!m.includes("dht"));
  assert.ok(wt.magnetFor(stream({ webSeeds: ["https://x.example/t/"] })).includes("ws=https%3A%2F%2Fx.example%2Ft%2F"));
});
