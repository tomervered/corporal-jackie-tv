// Builds the web app into dist/web: one script, one style sheet, the page
// and its icons. --watch rebuilds on change, --serve serves dist/web on :8080.
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist", "web");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const watch = process.argv.includes("--watch");
const serve = process.argv.includes("--serve");

// Chromium 53 = webOS 4 (2018 LG TVs); Tizen 4 (2018 Samsung TVs) is Chromium 56.
const target = ["chrome53"];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const copy = () => {
  cpSync(join(root, "src", "index.html"), join(out, "index.html"));
  for (const f of ["icon.png"]) cpSync(join(root, "assets", f), join(out, f));
  // WebTorrent (in-page torrents) and its service worker, loaded only when a torrent plays.
  const wt = join(root, "node_modules", "webtorrent", "dist");
  cpSync(join(wt, "webtorrent.min.js"), join(out, "webtorrent.min.js"));
  cpSync(join(wt, "sw.min.js"), join(out, "wt-sw.js"));
};
copy();

const options = {
  entryPoints: { app: join(root, "src", "main.ts"), "app.css": join(root, "src", "app.css") },
  outdir: out,
  bundle: true,
  minify: !watch,
  sourcemap: watch,
  target,
  format: "iife",
  define: { __VERSION__: JSON.stringify(pkg.version) },
  logLevel: "info",
  entryNames: "[name]",
};
// esbuild names a CSS entry "app.css.css"; build it on its own instead.
delete options.entryPoints["app.css"];
const cssOptions = { entryPoints: [join(root, "src", "app.css")], outfile: join(out, "app.css"), bundle: true, minify: !watch, target, logLevel: "info" };

if (watch) {
  const js = await esbuild.context(options);
  const css = await esbuild.context(cssOptions);
  await js.watch();
  await css.watch();
  if (serve) {
    const { port } = await js.serve({ servedir: out, port: 8080, host: "0.0.0.0" });
    console.log("Serving http://localhost:" + port);
  }
} else {
  await esbuild.build(options);
  await esbuild.build(cssOptions);
}
