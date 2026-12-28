// Writes dist/corporal-jackie.html: the whole web app in one file (script,
// styles and icon inlined), to open straight from disk or send to someone.
// Run after `npm run build`.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "dist", "web");
const icon = "data:image/png;base64," + readFileSync(join(web, "icon.png")).toString("base64");
const js = readFileSync(join(web, "app.js"), "utf8").replace(/<\/script/gi, "<\\/script");
const css = readFileSync(join(web, "app.css"), "utf8");
let html = readFileSync(join(web, "index.html"), "utf8");
html = html
  .split('<link rel="stylesheet" href="app.css">').join("<style>" + css + "</style>")
  .split('<script src="app.js"></script>').join("<script>" + js + "</script>")
  .split('href="icon.png"').join('href="' + icon + '"')
  .split('src="icon.png"').join('src="' + icon + '"');
const out = join(root, "dist", "corporal-jackie.html");
writeFileSync(out, html);
console.log("Wrote " + out + " (" + Math.round(html.length / 1024) + " KB)");
