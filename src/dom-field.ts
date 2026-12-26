// A text box the remote can reach without popping up the TV keyboard:
// focus lands on the box's frame, and only OK (Enter) puts the cursor in it,
// which opens the TV's own keyboard. Enter or Back on the keyboard leaves it.

import { h, icon } from "./dom";

export function field(opts: { placeholder: string; value?: string; iconName?: string; onChange: (v: string) => void; onType?: (v: string) => void; autofocus?: boolean }): { el: HTMLElement; input: HTMLInputElement } {
  const input = h("input", { class: "field-input", type: "text", placeholder: opts.placeholder, tabindex: "-1", autocomplete: "off", spellcheck: "false" }) as HTMLInputElement;
  input.value = opts.value || "";
  const el = h(
    "div",
    {
      class: "f field",
      tabindex: "0",
      role: "textbox",
      "aria-label": opts.placeholder,
      "data-autofocus": opts.autofocus || null,
      onclick: () => input.focus(),
    },
    opts.iconName ? icon(opts.iconName) : null,
    input
  );
  // The frame's own click handler is what OK triggers (nav.ts clicks the focused item).
  input.addEventListener("change", () => opts.onChange(input.value));
  input.addEventListener("focus", () => el.classList.add("typing"));
  input.addEventListener("blur", () => el.classList.remove("typing"));
  if (opts.onType) {
    let t = 0;
    input.addEventListener("input", () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => opts.onType!(input.value), 450);
    });
  }
  return { el, input };
}
