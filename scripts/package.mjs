// Packages dist/web for the TVs:
//   dist/corporal-jackie_<version>_all.ipk   LG webOS (ares-package from @webos-tools/cli)
//   dist/CorporalJackie-<version>.wgt        Samsung Tizen, signed when the Tizen CLI
//                                            and a certificate profile are set up
//                                            (TIZEN_PROFILE), unsigned otherwise.
// Run after `npm run build`.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const web = join(dist, "web");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
if (!existsSync(join(web, "app.js"))) throw new Error("Run npm run build first.");

function stage(name, extraFiles, drop = []) {
  const dir = join(dist, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync(web, dir, { recursive: true });
  for (const f of drop) rmSync(join(dir, f), { force: true });
  for (const [from, to] of extraFiles) cpSync(from, join(dir, to));
  return dir;
}

// webOS: appinfo.json carries the version; keep it in step with package.json.
const webos = stage("webos", [
  [join(root, "assets", "icon-80.png"), "icon-80.png"],
  [join(root, "assets", "icon-130.png"), "icon-130.png"],
  [join(root, "assets", "splash.png"), "splash.png"],
], ["webtorrent.min.js", "wt-sw.js"]); // LG allows WebRTC only in partner apps
const appinfo = JSON.parse(readFileSync(join(root, "platforms", "webos", "appinfo.json"), "utf8"));
appinfo.version = version;
writeFileSync(join(webos, "appinfo.json"), JSON.stringify(appinfo, null, 2));
const ares = join(root, "node_modules", ".bin", "ares-package");
execFileSync(ares, ["--no-minify", "-o", dist, webos], { stdio: "inherit" });

// Tizen: config.xml carries the version too.
const tizen = stage("tizen", [[join(root, "assets", "icon-512.png"), "icon-512.png"]]);
let config = readFileSync(join(root, "platforms", "tizen", "config.xml"), "utf8").replace(/(<widget[^>]*\bversion=")[^"]*"/, `$1${version}"`);
// TIZEN_HOSTED_URL: the package opens the app from that https address instead
// of its own files. A packaged app runs from file://, where Tizen may refuse
// the service worker that in-app torrents (WebTorrent) need; a hosted one gets it.
const hosted = process.env.TIZEN_HOSTED_URL;
if (hosted) {
  if (!/^https:\/\//.test(hosted)) throw new Error("TIZEN_HOSTED_URL must start with https://");
  config = config.replace('<content src="index.html"/>', `<content src="${hosted}"/>`);
}
writeFileSync(join(tizen, "config.xml"), config);
const wgt = join(dist, `CorporalJackie-${version}.wgt`);
rmSync(wgt, { force: true });
const profile = process.env.TIZEN_PROFILE;
const hasTizen = spawnSync("tizen", ["version"], { stdio: "ignore" }).status === 0;
if (profile && hasTizen) {
  execFileSync("tizen", ["package", "-t", "wgt", "-s", profile, "-o", dist, "--", tizen], { stdio: "inherit" });
  console.log("Signed Tizen package in dist/ (profile " + profile + ").");
} else {
  execFileSync("zip", ["-q", "-r", "-X", wgt, "."], { cwd: tizen, stdio: "inherit" });
  console.log("Unsigned " + wgt + ": sign it with Tizen Studio before installing (see README).");
}
