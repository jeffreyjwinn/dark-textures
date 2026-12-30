/**
 * The settings model, and the theme and CSS made from it. No browser APIs are
 * used here, so this runs in the background page, the settings page and tests.
 */
import { TEXTURES, textureTile } from "./textures.js";

export const MODES = ["always", "system", "off"];
export const PARTS = ["frame", "folders", "list", "reader"];
export const AREAS = ["frame", "folders", "list", "reader", "compose", "other"];
export const FITS = ["cover", "tile"];

/** Colors and layering to start from: [name, background, text, accent, depth]. */
export const PRESETS = {
  graphite: ["Graphite", "#1b1d21", "#e6e8ec", "#5b9dff", 50],
  midnight: ["Midnight blue", "#121a2b", "#dfe6f5", "#6ea8fe", 55],
  black: ["Black", "#000000", "#d8d8d8", "#4c9aff", 40],
  forest: ["Forest", "#14201a", "#dfeae2", "#5fc48a", 50],
  coffee: ["Coffee", "#231b16", "#efe5da", "#e0a060", 50],
  plum: ["Plum", "#211826", "#ece2f0", "#c58af0", 50],
  slate: ["Slate", "#2a3038", "#eceff3", "#7cc4d8", 50],
};

const HEX = /^#[0-9a-f]{6}$/i;
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const MAX_IMAGE = 3_000_000;

const bool = (v, d) => (typeof v == "boolean" ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const hex = (v, d) => (typeof v == "string" && HEX.test(v) ? v.toLowerCase() : d);
const int = (v, min, max, d) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;

export function presetColors(name) {
  const [, background, text, accent, depth] = PRESETS[name];
  return { colors: { background, text, accent }, depth };
}

/** Turn anything, such as an imported file, into complete and safe settings. */
export function sanitizeConfig(raw) {
  const start = presetColors("graphite");
  const c = raw?.colors ?? {};
  const t = raw?.texture ?? {};
  const i = raw?.image;
  const image =
    typeof i?.data == "string" && i.data.length <= MAX_IMAGE && IMAGE.test(i.data)
      ? {
          data: i.data,
          width: int(i.width, 1, 8000, 800),
          height: int(i.height, 1, 8000, 600),
          fit: oneOf(i.fit, FITS, "cover"),
        }
      : null;
  const kind = oneOf(t.kind, ["none", "image", ...Object.keys(TEXTURES)], "grain");
  return {
    version: 1,
    mode: oneOf(raw?.mode, MODES, "always"),
    colors: Object.fromEntries(
      Object.entries(start.colors).map(([name, d]) => [name, hex(c[name], d)])
    ),
    depth: int(raw?.depth, 0, 100, start.depth),
    borders: int(raw?.borders, 0, 100, 35),
    /** Colors for single parts; null follows the background color. */
    parts: Object.fromEntries(PARTS.map(p => [p, hex(raw?.parts?.[p], null)])),
    texture: {
      kind: kind == "image" && !image ? "none" : kind,
      color: oneOf(t.color, ["light", "dark", "accent"], null) ?? hex(t.color, "light"),
      strength: int(t.strength, 1, 100, 14),
      scale: int(t.scale, 25, 400, 100),
      areas: Object.fromEntries(AREAS.map(a => [a, bool(t.areas?.[a], true)])),
    },
    image,
  };
}

export function isActive(config, systemDark) {
  return config.mode == "always" || (config.mode == "system" && systemDark);
}

// Colors

const channels = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));

