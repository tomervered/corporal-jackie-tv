// Everything the app keeps lives in this device's localStorage: add-ons,
// library, watch progress and settings. Nothing is sent anywhere.

import { Addon, MetaPreview, Stream } from "./protocol";

export const WIKIMAZE_URL = "https://wikimaze-seven.vercel.app/manifest.json";
export const PUBLIC_DOMAIN_URL = "https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json";
export const DEFAULT_ADDONS = [WIKIMAZE_URL, PUBLIC_DOMAIN_URL];

export type Palette = "olive" | "oled" | "bright" | "midnight" | "teal" | "ember";
export type UiSize = "auto" | "small" | "normal" | "tv";

export interface Settings {
  palette: Palette;
  uiSize: UiSize;
  clock: boolean;
  keepHistory: boolean;
  playTorrents: boolean; // off until the person turns it on
  streamingServer: string; // a Stremio-compatible streaming server
  subtitleLang: string; // ISO 639-2, "" = off
  firstRunDone: boolean;
}

export interface Progress {
  meta: MetaPreview;
  videoId: string; // the episode id for series, the meta id for movies
  label: string; // "S1 E3" for episodes
  position: number;
  duration: number;
  watched: boolean;
  updated: number;
  stream?: Stream; // what played last, so Resume can start it again
}

const KEY = "cj.";

function read<T>(name: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(KEY + name);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (e) {
    return fallback;
  }
}

function write(name: string, value: unknown): void {
  try {
    window.localStorage.setItem(KEY + name, JSON.stringify(value));
  } catch (e) {
    // Full or blocked storage: keep working without saving.
  }
}

export function defaultServer(): string {
  // In a desktop browser the server usually runs on the same computer
  // (Stremio's desktop app or stremio-service). On a TV there is no good
  // guess: the person types their computer's address.
  return isTv() ? "" : "http://127.0.0.1:11470";
}

export function isTv(): boolean {
  const w = window as any;
  return !!(w.PalmSystem || w.webOS || w.tizen) || /Web0S|webOS|Tizen|SMART-TV/i.test(navigator.userAgent);
}

const defaults: Settings = {
  palette: "olive",
  uiSize: "auto",
  clock: false,
  keepHistory: true,
  playTorrents: false,
  streamingServer: "",
  subtitleLang: "",
  firstRunDone: false,
};

let settingsCache: Settings | null = null;

export function settings(): Settings {
  if (!settingsCache) {
    const saved = read<Partial<Settings>>("settings", {});
    settingsCache = Object.assign({}, defaults, { streamingServer: defaultServer() }, saved);
  }
  return settingsCache!;
}

export function saveSettings(patch: Partial<Settings>): Settings {
  settingsCache = Object.assign({}, settings(), patch);
  write("settings", settingsCache);
  return settingsCache;
}

export function addons(): Addon[] {
  return read<Addon[]>("addons", []);
}

export function saveAddons(list: Addon[]): void {
  write("addons", list);
}

export function addonsInitialised(): boolean {
  return read<boolean>("addonsInitialised", false);
}

export function markAddonsInitialised(): void {
  write("addonsInitialised", true);
}

export function library(): MetaPreview[] {
  return read<MetaPreview[]>("library", []);
}

export function inLibrary(id: string): boolean {
  return library().some((m) => m.id === id);
}

export function toggleLibrary(meta: MetaPreview): boolean {
  const list = library();
  const i = list.findIndex((m) => m.id === meta.id);
  if (i >= 0) list.splice(i, 1);
  else list.unshift(slim(meta));
  write("library", list);
  return i < 0;
}

/** Only what the cards need, so storage stays small. */
export function slim(m: MetaPreview): MetaPreview {
  return {
    id: m.id,
    type: m.type,
    name: m.name,
    poster: m.poster,
    posterShape: m.posterShape,
    background: m.background,
    logo: m.logo,
    description: m.description.slice(0, 400),
    releaseInfo: m.releaseInfo,
    imdbRating: m.imdbRating,
    genres: m.genres.slice(0, 4),
  };
}

export function history(): Progress[] {
  return read<Progress[]>("history", []);
}

export function progressFor(videoId: string): Progress | undefined {
  return history().find((p) => p.videoId === videoId);
}

/** The newest entry per title, unfinished first: Continue Watching. */
export function continueWatching(): Progress[] {
  const seen: { [id: string]: boolean } = {};
  const out: Progress[] = [];
  for (const p of history().sort((a, b) => b.updated - a.updated)) {
    if (seen[p.meta.id]) continue;
    seen[p.meta.id] = true;
    if (!p.watched) out.push(p);
  }
  return out;
}

export function saveProgress(p: Progress): void {
  if (!settings().keepHistory) return;
  const list = history().filter((x) => x.videoId !== p.videoId);
  list.unshift(Object.assign({}, p, { meta: slim(p.meta) }));
  write("history", list.slice(0, 500));
}

export function setWatched(meta: MetaPreview, videoId: string, label: string, watched: boolean): void {
  const old = progressFor(videoId);
  const p: Progress = old
    ? Object.assign({}, old, { watched, updated: Date.now() })
    : { meta, videoId, label, position: 0, duration: 0, watched, updated: Date.now() };
  const list = history().filter((x) => x.videoId !== videoId);
  list.unshift(Object.assign({}, p, { meta: slim(p.meta) }));
  write("history", list.slice(0, 500));
}

export function clearHistory(): void {
  write("history", []);
}
