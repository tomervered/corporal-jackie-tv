# Corporal Jackie for browsers and TVs

The Corporal Jackie media player as one web app that runs in a desktop or phone browser, on LG TVs (webOS) and on Samsung TVs (Tizen). It uses the Gallery look of the desktop app's TV mode and works with only a TV remote, a keyboard, a gamepad or a mouse.

It browses Stremio-compatible add-ons (WikiMaze and Public Domain Movies come installed), shows details, seasons and episodes, finds streams when you press Find streams, and plays them in the TV's own video player. Library, Continue Watching and resume points stay on the device.

Corporal Jackie is a media player. It does not provide, host or sell any movies or shows. Add-ons and torrents come from third parties, and finding a video through them does not mean it is licensed. Play only what you have the right to watch. It is a hobby project, not affiliated with, endorsed by or sponsored by Stremio, LG or Samsung.

## How torrents play

Two ways, picked by Settings > Streaming:

**Inside the app (WebTorrent), with no other device.** When no streaming server is set, the app fetches the torrent itself with [WebTorrent](https://webtorrent.io) and plays it through a service worker, with seeking. WebTorrent reaches only peers that speak WebRTC (other WebTorrent apps and some desktop clients, found through WebSocket trackers), so many ordinary torrents find no peers this way. It needs WebRTC and a service worker:

| Where | Works? |
| --- | --- |
| Desktop and phone browsers, page served over https or localhost | Yes |
| The HTML file opened from disk | No (no service worker on file://) |
| Samsung TVs from 2020 (Tizen 5.5+) | WebRTC yes; the service worker is tried when a torrent starts. If the packaged app is refused one, build the package with `TIZEN_HOSTED_URL` so it opens the app from an https address |
| LG TVs | No: LG lets only partner apps use WebRTC. Use the webOS edition below |

Upload to peers is off until turned on: the app then never unchokes a peer, so it only downloads.

**Through a streaming server.** As in Stremio's web and TV apps, a Stremio-compatible streaming server on another device fetches the torrent and the app plays the result as an ordinary HTTP video. The link has the same shape as in Stremio ([stremio-core, `stream.rs`](https://github.com/Stremio/stremio-core/blob/development/src/types/resource/stream.rs)):

```
{server}/{infoHash}/{fileIdx or -1}?tr={tracker}&f={file must include}
```

Any Stremio-compatible server works: the one built into Stremio's desktop app (port 11470), `stremio-service`, or the server in Docker on a home computer or NAS. Write its address in Settings > Streaming, for example `http://192.168.1.20:11470`. While a torrent buffers, the player shows the server's peers and speed from `{server}/{infoHash}/{fileIdx}/stats.json`.

Playing torrents is off until you turn it on in Settings > Streaming. Web links and debrid links from add-ons play directly, with neither.

## Build and run

Needs Node.js 18 or newer.

```
npm install
npm run build     # dist/web: index.html, app.js, app.css
npm run dev       # rebuilds on change and serves http://localhost:8080
```

`dist/web` is a static site: any web server can host it. Add-ons must allow cross-origin requests, which Stremio add-ons do. A page served over `https://` can't reach `http://` add-ons or a `http://` streaming server on your network, so for a home server, serve the page over `http://` too, or use the TV apps.

## LG webOS

**The webOS edition** ([corporal-jackie-webos](https://github.com/tomervered/corporal-jackie-webos)) is this app plus a native torrent engine (libtorrent) that runs on the TV itself, so torrents play with no computer. At start-up the app asks its webOS service (`luna://com.corporaljackie.tv.engine/start`, `src/engine.ts`) to start the engine and keeps that request open; the engine answers on `127.0.0.1` with the Stremio streaming-server API, and torrents go there when no server is typed in Settings. The plain package below has no engine, so the call fails quietly and nothing changes.


```
npm run package   # dist/com.corporaljackie.tv_<version>_all.ipk
```

To install on your own TV: install the **Developer Mode** app from the LG Content Store, sign in with an LG developer account and turn Dev Mode on. Then, from this folder:

```
npx ares-setup-device            # add the TV: its IP, port 9922, the passphrase shown in Developer Mode
npx ares-install -d tv dist/com.corporaljackie.tv_0.1.0_all.ipk
npx ares-launch -d tv com.corporaljackie.tv
```

Developer Mode expires after a while; the app stays installed while it is extended in the Developer Mode app.

## Samsung Tizen

`npm run package` also writes `dist/CorporalJackie-<version>.wgt`. A Samsung TV installs only packages signed with a Samsung certificate made for that TV, so the package must be signed once on your computer:

1. Install Tizen Studio with the TV extensions and the Samsung Certificate Extension.
2. On the TV, open Apps, press 1 2 3 4 5 on the remote, turn Developer mode on and enter your computer's IP address. Restart the TV.
3. In Tizen Studio's Certificate Manager, create a Samsung certificate profile (sign in with a Samsung account; add the TV's DUID from Device Manager).
4. Sign and install:

```
TIZEN_PROFILE=<profile name> npm run package     # uses the `tizen` CLI to sign
sdb connect <TV IP>
tizen install -n dist/<the signed .wgt> -t <TV name from sdb devices>
```

## Which TVs

The code is built for Chromium 53 (webOS 4.0, 2018 LG TVs) and newer; Tizen 4.0 (2018 Samsung TVs) is Chromium 56. It uses flexbox only, no CSS grid, and plain DOM with no framework, so it stays light on older TVs. Which video formats play depends on the TV: most play H.264 and HEVC in MP4 and MKV; the player says when a format won't play, so you can pick another stream.

Known limits compared with the desktop app: the volume button switches between 100% and muted (browsers stop at 100%, and going louder would need Web Audio, which mutes videos from other sites); audio track choice depends on the TV engine and is not offered; links that need request headers can't play, because a TV's video player can't send them.

## Remote, keyboard and gamepad

| | Remote / keyboard | Gamepad |
| --- | --- | --- |
| Move | Arrows | D-pad, left stick |
| Open, press | OK / Enter | A |
| Back | Back / Esc / Backspace | B |
| Search | / | Y |
| Previous / next tab | | LB / RB |
| Page up / down | Page Up / Page Down | LT / RT |

In the player, with the bar hidden: OK pauses and shows the bar, Left and Right jump 10 seconds, Up or Down show the bar. With the bar shown, the arrows move along the bar; on the seek bar Left and Right jump 10 seconds. Back hides the bar, then closes the video. Fast forward and rewind keys jump 30 seconds. Text boxes never open the TV keyboard by focus alone: press OK to type, then Enter or Back to leave.

## Code

| File | What it does |
| --- | --- |
| `src/protocol.ts` | The add-on protocol as pure functions: manifests, URLs, metas, streams, subtitles, the streaming server link |
| `src/addons.ts` | Requests to the add-ons, default add-ons, install, order |
| `src/store.ts` | What the app keeps in localStorage: add-ons, library, history, settings |
| `src/nav.ts` | Focus moves for remote, keyboard and gamepad |
| `src/app.ts` | Tabs, page stack and Back, pick-from-list and yes/no dialogs |
| `src/player.ts` | The player and its bar |
| `src/engine.ts` | The webOS edition's own torrent engine: starts it through the app's service, gives its address |
| `src/webtorrent.ts` | In-app torrents: loads WebTorrent and its service worker on first use, picks the file, no-upload mode |
| `src/pages/` | Home, Discover, Search, Details, Library, Add-ons, Settings |
| `src/platform.ts` | webOS and Tizen differences: keys, leaving the app, interface size |
| `platforms/` | `appinfo.json` (webOS) and `config.xml` (Tizen) |

## Tests

```
npm test          # unit tests: protocol and focus picking
npm run build && npm run smoke
```

The smoke test runs the built app in Chromium at TV (1920x1080), laptop and phone sizes against a made-up add-on and a made-up streaming server (`tests/fake-server.mjs`), using only the keyboard the way a remote does: Home, a row, details, Find streams, playing a torrent through the server, the webOS edition's engine hand-off (a made-up service bridge), jumping 10 seconds, Continue Watching, Discover, a series, Search, Settings and the TVs' Back keys. It then seeds the test clip from a second browser over WebRTC through a local WebSocket tracker and plays it inside the app with WebTorrent. It fails on any page or console error and saves screenshots to `tests/out/`. It needs Playwright and ffmpeg.

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md). In short: everything stays on the device, and the app sends nothing about you to anyone.

## License

GPL-3.0, like the desktop app. Icons come from the desktop app (`src/ui/Icons.js`).
