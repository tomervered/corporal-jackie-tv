// Settings: categories in one row, big rows below (the Gallery TV look).

import * as addons from "../addons";
import * as engine from "../engine";
import { Page, choose, confirmBox, openTab, refreshClock } from "../app";
import { clear, h, icon, toast } from "../dom";
import { field } from "../dom-field";
import * as nav from "../nav";
import { applyScale, platform } from "../platform";
import * as store from "../store";
import { applyPalette, PALETTES } from "../theme";
import * as wt from "../webtorrent";

declare const __VERSION__: string;

type Cat = "appearance" | "streaming" | "privacy" | "about";
const CATS: Array<[Cat, string, string]> = [
  ["appearance", "Appearance", "palette"],
  ["streaming", "Streaming", "magnet"],
  ["privacy", "Privacy", "shield"],
  ["about", "About", "info"],
];

let pending: Cat | null = null;

export function openSettingsAt(cat: Cat): void {
  pending = cat;
  openTab("settings");
}

function row(title: string, value: string, onClick: () => void, sub?: string): HTMLElement {
  return h(
    "button",
    { class: "f set-row", type: "button", onclick: onClick },
    h("div", { class: "set-text" }, h("div", null, title), sub ? h("div", { class: "muted set-sub" }, sub) : null),
    h("div", { class: "set-value" }, value, icon("chevronRight"))
  );
}

function toggleRow(title: string, on: boolean, onClick: () => void, sub?: string): HTMLElement {
  return h(
    "button",
    { class: "f set-row", type: "button", role: "switch", "aria-checked": on ? "true" : "false", onclick: onClick },
    h("div", { class: "set-text" }, h("div", null, title), sub ? h("div", { class: "muted set-sub" }, sub) : null),
    h("div", { class: "switch" + (on ? " on" : "") }, h("div", { class: "knob" }))
  );
}

