// Pages, the tab bar, Back and dialogs.

import { button, clear, h, icon } from "./dom";
import * as nav from "./nav";
import { exitApp } from "./platform";
import * as store from "./store";

export interface Page {
  el: HTMLElement;
  /** Called when the page shows again after Back. */
  resume?: () => void;
  /** Called when the page goes away for good. */
  dispose?: () => void;
  /** Page-specific keys (tabs inside the page, page up/down). */
  onAction?: (a: nav.Action) => boolean;
}

export type Tab = "search" | "home" | "discover" | "library" | "addons" | "settings";

interface Entry {
  tab: Tab;
  page: Page;
  focus: HTMLElement | null;
}

const stack: Entry[] = [];
let main: HTMLElement;
let tabBar: HTMLElement;
let clockEl: HTMLElement;
const builders: { [t: string]: () => Page } = {};

export function registerTab(t: Tab, build: () => Page): void {
  builders[t] = build;
}

const TABS: Array<[Tab, string, string]> = [
  ["search", "Search", "search"],
  ["home", "Home", "home"],
  ["discover", "Discover", "discover"],
  ["library", "Library", "library"],
  ["addons", "Add-ons", "addons"],
  ["settings", "Settings", "gear"],
];

export function mount(root: HTMLElement): void {
  clockEl = h("div", { class: "clock" });
  tabBar = h(
    "nav",
    { class: "tabs", "data-row": true },
    TABS.map(([t, label, ic]) =>
      h(
        "button",
        {
          class: "f tab tab-" + t + (t === "search" || t === "settings" ? " tab-icon" : ""),
          type: "button",
          "data-tab": t,
          "aria-label": label,
          onclick: () => openTab(t),
        },
        icon(ic),
        h("span", null, label)
      )
    )
  );
  main = h("main", { class: "pages" });
  root.appendChild(h("header", { class: "top" }, tabBar, clockEl));
  root.appendChild(main);
  setInterval(updateClock, 15000);
  updateClock();
  nav.pushHandler((a) => {
    const top = stack[stack.length - 1];
    if (top && top.page.onAction && top.page.onAction(a)) return true;
    if (a === "back") {
      back();
      return true;
    }
    if (a === "search") {
      openTab("search");
      return true;
    }
    if (a === "tabprev" || a === "tabnext") {
      const order = TABS.map((t) => t[0]);
      const i = order.indexOf(currentTab());
      openTab(order[(i + (a === "tabnext" ? 1 : order.length - 1)) % order.length]);
      return true;
    }
    return false;
  });
}

function updateClock(): void {
  const on = store.settings().clock;
  clockEl.style.display = on ? "" : "none";
  if (!on) return;
  const d = new Date();
  const two = (n: number) => (n < 10 ? "0" : "") + n;
  clockEl.textContent = two(d.getHours()) + ":" + two(d.getMinutes());
}

export function refreshClock(): void {
  updateClock();
}

export function currentTab(): Tab {
  return stack.length ? stack[stack.length - 1].tab : "home";
}

function markTab(t: Tab): void {
  const list = tabBar.querySelectorAll(".tab");
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as HTMLElement;
    b.classList.toggle("on", b.getAttribute("data-tab") === t);
  }
}

/** A tab starts a fresh stack: Back from it goes Home, then leaves the app. */
export function openTab(t: Tab): void {
  while (stack.length) {
    const e = stack.pop()!;
    if (e.page.dispose) e.page.dispose();
  }
  clear(main);
  if (t !== "home") push("home", builders.home(), true);
  push(t, builders[t]());
}

/** Opens a page on top of the current one (details, See all). */
export function push(tab: Tab, page: Page, hidden = false): void {
  const prev = stack[stack.length - 1];
  if (prev) {
    prev.focus = nav.current();
    prev.page.el.style.display = "none";
  }
  stack.push({ tab, page, focus: null });
  page.el.classList.add("page");
  main.appendChild(page.el);
  if (hidden) {
    page.el.style.display = "none";
    return;
  }
  markTab(tab);
  setTimeout(() => nav.focusFirst(page.el), 0);
}

export function back(): void {
  if (stack.length <= 1) {
    if (stack.length && stack[0].tab !== "home") return openTab("home");
    return exitApp();
  }
  const e = stack.pop()!;
  if (e.page.dispose) e.page.dispose();
  if (e.page.el.parentNode) e.page.el.parentNode.removeChild(e.page.el);
  const top = stack[stack.length - 1];
  top.page.el.style.display = "";
  markTab(top.tab);
  if (top.page.resume) top.page.resume();
  setTimeout(() => (top.focus && document.body.contains(top.focus) ? nav.focus(top.focus) : nav.focusFirst(top.page.el)), 0);
}

/** A list to pick from, shown over the page. Resolves with the index, or -1 on Back. */
export function choose(title: string, options: string[], selected: number): Promise<number> {
  return new Promise((resolve) => {
    const prev = nav.current();
    let off: () => void = () => undefined;
    const close = (i: number) => {
      off();
      nav.popScope();
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (prev) nav.focus(prev);
      resolve(i);
    };
    const list = h(
      "div",
      { class: "choose-list" },
      options.map((o, i) =>
        h(
          "button",
          { class: "f choose-item" + (i === selected ? " on" : ""), type: "button", "data-autofocus": i === selected || null, onclick: () => close(i) },
          h("span", null, o),
          i === selected ? icon("check") : null
        )
      )
    );
    const dlg: HTMLElement = h("div", { class: "dialog", onclick: (e: Event) => e.target === dlg && close(-1) }, h("div", { class: "dialog-box" }, h("h2", null, title), list));
    document.body.appendChild(dlg);
    off = nav.pushHandler((a) => (a === "back" ? (close(-1), true) : false));
    nav.pushScope(dlg);
    setTimeout(() => nav.focusFirst(dlg), 0);
  });
}

/** A yes/no question. */
export function confirmBox(title: string, text: string, yes: string): Promise<boolean> {
  return new Promise((resolve) => {
    const prev = nav.current();
    let off: () => void = () => undefined;
    const close = (v: boolean) => {
      off();
      nav.popScope();
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (prev) nav.focus(prev);
      resolve(v);
    };
    const dlg = h(
      "div",
      { class: "dialog" },
      h(
        "div",
        { class: "dialog-box" },
        h("h2", null, title),
        h("p", { class: "muted" }, text),
        h("div", { class: "dialog-buttons", "data-row": true }, button(yes, () => close(true), { cls: "primary" }), button("Cancel", () => close(false), { autofocus: true }))
      )
    );
    document.body.appendChild(dlg);
    off = nav.pushHandler((a) => (a === "back" ? (close(false), true) : false));
    nav.pushScope(dlg);
    setTimeout(() => nav.focusFirst(dlg), 0);
  });
}
