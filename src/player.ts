// The player: the TV's own video element, with the Gallery bar.
// Remote, bar hidden: OK pauses and shows the bar, Left/Right jump 10 s,
// Up/Down show the bar. Bar shown: arrows move along the bar. Back hides
// the bar, then closes the video. Torrents play from the streaming server
// as an ordinary HTTP video.

import * as addons from "./addons";
import * as engine from "./engine";
import { choose } from "./app";
import { button, formatTime, h, icon } from "./dom";
import * as nav from "./nav";
import { MetaPreview, Stream, Subtitle, srtToVtt, torrentUrl } from "./protocol";
import * as store from "./store";
import * as wt from "./webtorrent";

export interface PlayRequest {
  meta: MetaPreview;
  videoId: string;
  label: string;
  stream: Stream;
  start: number;
}

const HIDE_AFTER_MS = 4000;
const SAVE_EVERY_MS = 5000;

/** Torrents go to a streaming server (typed in Settings, or the app's own engine), else to WebTorrent in this page. */
function usesServer(s: Stream): boolean {
  return !!s.infoHash && !!engine.server();
}

let open = false;

export function openPlayer(req: PlayRequest, onClose: () => void): void {
  if (open) return;
  open = true;
  const prevFocus = nav.current();
  const video = h("video", { class: "video", preload: "auto", playsinline: true }) as HTMLVideoElement;
  const title = h("div", { class: "p-title" }, h("h2", null, req.meta.name), req.label ? h("div", { class: "muted" }, req.label) : null);
  const status = h("div", { class: "p-status" });
  const fill = h("div", { class: "p-fill" });
  const buffered = h("div", { class: "p-buffered" });
  const knob = h("div", { class: "p-knob" });
  const timeTip = h("div", { class: "p-tip" });
  const seek = h("div", { class: "f p-seek", tabindex: "0", role: "slider", "aria-label": "Position" }, h("div", { class: "p-track" }, buffered, fill, knob), timeTip);
  const remaining = h("div", { class: "p-remaining" });
  const playBtn = button("", () => toggle(), { icon: "pause", cls: "round big", title: "Pause" });
  const volBtn = button("", () => cycleVolume(), { icon: "volume3", cls: "round", title: "Volume" });
  const subsBtn = button("Subtitles", () => pickSubtitles(), { icon: "captions", cls: "pill" });
  const closeBtn = button("", () => close(), { icon: "close", cls: "round p-close", title: "Close" });
  const bar = h(
    "div",
    { class: "p-bar" },
    title,
    h("div", { class: "p-seek-row", "data-row": true }, seek, remaining),
    h(
      "div",
      { class: "p-buttons", "data-row": true },
      button("", () => jump(-10), { icon: "back10", cls: "round", title: "Back 10 seconds" }),
      playBtn,
      button("", () => jump(10), { icon: "forward10", cls: "round", title: "Forward 10 seconds" }),
      subsBtn,
      volBtn
    )
  );
  const root = h("div", { class: "player show-bar" }, video, status, h("div", { class: "p-corner", "data-row": true }, closeBtn), bar);
  document.body.appendChild(root);
  document.body.classList.add("playing");

  let hideTimer = 0;
  let saveTimer = 0;
  let statsTimer = 0;
  let barShown = true;
  let started = false;
  let subtitleUrl = "";
  let subs: Subtitle[] | null = null;
  let chosenSub = "";
  let inPage: wt.BrowserTorrent | null = null;
  let closed = false;

  const showBar = () => {
    barShown = true;
    root.classList.add("show-bar");
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hideBar, HIDE_AFTER_MS);
    if (!nav.current()) nav.focus(playBtn);
  };
  const hideBar = () => {
    if (video.paused && started) return; // a paused video keeps its bar
    barShown = false;
    root.classList.remove("show-bar");
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const setIcon = (b: HTMLElement, name: string) => {
    const old = b.querySelector("svg");
    if (old) b.replaceChild(icon(name), old);
  };

  const toggle = () => {
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
    showBar();
  };

  const jump = (by: number) => {
    if (!isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration - 1, video.currentTime + by));
    showTime();
    showBar();
  };

  // Web video volume stops at 100%; 150% would need Web Audio, which mutes
  // videos from other sites. So the button cycles 100 -> muted.
  const cycleVolume = () => {
    video.muted = !video.muted;
    setIcon(volBtn, video.muted ? "muted" : "volume3");
    showBar();
  };

  const showTime = () => {
    const d = video.duration;
    const t = video.currentTime;
    const f = isFinite(d) && d > 0 ? t / d : 0;
    fill.style.width = (f * 100).toFixed(2) + "%";
    knob.style.left = (f * 100).toFixed(2) + "%";
    timeTip.style.left = (f * 100).toFixed(2) + "%";
    timeTip.textContent = formatTime(t);
    remaining.textContent = isFinite(d) ? "−" + formatTime(d - t) : "";
    if (video.buffered.length && isFinite(d) && d > 0) {
      buffered.style.width = ((video.buffered.end(video.buffered.length - 1) / d) * 100).toFixed(2) + "%";
    }
  };

  const save = () => {
    if (!started || !isFinite(video.duration) || video.duration <= 0) return;
    if (req.meta.id.indexOf("magnet:") === 0) return; // a pasted link has no page to come back to
    const watched = video.currentTime / video.duration > 0.92;
    store.saveProgress({
      meta: req.meta,
      videoId: req.videoId,
      label: req.label,
      position: watched ? 0 : video.currentTime,
      duration: video.duration,
      watched,
      updated: Date.now(),
      stream: req.stream,
    });
  };

  const say = (text: string) => {
    status.textContent = text;
    status.style.display = text ? "" : "none";
  };

  // While a torrent buffers, the server's stats say how it is going.
  const showStats = (peers: number, speed: number) =>
    say("Buffering · " + peers + (peers === 1 ? " peer" : " peers") + " · " + (speed / 1048576).toFixed(1) + " MB/s");

  const torrentStats = () => {
    if (!req.stream.infoHash) return;
    if (inPage) {
      if (!started || root.classList.contains("waiting")) {
        const st = inPage.stats();
        showStats(st.peers, st.speed);
      }
      return;
    }
    if (!usesServer(req.stream)) return;
    const base = engine.server().replace(/\/+$/, "");
    const url = base + "/" + req.stream.infoHash + "/" + (req.stream.fileIdx >= 0 ? req.stream.fileIdx : -1) + "/stats.json";
    addons
      .getJson(url, 4000)
      .then((st) => {
        if (started && !root.classList.contains("waiting")) return;
        showStats(st && typeof st.peers === "number" ? st.peers : 0, st && typeof st.downloadSpeed === "number" ? st.downloadSpeed : 0);
      })
      .catch(() => undefined);
  };

  const pickSubtitles = () => {
    const show = (list: Subtitle[]) => {
      const names = ["Off"].concat(list.map((s) => (s.lang || "Unknown") + (list.filter((x) => x.lang === s.lang).length > 1 ? " · " + s.id.slice(-6) : "")));
      const sel = chosenSub ? 1 + list.findIndex((s) => s.url === chosenSub) : 0;
      window.clearTimeout(hideTimer);
      choose("Subtitles", names, sel).then((i) => {
        if (i < 0) return showBar();
        if (i === 0) {
          setSubtitle("");
          store.saveSettings({ subtitleLang: "" });
        } else {
          setSubtitle(list[i - 1].url);
          store.saveSettings({ subtitleLang: list[i - 1].lang });
        }
        showBar();
      });
    };
    if (subs) return show(subs);
    subsBtn.classList.add("busy");
    addons.subtitles(req.meta.type, req.videoId).then((list) => {
      subs = list;
      subsBtn.classList.remove("busy");
      show(list);
    });
  };

  const setSubtitle = (url: string) => {
    chosenSub = url;
    const old = video.querySelector("track");
    if (old) video.removeChild(old);
    if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    subtitleUrl = "";
    if (!url) return;
    addons
      .getText(url)
      .then((text) => {
        if (chosenSub !== url) return;
        subtitleUrl = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
        const track = h("track", { kind: "subtitles", src: subtitleUrl, default: true }) as HTMLTrackElement;
        video.appendChild(track);
        track.addEventListener("load", () => (track.track.mode = "showing"));
        if (video.textTracks.length) video.textTracks[0].mode = "showing";
      })
      .catch(() => say("Could not load those subtitles."));
  };

  const close = () => {
    closed = true;
    save();
    off();
    nav.popScope();
    window.clearTimeout(hideTimer);
    window.clearInterval(saveTimer);
    window.clearInterval(statsTimer);
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    if (inPage) inPage.stop();
    if (root.parentNode) root.parentNode.removeChild(root);
    document.body.classList.remove("playing");
    open = false;
    onClose();
    if (prevFocus && document.body.contains(prevFocus)) nav.focus(prevFocus);
  };

  const off = nav.pushHandler((a) => {
    const onBar = !!nav.current();
    if (a === "back") {
      if (barShown && started && !video.paused) hideBar();
      else close();
      return true;
    }
    if (a === "stop") return close(), true;
    if (a === "playpause") return toggle(), true;
    if (a === "play") return video.play().catch(() => undefined), showBar(), true;
    if (a === "pause") return video.pause(), showBar(), true;
    if (a === "ff") return jump(30), true;
    if (a === "rw") return jump(-30), true;
    if (a === "pageup") return jump(60), true;
    if (a === "pagedown") return jump(-60), true;
    if (!barShown || !onBar) {
      if (a === "left") return jump(-10), true;
      if (a === "right") return jump(10), true;
      if (a === "ok") return toggle(), true;
      if (a === "up" || a === "down") return showBar(), nav.focus(playBtn), true;
      return true;
    }
    showBar();
    if (document.activeElement === seek && (a === "left" || a === "right")) return jump(a === "left" ? -10 : 10), true;
    return false; // arrows move along the bar
  });
  nav.pushScope(root);

  seek.addEventListener("click", (e: MouseEvent) => {
    const r = seek.getBoundingClientRect();
    if (isFinite(video.duration)) video.currentTime = ((e.clientX - r.left) / r.width) * video.duration;
  });
  root.addEventListener("mousemove", () => showBar());
  video.addEventListener("click", () => toggle());

  video.addEventListener("timeupdate", showTime);
  video.addEventListener("progress", showTime);
  video.addEventListener("playing", () => {
    started = true;
    root.classList.remove("waiting");
    say("");
    setIcon(playBtn, "pause");
  });
  video.addEventListener("pause", () => {
    setIcon(playBtn, "play");
    showBar();
  });
  video.addEventListener("waiting", () => {
    root.classList.add("waiting");
    say(req.stream.infoHash ? "Buffering…" : "Loading…");
  });
  video.addEventListener("loadedmetadata", () => {
    if (req.start > 5 && req.start < video.duration - 10) video.currentTime = req.start;
    showTime();
  });
  video.addEventListener("ended", () => {
    save();
    close();
  });
  video.addEventListener("error", () => {
    const code = video.error ? video.error.code : 0;
    root.classList.remove("waiting");
    if (usesServer(req.stream) && !started) say(engine.hasBuiltIn() && !store.settings().streamingServer ? "The torrent engine did not answer. Restart the app." : "The streaming server at " + engine.server() + " did not answer. Is it running?");
    else if (code === 4) say("This TV can't play this video's format. Try another stream.");
    else say("The video stopped: network error.");
    showBar();
  });

  saveTimer = window.setInterval(save, SAVE_EVERY_MS);
  statsTimer = window.setInterval(torrentStats, 1500);
  root.classList.add("waiting");
  const startVideo = (url: string) => {
    video.src = url;
    video.play().catch(() => undefined);
  };
  if (!req.stream.infoHash) {
    say("Loading…");
    startVideo(req.stream.url);
  } else if (usesServer(req.stream)) {
    say("Asking the streaming server…");
    startVideo(torrentUrl(engine.server(), req.stream));
  } else {
    wt.open(req.stream, say).then(
      (t) => {
        if (closed) return t.stop();
        inPage = t;
        say("Buffering…");
        startVideo(t.url);
      },
      (e: Error) => {
        root.classList.remove("waiting");
        say(e.message);
      }
    );
  }
  showBar();
  nav.focus(playBtn);

  // The person's last subtitle language loads by itself.
  const lang = store.settings().subtitleLang;
  if (lang) {
    addons.subtitles(req.meta.type, req.videoId).then((list) => {
      subs = list;
      const s = list.find((x) => x.lang === lang);
      if (s && open) setSubtitle(s.url);
    });
  }
}
