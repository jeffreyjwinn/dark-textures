import { buildCss, buildTheme, isActive, sanitizeConfig, textureFile } from "./lib/theme.js";

/** Read the saved settings and apply them. */
async function refresh() {
  const saved = (await browser.storage.local.get("config")).config;
  // Betterbird deletes the storage of a removed add-on. After a reinstall, go on
  // from the copy kept in the profile.
  const config = sanitizeConfig(saved ?? (await browser.darkTextures.loadCopy()));
  if (!saved) {
    // Fires storage.onChanged, which applies the result.
    await browser.storage.local.set({ config });
    return;
  }
  const { name, svg } = textureFile(config) ?? {};
  await browser.darkTextures.apply(buildCss(config), config, name ? { name, svg } : null);
  if (isActive(config, await browser.darkTextures.isSystemDark())) {
    await browser.theme.update(buildTheme(config));
  } else {
    await browser.theme.reset();
  }
}

// One at a time, and only the newest of the changes made in the meantime.
let running = null;
let again = false;
async function scheduleRefresh() {
  again = true;
  running ??= (async () => {
    while (again) {
      again = false;
      await refresh().catch(console.error);
    }
    running = null;
  })();
}

browser.storage.onChanged.addListener((changes, area) => {
  if (area == "local" && changes.config) {
    scheduleRefresh();
  }
});
browser.darkTextures.onSystemChanged.addListener(scheduleRefresh);

browser.menus.create({ id: "settings", title: "Dark Textures…", contexts: ["tools_menu"] });
browser.menus.onClicked.addListener(() => browser.runtime.openOptionsPage());

scheduleRefresh();
