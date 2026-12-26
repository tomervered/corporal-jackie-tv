// Add-ons: install by link, change the order (it decides whose details and
// lists come first), remove.

import * as addons from "../addons";
import { Page, confirmBox } from "../app";
import { button, clear, h, img, toast } from "../dom";
import { field } from "../dom-field";
import * as nav from "../nav";

export function addonsPage(): Page {
  const list = h("div", { class: "addon-list" });
  const box = field({
    placeholder: "Paste an add-on link (…/manifest.json)",
    iconName: "link",
    onChange: (v) => {
      if (!v.trim()) return;
      addons
        .install(v)
        .then((a) => {
          toast("Installed " + a.manifest.name);
          box.input.value = "";
          render();
        })
        .catch((e: Error) => toast(e.message));
    },
  });
  const el = h(
    "div",
    { class: "addons scroll" },
    h("h1", { class: "page-title" }, "Add-ons"),
    h("p", { class: "muted narrow" }, "Add-ons bring lists, details, streams and subtitles. They come from third parties; finding a video through one does not mean it is licensed."),
    h("div", { class: "search-bar" }, box.el),
    list
  );

  const render = () => {
    clear(list);
    const all = addons.installed();
    if (!all.length) list.appendChild(h("p", { class: "muted" }, "No add-ons installed."));
    all.forEach((a, i) => {
      const id = a.manifest.id;
      const res = a.manifest.resources.map((r) => r.name).join(", ");
      list.appendChild(
        h(
          "div",
          { class: "addon", "data-row": true },
          img(a.manifest.logo, "addon-logo"),
          h("div", { class: "addon-text" }, h("div", { class: "addon-name" }, a.manifest.name, h("span", { class: "muted" }, " " + a.manifest.version)), h("div", { class: "muted addon-desc" }, a.manifest.description || res)),
          i > 0 ? button("", () => { addons.move(id, -1); render(); focusIn(id, "up"); }, { icon: "up", cls: "round up", title: "Move up" }) : null,
          i < all.length - 1 ? button("", () => { addons.move(id, 1); render(); focusIn(id, "down"); }, { icon: "down", cls: "round down", title: "Move down" }) : null,
          button("", () => confirmBox("Remove " + a.manifest.name + "?", "Its lists and streams go away until you install it again.", "Remove").then((yes) => { if (yes) { addons.remove(id); render(); nav.focusFirst(list); } }), { icon: "trash", cls: "round", title: "Remove" })
        )
      );
      (list.lastChild as HTMLElement).setAttribute("data-id", id);
    });
  };

  const focusIn = (id: string, cls: string) => {
    const row = list.querySelector('[data-id="' + id + '"]') as HTMLElement | null;
    if (row) nav.focus((row.querySelector("." + cls) || row.querySelector(".f")) as HTMLElement);
  };

  render();
  return { el };
}
