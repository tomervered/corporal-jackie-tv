// Small helpers to build the pages without a framework (TV engines are old
// and slow; plain DOM is the lightest thing that runs everywhere).

import { ICONS } from "./icons";
import { MetaPreview } from "./protocol";

type Attrs = { [k: string]: any };
type Child = Node | string | null | undefined | false;

export function h(tag: string, attrs?: Attrs | null, ...children: Array<Child | Child[]>): HTMLElement {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") {
        for (const s in v) (el.style as any)[s] = v[s];
      } else if (k.indexOf("on") === 0 && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: Array<Child | Child[]>): void {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c === null || c === undefined || c === false) continue;
    else el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
}

const SVG = "http://www.w3.org/2000/svg";

export function icon(name: string, cls = "icon"): Element {
  const def = ICONS[name];
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  if (!def) return svg;
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", def[0]);
  if (def[1]) path.setAttribute("fill", "currentColor");
  else {
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.75");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  }
  svg.appendChild(path);
  if (def[2]) {
    const extra = document.createElementNS(SVG, "path");
    extra.setAttribute("d", def[2]);
    extra.setAttribute("fill", "currentColor");
    svg.appendChild(extra);
  }
  return svg;
}

/** A focusable button. Every control the remote can reach has the class "f". */
export function button(label: string, onClick: () => void, opts: { icon?: string; cls?: string; title?: string; autofocus?: boolean } = {}): HTMLElement {
  return h(
    "button",
    {
      class: "f btn " + (opts.cls || ""),
      type: "button",
      title: opts.title || (label ? null : null),
      "aria-label": opts.title || label || null,
      "data-autofocus": opts.autofocus || null,
      onclick: (e: Event) => {
        e.stopPropagation();
        onClick();
      },
    },
    opts.icon ? icon(opts.icon) : null,
    label ? h("span", null, label) : null
  );
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** An image that fades in and stays blank (not broken) when it fails. */
export function img(src: string, cls: string, alt = ""): HTMLElement {
  const el = h("img", { class: cls + " loading", alt, decoding: "async" }) as HTMLImageElement;
  if (!src) {
    el.className = cls + " empty";
    return el;
  }
  el.onload = () => (el.className = cls);
  el.onerror = () => (el.className = cls + " empty");
  el.src = src;
  return el;
}

/** A poster card. Wide cards (Continue Watching, episodes) use shape "landscape". */
export function card(m: MetaPreview, onOpen: () => void, opts: { shape?: string; sub?: string; progress?: number } = {}): HTMLElement {
  const shape = opts.shape || (m.posterShape === "landscape" ? "landscape" : m.posterShape === "square" ? "square" : "poster");
  const art = shape === "landscape" ? m.background || m.poster : m.poster;
  return h(
    "button",
    {
      class: "f card " + shape,
      type: "button",
      "aria-label": m.name,
      onclick: (e: Event) => {
        e.stopPropagation();
        onOpen();
      },
    },
    h(
      "div",
      { class: "art" },
      img(art, "art-img"),
      art ? null : h("div", { class: "art-name" }, m.name),
      opts.progress !== undefined ? h("div", { class: "bar" }, h("div", { style: { width: Math.round(opts.progress * 100) + "%" } })) : null
    ),
    h("div", { class: "card-title" }, m.name),
    opts.sub ? h("div", { class: "card-sub" }, opts.sub) : null
  );
}

export function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) s = 0;
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const two = (n: number) => (n < 10 ? "0" : "") + n;
  return hh ? hh + ":" + two(mm) + ":" + two(ss) : mm + ":" + two(ss);
}

export function toast(text: string): void {
  const el = h("div", { class: "toast" }, text);
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("show"), 10);
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.parentNode && el.parentNode.removeChild(el), 400);
  }, 3200);
}
