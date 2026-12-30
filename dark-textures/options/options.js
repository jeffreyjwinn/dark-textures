import {
  AREAS, MODES, PARTS, PRESETS,
  palette, presetColors, sanitizeConfig, textureLayer,
} from "../lib/theme.js";
import { TEXTURES } from "../lib/textures.js";

const MODE_TEXT = {
  always: "Always",
  system: "Only while the system is dark",
  off: "Off",
};
const COLOR_TEXT = { background: "Background", text: "Text", accent: "Accent" };
const AREA_TEXT = {
  frame: "Toolbars and window frame",
  folders: "Folder pane",
  list: "Message list",
  reader: "Message header",
  compose: "Compose window",
  other: "Address book, calendar, settings",
};
/** Longest side of an own picture; larger ones are made smaller. */
const IMAGE_SIDE = 2000;
const $ = id => document.getElementById(id);

let config;
let saveTimer;

/** Create an element: h("p", {className: "x"}, "text", child). */
function h(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function say(text) {
  $("status").textContent = text;
}

async function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  await browser.storage.local.set({ config });
}

/** Something changed: redraw the preview, and save shortly after. */
function changed() {
  say("");
  renderPreview();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save().catch(error => say(`Not saved: ${error.message}`)), 150);
}

// Controls

function select(label, options, value, onChange) {
  const input = h("select", {}, ...options.map(([v, text]) => h("option", { value: v }, text)));
  input.value = value;
  input.addEventListener("change", () => {
    onChange(input.value);
    changed();
  });
  return h("label", {}, label, input);
}

function check(label, target, key) {
  const input = h("input", { type: "checkbox", checked: target[key] });
  input.addEventListener("change", () => {
    target[key] = input.checked;
    changed();
  });
  return h("label", {}, input, label);
}

function slider(label, target, key, min, max) {
  const shown = h("output", {}, `${target[key]}%`);
  const input = h("input", { type: "range", min, max, value: target[key] });
  input.dataset.key = key;
  input.addEventListener("input", () => {
    target[key] = Number(input.value);
    shown.textContent = `${target[key]}%`;
    changed();
  });
  return h("label", {}, label, input, shown);
}

function colorInput(label, value, onInput) {
  const input = h("input", { type: "color", value });
  input.addEventListener("input", () => {
    onInput(input.value);
    changed();
  });
  return h("label", {}, label, input);
}

/** A choice from pictures. `items` are [value, label, paint(sample element)]. */
function tiles(name, items, isCurrent, onChoose) {
  const box = h("div", { className: "tiles", id: name, role: "group" });
  for (const [value, label, paint] of items) {
    const sample = h("span", { className: "sample" });
    paint(sample);
    const button = h("button", { type: "button" }, sample, label);
    button.dataset.value = value;
    button.setAttribute("aria-pressed", isCurrent(value));
    button.addEventListener("click", () => onChoose(value));
    box.append(button);
  }
  return box;
}

const group = (title, note, ...rows) =>
  h("fieldset", {}, h("legend", {}, title, h("small", {}, note)), ...rows);
const row = (...content) => h("div", { className: "row" }, ...content);
const name = text => h("span", { className: "name" }, text);

/** Apply a change that alters which controls are shown. */
function change(edit) {
  edit();
  render();
  changed();
}

function paint(element, color, layer) {
  element.style.backgroundColor = color;
  for (const [property, value] of Object.entries(layer ?? {})) {
    // A fixed background would follow this page instead of the sample.
    element.style.setProperty(property, property == "background-attachment" ? "scroll" : value);
  }
  return element;
}

// Sections

function modeGroup() {
  return group("Dark mode", "",
    row(select("Use it", MODES.map(m => [m, MODE_TEXT[m]]), config.mode, v => (config.mode = v))));
}

function colorGroup() {
  const isCurrent = key => {
    const { colors, depth } = presetColors(key);
    return depth == config.depth && Object.keys(colors).every(c => colors[c] == config.colors[c]);
  };
  const presets = Object.entries(PRESETS).map(([key, [label, background, text, accent]]) => [
    key, label, sample => {
      paint(sample, background).append("Aa");
      sample.style.color = text;
      sample.style.borderBottom = `4px solid ${accent}`;
    },
  ]);
  return group("Colors", "start from one of these, then adjust",
    tiles("presets", presets, isCurrent, key => change(() => Object.assign(config, presetColors(key)))),
    row(...Object.keys(config.colors).map(c =>
      colorInput(COLOR_TEXT[c], config.colors[c], v => (config.colors[c] = v)))),
    row(slider("Difference between layers", config, "depth", 0, 100),
      slider("Lines", config, "borders", 0, 100)),
    h("p", { className: "note" },
      "Backgrounds stay dark and text stays readable: a color that would break that is adjusted when used."));
}

function partGroup() {
  const following = palette({ ...config, parts: {} });
  return group("Single parts", "with a background of their own, if you like",
    row(...PARTS.map(part => {
      const own = config.parts[part];
      const box = h("input", { type: "checkbox", checked: Boolean(own) });
      box.addEventListener("change", () =>
        change(() => (config.parts[part] = box.checked ? following[part] : null)));
      const input = colorInput("", own ?? following[part], v => (config.parts[part] = v));
      input.lastChild.setAttribute("aria-label", `${AREA_TEXT[part]} color`);
      input.hidden = !own;
      return h("span", { className: "row" }, h("label", {}, box, AREA_TEXT[part]), input);
    })));
}

