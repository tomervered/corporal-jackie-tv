// Search: every searchable list of every add-on at once, one row each.

import * as addons from "../addons";
import { Page, push } from "../app";
import { button, card, clear, h } from "../dom";
import { field } from "../dom-field";
import { openPlayer } from "../player";
import { isSearchable, parseMagnet } from "../protocol";
import { canPlay, detailPage } from "./detail";

export function searchPage(): Page {
  const rows = h("div", { class: "rows" });
  let token = 0;
  let last = "";

  const run = (q: string) => {
    q = q.trim();
    if (q === last) return;
    last = q;
    const my = ++token;
    clear(rows);
    if (q.length < 2) return;
    const magnet = parseMagnet(q);
    if (magnet) {
      // A pasted magnet link plays as it is.
      const meta = { id: "magnet:" + magnet.stream.infoHash, type: "movie", name: magnet.name, poster: "", posterShape: "", background: "", logo: "", description: "", releaseInfo: "", imdbRating: "", genres: [] };
      const req = { meta, videoId: meta.id, label: magnet.name, stream: magnet.stream, start: 0 };
      rows.appendChild(
        h("section", { class: "row" }, h("h2", null, "Magnet link"), h("div", { class: "strip", "data-row": true }, button("Play " + magnet.name, () => canPlay(req.stream) && openPlayer(req, () => undefined), { cls: "primary", icon: "play" })))
      );
      return;
    }
    const refs: addons.CatalogRef[] = [];
    for (const a of addons.installed()) for (const c of a.manifest.catalogs) if (isSearchable(c)) refs.push({ addon: a, catalog: c });
    if (!refs.length) {
      rows.appendChild(h("p", { class: "muted" }, "None of your add-ons can search."));
      return;
    }
    let found = 0;
    let answered = 0;
    const note = h("p", { class: "muted" }, "Searching…");
    rows.appendChild(note);
    for (const ref of refs) {
      const slot = h("div", { class: "row-slot" });
      rows.appendChild(slot);
      addons
        .catalog(ref, [["search", q]])
        .then((items) => {
          if (my !== token || !items.length) return;
          found += items.length;
          slot.appendChild(
            h(
              "section",
              { class: "row" },
              h("h2", null, ref.catalog.name + " · " + ref.addon.manifest.name),
              h("div", { class: "strip", "data-row": true }, items.slice(0, 30).map((m) => card(m, () => push("search", detailPage(m)), { sub: m.releaseInfo })))
            )
          );
        })
        .catch(() => undefined)
        .then(() => {
          if (my !== token) return;
          answered++;
          note.textContent = answered < refs.length ? "Searching…" : found ? "" : "Nothing found for “" + q + "”.";
        });
    }
  };

  const box = field({ placeholder: "Search movies and shows, or paste a magnet link", iconName: "search", onChange: run, onType: run, autofocus: true });
  const el = h("div", { class: "search scroll" }, h("div", { class: "search-bar" }, box.el), rows);
  return { el };
}
