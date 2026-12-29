// The Stremio add-on protocol as plain functions: read a manifest, build
// request URLs and turn answers into the app's types. No network here, so
// every rule can be unit-tested. Protocol: github.com/Stremio/stremio-addon-sdk
// (docs/protocol.md). Mirrors corporal-jackie src/sources/StremioProtocol.

export interface CatalogExtra {
  name: string;
  isRequired?: boolean;
  options?: string[];
}

export interface Catalog {
  type: string;
  id: string;
  name: string;
  extra: CatalogExtra[];
}

export interface Resource {
  name: string;
  types: string[];
  idPrefixes: string[];
}

export interface Manifest {
  id: string;
  version: string;
  name: string;
  description: string;
  logo: string;
  types: string[];
  idPrefixes: string[];
  resources: Resource[];
  catalogs: Catalog[];
  configurationRequired: boolean;
}

export interface Addon {
  url: string; // the manifest link
  manifest: Manifest;
}

export interface MetaPreview {
  id: string;
  type: string;
  name: string;
  poster: string;
  posterShape: string;
  background: string;
  logo: string;
  description: string;
  releaseInfo: string;
  imdbRating: string;
  genres: string[];
}

export interface Video {
  id: string;
  title: string;
  season: number;
  episode: number;
  thumbnail: string;
  released: string;
  overview: string;
}

export interface MetaDetail extends MetaPreview {
  runtime: string;
  cast: string[];
  director: string[];
  videos: Video[];
}

export interface Stream {
  addonName: string;
  name: string;
  title: string;
  url: string; // web link, empty for torrents
  infoHash: string; // lower-case hex, empty for web links
  fileIdx: number; // -1 = let the server pick
  trackers: string[]; // "tracker:..." / "dht:..." sources
  fileMustInclude: string[];
  needsHeaders: boolean; // the add-on asks for request headers a <video> can't send
  webSeeds?: string[]; // https servers that hold the files (a magnet's ws=)
}

export interface Subtitle {
  id: string;
  url: string;
  lang: string;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
}

function strList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const s = str(x);
    if (s) out.push(s);
  }
  return out;
}

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return isFinite(n) ? n : fallback;
}

