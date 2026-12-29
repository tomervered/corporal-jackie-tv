// A movie's or show's page: picture, facts, Find streams, Library and
// Watched, and for a series its seasons and episodes. The streams list
// opens as a side panel on TVs and computers and in the page on phones.

import * as addons from "../addons";
import * as engine from "../engine";
import { Page, choose } from "../app";
import { button, card, clear, h, img, toast } from "../dom";
import * as nav from "../nav";
import { MetaDetail, MetaPreview, Stream, Video } from "../protocol";
import * as store from "../store";
import { openPlayer, PlayRequest } from "../player";
import { openSettingsAt } from "./settings";
import * as wt from "../webtorrent";

/** False, after saying why, when a torrent can't play here: torrents are off, or nothing can fetch them. */
export function canPlay(stream: Stream): boolean {
  if (!stream.infoHash) return true;
  if (!store.settings().playTorrents) {
    choose("Playing torrents is off", ["Open Settings", "Cancel"], 0).then((i) => i === 0 && openSettingsAt("streaming"));
    return false;
  }
  if (!engine.server() && wt.unavailableReason()) {
    choose("Set a streaming server · " + wt.unavailableReason(), ["Open Settings", "Cancel"], 0).then((i) => i === 0 && openSettingsAt("streaming"));
    return false;
  }
  return true;
}

