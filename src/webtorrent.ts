// Torrents inside the browser page, with WebTorrent, when no streaming server
// is set. Two browser features make it work: WebRTC (WebTorrent's peers are
// other browsers and WebRTC-capable clients) and a service worker (WebTorrent
// serves the file to the <video> through it, with seeking). TV apps lack both:
// LG keeps WebRTC for partner apps, and pages opened from disk can't run a
// service worker. Browsers over http(s) have both; Samsung TVs from 2020
// (Tizen 5.5) have WebRTC, and the service worker is tried at run time; LG
// keeps WebRTC for partner apps, so webOS can't. Pages opened from disk can't
// run a service worker. WebTorrent loads only the first time a torrent plays.

import { Stream } from "./protocol";
import * as store from "./store";

interface WtFile {
  name: string;
  path: string;
  length: number;
  streamURL: string;
  select(): void;
  deselect(): void;
}
interface WtTorrent {
  infoHash: string;
  files: WtFile[];
  numPeers: number;
  downloadSpeed: number;
  progress: number;
  destroy(cb?: () => void): void;
  on(ev: string, cb: (...a: any[]) => void): void;
}
interface WtClient {
  add(id: string, opts: any, cb: (t: WtTorrent) => void): WtTorrent;
  get(id: string): Promise<WtTorrent | null> | WtTorrent | null;
  createServer(opts: { controller: ServiceWorkerRegistration }): unknown;
  throttleUpload(rate: number): void;
  on(ev: string, cb: (...a: any[]) => void): void;
}

/** Why this browser can't play torrents itself; empty when it can. */
export function unavailableReason(): string {
  const w = window as any;
  const tizen = !!w.tizen;
  if (!tizen && (w.PalmSystem || w.webOS)) return "This app's own torrent engine is not running. It runs on an LG TV in Developer Mode (the webOS edition), not in LG's Simulator.";
  if (!w.RTCPeerConnection) return tizen ? "This TV has no WebRTC (Samsung TVs have it from 2020)." : "This browser has no WebRTC, which in-app torrents need.";
  if (!("serviceWorker" in navigator)) return tizen ? "This TV has no service workers, which in-app torrents need." : "This browser has no service workers, which in-app torrents need.";
  if (!tizen && location.protocol === "file:") return "Pages opened from a file can't play torrents by themselves. Open the app from a web address.";
  if (!tizen && !w.isSecureContext) return "In-app torrents need the page on https or localhost.";
  return "";
}

// Trackers that browser peers use (WebSocket trackers). The add-on's own
// trackers are added too; WebTorrent skips the ones a browser can't reach.
const BROWSER_TRACKERS = ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev", "wss://tracker.btorrent.xyz"];

let clientPromise: Promise<WtClient> | null = null;

function loadClient(): Promise<WtClient> {
  if (clientPromise) return clientPromise;
  clientPromise = new Promise<WtClient>((resolve, reject) => {
    const w = window as any;
    const done = () => {
      const WebTorrent = w.__cjWebTorrent;
      if (!WebTorrent) return reject(new Error("WebTorrent did not load."));
      navigator.serviceWorker
        .register("wt-sw.js", { scope: "./" })
        .then((reg) => {
          const ready = (): Promise<ServiceWorkerRegistration> => {
            const sw = reg.active || reg.waiting || reg.installing;
            if (reg.active && (reg.active.state === "activated" || reg.active.state === "activating")) return Promise.resolve(reg);
            return new Promise((res) => {
              if (!sw) return res(reg);
              sw.addEventListener("statechange", () => sw.state === "activated" && res(reg));
            });
          };
          return ready();
        })
        .then((reg) => {
          // __cjWebTorrentOptions: extra client options, set only by the smoke
          // test (its sandbox has no STUN servers, so it passes an empty ICE list).
          const opts = Object.assign({ maxConns: 40 }, w.__cjWebTorrentOptions || {});
          const client: WtClient = new WebTorrent(opts);
          client.on("error", () => undefined);
          client.createServer({ controller: reg });
          resolve(client);
        })
        .catch(() => reject(new Error(w.tizen ? "This TV did not allow the service worker that in-app torrents need. Set a streaming server instead." : "The browser did not allow the service worker that in-app torrents need.")));
    };
    window.addEventListener("cj-webtorrent", done, { once: true } as any);
    // webtorrent.min.js is an ES module; a module script hands it to this page.
    const s = document.createElement("script");
    s.type = "module";
    s.textContent = 'import W from "./webtorrent.min.js"; window.__cjWebTorrent = W; window.dispatchEvent(new Event("cj-webtorrent"));';
    s.onerror = () => reject(new Error("WebTorrent did not load."));
    document.head.appendChild(s);
  });
  clientPromise.catch(() => (clientPromise = null));
  return clientPromise;
}

export function magnetFor(s: Stream): string {
  const parts = ["xt=urn:btih:" + s.infoHash];
  const trackers = s.trackers.filter((t) => t.indexOf("tracker:") === 0).map((t) => t.slice("tracker:".length));
  for (const t of trackers.concat(BROWSER_TRACKERS)) parts.push("tr=" + encodeURIComponent(t));
  for (const w of s.webSeeds || []) parts.push("ws=" + encodeURIComponent(w));
  return "magnet:?" + parts.join("&");
}

const VIDEO = /\.(mp4|m4v|mkv|webm|mov|avi|ts)$/i;

/** The file the add-on meant: its fileIdx, else the biggest video that matches fileMustInclude. */
export function pickFile(files: Array<{ path: string; length: number }>, s: Stream): number {
  if (s.fileIdx >= 0 && s.fileIdx < files.length) return s.fileIdx;
  let best = -1;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (!VIDEO.test(f.path)) continue;
    if (s.fileMustInclude.length && !s.fileMustInclude.some((m) => f.path.toLowerCase().indexOf(m.toLowerCase()) >= 0)) continue;
    if (best < 0 || f.length > files[best].length) best = i;
  }
  return best;
}

export interface BrowserTorrent {
  url: string;
  stats(): { peers: number; speed: number; progress: number };
  stop(): void;
}

/** Starts the torrent in the page and resolves with a link the <video> can play. */
export function open(s: Stream, onStatus: (text: string) => void): Promise<BrowserTorrent> {
  onStatus("Starting the torrent engine…");
  return loadClient().then(
    (client) =>
      new Promise<BrowserTorrent>((resolve, reject) => {
        onStatus("Looking for peers…");
        const timer = window.setTimeout(() => reject(new Error("No browser peers have this torrent.")), 90000);
        const torrent = client.add(magnetFor(s), { destroyStoreOnDestroy: true }, (t) => {
          window.clearTimeout(timer);
          const i = pickFile(t.files, s);
          if (i < 0) {
            t.destroy();
            return reject(new Error("This torrent has no video file."));
          }
          t.files.forEach((f, j) => (j === i ? f.select() : f.deselect()));
          resolve({
            url: t.files[i].streamURL,
            stats: () => ({ peers: t.numPeers, speed: t.downloadSpeed, progress: t.progress }),
            stop: () => t.destroy(),
          });
        });
        // Upload to peers off: never unchoke anyone, so no peer can ask for
        // pieces. (A zero upload rate would also stall our own requests.)
        if (!store.settings().uploadToPeers) {
          torrent.on("wire", (wire: any) => {
            wire.unchoke = () => undefined;
            wire.choke();
          });
        }
        torrent.on("error", (e: Error) => {
          window.clearTimeout(timer);
          reject(e);
        });
      })
  );
}
