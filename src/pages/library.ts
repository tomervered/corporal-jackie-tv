// Library: titles you saved with +, newest first, filtered by type.

import { Page, push } from "../app";
import { card, clear, h } from "../dom";
import * as nav from "../nav";
import * as store from "../store";
import { detailPage } from "./detail";

export function libraryPage(): Page {
  const chips = h("div", { class: "filters", "data-row": true });
  const g = h("div", { class: "grid" });
  const el = h("div", { class: "library scroll" }, h("h1", { class: "page-title" }, "Library"), chips, g);
  let type = "";

  const render = () => {
    clear(chips);
    clear(g);
    const all = store.library();
    if (!all.length) {
      g.appendChild(h("div", { class: "empty-note" }, h("p", { class: "muted" }, "Nothing saved yet. Press + on a title's page to keep it here.")));
      return;
    }
    const types: string[] = [];
    for (const m of all) if (types.indexOf(m.type) < 0) types.push(m.type);
    if (types.length > 1) {
      for (const t of [""].concat(types)) {
        chips.appendChild(
          h("button", { class: "f chip" + (t === type ? " on" : ""), type: "button", onclick: () => { type = t; render(); nav.focus(chips.querySelector(".on") as HTMLElement); } }, t === "" ? "All" : t === "movie" ? "Movies" : t === "series" ? "Series" : t)
        );
      }
    }
    for (const m of all) if (!type || m.type === type) g.appendChild(card(m, () => push("library", detailPage(m)), { sub: m.releaseInfo }));
  };

  render();
  return { el, resume: render };
}
