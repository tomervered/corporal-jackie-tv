// Palettes from the desktop app (corporal-jackie src/ui/Theme.qml).

import { Palette } from "./store";

interface Colors {
  canvas: string;
  panel: string;
  text: string;
  accent: string;
}

export const PALETTES: Array<[Palette, string, Colors]> = [
  ["olive", "Olive", { canvas: "#171b16", panel: "#20251e", text: "#eaeee5", accent: "#a0b583" }],
  ["oled", "OLED black", { canvas: "#000000", panel: "#000000", text: "#e1e6dc", accent: "#96ad78" }],
  ["midnight", "Midnight", { canvas: "#11151d", panel: "#1a2030", text: "#e4e9f2", accent: "#7aa2f7" }],
  ["teal", "Teal", { canvas: "#0e1b1b", panel: "#162627", text: "#e1f0ee", accent: "#52d2bf" }],
  ["ember", "Ember", { canvas: "#1c1411", panel: "#281c18", text: "#f3e8e1", accent: "#f58e4d" }],
  ["bright", "Bright", { canvas: "#f7f8f3", panel: "#ffffff", text: "#222a20", accent: "#526b3d" }],
];

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function applyPalette(p: Palette): void {
  const found = PALETTES.find((x) => x[0] === p) || PALETTES[0];
  const c = found[2];
  const light = luminance(c.canvas) > 0.5;
  const st = document.documentElement.style;
  st.setProperty("--canvas", c.canvas);
  st.setProperty("--panel", p === "oled" ? "#111" : c.panel);
  st.setProperty("--text", c.text);
  st.setProperty("--accent", c.accent);
  st.setProperty("--accent-text", luminance(c.accent) > 0.179 ? "#000" : "#fff");
  st.setProperty("--muted", light ? "rgba(0,0,0,.58)" : "rgba(255,255,255,.6)");
  st.setProperty("--chip", light ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.09)");
  st.setProperty("--focus-bg", light ? "#222" : "#eceee8");
  st.setProperty("--focus-text", light ? "#fff" : "#111");
  document.body.classList.toggle("light", light);
}
