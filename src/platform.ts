// What differs between a browser, an LG webOS TV and a Samsung Tizen TV.

export type Platform = "webos" | "tizen" | "browser";

export function platform(): Platform {
  const w = window as any;
  if (w.tizen) return "tizen";
  if (w.PalmSystem || w.webOS || /Web0S|webOS/i.test(navigator.userAgent)) return "webos";
  return "browser";
}

/** Tizen sends only arrows, OK and Back until an app asks for the media keys. */
export function setUp(): void {
  const w = window as any;
  if (platform() === "tizen" && w.tizen && w.tizen.tvinputdevice) {
    const keys = ["MediaPlayPause", "MediaPlay", "MediaPause", "MediaFastForward", "MediaRewind", "MediaStop"];
    for (const k of keys) {
      try {
        w.tizen.tvinputdevice.registerKey(k);
      } catch (e) {
        // This TV has no such key.
      }
    }
  }
}

/** Back on the first page leaves the app, the way TV apps are expected to. */
export function exitApp(): void {
  const w = window as any;
  if (platform() === "tizen") {
    try {
      w.tizen.application.getCurrentApplication().exit();
      return;
    } catch (e) {
      // Fall through.
    }
  }
  if (platform() === "webos") {
    if (w.webOS && w.webOS.platformBack) return w.webOS.platformBack();
    if (w.PalmSystem && w.PalmSystem.platformBack) return w.PalmSystem.platformBack();
    window.close();
  }
  // A browser tab stays open.
}

/** Size of the interface: TV pages scale with the screen, like the desktop TV mode. */
export function applyScale(size: string): void {
  const wv = window.innerWidth;
  const hv = window.innerHeight;
  let px: number;
  if (size === "small") px = 14;
  else if (size === "normal") px = 16;
  else if (size === "tv") px = Math.max(12, Math.min(wv / 1280, hv / 720) * 16);
  else px = wv <= 700 ? 15 : Math.max(13, Math.min(wv / 1280, hv / 720) * 16);
  document.documentElement.style.fontSize = px.toFixed(2) + "px";
  document.documentElement.className = wv <= 700 ? "phone" : "wide";
}
