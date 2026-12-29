// One local server for the smoke test: the built app (/), a made-up add-on
// (/addon/...) and a made-up Stremio-compatible streaming server
// (/server/{infoHash}/{fileIdx}, also at the root like the webOS
// edition's own engine). Everything sends CORS headers like the
// real ones do. Video: CJ_TEST_VIDEO (a .webm), served with Range support.

import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const COLORS = [["#2b3a55", "#e8a87c"], ["#1d3b2a", "#f2d16b"], ["#3a1d3b", "#f28b82"], ["#12304a", "#7ad1f2"], ["#3b2a1d", "#c7e07a"], ["#202020", "#f2f2f2"]];
const TITLES = ["The Salt Road", "Northern Lights", "Paper Moons", "Glass Harbor", "The Long Quiet", "Copper Sky", "Little Engines", "After the Rain", "Harbor Lights", "The Cartographers", "Night Shift", "Tidewater", "Signal Fire", "The Bakery", "Ironwood", "Blue Hour"];

function poster(i, w, h) {
  const [bg, fg] = COLORS[i % COLORS.length];
  const t = TITLES[i % TITLES.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#0b0b0b"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.62}" cy="${h * 0.3}" r="${w * 0.14}" fill="${fg}"/><text x="50%" y="${h * 0.82}" font-family="Georgia,serif" font-weight="700" font-size="${w * 0.085}" fill="#fff" text-anchor="middle">${t.toUpperCase()}</text></svg>`;
}

function metaOf(type, i, base) {
  return {
    id: (type === "series" ? "fakes" : "fakem") + i,
    type,
    name: TITLES[i % TITLES.length] + (i >= TITLES.length ? " " + (i + 1) : ""),
    poster: `${base}/img/p${i}.svg`,
    background: `${base}/img/b${i}.svg`,
    releaseInfo: String(2010 + (i % 15)),
    imdbRating: (6 + (i % 30) / 10).toFixed(1),
    genres: ["Drama", "Mystery"],
    description: "Four mapmakers chart an island that is different every time they land. A made-up title for the smoke test.",
  };
}

// The smoke test seeds the clip from a second browser page with WebTorrent and
// tells this server its info hash, so the add-on can list it.
let seeded = null; // { hash, tracker }

export function start(port, distDir, videoPath) {
  const server = createServer((req, res) => {
    const base = `http://127.0.0.1:${port}/addon`;
    const url = req.url.split("?")[0];
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    const json = (obj) => {
      res.writeHead(200, { ...cors, "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    let m;
    if (url === "/addon/manifest.json") {
      return json({
        id: "test.fake",
        version: "1.0.0",
        name: "Test Add-on",
        description: "Made-up titles",
        resources: ["catalog", "meta", "stream", "subtitles"],
        types: ["movie", "series"],
        idPrefixes: ["fake"],
        catalogs: [
          { type: "movie", id: "popular", name: "Popular", extra: [{ name: "skip" }, { name: "genre", options: ["Drama", "Comedy"] }, { name: "search" }] },
          { type: "series", id: "shows", name: "Shows", extra: [{ name: "skip" }, { name: "search" }] },
        ],
      });
    }
    if ((m = url.match(/^\/addon\/catalog\/(movie|series)\/[^/]+(?:\/(.*))?\.json$/))) {
      const extra = decodeURIComponent(m[2] || "");
      if (/skip=/.test(extra)) return json({ metas: [] });
      const search = (extra.match(/search=([^&]*)/) || [])[1];
      let metas = [];
      for (let i = 0; i < 24; i++) metas.push(metaOf(m[1], i, base));
      if (search) metas = metas.filter((x) => x.name.toLowerCase().indexOf(search.toLowerCase()) >= 0);
      return json({ metas });
    }
    if ((m = url.match(/^\/addon\/meta\/(movie|series)\/fake[ms](\d+)\.json$/))) {
      const meta = metaOf(m[1], Number(m[2]), base);
      meta.cast = ["Ada Morrow", "Jonah Reyes"];
      meta.director = ["T. Halloway"];
      meta.runtime = "1h 52min";
      if (m[1] === "series") {
        meta.videos = [];
        for (let s = 1; s <= 2; s++) for (let e = 1; e <= 6; e++) meta.videos.push({ id: `${meta.id}:${s}:${e}`, title: "Episode title " + e, season: s, episode: e, thumbnail: `${base}/img/b${e}.svg`, released: "2024-0" + s + "-1" + e + "T00:00:00.000Z" });
      }
      return json({ meta });
    }
    if (url === "/seeded") {
      const q = new URLSearchParams(req.url.split("?")[1] || "");
      seeded = { hash: q.get("hash"), tracker: q.get("tracker") };
      return json({ ok: true });
    }
    if (url.match(/^\/addon\/stream\//) && seeded) {
      return json({ streams: [{ name: "Test\n720p", title: "Torrent · seeded in a browser", infoHash: seeded.hash, sources: ["tracker:" + seeded.tracker] }] });
    }
    if (url.match(/^\/addon\/stream\//)) {
      return json({
        streams: [
          { name: "Test\n720p", title: "Web link · test clip", url: `http://127.0.0.1:${port}/video.webm` },
          { name: "Test\n720p", title: "Torrent · test clip\n👤 42", infoHash: "0123456789abcdef0123456789abcdef01234567", fileIdx: 0, sources: ["tracker:udp://tracker.example:1337"] },
        ],
      });
    }
    if (url.match(/^\/addon\/subtitles\//)) return json({ subtitles: [{ id: "s1", lang: "eng", url: `http://127.0.0.1:${port}/subs.srt` }] });
    if ((m = url.match(/^\/addon\/img\/([pb])(\d+)\.svg$/))) {
      res.writeHead(200, { ...cors, "Content-Type": "image/svg+xml" });
      return res.end(m[1] === "p" ? poster(Number(m[2]), 300, 450) : poster(Number(m[2]) + 3, 1280, 720));
    }
    if (url === "/subs.srt") {
      res.writeHead(200, { ...cors, "Content-Type": "text/plain" });
      return res.end("1\n00:00:01,000 --> 00:00:09,000\nHello from the test subtitles\n");
    }
    if (url.match(/^(\/server)?\/[0-9a-f]{40}\/-?\d+\/stats\.json$/)) return json({ peers: 7, downloadSpeed: 2400000 });
    if (url === "/server/settings") return json({ values: {} });
    if (url === "/video.webm" || url.match(/^(\/server)?\/[0-9a-f]{40}\/-?\d+$/)) return sendFile(req, res, videoPath, "video/webm", cors);
    // The app itself.
    const file = join(distDir, url === "/" ? "index.html" : url);
    if (!file.startsWith(distDir) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

function sendFile(req, res, path, type, cors) {
  const size = statSync(path).size;
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    const startAt = Number(range[1]);
    const end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { ...cors, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${startAt}-${end}/${size}`, "Content-Length": end - startAt + 1 });
    return createReadStream(path, { start: startAt, end }).pipe(res);
  }
  res.writeHead(200, { ...cors, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": size });
  createReadStream(path).pipe(res);
}
