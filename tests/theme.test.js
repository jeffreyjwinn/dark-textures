import assert from "node:assert/strict";
import test from "node:test";
import { TEXTURES } from "../dark-textures/lib/textures.js";
import {
  PRESETS, asBackground, buildCss, buildTheme, contrast, darkened, luminance, palette, presetColors,
  sanitizeConfig, textureFile,
} from "../dark-textures/lib/theme.js";

const config = changes => sanitizeConfig({ ...changes });

test("anything becomes complete settings", () => {
  for (const raw of [undefined, null, 5, "x", [], {}, { texture: null, colors: 3, parts: [], image: {} }]) {
    assert.deepEqual(sanitizeConfig(raw), sanitizeConfig({}));
  }
  const once = config({ mode: "system", parts: { list: "#102030" }, texture: { kind: "linen" } });
  assert.deepEqual(sanitizeConfig(JSON.parse(JSON.stringify(once))), once);
});

test("nothing from a file can break out of the CSS", () => {
  const evil = '#fff; } * { background: url("http://evil.invalid/")';
  const css = buildCss(sanitizeConfig({
    mode: evil, colors: { background: evil, text: evil, accent: evil }, depth: evil, borders: evil,
    parts: { frame: evil, list: evil },
    texture: { kind: "toString", color: evil, strength: evil, scale: evil },
    image: { data: "data:image/svg+xml;base64,AAAA", width: evil },
  }));
  assert.ok(!css.includes("evil"));
});

test("only real pictures are accepted", () => {
  const image = data => config({ image: { data, width: 10, height: 10 }, texture: { kind: "image" } });
  assert.equal(image("data:image/png;base64,AAAA").texture.kind, "image");
  for (const bad of ["https://x.invalid/a.png", "data:text/html;base64,AAAA", 'data:image/png;base64,AA"/>', 7]) {
    assert.equal(image(bad).image, null);
    assert.equal(image(bad).texture.kind, "none");
  }
});

test("text is readable with every preset and with awkward colors", () => {
  const all = Object.keys(PRESETS).map(presetColors);
  for (const background of ["#ffffff", "#ff0000", "#808080", "#000000", "#00ff00"]) {
    for (const text of ["#000000", "#808080", "#ffffff"]) {
      for (const depth of [0, 50, 100]) {
        all.push({ colors: { background, text, accent: text }, depth, borders: 100 });
      }
    }
  }
  for (const c of all) {
    const p = palette(config(c));
    const what = JSON.stringify(c);
    for (const under of [p.layers[0], p.layers[1], p.layers[2], p.frame, p.folders, p.list, p.reader]) {
      assert.ok(contrast(p.text, under) >= 4.5, `text ${what} ${contrast(p.text, under)}`);
    }
    assert.ok(contrast(p.text2, p.layers[1]) >= 4.5, `text2 ${what}`);
    assert.ok(contrast(p.text3, p.layers[0]) >= 4.5, `text3 ${what}`);
    assert.ok(contrast(p.link, p.layers[1]) >= 4.5, `link ${what}`);
    assert.ok(contrast(p.onAccent, p.accent) >= 4.5, `accent ${what}`);
    assert.ok(contrast("#ffffff", p.badge) >= 4.5, `badge ${what}`);
  }
});

test("text is readable on parts with a color of their own", () => {
  const p = palette(config({ parts: { frame: "#ffffff", folders: "#ff0000", list: "#00ffff", reader: "#ffff00" } }));
  for (const part of ["frame", "folders", "list", "reader"]) {
    assert.ok(contrast(p.text, p[part]) >= 4.5, `${part} ${contrast(p.text, p[part])}`);
  }
});

test("dark colors are used as they are", () => {
  assert.equal(asBackground("#1b1d21"), "#1b1d21");
  assert.ok(luminance(asBackground("#ffffff")) <= 0.09);
  assert.equal(darkened("#000080", "#ffffff"), "#000080");
});

test("off means no CSS, and following the system is up to the CSS", () => {
  assert.equal(buildCss(config({ mode: "off" })), "");
  assert.ok(buildCss(config({ mode: "system" })).includes("(-moz-system-dark-theme)"));
  assert.ok(!buildCss(config({ mode: "always" })).includes("(-moz-system-dark-theme)"));
});

test("the CSS has only complete rules, for the program's own pages", () => {
  for (const kind of ["none", ...Object.keys(TEXTURES)]) {
    const css = buildCss(config({ texture: { kind } }));
    assert.equal(css.split("{").length, css.split("}").length);
    assert.doesNotMatch(css, /undefined|null|NaN/);
    for (const [, list] of css.matchAll(/@-moz-document ([^{]*)/g)) {
      assert.doesNotMatch(list, /http|imap|mailbox|blank/);
    }
    assert.equal(css.includes("texture-"), kind != "none");
  }
});

test("switching an area off removes the texture there only", () => {
  const count = c => buildCss(c).split("background-image").length;
  const all = config({});
  const some = config({ texture: { areas: { folders: false } } });
  assert.equal(count(all) - count(some), 1);
});

test("every texture is a file whose name follows its content", () => {
  const names = new Set();
  for (const kind of Object.keys(TEXTURES)) {
    for (const strength of [10, 20]) {
      const file = textureFile(config({ texture: { kind, strength } }));
      assert.match(file.name, /^texture-[0-9a-f]+\.svg$/);
      assert.equal(file.svg.split("<g").length, file.svg.split("</g>").length);
      names.add(file.name);
    }
  }
  assert.equal(names.size, Object.keys(TEXTURES).length * 2);
});

test("the theme has only valid colors", () => {
  for (const color of Object.values(buildTheme(config({})).colors)) {
    assert.match(color, /^#[0-9a-f]{6}$/);
  }
});
