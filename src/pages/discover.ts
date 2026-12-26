// Discover: one list at a time, picked by type, add-on, list and genre, in
// one row of filters. More titles load as focus nears the end.

import * as addons from "../addons";
import { Page, choose, push } from "../app";
import { card, clear, h, icon } from "../dom";
import * as nav from "../nav";
import { MetaPreview, catalogExtra, isBrowsable } from "../protocol";
import { detailPage } from "./detail";

const TYPE_NAMES: { [t: string]: string } = { movie: "Movies", series: "Series", anime: "Anime", channel: "Channels", tv: "TV" };

export function typeName(t: string): string {
  return TYPE_NAMES[t] || t.charAt(0).toUpperCase() + t.slice(1);
}

function grid(el: HTMLElement, ref: addons.CatalogRef, genre: string, tab: "discover" | "home"): () => void {
  let items: MetaPreview[] = [];
  let loading = false;
  let ended = false;
  let alive = true;
  const g = h("div", { class: "grid" });
  const note = h("div", { class: "muted grid-note" }, "Loading…");
  el.appendChild(g);
  el.appendChild(note);
  const more = () => {
    if (loading || ended || !alive) return;
    loading = true;
    const extras: Array<[string, string]> = [];
    if (genre) extras.push(["genre", genre]);
    if (items.length) extras.push(["skip", String(items.length)]);
    addons
      .catalog(ref, extras)
      .then((got) => {
        if (!alive) return;
        loading = false;
        const fresh = got.filter((m) => !items.some((x) => x.id === m.id));
        if (!fresh.length || !catalogExtra(ref.catalog, "skip")) ended = true;
        for (const m of fresh) {
          items.push(m);
          const c = card(m, () => push(tab, detailPage(m)), { sub: m.releaseInfo });
          c.addEventListener("focus", () => {
            if (items.length - items.indexOf(m) < 14) more();
          });
          g.appendChild(c);
        }
        note.textContent = items.length ? "" : "Nothing in this list.";
        if (!nav.current() && el.offsetParent) nav.focusFirst(g);
      })
      .catch((e: Error) => {
        loading = false;
        ended = true;
        note.textContent = items.length ? "" : "This list did not load (" + e.message + ").";
      });
  };
  more();
  return () => (alive = false);
}

export function discoverPage(): Page {
  const filters = h("div", { class: "filters", "data-row": true });
  const results = h("div", { class: "results" });
  const el = h("div", { class: "discover scroll" }, filters, results);
  let type = "";
  let addonId = "";
  let catalogId = "";
  let genre = "";
  let stop: () => void = () => undefined;

  const refs = () => {
    const out: addons.CatalogRef[] = [];
    for (const a of addons.installed()) for (const c of a.manifest.catalogs) if (isBrowsable(c) || catalogExtra(c, "genre")) out.push({ addon: a, catalog: c });
    return out;
  };

  const picker = (label: string, value: string, options: string[], onPick: (i: number) => void) =>
    h(
      "button",
      {
        class: "f picker",
        type: "button",
        onclick: () =>
          choose(label, options, Math.max(0, options.indexOf(value))).then((i) => {
            if (i < 0) return;
            onPick(i);
            const again = filters.querySelector('.picker[data-label="' + label + '"]') as HTMLElement | null;
            if (again) nav.focus(again);
          }),
        "data-label": label,
      },
      h("span", { class: "picker-label" }, label),
      h("span", null, value),
      icon("chevronDown")
    );

  const render = () => {
    stop();
    clear(filters);
    clear(results);
    const all = refs();
    if (!all.length) {
      results.appendChild(h("div", { class: "empty-note" }, h("h2", null, "No lists"), h("p", { class: "muted" }, "Install an add-on with catalogs on the Add-ons tab.")));
      return;
    }
    const types: string[] = [];
    for (const r of all) if (types.indexOf(r.catalog.type) < 0) types.push(r.catalog.type);
    if (types.indexOf(type) < 0) type = types[0];
    const ofType = all.filter((r) => r.catalog.type === type);
    const addonList: addons.CatalogRef["addon"][] = [];
    for (const r of ofType) if (!addonList.some((a) => a.manifest.id === r.addon.manifest.id)) addonList.push(r.addon);
    if (!addonList.some((a) => a.manifest.id === addonId)) addonId = addonList[0].manifest.id;
    const lists = ofType.filter((r) => r.addon.manifest.id === addonId);
    if (!lists.some((r) => r.catalog.id === catalogId)) catalogId = lists[0].catalog.id;
    const ref = lists.find((r) => r.catalog.id === catalogId)!;
    const genreExtra = catalogExtra(ref.catalog, "genre");
    const genres = genreExtra && genreExtra.options ? genreExtra.options : [];
    if (genres.indexOf(genre) < 0) genre = genreExtra && genreExtra.isRequired && genres.length ? genres[0] : "";

    filters.appendChild(
      h(
        "div",
        { class: "type-chips" },
        types.map((t) =>
          h("button", { class: "f chip" + (t === type ? " on" : ""), type: "button", onclick: () => { type = t; render(); focusType(); } }, typeName(t))
        )
      )
    );
    filters.appendChild(h("div", { class: "spacer" }));
    if (addonList.length > 1) filters.appendChild(picker("Add-on", ref.addon.manifest.name, addonList.map((a) => a.manifest.name), (i) => { addonId = addonList[i].manifest.id; render(); }));
    filters.appendChild(picker("List", ref.catalog.name, lists.map((r) => r.catalog.name), (i) => { catalogId = lists[i].catalog.id; render(); }));
    if (genres.length) {
      const opts = (genreExtra!.isRequired ? [] : ["All"]).concat(genres);
      filters.appendChild(picker("Genre", genre || "All", opts, (i) => { genre = opts[i] === "All" ? "" : opts[i]; render(); }));
    }
    stop = grid(results, ref, genre, "discover");
  };

  const focusType = () => nav.focus(filters.querySelector(".chip.on") as HTMLElement);

  render();
  return { el, dispose: () => stop() };
}

/** "See all" from a Home row: the whole list as a grid. */
export function seeAllPage(ref: addons.CatalogRef): Page {
  const el = h("div", { class: "discover scroll" }, h("h1", { class: "page-title" }, ref.catalog.name + " · " + ref.addon.manifest.name));
  const stop = grid(el, ref, "", "home");
  return { el, dispose: stop };
}
