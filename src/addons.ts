// Talks to the installed add-ons over HTTP. Requests go straight from the
// device to each add-on; the app sends no cookies and no identifiers.

import {
  Addon,
  Catalog,
  MetaDetail,
  MetaPreview,
  Stream,
  Subtitle,
  baseOf,
  normalizeManifestUrl,
  parseManifest,
  parseMeta,
  parseMetas,
  parseStreams,
  parseSubtitles,
  resourceUrl,
  serves,
} from "./protocol";
import * as store from "./store";

const TIMEOUT_MS = 15000;

export function getJson(url: string, timeout = TIMEOUT_MS): Promise<any> {
  return new Promise((resolve, reject) => {
    // XMLHttpRequest rather than fetch: it has a timeout and works the same
    // on every TV engine back to webOS 4 and Tizen 4.
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.timeout = timeout;
    xhr.withCredentials = false;
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error("HTTP " + xhr.status));
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch (e) {
        reject(new Error("Not JSON"));
      }
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.ontimeout = () => reject(new Error("Timed out"));
    xhr.send();
  });
}

export function getText(url: string, timeout = TIMEOUT_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.timeout = timeout;
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new Error("HTTP " + xhr.status)));
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.ontimeout = () => reject(new Error("Timed out"));
    xhr.send();
  });
}

export async function fetchAddon(text: string): Promise<Addon> {
  const url = normalizeManifestUrl(text);
  if (!url) throw new Error("That is not an add-on link. It should end in /manifest.json.");
  const manifest = parseManifest(await getJson(url));
  if (!manifest) throw new Error("That link did not answer with an add-on manifest.");
  if (manifest.configurationRequired) throw new Error("This add-on must be set up on its own web page first.");
  return { url, manifest };
}

export function installed(): Addon[] {
  return store.addons();
}

export async function install(text: string): Promise<Addon> {
  const addon = await fetchAddon(text);
  const list = store.addons().filter((a) => a.manifest.id !== addon.manifest.id);
  list.push(addon);
  store.saveAddons(list);
  return addon;
}

export function remove(id: string): void {
  store.saveAddons(store.addons().filter((a) => a.manifest.id !== id));
}

export function move(id: string, by: number): void {
  const list = store.addons();
  const i = list.findIndex((a) => a.manifest.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  const [a] = list.splice(i, 1);
  list.splice(j, 0, a);
  store.saveAddons(list);
}

/** First run: install the two default add-ons. Refreshes saved manifests afterwards. */
export async function startUp(): Promise<void> {
  if (!store.addonsInitialised()) {
    const got = await Promise.all(store.DEFAULT_ADDONS.map((u) => fetchAddon(u).catch(() => null)));
    const list = got.filter((a): a is Addon => !!a);
    if (list.length) {
      store.saveAddons(list);
      store.markAddonsInitialised();
    }
    return;
  }
  // Newer manifests bring new lists next time; failures keep the saved copy.
  // Not awaited, so the app opens at once.
  const list = store.addons();
  Promise.all(list.map((a) => fetchAddon(a.url).catch(() => a))).then((fresh) => {
    // Keep add-ons installed or removed meanwhile as they are.
    const now = store.addons();
    store.saveAddons(now.map((a) => fresh.find((f) => f.manifest.id === a.manifest.id) || a));
  });
}

export interface CatalogRef {
  addon: Addon;
  catalog: Catalog;
}

export function catalogUrl(ref: CatalogRef, extras: Array<[string, string]> = []): string {
  return resourceUrl(baseOf(ref.addon.url), "catalog", ref.catalog.type, ref.catalog.id, extras);
}

const catalogCache: { [url: string]: Promise<MetaPreview[]> } = {};

export function catalog(ref: CatalogRef, extras: Array<[string, string]> = []): Promise<MetaPreview[]> {
  const url = catalogUrl(ref, extras);
  if (!catalogCache[url]) {
    catalogCache[url] = getJson(url).then(parseMetas);
    catalogCache[url].catch(() => delete catalogCache[url]);
  }
  return catalogCache[url];
}

/** The first add-on that has details for this id wins, in the person's add-on order. */
export async function meta(type: string, id: string): Promise<MetaDetail | null> {
  for (const a of installed()) {
    if (!serves(a.manifest, "meta", type, id)) continue;
    try {
      const m = parseMeta(await getJson(resourceUrl(baseOf(a.url), "meta", type, id)));
      if (m) return m;
    } catch (e) {
      // Next add-on.
    }
  }
  return null;
}

export interface StreamGroup {
  addon: Addon;
  streams: Stream[];
  error: string;
}

/** Asks every add-on with streams for this video. `onGroup` fires as each answers. */
export function streams(type: string, id: string, onGroup: (g: StreamGroup) => void): Promise<void> {
  const asks = installed()
    .filter((a) => serves(a.manifest, "stream", type, id))
    .map((a) =>
      getJson(resourceUrl(baseOf(a.url), "stream", type, id))
        .then((json) => onGroup({ addon: a, streams: parseStreams(json, a.manifest.name), error: "" }))
        .catch((e: Error) => onGroup({ addon: a, streams: [], error: e.message }))
    );
  return Promise.all(asks).then(() => undefined);
}

export function hasStreamAddons(type: string, id: string): boolean {
  return installed().some((a) => serves(a.manifest, "stream", type, id));
}

export async function subtitles(type: string, id: string): Promise<Subtitle[]> {
  const asks = installed()
    .filter((a) => serves(a.manifest, "subtitles", type, id))
    .map((a) =>
      getJson(resourceUrl(baseOf(a.url), "subtitles", type, id))
        .then(parseSubtitles)
        .catch(() => [] as Subtitle[])
    );
  const all = await Promise.all(asks);
  return ([] as Subtitle[]).concat(...all);
}

export interface SearchRow {
  ref: CatalogRef;
  items: MetaPreview[];
}
