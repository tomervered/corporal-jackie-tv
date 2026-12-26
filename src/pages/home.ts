// Home: the title you were watching as a big hero, Continue Watching, then a
// row for each list of your add-ons.

import * as addons from "../addons";
import { Page, push } from "../app";
import { button, card, clear, h, img } from "../dom";
import * as nav from "../nav";
import { MetaPreview, isBrowsable } from "../protocol";
import * as store from "../store";
import { detailPage } from "./detail";
import { seeAllPage, typeName } from "./discover";

const MAX_ROWS = 14;

export function homePage(): Page {
  const hero = h("section", { class: "hero" });
  const cwSlot = h("div", { class: "row-slot" });
  const rows = h("div", { class: "rows" });
  const el = h("div", { class: "home scroll" }, hero, cwSlot, rows);
  let heroFromCatalog: (() => void) | null = null;
  let token = 0;

  const showHero = (m: MetaPreview, sub: string, playLabel: string, onPlay: () => void) => {
    clear(hero);
    hero.appendChild(img(m.background || m.poster, "hero-bg"));
    hero.appendChild(h("div", { class: "hero-shade" }));
    hero.appendChild(
      h(
        "div",
        { class: "hero-text" },
        m.logo ? img(m.logo, "hero-logo", m.name) : h("h1", null, m.name),
        h("div", { class: "meta-line" }, sub),
        m.description ? h("p", { class: "hero-desc" }, m.description) : null,
        h(
          "div",
          { class: "hero-buttons", "data-row": true },
          button(playLabel, onPlay, { icon: playLabel === "Details" ? "info" : "play", cls: "primary", autofocus: true }),
          playLabel === "Details" ? null : button("Details", () => push("home", detailPage(m)), { icon: "info" })
        )
      )
    );
  };

  const row = (title: string, items: MetaPreview[], makeCard: (m: MetaPreview) => HTMLElement, onSeeAll?: () => void) => {
    const strip = h("div", { class: "strip", "data-row": true }, items.map(makeCard), onSeeAll ? h("button", { class: "f card see-all poster", type: "button", onclick: onSeeAll }, h("div", { class: "art" }, h("span", null, "See all"))) : null);
    return h("section", { class: "row" }, h("h2", null, title), strip);
  };

  const buildContinue = (): boolean => {
    clear(cwSlot);
    const cw = store.continueWatching();
    if (cw.length) {
      const p = cw[0];
      const left = p.duration ? Math.max(0, Math.round((p.duration - p.position) / 60)) + " min left" : "";
      showHero(p.meta, [p.label, left].filter((x) => x).join(" · "), "Resume", () => push("home", detailPage(p.meta, { resume: p.videoId })));
      cwSlot.appendChild(
        row("Continue Watching", cw.map((x) => x.meta), (m) => {
          const prog = cw.find((x) => x.meta.id === m.id)!;
          return card(m, () => push("home", detailPage(m, { resume: prog.videoId })), {
            shape: "landscape",
            sub: prog.label,
            progress: prog.duration ? prog.position / prog.duration : 0,
          });
        })
      );
      return true;
    }
    clear(hero);
    if (heroFromCatalog) heroFromCatalog();
    return false;
  };

  const build = () => {
    const my = ++token;
    clear(rows);
    const hasContinue = buildContinue();
    const refs: addons.CatalogRef[] = [];
    for (const a of addons.installed()) for (const c of a.manifest.catalogs) if (isBrowsable(c) && refs.length < MAX_ROWS) refs.push({ addon: a, catalog: c });
    if (!refs.length && !hasContinue) {
      rows.appendChild(h("div", { class: "empty-note" }, h("h2", null, "No add-ons yet"), h("p", { class: "muted" }, "Add-ons bring the lists of movies and shows. Install one on the Add-ons tab.")));
      return;
    }
    // Rows keep their place while lists arrive, so focus never jumps.
    for (const ref of refs) {
      const slot = h("div", { class: "row-slot" });
      rows.appendChild(slot);
      addons
        .catalog(ref)
        .then((items) => {
          if (my !== token || !items.length) return;
          const title = ref.catalog.name + " " + typeName(ref.catalog.type) + " · " + ref.addon.manifest.name;
          slot.appendChild(row(title, items.slice(0, 20), (m) => card(m, () => push("home", detailPage(m))), () => push("home", seeAllPage(ref))));
          if (!heroFromCatalog) {
            const m = items[0];
            heroFromCatalog = () =>
              showHero(m, [m.releaseInfo, m.genres.slice(0, 2).join(", "), m.imdbRating ? "★ " + m.imdbRating : ""].filter((x) => x).join(" · "), "Details", () => push("home", detailPage(m)));
            if (!hero.firstChild) heroFromCatalog();
            if (!nav.current() && el.style.display !== "none") nav.focusFirst(el);
          }
        })
        .catch(() => undefined);
    }
  };

  build();
  return { el, resume: () => void buildContinue() };
}
