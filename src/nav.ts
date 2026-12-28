// Focus moves with the arrow keys of a TV remote, a keyboard or a gamepad.
// Anything with the class "f" can take focus. Arrows pick the nearest
// focusable item in that direction; a row (data-row) remembers the item
// that had focus last, so coming back to a row lands where you left it.

export type Action = "up" | "down" | "left" | "right" | "ok" | "back" | "stop" | "playpause" | "play" | "pause" | "ff" | "rw" | "pageup" | "pagedown" | "search" | "tabprev" | "tabnext";

type Handler = (a: Action, e?: KeyboardEvent) => boolean; // true = handled

const handlers: Handler[] = [];

/** The newest handler sees each action first (the player, a dialog, then the page). */
export function pushHandler(h: Handler): () => void {
  handlers.push(h);
  return () => {
    const i = handlers.lastIndexOf(h);
    if (i >= 0) handlers.splice(i, 1);
  };
}

let scopeEl: HTMLElement | null = null;
const scopeStack: Array<HTMLElement | null> = [];

/** Keeps focus inside `el` (a dialog or the player) until popScope. */
export function pushScope(el: HTMLElement): void {
  scopeStack.push(scopeEl);
  scopeEl = el;
}

export function popScope(): void {
  scopeEl = scopeStack.length ? scopeStack.pop()! : null;
}

function scopeRoot(): HTMLElement {
  return scopeEl || (document.getElementById("app") as HTMLElement);
}

export function current(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  return a && a.classList && a.classList.contains("f") && scopeRoot().contains(a) ? a : null;
}

function visible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function candidates(): HTMLElement[] {
  const list = scopeRoot().querySelectorAll(".f");
  const out: HTMLElement[] = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i] as HTMLElement;
    if (!(el as any).disabled && visible(el)) out.push(el);
  }
  return out;
}

export function focus(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.focus();
  const row = el.closest("[data-row]") as HTMLElement | null;
  if (row) (row as any)._last = el;
  reveal(el);
}

/** Scrolls rows and pages so the focused item is in view, on every TV engine. */
export function reveal(el: HTMLElement): void {
  let p = el.parentElement;
  while (p) {
    const style = getComputedStyle(p);
    const r = el.getBoundingClientRect();
    const pr = p.getBoundingClientRect();
    if ((style.overflowX === "auto" || style.overflowX === "scroll" || style.overflowX === "hidden") && p.scrollWidth > p.clientWidth) {
      const pad = pr.width * 0.08;
      if (r.left < pr.left + pad) p.scrollLeft -= pr.left + pad - r.left;
      else if (r.right > pr.right - pad) p.scrollLeft += r.right - (pr.right - pad);
    }
    if ((style.overflowY === "auto" || style.overflowY === "scroll") && p.scrollHeight > p.clientHeight) {
      const pad = Math.min(pr.height * 0.15, 120);
      if (r.top < pr.top + pad) p.scrollTop -= pr.top + pad - r.top;
      else if (r.bottom > pr.bottom - pad) p.scrollTop += r.bottom - (pr.bottom - pad);
    }
    p = p.parentElement;
  }
}

export function focusFirst(root?: HTMLElement): void {
  const el = (root || scopeRoot()).querySelector(".f[data-autofocus]") as HTMLElement | null;
  if (el && visible(el)) return focus(el);
  const all = candidates().filter((c) => !root || root.contains(c));
  focus(all[0]);
}

/** Nearest item in a direction: distance along the way plus twice the sideways offset. */
export function pick(from: DOMRect, dir: "up" | "down" | "left" | "right", rects: DOMRect[]): number {
  let best = -1;
  let bestScore = Infinity;
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let along: number, side: number;
    if (dir === "left") {
      along = from.left - r.right;
      if (cx >= fx - 1) continue;
      side = Math.max(0, Math.max(r.top - from.bottom, from.top - r.bottom));
    } else if (dir === "right") {
      along = r.left - from.right;
      if (cx <= fx + 1) continue;
      side = Math.max(0, Math.max(r.top - from.bottom, from.top - r.bottom));
    } else if (dir === "up") {
      along = from.top - r.bottom;
      if (cy >= fy - 1) continue;
      side = Math.abs(cx - fx);
    } else {
      along = r.top - from.bottom;
      if (cy <= fy + 1) continue;
      side = Math.abs(cx - fx);
    }
    const score = Math.max(along, 0) + side * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function move(dir: "up" | "down" | "left" | "right"): boolean {
  const cur = current();
  if (!cur) {
    focusFirst();
    return true;
  }
  const curRow = cur.closest("[data-row]");
  let all = candidates().filter((c) => c !== cur);
  // Left and right stay inside a row when the row has more.
  if (curRow && (dir === "left" || dir === "right")) {
    const same = all.filter((c) => curRow.contains(c));
    const i = pick(cur.getBoundingClientRect(), dir, same.map((c) => c.getBoundingClientRect()));
    if (i >= 0) {
      focus(same[i]);
      return true;
    }
    if (curRow.hasAttribute("data-row-closed")) return true;
  }
  const i = pick(cur.getBoundingClientRect(), dir, all.map((c) => c.getBoundingClientRect()));
  if (i < 0) return false;
  let target = all[i];
  const row = target.closest("[data-row]") as HTMLElement | null;
  if (row && row !== curRow && (dir === "up" || dir === "down")) {
    const last = (row as any)._last as HTMLElement | undefined;
    if (last && row.contains(last) && visible(last)) target = last;
  }
  focus(target);
  return true;
}

function dispatch(a: Action, e?: KeyboardEvent): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i](a, e)) return true;
  if (a === "up" || a === "down" || a === "left" || a === "right") return move(a);
  if (a === "ok") {
    const cur = current();
    if (cur) {
      cur.click();
      return true;
    }
  }
  return false;
}

