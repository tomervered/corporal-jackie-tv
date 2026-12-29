// Start-up: palette and size, the remote, the tabs, then the default add-ons.

import * as addons from "./addons";
import * as engine from "./engine";
import { mount, openTab, registerTab } from "./app";
import * as nav from "./nav";
import { addonsPage } from "./pages/addons-page";
import { discoverPage } from "./pages/discover";
import { homePage } from "./pages/home";
import { libraryPage } from "./pages/library";
import { searchPage } from "./pages/search";
import { settingsPage } from "./pages/settings";
import { applyScale, setUp } from "./platform";
import * as store from "./store";
import { applyPalette } from "./theme";

function boot(): void {
  const s = store.settings();
  applyPalette(s.palette);
  applyScale(s.uiSize);
  window.addEventListener("resize", () => applyScale(store.settings().uiSize));
  setUp();
  engine.start();
  registerTab("home", homePage);
  registerTab("discover", discoverPage);
  registerTab("search", searchPage);
  registerTab("library", libraryPage);
  registerTab("addons", addonsPage);
  registerTab("settings", settingsPage);
  const root = document.getElementById("app")!;
  mount(root);
  nav.start();
  const splash = document.getElementById("splash");
  addons
    .startUp()
    .catch(() => undefined)
    .then(() => {
      if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
      openTab("home");
    });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