function textureGroup() {
  const { texture } = config;
  const { list } = palette(config);
  const sampleOf = kind => sample =>
    paint(sample, list, textureLayer({
      ...config, texture: { ...texture, kind, strength: Math.max(texture.strength, 25), scale: 100 },
    }));
  const items = [
    ["none", "None", sample => paint(sample, list)],
    ...Object.entries(TEXTURES).map(([kind, [label]]) => [kind, label, sampleOf(kind)]),
    ["image", "Own picture…", sample => {
      paint(sample, list, config.image && sampleOf("image")(sample));
      if (!config.image) {
        sample.style.color = "#fff";
        sample.append("+");
      }
    }],
  ];
  const rows = [
    tiles("textures", items, kind => kind == texture.kind, kind => {
      // The picture button also replaces the picture in use.
      if (kind == "image" && (!config.image || texture.kind == "image")) {
        $("imageFile").click();
      } else {
        change(() => (texture.kind = kind));
      }
    }),
  ];
  if (texture.kind != "none") {
    const sliders = row(slider("Strength", texture, "strength", 1, 100));
    const isImage = texture.kind == "image";
    if (!isImage || config.image.fit == "tile") {
      sliders.append(slider("Size", texture, "scale", 25, 400));
    }
    if (isImage) {
      sliders.append(select("Show it", [["cover", "Filling the window"], ["tile", "Repeated"]],
        config.image.fit, v => change(() => (config.image.fit = v))));
    } else {
      const own = texture.color.startsWith("#");
      sliders.append(select("Color",
        [["light", "Light"], ["dark", "Dark"], ["accent", "Accent color"], ["own", "Its own"]],
        own ? "own" : texture.color,
        v => change(() => (texture.color = v == "own" ? config.colors.accent : v))));
      if (own) {
        sliders.append(colorInput("", texture.color, v => (texture.color = v)));
      }
    }
    rows.push(sliders,
      row(name("Show it on"), ...AREAS.map(area => check(AREA_TEXT[area], texture.areas, area))));
  }
  return group("Background texture", "", ...rows);
}

function renderPreview() {
  const p = palette(config);
  const off = config.mode == "off";
  const layer = textureLayer(config);
  const { areas } = config.texture;
  const part = (area, ...content) =>
    paint(h("div", {}, ...content), p[area], areas[area] ? layer : null);
  const line = (text, color) => {
    const element = h("p", {}, text);
    if (color) {
      element.style.color = color;
    }
    return element;
  };
  const selected = line("Alex – Lunch on Friday?", p.onAccent);
  selected.style.background = p.accent;
  const body = h("div", { className: "body" },
    part("folders", line("Inbox"), line("Drafts", p.text2), line("Sent", p.text2)),
    h("div", { className: "right" },
      part("list", line("Sam – Holiday photos"), selected, line("Kim – Minutes", p.text2), line("Yesterday", p.text3)),
      part("reader", line("From: Alex"), line("Subject: Lunch on Friday?"), line("A link", p.link))));
  body.children[0].style.borderInlineEnd = `1px solid ${p.border}`;
  body.lastChild.firstChild.style.borderBottom = `1px solid ${p.border}`;
  $("preview").replaceChildren(part("frame", line("Mail · Calendar · Address Book")), body);
  $("preview").style.color = p.text;
  $("preview").style.opacity = off ? 0.4 : 1;
}

function render() {
  const { activeElement } = document;
  const box = activeElement?.closest?.("#presets, #textures");
  const [id, value] = [box?.id, activeElement?.dataset.value];
  $("settings").replaceChildren(modeGroup(), colorGroup(), partGroup(), textureGroup());
  if (id) {
    // The button was just replaced; keep the keyboard where it was.
    $(id).querySelector(`[data-value="${value}"]`)?.focus();
  }
  renderPreview();
}

/** Read a picture, no larger than needed. */
async function readImage(file) {
  const bitmap = await createImageBitmap(file);
  for (let side = IMAGE_SIDE; ; side = Math.round(side * 0.7)) {
    const factor = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * factor));
    const height = Math.max(1, Math.round(bitmap.height * factor));
    const canvas = h("canvas", { width, height });
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    // WebP keeps transparency, and is small.
    const data = canvas.toDataURL("image/webp", 0.85);
    const image = sanitizeConfig({ image: { data, width, height } }).image;
    if (image) {
      return image;
    }
    if (side < 100) {
      throw new Error("the picture could not be converted");
    }
  }
}

$("imageFile").addEventListener("change", async () => {
  const [file] = $("imageFile").files;
  $("imageFile").value = "";
  if (!file) {
    return;
  }
  try {
    const image = await readImage(file);
    change(() => {
      image.fit = config.image?.fit ?? "cover";
      config.image = image;
      config.texture.kind = "image";
    });
  } catch (error) {
    say(`Could not use ${file.name}: ${error.message}`);
  }
});

$("export").addEventListener("click", () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }));
  h("a", { href: url, download: "dark-textures.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});

$("import").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", async () => {
  const [file] = $("importFile").files;
  $("importFile").value = "";
  if (!file) {
    return;
  }
  try {
    const raw = JSON.parse(await file.text());
    if (!raw?.colors || !raw.texture) {
      throw new Error("this is not a Dark Textures file");
    }
    config = sanitizeConfig(raw);
    render();
    await save();
    say("Imported.");
  } catch (error) {
    say(`Could not import ${file.name}: ${error.message}`);
  }
});

// Don't lose a change made just before the tab is closed.
addEventListener("pagehide", () => saveTimer && save());

const { name: title, version, developer } = browser.runtime.getManifest();
$("credits").textContent =
  `${title} ${version}. Developed by ${developer.name} with Claude Code (Anthropic).`;

config = sanitizeConfig((await browser.storage.local.get("config")).config);
render();