/** `amount` (0 to 1) of `b` in `a`. */
export function mix(a, b, amount) {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

export function luminance(color) {
  const [r, g, b] = channels(color).map(v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The color, no lighter than white text can be read on. */
export function asBackground(color) {
  let out = color;
  for (let i = 1; luminance(out) > 0.09; i++) {
    out = mix(color, "#000000", i / 20);
  }
  return out;
}

/** The color, made darker if needed for this text on it to be readable. */
export function darkened(color, text, wanted = 4.5) {
  let out = color;
  for (let i = 1; contrast(out, text) < wanted && i <= 20; i++) {
    out = mix(color, "#000000", i / 20);
  }
  return out;
}

/** The color, made lighter if needed to be readable on the background. */
export function readable(color, background, wanted = 4.5) {
  let out = color;
  for (let i = 1; contrast(out, background) < wanted && i <= 20; i++) {
    out = mix(color, "#ffffff", i / 20);
  }
  return out;
}

/** All colors in use, worked out from the few that are set. */
export function palette(config) {
  const { colors, depth, borders, parts } = config;
  const base = asBackground(colors.background);
  // How far each layer rises from the background.
  const layer = step => mix(base, "#ffffff", (step * depth) / 50);
  const layers = [base, layer(0.04), layer(0.08), layer(0.14), layer(0.22)];
  const part = (name, otherwise) => (parts[name] ? asBackground(parts[name]) : otherwise);
  // Text is also used on the raised layers.
  const text = readable(colors.text, layers[2], 7);
  const onAccent = contrast(colors.accent, "#ffffff") >= 4.5 ? "#ffffff"
    : luminance(colors.accent) > 0.179 ? "#000000" : "#ffffff";
  return {
    layers,
    text,
    text2: readable(mix(text, base, 0.18), layers[1]),
    text3: readable(mix(text, base, 0.38), layers[1]),
    accent: colors.accent,
    onAccent,
    // The number on it is white.
    badge: darkened(colors.accent, "#ffffff"),
    link: readable(colors.accent, layers[2]),
    border: mix(layers[1], "#ffffff", borders / 200),
    border2: mix(layers[1], "#ffffff", borders / 200 + 0.12),
    frame: part("frame", mix(base, "#000000", 0.3)),
    folders: part("folders", layers[1]),
    list: part("list", base),
    reader: part("reader", layers[1]),
  };
}

/** For browser.theme.update: window frame, tabs, menus, and the dark setting itself. */
export function buildTheme(config) {
  const p = palette(config);
  return {
    colors: {
      frame: p.frame,
      frame_inactive: p.frame,
      tab_background_text: p.text,
      tab_selected: p.layers[2],
      tab_text: p.text,
      tab_line: p.accent,
      toolbar: p.layers[1],
      toolbar_text: p.text,
      toolbar_top_separator: p.border,
      toolbar_bottom_separator: p.border,
      toolbar_field: p.list,
      toolbar_field_text: p.text,
      toolbar_field_border: p.border2,
      toolbar_field_focus: p.list,
      toolbar_field_text_focus: p.text,
      toolbar_field_border_focus: p.accent,
      icons: p.text2,
      icons_attention: p.link,
      popup: p.layers[2],
      popup_text: p.text,
      popup_border: p.border2,
      popup_highlight: p.accent,
      popup_highlight_text: p.onAccent,
      sidebar: p.folders,
      sidebar_text: p.text,
      sidebar_border: p.border,
      sidebar_highlight: p.accent,
      sidebar_highlight_text: p.onAccent,
    },
    properties: { color_scheme: "dark", content_color_scheme: "dark" },
  };
}

// CSS

function rule(selector, declarations) {
  const body = Object.entries(declarations)
    .map(([name, value]) => `${name}: ${value} !important;`)
    .join(" ");
  return `${selector} { ${body} }\n`;
}

/** Rules for these pages only. */
const pages = (list, css) => `@-moz-document ${list} {\n${css}}\n`;
const page = address => `url("${address}")`;

const MAIN = page("chrome://messenger/content/messenger.xhtml");
const COMPOSE = page("chrome://messenger/content/messengercompose/messengercompose.xhtml");
// The program's own pages. A message or an editor never has such an address.
const OWN_PAGES =
  'url-prefix("chrome://"), regexp("about:(3pane|message|addressbook|preferences|accountsettings|accountsetup|import|downloads|addons)([?#].*)?")';

// Components with their own copy of the color variables.
const COMPONENTS =
  "search-bar, conversation-view, shortcuts-container, unified-toolbar-customization-pane, unified-toolbar-tab, " +
  "calendar-dialog-row, calendar-dialog-categories, calendar-dialog-acceptance, account-hub-container, " +
  "account-hub-header, account-hub-step, account-hub-select, thread-card-tags";

/** The program's own color variables, by its names for them. */
function variables(p) {
  const vars = {
    "color-scheme": "dark",
    "scrollbar-color": `${mix(p.layers[1], p.text, 0.4)} ${p.layers[1]}`,
  };
  // Its dark mode is built from these grays: 90 is the background.
  ["90", "80", "70", "60"].forEach((n, i) => (vars[`--color-gray-${n}`] = p.layers[i]));
  p.layers.forEach((color, i) => (vars[`--layout-background-${i}`] = color));
  return Object.assign(vars, {
    "--layout-color-0": p.text,
    "--layout-color-1": p.text,
    "--layout-color-2": p.text2,
    "--layout-color-3": p.text3,
    "--layout-border-0": p.border,
    "--layout-border-1": p.border2,
    "--layout-border-2": p.border2,
    "--color-neutral-200": p.border,
    "--color-surface-base": p.layers[0],
    "--color-surface-lower": p.layers[0],
    "--color-surface-subtle": p.layers[1],
    "--color-surface-raised": p.layers[1],
    "--color-surface-deep": p.layers[3],
    "--color-surface-border": p.border,
    "--color-surface-border-intense": p.border2,
    "--color-text-base": p.text,
    "--color-text-secondary": p.text2,
    "--color-text-muted": p.text3,
    "--color-text-brand": p.link,
    "--color-text-highlight": p.link,
    "--color-primary-default": p.link,
    "--color-primary-hover": mix(p.link, "#ffffff", 0.15),
    "--color-primary-pressed": mix(p.link, "#ffffff", 0.3),
    "--color-primary-soft": mix(p.layers[1], p.accent, 0.18),
    "--link-color": p.link,
    "--new-folder-color": p.link,
    "--folderpane-unread-new-count-background": p.badge,
    "--selected-item-color": p.accent,
    "--selected-item-text-color": p.onAccent,
    "--sidebar-background-color": p.folders,
    "--sidebar-text-color": p.text,
    "--sidebar-border-color": p.border,
    "--sidebar-highlight-background-color": p.accent,
    "--sidebar-highlight-text-color": p.onAccent,
    "--toolbar-background-color": p.layers[1],
    "--toolbar-text-color": p.text,
    "--lwt-accent-color": p.frame,
    "--lwt-text-color": p.text,
    "--tree-view-bg": p.list,
    "--tree-pane-background": p.list,
  });
}

/**
 * The chosen texture as a file, or null. Always see-through. The name depends on
 * the content, so that a changed texture is never taken from a cache.
 */
export function textureFile(config) {
  const { texture, image, colors } = config;
  if (texture.kind == "none") {
    return null;
  }
  const opacity = texture.strength / 100;
  let file;
  if (texture.kind == "image") {
    const { data, width, height } = image;
    file = {
      width,
      height,
      svg:
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
        `<image width="${width}" height="${height}" opacity="${opacity}" href="${data}"/></svg>`,
    };
  } else {
    const color =
      { light: "#ffffff", dark: "#000000", accent: colors.accent }[texture.color] ?? texture.color;
    file = textureTile(texture.kind, color, opacity);
  }
  let hash = 0;
  for (let i = 0; i < file.svg.length; i++) {
    hash = (Math.imul(hash, 31) + file.svg.charCodeAt(i)) >>> 0;
  }
  return { ...file, name: `texture-${hash.toString(16)}.svg` };
}

/** The texture as background declarations, or null. By default with the image in the CSS itself. */
export function textureLayer(config, address = ({ svg }) => `data:image/svg+xml,${encodeURIComponent(svg)}`) {
  const file = textureFile(config);
  if (!file) {
    return null;
  }
  const image = { "background-image": `url("${address(file)}")` };
  if (config.texture.kind == "image" && config.image.fit == "cover") {
    return {
      ...image,
      "background-size": "cover",
      "background-position": "center",
      // One picture across all panes of a window, not one in each.
      "background-attachment": "fixed",
      "background-repeat": "no-repeat",
    };
  }
  const scale = config.texture.scale / 100;
  return {
    ...image,
    "background-size": `${file.width * scale}px ${file.height * scale}px`,
    "background-repeat": "repeat",
  };
}

/**
 * Colors and textures of the single panes. The color goes on the outer element
 * and the texture on what lies in it, so that the Account Styles add-on's tints,
 * which are on the outer elements too, stay visible between the two.
 */
function panes(config, p) {
  // The compose window only accepts images from chrome: addresses.
  const layer = textureLayer(config, ({ name }) => `chrome://dark-textures/content/${name}`);
  const { areas } = config.texture;
  const textured = (area, selector) => (layer && areas[area] ? rule(selector, layer) : "");
  const clear = { "background-color": "transparent" };
  const color = value => ({ "background-color": value });

  const main =
    rule("#messengerWindow, #navigation-toolbox, #spacesToolbar, #status-bar", color(p.frame)) +
    textured("frame", "#navigation-toolbox, #spacesToolbar, #status-bar") +
    (layer && areas.frame ? rule("#unifiedToolbarContainer, #unifiedToolbar, #toolbar-menubar", clear) : "") +
    rule("#calSidebar", color(p.folders)) +
    rule("#calendarDisplayBox", color(p.list)) +
    textured("other", "#calSidebar, #calendarDisplayBox");
  const mail =
    rule("#folderPane", color(p.folders)) +
    rule("#folderPaneHeaderBar, #folderTree", clear) +
    textured("folders", "#folderPane") +
    rule("#threadPane", color(p.list)) +
    rule("#threadPaneHeaderBar, #quick-filter-bar, #threadPane > tree-view, #threadPane .tree-view-scrollable-container", clear) +
    textured("list", "#threadPaneHeaderBar, #quick-filter-bar, #threadPane > tree-view") +
    rule(":root", {
      // Cards let some of the texture through.
      "--tree-card-background": `color-mix(in srgb, ${mix(p.list, p.layers[2], 0.5)} ${layer && areas.list ? 60 : 100}%, transparent)`,
    }) +
    rule("#messagePane", color(p.reader)) +
    textured("reader", "#messagePane");
  const message =
    rule("#messagepanebox", color(p.reader)) +
    rule(":root #singleMessage, :root #attachmentView", clear) +
    textured("reader", "#messagepanebox");
  const compose =
    rule("#compose-toolbox, #composeToolbar2, #status-bar", color(p.frame)) +
    textured("frame", "#compose-toolbox, #composeToolbar2, #status-bar") +
    rule("#composeContentBox", color(p.reader)) +
    rule("#MsgHeadersToolbar, #FormatToolbox, #compose-toolbar-menubar2", clear) +
    textured("compose", "#composeContentBox");
  const book =
    rule(":root", color(p.list)) +
    rule("#booksPane", color(p.folders)) +
    rule("#cardsPane", color(p.list)) +
    rule("#cards", clear) +
    textured("other", ":root, #booksPane, #cardsPane");
  const settings =
    rule(":root", color(p.list)) +
    rule("#pref-category-box, #accountTreeBox", color(p.folders)) +
    // The strip with the search box, which stays in place while the page scrolls.
    textured("other", ":root, #pref-category-box, #accountTreeBox, .sticky-container");
  return (
    pages(MAIN, main) +
    pages(page("about:3pane"), mail) +
    pages('url-prefix("about:message"), url("chrome://messenger/content/messageWindow.xhtml")', message) +
    pages(COMPOSE, compose) +
    pages('url-prefix("about:addressbook")', book) +
    pages('url-prefix("about:preferences"), url-prefix("about:accountsettings")', settings)
  );
}

/** The style sheet for the program's own pages; empty when switched off. */
export function buildCss(config) {
  if (config.mode == "off") {
    return "";
  }
  const p = palette(config);
  const css =
    pages(OWN_PAGES, rule(`:root, ${COMPONENTS}`, variables(p))) + panes(config, p);
  // High-contrast settings of the system always win.
  const when = config.mode == "system" ? " and (-moz-system-dark-theme)" : "";
  return `@media not (prefers-contrast) {\n@media all${when} {\n${css}}\n}\n`;
}
