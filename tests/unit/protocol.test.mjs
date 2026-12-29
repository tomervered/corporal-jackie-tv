// Unit tests for the pure parts: the add-on protocol and focus picking.
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "tests", "out", "unit");
mkdirSync(out, { recursive: true });
for (const f of ["protocol", "nav"]) buildSync({ entryPoints: [join(root, "src", f + ".ts")], outfile: join(out, f + ".mjs"), format: "esm", bundle: false });
const p = await import(pathToFileURL(join(out, "protocol.mjs")).href);
const nav = await import(pathToFileURL(join(out, "nav.mjs")).href);

test("manifest links", () => {
  assert.equal(p.normalizeManifestUrl("stremio://a.example/x/manifest.json"), "https://a.example/x/manifest.json");
  assert.equal(p.normalizeManifestUrl(" https://a.example/manifest.json?x=1 "), "https://a.example/manifest.json");
  assert.equal(p.normalizeManifestUrl("https://a.example/other.json"), "");
  assert.equal(p.normalizeManifestUrl("ftp://a.example/manifest.json"), "");
  assert.equal(p.baseOf("https://a.example/x/manifest.json"), "https://a.example/x");
});

test("resource links with extras", () => {
  assert.equal(p.resourceUrl("https://a", "catalog", "movie", "top"), "https://a/catalog/movie/top.json");
  assert.equal(p.resourceUrl("https://a", "catalog", "movie", "top", [["genre", "Sci Fi"], ["skip", "100"], ["search", ""]]), "https://a/catalog/movie/top/genre=Sci%20Fi&skip=100.json");
  assert.equal(p.resourceUrl("https://a", "stream", "series", "tt1:1:2"), "https://a/stream/series/tt1%3A1%3A2.json");
});

test("manifest parsing and serves()", () => {
  const m = p.parseManifest({
    id: "x", name: "X", types: ["movie", "series"], idPrefixes: ["tt"],
    resources: ["catalog", { name: "stream", types: ["movie"], idPrefixes: ["tt"] }],
    catalogs: [{ type: "movie", id: "top", extra: [{ name: "genre", isRequired: true, options: ["A"] }] }, { type: "movie", id: "s", extraSupported: ["search"] }],
  });
  assert.ok(m);
  assert.equal(p.serves(m, "stream", "movie", "tt123"), true);
  assert.equal(p.serves(m, "stream", "series", "tt123"), false);
  assert.equal(p.serves(m, "meta", "movie", "tt123"), false);
  assert.equal(p.isBrowsable(m.catalogs[0]), false);
  assert.equal(p.isSearchable(m.catalogs[1]), true);
  assert.equal(p.parseManifest({ name: "no id" }), null);
});

test("streams: torrents, web links, skipped kinds", () => {
  const s = p.parseStreams({ streams: [
    { infoHash: "ABCDEF0123456789ABCDEF0123456789ABCDEF01", fileIdx: 2, sources: ["tracker:udp://t:1", "dht:abc", "other"], behaviorHints: { fileMustInclude: ["S01E02"] } },
    { url: "https://cdn.example/v.mp4", behaviorHints: { proxyHeaders: { request: { Referer: "x" } } } },
    { ytId: "abc" },
    { externalUrl: "https://x" },
  ] }, "Add");
  assert.equal(s.length, 2);
  assert.equal(s[0].infoHash, "abcdef0123456789abcdef0123456789abcdef01");
  assert.deepEqual(s[0].trackers, ["tracker:udp://t:1", "dht:abc"]);
  assert.equal(s[1].needsHeaders, true);
  // Same link shape as stremio-core: {server}/{hash}/{idx}?tr=..&f=..
  assert.equal(p.torrentUrl("http://h:11470/", s[0]), "http://h:11470/abcdef0123456789abcdef0123456789abcdef01/2?tr=tracker%3Audp%3A%2F%2Ft%3A1&tr=dht%3Aabc&f=S01E02");
  assert.equal(p.torrentUrl("http://h:11470", Object.assign({}, s[0], { fileIdx: -1, trackers: [], fileMustInclude: [] })), "http://h:11470/abcdef0123456789abcdef0123456789abcdef01/-1");
});

test("meta: episodes sorted, cast from links", () => {
  const m = p.parseMeta({ meta: { id: "tt1", type: "series", name: "S", links: [{ category: "Cast", name: "A" }, { category: "Directors", name: "D" }], videos: [{ id: "e2", season: 1, episode: 2 }, { id: "e1", season: 1, number: 1 }, { id: "x", season: 0, episode: 1 }] } });
  assert.deepEqual(m.videos.map((v) => v.id), ["x", "e1", "e2"]);
  assert.deepEqual(m.cast, ["A"]);
  assert.deepEqual(m.director, ["D"]);
});

test("srt to vtt", () => {
  assert.equal(p.srtToVtt("\uFEFF1\r\n00:00:01,500 --> 00:00:02,000\r\nHi\r\n"), "WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.000\nHi\n");
});

test("focus picks the nearest item in a direction", () => {
  const r = (x, y, w = 10, h = 10) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  const from = r(100, 100);
  const items = [r(130, 100), r(300, 100), r(110, 140), r(60, 100), r(200, 135)];
  assert.equal(nav.pick(from, "right", items), 0);
  assert.equal(nav.pick(from, "left", items), 3);
  assert.equal(nav.pick(from, "down", items), 2);
  assert.equal(nav.pick(from, "up", items), -1);
});

test("a pasted magnet link becomes a torrent stream with its trackers and web seeds", () => {
  const m = p.parseMagnet(
    "magnet:?xt=urn:btih:08ADA5A7A6183AAE1E09D831DF6748D566095A10&dn=Sintel&tr=wss%3A%2F%2Ftracker.webtorrent.dev&tr=javascript%3Ax&ws=https%3A%2F%2Fwebtorrent.io%2Ftorrents%2F"
  );
  assert.equal(m.name, "Sintel");
  assert.equal(m.stream.infoHash, "08ada5a7a6183aae1e09d831df6748d566095a10");
  assert.deepEqual(m.stream.trackers, ["tracker:wss://tracker.webtorrent.dev"]);
  assert.deepEqual(m.stream.webSeeds, ["https://webtorrent.io/torrents/"]);
  assert.equal(p.parseMagnet("hello"), null);
  assert.equal(p.parseMagnet("magnet:?dn=x"), null);
});