export function settingsPage(): Page {
  let cat: Cat = pending || "appearance";
  pending = null;
  const tabs = h("div", { class: "set-tabs", "data-row": true });
  const rows = h("div", { class: "set-rows" });
  const el = h("div", { class: "settings scroll" }, h("h1", { class: "page-title center" }, "Settings"), tabs, rows);

  const again = (sel: string) => {
    render();
    const list = rows.querySelectorAll(".f");
    const i = Number(sel);
    nav.focus((list[i] || list[0]) as HTMLElement);
  };
  const indexOf = (b: Element) => Array.prototype.indexOf.call(rows.querySelectorAll(".f"), b);
  const s = () => store.settings();

  const render = () => {
    clear(tabs);
    clear(rows);
    for (const [c, label, ic] of CATS) {
      tabs.appendChild(h("button", { class: "f chip" + (c === cat ? " on" : ""), type: "button", onclick: () => { cat = c; render(); nav.focus(tabs.querySelector(".on") as HTMLElement); } }, icon(ic), h("span", null, label)));
    }
    if (cat === "appearance") {
      const names = PALETTES.map((p) => p[1]);
      const pi = Math.max(0, PALETTES.findIndex((p) => p[0] === s().palette));
      rows.appendChild(
        row("Color palette", names[pi], function (this: HTMLElement) {
          const me = indexOf(this);
          choose("Color palette", names, pi).then((i) => {
            if (i < 0) return;
            store.saveSettings({ palette: PALETTES[i][0] });
            applyPalette(PALETTES[i][0]);
            again(String(me));
          });
        })
      );
      const sizes: store.UiSize[] = ["auto", "small", "normal", "tv"];
      const sizeNames = ["Auto", "Small", "Normal", "TV"];
      const si = sizes.indexOf(s().uiSize);
      rows.appendChild(
        row("Interface size", sizeNames[si], function (this: HTMLElement) {
          const me = indexOf(this);
          choose("Interface size", sizeNames, si).then((i) => {
            if (i < 0) return;
            store.saveSettings({ uiSize: sizes[i] });
            applyScale(sizes[i]);
            again(String(me));
          });
        })
      );
      rows.appendChild(
        toggleRow("Clock in the corner", s().clock, function (this: HTMLElement) {
          const me = indexOf(this);
          store.saveSettings({ clock: !s().clock });
          refreshClock();
          again(String(me));
        })
      );
    } else if (cat === "streaming") {
      rows.appendChild(
        toggleRow(
          "Play torrents",
          s().playTorrents,
          function (this: HTMLElement) {
            const me = indexOf(this);
            store.saveSettings({ playTorrents: !s().playTorrents });
            again(String(me));
          },
          "Needed to play torrent streams. Only play media you have the rights to. Peers can see the IP address of the device that fetches the torrent: this one, or the streaming server."
        )
      );
      const inPage = wt.unavailableReason();
      rows.appendChild(
        h(
          "div",
          { class: "set-note muted" },
          h("p", null, s().streamingServer ? "Torrents play through the streaming server below." : engine.hasBuiltIn() ? "Torrents play through this app's own torrent engine, on this TV. No computer needed." : inPage ? "No streaming server set. " + inPage : "No streaming server set, so torrents play inside this page (WebTorrent). It finds only peers that use WebRTC, so many torrents won't start; a streaming server finds all peers.")
        )
      );
      rows.appendChild(
        toggleRow(
          "Upload to peers",
          s().uploadToPeers,
          function (this: HTMLElement) {
            const me = indexOf(this);
            store.saveSettings({ uploadToPeers: !s().uploadToPeers });
            again(String(me));
            if (engine.hasBuiltIn()) engine.setUpload(s().uploadToPeers);
            else toast("Takes effect after the app reloads.");
          },
          engine.hasBuiltIn() ? "For torrents this app fetches. Off: you only download." : "For torrents played inside this page. Off: you only download."
        )
      );
      const server = field({
        placeholder: "Streaming server (optional), e.g. http://192.168.1.20:11470",
        value: s().streamingServer,
        iconName: "link",
        onChange: (v) => {
          const clean = v.trim().replace(/\/+$/, "");
          if (clean && !/^https?:\/\/[^/]+/i.test(clean)) return toast("Write the address with http:// and the port.");
          store.saveSettings({ streamingServer: clean });
          toast(clean ? "Saved." : "Streaming server cleared.");
          again("0");
        },
      });
      rows.appendChild(h("div", { class: "set-field" }, h("div", { class: "set-label" }, "Streaming server"), server.el));
      rows.appendChild(
        row("Test the streaming server", "", () => {
          const url = s().streamingServer;
          if (!url) return toast("Write the server's address first.");
          addons
            .getJson(url + "/settings", 5000)
            .then(() => toast("The streaming server answered."))
            .catch(() =>
              addons
                .getText(url + "/stats.json", 5000)
                .then(() => toast("The streaming server answered."))
                .catch((e: Error) => toast("No answer from " + url + " (" + e.message + ")."))
            );
        })
      );
      rows.appendChild(
        h(
          "div",
          { class: "set-note muted" },
          h("p", null, "A streaming server fetches the torrent on another device and this app plays the result as a normal video, the way Stremio does. Any Stremio-compatible server works: Stremio's desktop app (port 11470), stremio-service, or the server in Docker."),
          h("p", null, "Web links and debrid links from add-ons play directly, with no server.")
        )
      );
    } else if (cat === "privacy") {
      rows.appendChild(
        toggleRow("Keep watch history", s().keepHistory, function (this: HTMLElement) {
          const me = indexOf(this);
          store.saveSettings({ keepHistory: !s().keepHistory });
          again(String(me));
        }, "Continue Watching and resume points, kept only on this device.")
      );
      rows.appendChild(
        row("Clear watch history", "", () =>
          confirmBox("Clear watch history?", "Continue Watching and every resume point are removed from this device.", "Clear").then((yes) => {
            if (yes) {
              store.clearHistory();
              toast("Watch history cleared.");
            }
          })
        )
      );
      rows.appendChild(
        row("Reset the app", "", () =>
          confirmBox("Reset the app?", "Add-ons, Library, history and settings are removed from this device. The default add-ons come back.", "Reset").then((yes) => {
            if (!yes) return;
            try {
              const keys: string[] = [];
              for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.indexOf("cj.") === 0) keys.push(k);
              }
              keys.forEach((k) => localStorage.removeItem(k));
            } catch (e) {
              // Nothing stored.
            }
            window.location.reload();
          })
        )
      );
      rows.appendChild(
        h("div", { class: "set-note muted" }, h("p", null, "Everything this app keeps stays in this device's storage. It sends nothing about you anywhere: no account, no analytics. Add-ons and the streaming server you choose see the requests made to them, like any website."))
      );
    } else {
      rows.appendChild(
        h(
          "div",
          { class: "set-note" },
          h("p", null, "Corporal Jackie " + __VERSION__ + " · " + platform()),
          h("p", { class: "muted" }, "Corporal Jackie is a media player. It does not provide, host or sell any movies or shows. Add-ons and torrents come from third parties, and finding a video through them does not mean it is licensed. Play only what you have the right to watch."),
          h("p", { class: "muted" }, "A hobby project, not affiliated with, endorsed by or sponsored by Stremio, LG or Samsung. It can use Stremio-compatible add-ons and streaming servers.")
        )
      );
    }
  };

  render();
  return { el };
}
