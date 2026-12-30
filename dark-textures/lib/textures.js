/**
 * The built-in textures. Each is a small SVG tile that repeats without a seam,
 * drawn in one color with varying opacity, so it works over any background.
 */

/** Fractal noise as opacity: `gain` is the contrast, `cut` how much stays empty. */
function noise(size, frequency, { octaves = 3, seed = 1, gain = 3, cut = 1.2 } = {}) {
  return color =>
    tile(size, size,
      `<filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/>` +
      `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${gain} 0 0 0 -${cut}" result="n"/>` +
      `<feFlood flood-color="${color}"/><feComposite in2="n" operator="in"/></filter>` +
      `<rect width="100%" height="100%" filter="url(#f)"/>`);
}

/** Noise lit from the side, which looks like relief. */
function relief(size, frequency, { octaves = 4, seed = 1, height = 2, type = "fractalNoise" } = {}) {
  return color =>
    tile(size, size,
      `<filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="${type}" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/>` +
      `<feDiffuseLighting surfaceScale="${height}" lighting-color="#fff"><feDistantLight azimuth="45" elevation="45"/></feDiffuseLighting>` +
      `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 3.2 0 0 0 -1.8" result="n"/>` +
      `<feFlood flood-color="${color}"/><feComposite in2="n" operator="in"/></filter>` +
      `<rect width="100%" height="100%" filter="url(#f)"/>`);
}

function tile(width, height, content) {
  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`,
  };
}

const lines = (width, height, path, strokeWidth = 1) => color =>
  tile(width, height, `<path d="${path}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"/>`);

/** name: [label, function of the color giving a tile] */
export const TEXTURES = {
  grain: ["Fine grain", noise(200, 0.8)],
  paper: ["Paper", relief(300, 0.04, { octaves: 5 })],
  leather: ["Leather", relief(260, 0.06, { octaves: 2, height: 3, type: "turbulence", seed: 4 })],
  brushed: ["Brushed metal", noise(300, "0.008 0.7", { octaves: 2, gain: 3.4, cut: 1.3 })],
  linen: ["Linen", color => {
    const thread = (id, frequency) =>
      `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="2" seed="3" stitchTiles="stitch"/>` +
      `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.6 0 0 0 -1.1" result="n"/>` +
      `<feFlood flood-color="${color}"/><feComposite in2="n" operator="in"/></filter>` +
      `<rect width="100%" height="100%" filter="url(#${id})"/>`;
    return tile(240, 240, thread("a", "0.02 0.6") + thread("b", "0.6 0.02"));
  }],
  carbon: ["Carbon fiber", color =>
    tile(12, 12, [[0, 0], [6, 6]].map(([x, y]) =>
      `<g fill="${color}"><rect x="${x}" y="${y}" width="6" height="2" opacity=".9"/>` +
      `<rect x="${x}" y="${y + 2}" width="6" height="2" opacity=".55"/>` +
      `<rect x="${x}" y="${y + 4}" width="6" height="2" opacity=".25"/></g>`).join(""))],
  dots: ["Dots", color => tile(14, 14, `<circle cx="7" cy="7" r="1.4" fill="${color}"/>`)],
  grid: ["Grid", lines(24, 24, "M0 .5H24M.5 0V24")],
  stripes: ["Diagonal stripes", lines(12, 12, "M-3 3L3-3M0 12L12 0M9 15L15 9", 2.5)],
  hexagons: ["Hexagons", lines(28, 48, "M14 0V8L28 16V32L14 40V48M14 8L0 16V32L14 40")],
  waves: ["Waves", lines(40, 16, "M0 8Q10 0 20 8T40 8", 1.2)],
  triangles: ["Triangles", lines(32, 56, "M0 0L32 56M32 0L0 56M0 28H32M0 0H32M0 56H32")],
};

/** The tile of a built-in texture: { svg, width, height }. */
export function textureTile(name, color, opacity) {
  const { svg, width, height } = TEXTURES[name][1](color);
  return {
    svg: svg.replace(/^(<svg[^>]*>)(.*)<\/svg>$/s, `$1<g opacity="${opacity}">$2</g></svg>`),
    width,
    height,
  };
}