// Remote and keyboard codes. webOS Back = 461, Tizen Back = 10009.
const KEYS: { [code: number]: Action } = {
  37: "left",
  38: "up",
  39: "right",
  40: "down",
  13: "ok",
  461: "back",
  10009: "back",
  27: "back",
  8: "back",
  415: "play",
  19: "pause",
  10252: "playpause",
  179: "playpause",
  417: "ff",
  412: "rw",
  413: "stop",
  33: "pageup",
  34: "pagedown",
};

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
}

export function start(): void {
  document.addEventListener(
    "keydown",
    (e) => {
      let a = KEYS[e.keyCode];
      if (isTyping(e)) {
        // While typing, only Back/Escape/OK leave the box; letters and
        // Backspace stay with the text box.
        if (e.keyCode === 8 || (e.keyCode >= 37 && e.keyCode <= 40)) return;
        if (e.keyCode === 13 || e.keyCode === 27 || e.keyCode === 461 || e.keyCode === 10009) {
          (e.target as HTMLElement).blur();
          if (e.keyCode === 13) (e.target as HTMLInputElement).dispatchEvent(new Event("change"));
          const wrap = (e.target as HTMLElement).closest(".f") as HTMLElement | null;
          if (wrap) wrap.focus();
          e.preventDefault();
          return;
        }
        return;
      }
      if (!a && e.key === "/") a = "search";
      if (!a && e.key === " ") a = "playpause";
      if (!a) return;
      if (dispatch(a, e)) e.preventDefault();
    },
    true
  );
  // Mouse: hovering moves focus too, so mouse and remote never disagree.
  document.addEventListener("mouseover", (e) => {
    const el = (e.target as HTMLElement).closest && ((e.target as HTMLElement).closest(".f") as HTMLElement | null);
    if (el && el !== document.activeElement && scopeRoot().contains(el)) el.focus();
  });
  startGamepad();
}

// Gamepad (browser Gamepad API): A ok, B back, Y search, LB/RB tabs,
// LT/RT page, D-pad and left stick move. Repeats while held.
function startGamepad(): void {
  if (!navigator.getGamepads) return;
  const map: Array<[number, Action]> = [
    [0, "ok"],
    [1, "back"],
    [3, "search"],
    [4, "tabprev"],
    [5, "tabnext"],
    [6, "pageup"],
    [7, "pagedown"],
    [9, "playpause"],
    [12, "up"],
    [13, "down"],
    [14, "left"],
    [15, "right"],
  ];
  const held: { [k: string]: number } = {};
  const tick = () => {
    const pads = navigator.getGamepads();
    const now = Date.now();
    const down: { [k: string]: boolean } = {};
    for (let p = 0; p < pads.length; p++) {
      const pad = pads[p];
      if (!pad) continue;
      for (const [b, a] of map) if (pad.buttons[b] && pad.buttons[b].pressed) down[a] = true;
      const x = pad.axes[0] || 0;
      const y = pad.axes[1] || 0;
      if (x < -0.6) down.left = true;
      if (x > 0.6) down.right = true;
      if (y < -0.6) down.up = true;
      if (y > 0.6) down.down = true;
    }
    for (const k in down) {
      if (held[k] === undefined) {
        held[k] = now + 400;
        dispatch(k as Action);
      } else if (now >= held[k] && /up|down|left|right/.test(k)) {
        held[k] = now + 90;
        dispatch(k as Action);
      }
    }
    for (const k in held) if (!down[k]) delete held[k];
    window.requestAnimationFrame(tick);
  };
  window.addEventListener("gamepadconnected", () => {
    if (!(window as any)._cjPad) {
      (window as any)._cjPad = true;
      window.requestAnimationFrame(tick);
    }
  });
}
