/* global ExtensionCommon, Services, Cc, Ci, IOUtils, PathUtils */
"use strict";

/**
 * Registers one style sheet with the program. The sheet itself limits its rules
 * to the program's own pages (see lib/theme.js), so it never touches a message.
 *
 * The texture is a file in the profile, with an address of the kind that all of
 * the program's windows accept images from.
 *
 * The last sheet is kept in the profile and loaded at startup, before the
 * add-on's background page runs, so that windows do not open in other colors.
 */

const COPY_FILE = "dark-textures.json";
const TEXTURE_FOLDER = "dark-textures";
const SYSTEM_CHANGED = "look-and-feel-changed";
const styleSheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
  Ci.nsIStyleSheetService
);

const texturePath = (...name) => PathUtils.join(PathUtils.profileDir, TEXTURE_FOLDER, ...name);
const copyPath = () => PathUtils.join(PathUtils.profileDir, COPY_FILE);

async function readCopy() {
  try {
    return await IOUtils.readJSON(copyPath());
  } catch (error) {
    if (error.name != "NotFoundError") {
      console.error(error);
    }
    return null;
  }
}

this.darkTextures = class extends ExtensionCommon.ExtensionAPI {
  sheet = null;
  applied = false;
  closed = false;
  chrome = null;

  onStartup() {
    this.registerFolder();
    readCopy().then(copy => {
      // The background page may have been first.
      if (typeof copy?.css == "string" && !this.applied) {
        this.setSheet(copy.css);
      }
    }).catch(console.error);
  }

  onShutdown(isAppShutdown) {
    this.closed = true;
    if (isAppShutdown) {
      return;
    }
    this.setSheet("");
    this.chrome?.destruct();
    this.chrome = null;
    // Without this an updated add-on could run its previous version's code.
    Services.obs.notifyObservers(null, "startupcache-invalidate");
  }

  /** Make the texture folder chrome://dark-textures/content/. */
  registerFolder() {
    this.chrome ??= Cc["@mozilla.org/addons/addon-manager-startup;1"]
      .getService(Ci.amIAddonManagerStartup)
      .registerChrome(Services.io.newURI("manifest.json", null, this.extension.rootURI), [
        ["content", "dark-textures", `${PathUtils.toFileURI(texturePath())}/`],
      ]);
  }

  setSheet(css) {
    const old = this.sheet;
    this.sheet =
      css && !this.closed
        ? Services.io.newURI(`data:text/css;charset=utf-8,${encodeURIComponent(css)}`)
        : null;
    if (old && this.sheet?.equals(old)) {
      return;
    }
    // New before old, so there is no flash in between.
    if (this.sheet) {
      styleSheets.loadAndRegisterSheet(this.sheet, styleSheets.USER_SHEET);
    }
    if (old) {
      styleSheets.unregisterSheet(old, styleSheets.USER_SHEET);
    }
  }

  getAPI(context) {
    return {
      darkTextures: {
        isSystemDark: async () => {
          // There may be no window yet, so ask an invisible page.
          const browser = Services.appShell.createWindowlessBrowser(true);
          try {
            return browser.docShell.domWindow.matchMedia("(-moz-system-dark-theme)").matches;
          } finally {
            browser.close();
          }
        },
        loadCopy: async () => (await readCopy())?.config ?? null,
        apply: async (css, config, texture) => {
          this.applied = true;
          this.registerFolder();
          await IOUtils.makeDirectory(texturePath());
          if (texture) {
            await IOUtils.writeUTF8(texturePath(texture.name), texture.svg);
          }
          this.setSheet(css);
          for (const old of await IOUtils.getChildren(texturePath())) {
            if (PathUtils.filename(old) != texture?.name) {
              await IOUtils.remove(old);
            }
          }
          const path = copyPath();
          await IOUtils.writeJSON(path, { config, css }, { tmpPath: `${path}.tmp` });
        },
        onSystemChanged: new ExtensionCommon.EventManager({
          context,
          name: "darkTextures.onSystemChanged",
          register: fire => {
            const observer = () => fire.async();
            Services.obs.addObserver(observer, SYSTEM_CHANGED);
            return () => Services.obs.removeObserver(observer, SYSTEM_CHANGED);
          },
        }).api(),
      },
    };
  }
};
