// Drives the built app in Chromium with the keyboard only, the way a TV
// remote does, against tests/fake-server.mjs. Saves screenshots to
// tests/out/. Fails on any page error or console error.
// Run: npm run build && npm run smoke   (needs Playwright and ffmpeg)

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { start } from "./fake-server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "tests", "out");
mkdirSync(out, { recursive: true });

let video = process.env.CJ_TEST_VIDEO || join(out, "clip.webm");
if (!existsSync(video)) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "20", "-c:v", "libvpx-vp9", "-b:v", "600k", "-deadline", "realtime", "-cpu-used", "8", "-c:a", "libopus", "-shortest", video]);
}

const PORT = 8731;
const server = await start(PORT, join(root, "dist", "web"), video);
const base = `http://127.0.0.1:${PORT}`;
const manifest = await (await fetch(base + "/addon/manifest.json")).json();
const seed = {
  "cj.addonsInitialised": true,
  "cj.addons": [{ url: base + "/addon/manifest.json", manifest: parseManifestLikeApp(manifest) }],
  "cj.settings": { playTorrents: true, streamingServer: base + "/server", clock: true },
};

// The app stores parsed manifests; this mirrors src/protocol.ts parseManifest closely enough for the seed.
function parseManifestLikeApp(m) {
  return {
    id: m.id, version: m.version, name: m.name, description: m.description, logo: "", types: m.types, idPrefixes: m.idPrefixes,
    resources: m.resources.map((r) => ({ name: r, types: [], idPrefixes: [] })),
    catalogs: m.catalogs.map((c) => ({ type: c.type, id: c.id, name: c.name, extra: c.extra.map((e) => ({ name: e.name, isRequired: false, options: e.options || [] })) })),
    configurationRequired: false,
  };
}

const errors = [];
// Loopback WebRTC between two headless pages needs real local addresses.
const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns"] });
let failed = false;

async function session(name, viewport, fn) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem("cj.seeded")) {
      for (const k in s) localStorage.setItem(k, JSON.stringify(s[k]));
      localStorage.setItem("cj.seeded", "1");
    }
  }, seed);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(name + ": " + e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon/.test(m.text()) && errors.push(name + " console: " + m.text()));
  await page.goto(base + "/");
  await page.waitForSelector(".card", { timeout: 15000 });
  try {
    await fn(page);
  } catch (e) {
    failed = true;
    console.error(name + " FAILED: " + e.message);
    await page.screenshot({ path: join(out, name + "-failure.png") });
  }
  await ctx.close();
}

const shot = (page, n) => page.screenshot({ path: join(out, n + ".png") });
const key = async (page, k, times = 1) => {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(k);
    await page.waitForTimeout(120);
  }
};
const focused = (page) => page.evaluate(() => (document.activeElement ? document.activeElement.className + " | " + (document.activeElement.textContent || "").slice(0, 40) : ""));
const expect = (cond, what) => {
  if (!cond) throw new Error(what);
};