/** "stremio://host/x/manifest.json" -> "https://host/x/manifest.json". Empty when not a manifest link. */
export function normalizeManifestUrl(text: string): string {
  let s = text.trim();
  if (s.indexOf("stremio://") === 0) s = "https://" + s.slice("stremio://".length);
  if (!/^https?:\/\/[^/]+\//i.test(s)) return "";
  const path = s.split("?")[0].split("#")[0];
  if (!/\/manifest\.json$/.test(path)) return "";
  return path;
}

export function baseOf(manifestUrl: string): string {
  return manifestUrl.replace(/\/manifest\.json$/, "");
}

/** {base}/{resource}/{type}/{id}.json, or {base}/{resource}/{type}/{id}/{k=v&...}.json */
export function resourceUrl(
  base: string,
  resource: string,
  type: string,
  id: string,
  extras: Array<[string, string]> = []
): string {
  let url = base + "/" + resource + "/" + encodeURIComponent(type) + "/" + encodeURIComponent(id);
  const parts: string[] = [];
  for (const [k, v] of extras) if (v !== "") parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
  if (parts.length) url += "/" + parts.join("&");
  return url + ".json";
}

export function parseManifest(json: any): Manifest | null {
  if (!json || typeof json !== "object") return null;
  const id = str(json.id);
  const name = str(json.name);
  if (!id || !name) return null;
  const types = strList(json.types);
  const idPrefixes = strList(json.idPrefixes);
  const resources: Resource[] = [];
  for (const r of Array.isArray(json.resources) ? json.resources : []) {
    if (typeof r === "string") resources.push({ name: r, types: [], idPrefixes: [] });
    else if (r && typeof r === "object" && str(r.name))
      resources.push({ name: str(r.name), types: strList(r.types), idPrefixes: strList(r.idPrefixes) });
  }
  const catalogs: Catalog[] = [];
  for (const c of Array.isArray(json.catalogs) ? json.catalogs : []) {
    if (!c || !str(c.type) || !str(c.id)) continue;
    const extra: CatalogExtra[] = [];
    for (const e of Array.isArray(c.extra) ? c.extra : []) {
      if (e && str(e.name)) extra.push({ name: str(e.name), isRequired: !!e.isRequired, options: strList(e.options) });
    }
    // Old manifests list extras as extraSupported/extraRequired.
    for (const n of strList(c.extraSupported)) {
      if (!extra.some((e) => e.name === n))
        extra.push({ name: n, isRequired: strList(c.extraRequired).indexOf(n) >= 0, options: [] });
    }
    catalogs.push({ type: str(c.type), id: str(c.id), name: str(c.name) || str(c.id), extra });
  }
  const hints = json.behaviorHints || {};
  return {
    id,
    version: str(json.version),
    name,
    description: str(json.description),
    logo: str(json.logo),
    types,
    idPrefixes,
    resources,
    catalogs,
    configurationRequired: !!hints.configurationRequired,
  };
}

/** Does this add-on answer `resource` for this type and id? */
export function serves(m: Manifest, resource: string, type: string, id: string): boolean {
  for (const r of m.resources) {
    if (r.name !== resource) continue;
    const types = r.types.length ? r.types : m.types;
    const prefixes = r.idPrefixes.length ? r.idPrefixes : m.idPrefixes;
    if (types.length && types.indexOf(type) < 0) continue;
    if (prefixes.length && !prefixes.some((p) => id.indexOf(p) === 0)) continue;
    return true;
  }
  return false;
}

export function catalogExtra(c: Catalog, name: string): CatalogExtra | undefined {
  for (const e of c.extra) if (e.name === name) return e;
  return undefined;
}

/** A list that answers with no filters picked: shown on Home and Discover. */
export function isBrowsable(c: Catalog): boolean {
  return !c.extra.some((e) => e.isRequired);
}

export function isSearchable(c: Catalog): boolean {
  return !!catalogExtra(c, "search") && !c.extra.some((e) => e.isRequired && e.name !== "search");
}

function parsePreview(m: any): MetaPreview | null {
  if (!m || !str(m.id) || !str(m.type)) return null;
  return {
    id: str(m.id),
    type: str(m.type),
    name: str(m.name) || str(m.id),
    poster: str(m.poster),
    posterShape: str(m.posterShape) || "poster",
    background: str(m.background),
    logo: str(m.logo),
    description: str(m.description),
    releaseInfo: str(m.releaseInfo) || (m.year ? str(m.year) : ""),
    imdbRating: str(m.imdbRating),
    genres: strList(m.genres).length ? strList(m.genres) : strList(m.genre),
  };
}

export function parseMetas(json: any): MetaPreview[] {
  const out: MetaPreview[] = [];
  for (const m of json && Array.isArray(json.metas) ? json.metas : []) {
    const p = parsePreview(m);
    if (p) out.push(p);
  }
  return out;
}

export function parseMeta(json: any): MetaDetail | null {
  const m = json && json.meta;
  const p = parsePreview(m);
  if (!p) return null;
  const videos: Video[] = [];
  for (const v of Array.isArray(m.videos) ? m.videos : []) {
    if (!v || !str(v.id)) continue;
    videos.push({
      id: str(v.id),
      title: str(v.title) || str(v.name),
      season: num(v.season, 0),
      episode: num(v.episode !== undefined ? v.episode : v.number, 0),
      thumbnail: str(v.thumbnail),
      released: str(v.released),
      overview: str(v.overview) || str(v.description),
    });
  }
  videos.sort((a, b) => a.season - b.season || a.episode - b.episode);
  const links = Array.isArray(m.links) ? m.links : [];
  const byCategory = (cat: string) =>
    links.filter((l: any) => l && l.category === cat).map((l: any) => str(l.name)).filter((s: string) => s);
  const cast = strList(m.cast).length ? strList(m.cast) : byCategory("Cast");
  const director = strList(m.director).length ? strList(m.director) : byCategory("Directors");
  return { ...p, runtime: str(m.runtime), cast, director, videos };
}

/** Streams the app can play: web links and torrents. YouTube ids and external links are skipped. */
export function parseStreams(json: any, addonName: string): Stream[] {
  const out: Stream[] = [];
  for (const s of json && Array.isArray(json.streams) ? json.streams : []) {
    if (!s) continue;
    const hints = s.behaviorHints || {};
    const proxy = hints.proxyHeaders || {};
    const needsHeaders = !!(proxy.request && Object.keys(proxy.request).length);
    const base = {
      addonName,
      name: str(s.name) || addonName,
      title: str(s.title) || str(s.description),
      fileMustInclude: strList(hints.fileMustInclude),
      needsHeaders,
    };
    const infoHash = str(s.infoHash).toLowerCase();
    if (/^[0-9a-f]{40}$/.test(infoHash)) {
      out.push({
        ...base,
        url: "",
        infoHash,
        fileIdx: num(s.fileIdx, -1),
        trackers: strList(s.sources).filter((x) => x.indexOf("tracker:") === 0 || x.indexOf("dht:") === 0),
      });
    } else if (/^https?:\/\//i.test(str(s.url))) {
      out.push({ ...base, url: str(s.url), infoHash: "", fileIdx: -1, trackers: [] });
    }
  }
  return out;
}

/** A pasted magnet link as a torrent stream; null if it isn't one. */
export function parseMagnet(text: string): { stream: Stream; name: string } | null {
  const t = text.trim();
  if (!/^magnet:\?/i.test(t)) return null;
  let infoHash = "";
  let name = "";
  const trackers: string[] = [];
  const webSeeds: string[] = [];
  for (const pair of t.slice(t.indexOf("?") + 1).split("&")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const key = pair.slice(0, eq).toLowerCase();
    let value = pair.slice(eq + 1);
    try {
      value = decodeURIComponent(value.replace(/\+/g, " "));
    } catch (e) {
      continue;
    }
    if (key === "xt" && /^urn:btih:[0-9a-f]{40}$/i.test(value)) infoHash = value.slice(9).toLowerCase();
    else if (key === "dn") name = value;
    else if (key === "tr" && /^(udp|https?|wss?):\/\//i.test(value)) trackers.push("tracker:" + value);
    else if (key === "ws" && /^https?:\/\//i.test(value)) webSeeds.push(value);
  }
  if (!infoHash) return null;
  return {
    name: name || infoHash,
    stream: { addonName: "Magnet link", name: "Magnet", title: name, url: "", infoHash, fileIdx: -1, trackers, fileMustInclude: [], needsHeaders: false, webSeeds },
  };
}

export function parseSubtitles(json: any): Subtitle[] {
  const out: Subtitle[] = [];
  for (const s of json && Array.isArray(json.subtitles) ? json.subtitles : []) {
    if (s && /^https?:\/\//i.test(str(s.url))) out.push({ id: str(s.id) || str(s.url), url: str(s.url), lang: str(s.lang) });
  }
  return out;
}

/**
 * The link a Stremio-compatible streaming server plays a torrent file at:
 * {server}/{infoHash}/{fileIdx or -1}?tr=...&f=... (stremio-core,
 * src/types/resource/stream.rs). The server fetches the pieces; the TV only
 * plays an ordinary HTTP video.
 */
export function torrentUrl(server: string, s: Stream): string {
  const base = server.replace(/\/+$/, "");
  const q: string[] = [];
  for (const t of s.trackers) q.push("tr=" + encodeURIComponent(t));
  for (const f of s.fileMustInclude) q.push("f=" + encodeURIComponent(f));
  return base + "/" + s.infoHash + "/" + (s.fileIdx >= 0 ? s.fileIdx : -1) + (q.length ? "?" + q.join("&") : "");
}

/** SubRip to WebVTT, so a <track> can show it. */
export function srtToVtt(text: string): string {
  const body = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, "$1.$2");
  return /^WEBVTT/.test(body) ? body : "WEBVTT\n\n" + body;
}