export function detailPage(preview: MetaPreview, opts: { resume?: string } = {}): Page {
  const bg = img(preview.background || preview.poster, "detail-bg");
  const body = h("div", { class: "detail-body" });
  const panel = h("aside", { class: "streams-panel" });
  const el = h("div", { class: "detail scroll" }, bg, h("div", { class: "detail-shade" }), body, panel);
  let meta: MetaDetail | null = null;
  let season = -1;
  let closePanel: (() => void) | null = null;

  const episodeLabel = (v: Video) => (v.season || v.episode ? "S" + v.season + " E" + v.episode : v.title);
  const isSeries = () => !!meta && meta.videos.length > 0 && meta.type !== "movie";

  const facts = (m: MetaPreview & Partial<MetaDetail>) =>
    [m.releaseInfo, m.genres.slice(0, 3).join(", "), m.runtime, m.imdbRating ? "★ " + m.imdbRating + " IMDb" : ""].filter((x) => x).join(" · ");

  const render = () => {
    const m = meta || (Object.assign({ runtime: "", cast: [], director: [], videos: [] }, preview) as MetaDetail);
    clear(body);
    const resumeP = opts.resume ? store.progressFor(opts.resume) : continueFor(m);
    const actions = h("div", { class: "detail-buttons", "data-row": true });
    if (resumeP && !resumeP.watched) {
      actions.appendChild(button("Resume " + (isSeries() ? resumeP.label : ""), () => resume(resumeP), { icon: "play", cls: "primary", autofocus: true }));
    }
    if (isSeries() && !(resumeP && !resumeP.watched)) {
      // The first episode not yet watched, skipping extras (season 0).
      const eps = m.videos.filter((v) => v.season > 0);
      const next = (eps.length ? eps : m.videos).find((v) => { const p = store.progressFor(v.id); return !(p && p.watched); });
      if (next) actions.appendChild(button("Play " + episodeLabel(next), () => showStreams(next.id, episodeLabel(next)), { icon: "play", cls: "primary", autofocus: true }));
    }
    if (!isSeries()) actions.appendChild(button("Find streams", () => showStreams(m.id, ""), { icon: "link", cls: resumeP ? "" : "primary", autofocus: !resumeP }));
    const inLib = store.inLibrary(m.id);
    actions.appendChild(
      button("", () => {
        const added = store.toggleLibrary(m);
        toast(added ? "Added to Library" : "Removed from Library");
        render();
        nav.focus(body.querySelector(".lib-btn") as HTMLElement);
      }, { icon: inLib ? "check" : "plus", cls: "round lib-btn", title: inLib ? "Remove from Library" : "Add to Library" })
    );
    if (!isSeries()) {
      const p = store.progressFor(m.id);
      const watched = !!(p && p.watched);
      actions.appendChild(
        button(watched ? "Watched" : "Mark watched", () => {
          store.setWatched(m, m.id, "", !watched);
          render();
          nav.focus(body.querySelector(".watch-btn") as HTMLElement);
        }, { icon: "check", cls: "watch-btn" + (watched ? " on" : "") })
      );
    }

    body.appendChild(
      h(
        "div",
        { class: "detail-head" },
        m.logo ? img(m.logo, "detail-logo", m.name) : h("h1", null, m.name),
        h("div", { class: "meta-line" }, facts(m)),
        m.description ? h("p", { class: "detail-desc" }, m.description) : null,
        m.cast.length || m.director.length
          ? h("p", { class: "detail-people muted" }, [m.cast.slice(0, 4).join(", "), m.director.length ? "Directed by " + m.director.slice(0, 2).join(", ") : ""].filter((x) => x).join(" · "))
          : null,
        actions
      )
    );
    if (!meta) body.appendChild(h("div", { class: "muted loading-note" }, "Loading details…"));
    if (isSeries()) renderEpisodes(m);
  };

  const continueFor = (m: MetaPreview) => store.continueWatching().find((p) => p.meta.id === m.id);

  const renderEpisodes = (m: MetaDetail) => {
    const seasons: number[] = [];
    for (const v of m.videos) if (seasons.indexOf(v.season) < 0) seasons.push(v.season);
    if (season < 0) {
      const p = continueFor(m);
      const playing = p && m.videos.find((v) => v.id === p.videoId);
      season = playing ? playing.season : seasons.filter((s) => s > 0)[0] || seasons[0];
    }
    const tabs = h(
      "div",
      { class: "season-tabs", "data-row": true },
      seasons.map((s) =>
        h("button", { class: "f chip" + (s === season ? " on" : ""), type: "button", onclick: () => { season = s; render(); nav.focus(body.querySelector(".season-tabs .on") as HTMLElement); } }, s === 0 ? "Extras" : "Season " + s)
      )
    );
    const eps = m.videos.filter((v) => v.season === season);
    const strip = h(
      "div",
      { class: "strip episodes", "data-row": true },
      eps.map((v) => {
        const p = store.progressFor(v.id);
        const c = card(
          { id: v.id, type: m.type, name: (v.episode ? v.episode + ". " : "") + (v.title || "Episode " + v.episode), poster: "", posterShape: "landscape", background: v.thumbnail || m.background, logo: "", description: v.overview, releaseInfo: "", imdbRating: "", genres: [] },
          () => showStreams(v.id, episodeLabel(v)),
          { shape: "landscape", sub: p && p.watched ? "Watched" : v.released ? v.released.slice(0, 10) : "", progress: p && p.duration && !p.watched ? p.position / p.duration : undefined }
        );
        return c;
      })
    );
    body.appendChild(h("section", { class: "row" }, tabs, strip));
  };

  const resume = (p: store.Progress) => {
    if (p.stream) return play({ meta: meta || preview, videoId: p.videoId, label: p.label, stream: p.stream, start: p.position });
    showStreams(p.videoId, p.label);
  };

  const play = (req: PlayRequest) => {
    if (!canPlay(req.stream)) return;
    if (closePanel) closePanel();
    openPlayer(req, () => render());
  };

  const showStreams = (videoId: string, label: string) => {
    const m = meta || preview;
    if (!addons.hasStreamAddons(m.type, videoId)) {
      toast("None of your add-ons has streams for this. Add one on the Add-ons tab.");
      return;
    }
    const prev = nav.current();
    const list = h("div", { class: "streams-list" });
    const status = h("div", { class: "muted streams-status" }, "Asking your add-ons…");
    clear(panel);
    panel.appendChild(h("div", { class: "streams-head" }, h("h2", null, label ? label + " · Streams" : "Streams"), status));
    panel.appendChild(list);
    panel.classList.add("open");
    // Phones: the list is part of the page, under the buttons (sticky title).
    if (document.documentElement.className === "phone") el.scrollTop = panel.offsetTop - 8;
    el.classList.add("with-streams");
    nav.pushScope(panel);
    let count = 0;
    const off = nav.pushHandler((a) => {
      if (a === "back") {
        close();
        return true;
      }
      return false;
    });
    const close = () => {
      off();
      nav.popScope();
      panel.classList.remove("open");
      el.classList.remove("with-streams");
      closePanel = null;
      if (prev && document.body.contains(prev)) nav.focus(prev);
      else nav.focusFirst(el);
    };
    closePanel = close;
    const torrentsOff = !store.settings().playTorrents;
    addons
      .streams(m.type, videoId, (g) => {
        for (const s of g.streams) {
          count++;
          list.appendChild(streamRow(s, torrentsOff && !!s.infoHash, () => play({ meta: m, videoId, label, stream: s, start: startFor(videoId, s) })));
        }
        if (!nav.current()) nav.focusFirst(panel);
      })
      .then(() => {
        status.textContent = count ? count + (count === 1 ? " way to play" : " ways to play") : "No streams found.";
        if (!count) {
          const b = button("Close", close, { autofocus: true });
          list.appendChild(b);
          nav.focus(b);
        }
      });
  };

  const startFor = (videoId: string, s: Stream) => {
    const p = store.progressFor(videoId);
    if (!p || p.watched || !p.stream) return 0;
    const same = s.infoHash ? p.stream.infoHash === s.infoHash && p.stream.fileIdx === s.fileIdx : p.stream.url === s.url;
    return same ? p.position : 0;
  };

  render();
  addons.meta(preview.type, preview.id).then((m) => {
    meta = m || (Object.assign({ runtime: "", cast: [], director: [], videos: [] }, preview) as MetaDetail);
    const hadFocus = nav.current();
    const wasPrimary = hadFocus && hadFocus.classList.contains("primary");
    render();
    if (!hadFocus || wasPrimary || !document.body.contains(hadFocus)) nav.focusFirst(body);
    if (meta.background && meta.background !== preview.background) {
      (bg as HTMLImageElement).src = meta.background;
    }
  });

  return {
    el,
    resume: () => render(),
    dispose: () => closePanel && closePanel(),
  };
}

function streamRow(s: Stream, locked: boolean, onPlay: () => void): HTMLElement {
  const tag = s.infoHash ? "Torrent" : s.needsHeaders ? "Needs headers" : "Web";
  return h(
    "button",
    { class: "f stream" + (locked || s.needsHeaders ? " dim" : ""), type: "button", onclick: s.needsHeaders ? () => toast("This link needs request headers, which TV players can't send.") : onPlay },
    h("div", { class: "stream-name" }, s.name, h("span", { class: "stream-tag" }, tag)),
    h("div", { class: "stream-title" }, s.title)
  );
}