await session("tv", { width: 1920, height: 1080 }, async (page) => {
  await page.waitForTimeout(600);
  await shot(page, "tv-1-home");
  // Down from the hero into the first row, right twice, open.
  await key(page, "ArrowDown");
  await key(page, "ArrowRight", 2);
  expect(/card/.test(await focused(page)), "focus should be on a card, is " + (await focused(page)));
  await shot(page, "tv-2-home-row");
  await key(page, "Enter");
  await page.waitForSelector(".detail-head .btn.primary");
  await page.waitForTimeout(400);
  await shot(page, "tv-3-details");
  expect(/Find streams/.test(await focused(page)), "Find streams should have focus, is " + (await focused(page)));
  await key(page, "Enter");
  await page.waitForSelector(".stream");
  await page.waitForTimeout(300);
  await shot(page, "tv-4-streams");
  // The torrent stream plays through the made-up streaming server.
  await key(page, "ArrowDown");
  expect(/Torrent/.test(await focused(page)), "second stream should be the torrent, is " + (await focused(page)));
  await key(page, "Enter");
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && v.currentTime > 1.5;
  }, null, { timeout: 15000 });
  const src = await page.evaluate(() => document.querySelector("video").src);
  expect(/\/server\/0123456789abcdef0123456789abcdef01234567\/0\?tr=tracker/.test(src), "torrent link should go to the server, is " + src);
  await shot(page, "tv-5-player-bar");
  // Right while the bar shows moves along the bar; then Back hides it, Right jumps.
  await page.waitForTimeout(4500);
  await shot(page, "tv-6-player-clean");
  const t0 = await page.evaluate(() => document.querySelector("video").currentTime);
  await key(page, "ArrowRight");
  const t1 = await page.evaluate(() => document.querySelector("video").currentTime);
  expect(t1 - t0 > 8, "Right with the bar hidden should jump 10 s (" + t0 + " -> " + t1 + ")");
  await key(page, "Escape");
  await key(page, "Escape");
  await page.waitForSelector(".player", { state: "detached" });
  await key(page, "Escape"); // close streams panel
  await key(page, "Escape"); // back to Home
  await page.waitForTimeout(400);
  const hasCw = await page.evaluate(() => Array.prototype.some.call(document.querySelectorAll(".row h2"), (h) => h.textContent === "Continue Watching"));
  expect(hasCw, "Home should show Continue Watching after playing");
  await shot(page, "tv-7-home-continue");

  // Series page.
  await page.evaluate(() => (document.querySelector('.tab[data-tab="discover"]')).focus());
  await key(page, "Enter");
  await page.waitForSelector(".grid .card");
  await page.waitForTimeout(400);
  await shot(page, "tv-8-discover");
  await page.evaluate(() => (document.querySelectorAll(".type-chips .chip")[1]).focus());
  await key(page, "Enter");
  await page.waitForTimeout(500);
  await key(page, "ArrowDown");
  await key(page, "Enter");
  await page.waitForSelector(".episodes .card");
  await page.waitForTimeout(400);
  await shot(page, "tv-9-series");

  // Search: OK on the box starts typing; Enter searches.
  await page.evaluate(() => (document.querySelector('.tab[data-tab="search"]')).focus());
  await key(page, "Enter");
  await page.waitForTimeout(200);
  expect(/field/.test(await focused(page)), "search box frame should have focus, is " + (await focused(page)));
  expect(!(await page.evaluate(() => document.activeElement.tagName === "INPUT")), "focus alone must not open the keyboard");
  await key(page, "Enter");
  await page.keyboard.type("harbor");
  await key(page, "Enter");
  await page.waitForSelector(".search .card");
  await page.waitForTimeout(400);
  await shot(page, "tv-10-search");

  await page.evaluate(() => (document.querySelector('.tab[data-tab="settings"]')).focus());
  await key(page, "Enter");
  await page.waitForTimeout(300);
  await key(page, "ArrowRight");
  await key(page, "Enter");
  await page.waitForTimeout(300);
  await shot(page, "tv-11-settings-streaming");
  await page.evaluate(() => (document.querySelector('.tab[data-tab="addons"]')).focus());
  await key(page, "Enter");
  await page.waitForTimeout(300);
  await shot(page, "tv-12-addons");

  // The TVs' own Back keys: webOS sends keyCode 461, Tizen 10009.
  for (const code of [461, 10009]) {
    await page.evaluate(() => (document.querySelector('.tab[data-tab="home"]')).focus());
    await key(page, "Enter");
    await page.waitForTimeout(300);
    await key(page, "ArrowDown");
    await key(page, "Enter");
    await page.waitForSelector(".detail");
    await page.evaluate((c) => document.dispatchEvent(new KeyboardEvent("keydown", { keyCode: c, bubbles: true })), code);
    await page.waitForTimeout(300);
    expect(!(await page.evaluate(() => { const d = document.querySelector(".detail"); return d && d.offsetParent; })), "Back key " + code + " should leave the details page");
  }
});

await session("phone", { width: 390, height: 844 }, async (page) => {
  await page.waitForTimeout(600);
  await shot(page, "phone-1-home");
  await page.click(".row .card");
  await page.waitForSelector(".detail-head .btn");
  await page.waitForTimeout(400);
  await shot(page, "phone-2-details");
  await page.click(".detail-head .btn.primary");
  await page.waitForSelector(".stream");
  await shot(page, "phone-3-streams");
});

await session("laptop", { width: 1366, height: 768 }, async (page) => {
  await page.waitForTimeout(600);
  await shot(page, "laptop-1-home");
});

