// The torrent engine that comes with the app on LG TVs (the webOS edition,
// repo corporal-jackie-webos): a native program, started by the app's own
// webOS service, that speaks the Stremio streaming-server API on 127.0.0.1.
// The app asks the service to start it and keeps that request open: when the
// app closes, the request ends and the service stops the engine.

import * as store from "./store";
import { platform } from "./platform";

const SERVICE = "luna://com.corporaljackie.tv.engine/";

let builtIn = ""; // the engine's address once it has answered
let bridge: any = null; // kept, or the subscription (and the engine) would end

/** The streaming server torrents go to: the one typed in Settings, else the app's own engine, else none. */
export function server(): string {
  return store.settings().streamingServer || builtIn;
}

/** True when this app has its own engine running. */
export function hasBuiltIn(): boolean {
  return !!builtIn;
}

/** Starts the app's engine where there is one (the webOS edition); does nothing elsewhere. */
export function start(): void {
  const w = window as any;
  if (platform() !== "webos" || typeof w.PalmServiceBridge !== "function" || bridge) return;
  try {
    bridge = new w.PalmServiceBridge();
  } catch (e) {
    return;
  }
  bridge.onservicecallback = (text: string) => {
    let msg: any;
    try {
      msg = JSON.parse(text);
    } catch (e) {
      return;
    }
    if (msg && msg.returnValue && typeof msg.port === "number") {
      builtIn = "http://127.0.0.1:" + msg.port;
    } else if (msg && msg.returnValue === false) {
      // No such service (the plain web app) or the engine failed to start.
      builtIn = "";
    }
  };
  const s = store.settings();
  bridge.call(SERVICE + "start", JSON.stringify({ subscribe: true, upload: s.uploadToPeers }));
}

/** Tells the running engine to upload or not (the Settings switch). */
export function setUpload(on: boolean): void {
  if (!builtIn) return;
  const xhr = new XMLHttpRequest();
  xhr.open("POST", builtIn + "/settings?upload=" + (on ? "1" : "0"));
  xhr.send();
}