// The webOS edition: the app asks its own service (a made-up
// PalmServiceBridge here) to start the torrent engine, which answers with a
// port; with no server typed in Settings, torrents go there.
{
  const ownSeed = Object.assign({}, seed, { "cj.settings": { playTorrents: true, streamingServer: "" } });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript(([s, port]) => {
    if (!localStorage.getItem("cj.seeded")) {
      for (const k in s) localStorage.setItem(k, JSON.stringify(s[k]));
      localStorage.setItem("cj.seeded", "1");
    }
    window.PalmSystem = {};
    window.__lunaCalls = [];
    window.PalmServiceBridge = function () {
      this.call = (uri, params) => {
        window.__lunaCalls.push(uri + " " + params);
        setTimeout(() => this.onservicecallback(JSON.stringify({ returnValue: true, port })), 50);
      };
    };
  }, [ownSeed, PORT]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push("webos-engine: " + e.message));
  try {
    await page.goto(base + "/");
    await page.waitForSelector(".card", { timeout: 15000 });
    await page.waitForTimeout(400);
    const calls = await page.evaluate(() => window.__lunaCalls);
    expect(calls.length === 1 && /^luna:\/\/com\.corporaljackie\.tv\.engine\/start .*"subscribe":true/.test(calls[0]), "should start the engine once, calls: " + calls);
    await key(page, "ArrowDown");
    await key(page, "Enter");
    await page.waitForSelector(".detail-head .btn.primary");
    await page.waitForTimeout(300);
    await key(page, "Enter");
    await page.waitForSelector(".stream");
    await page.waitForTimeout(300);
    await key(page, "ArrowDown");
    await key(page, "Enter");
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && v.currentTime > 1.5;
    }, null, { timeout: 15000 });
    const src = await page.evaluate(() => document.querySelector("video").src);
    expect(src.indexOf("http://127.0.0.1:" + PORT + "/0123456789abcdef0123456789abcdef01234567/0?tr=") === 0, "torrent should go to the app's engine, is " + src);
    console.log("webOS edition engine used: " + src.slice(0, 80));
  } catch (e) {
    failed = true;
    console.error("webos-engine FAILED: " + e.message);
    await page.screenshot({ path: join(out, "webos-engine-failure.png") });
  }
  await ctx.close();
}

// In-page torrents (WebTorrent): a second browser seeds the clip over WebRTC
// through a local WebSocket tracker; the app, with no streaming server set,
// plays it inside the page.
{
  const { Server: Tracker } = await import("bittorrent-tracker");
  const tracker = new Tracker({ udp: false, http: false, ws: true, stats: false });
  await new Promise((r) => tracker.listen(PORT + 1, "127.0.0.1", r));
  const trackerUrl = `ws://127.0.0.1:${PORT + 1}`;
  const seedCtx = await browser.newContext();
  const seeder = await seedCtx.newPage();
  await seeder.goto(base + "/index.html");
  const hash = await seeder.evaluate(async (tr) => {
    const { default: WebTorrent } = await import("/webtorrent.min.js");
    const blob = await (await fetch("/video.webm")).blob();
    const file = new File([blob], "clip.webm", { type: "video/webm" });
    const client = new WebTorrent({ tracker: { rtcConfig: { iceServers: [] } } });
    return await new Promise((res) => client.seed(file, { announce: [tr] }, (t) => res(t.infoHash)));
  }, trackerUrl);
  await fetch(`${base}/seeded?hash=${hash}&tracker=${encodeURIComponent(trackerUrl)}`);
  const inPageSeed = Object.assign({}, seed, { "cj.settings": { playTorrents: true, streamingServer: "" } });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem("cj.seeded")) {
      for (const k in s) localStorage.setItem(k, JSON.stringify(s[k]));
      localStorage.setItem("cj.seeded", "1");
    }
    window.__cjWebTorrentOptions = { tracker: { rtcConfig: { iceServers: [] } } };
  }, inPageSeed);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push("webtorrent: " + e.message));
  try {
    await page.goto(base + "/");
    await page.waitForSelector(".card", { timeout: 15000 });
    await page.waitForTimeout(400);
    await key(page, "ArrowDown");
    await key(page, "Enter");
    await page.waitForSelector(".detail-head .btn.primary");
    await page.waitForTimeout(300);
    await key(page, "Enter");
    await page.waitForSelector(".stream");
    await key(page, "Enter");
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && v.currentTime > 1.5;
    }, null, { timeout: 60000 });
    const src = await page.evaluate(() => document.querySelector("video").src);
    expect(/\/webtorrent\//.test(src), "video should play from the page's WebTorrent server, is " + src);
    await shot(page, "webtorrent-player");
    console.log("In-page torrent played: " + src);
  } catch (e) {
    failed = true;
    console.error("webtorrent FAILED: " + e.message);
    await page.screenshot({ path: join(out, "webtorrent-failure.png") });
  }
  await ctx.close();
  await seedCtx.close();
  tracker.close();
}

await browser.close();
server.close();
if (errors.length) {
  failed = true;
  console.error("Errors:\n" + errors.join("\n"));
}
console.log(failed ? "SMOKE FAILED" : "Smoke test passed. Screenshots in tests/out/");
process.exit(failed ? 1 : 0);
