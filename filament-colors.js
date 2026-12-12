"use strict";
(function (root) {
  const swatches = {
    black: "#0b0b0b", white: "#f2f1eb", gray: "#8e949b", red: "#dc3434",
    orange: "#ef841e", yellow: "#efd13b", green: "#29964c", blue: "#2861bc",
    cyan: "#39b9cb", teal: "#29988e", purple: "#8545ba", pink: "#e88db5",
    brown: "#825036", beige: "#cfb793", gold: "#c5a145", silver: "#b9bec5",
    clear: "#dbe9e9", marble: "#e4e1d8"
  };
  const aliases = { grey: "gray", violet: "purple", crimson: "red", scarlet: "red", burgundy: "red", maroon: "red",
    chocolate: "brown", wood: "brown", oak: "brown", indigo: "blue", magenta: "pink", transparent: "clear", translucent: "clear" };
  // Representative shades, not manufacturer color codes. Statistics still use the broad family.
  const shades = {
    mintgreen: ["Green", "#9ed9b5"], olivegreen: ["Green", "#777e3e"], mistletoegreen: ["Green", "#35634b"],
    brightgreen: ["Green", "#67bc26"], forestgreen: ["Green", "#255f3b"],
    kleinblue: ["Blue", "#2044ac"], indigo: ["Blue", "#4a398c"], skyblue: ["Blue", "#79bfdf"],
    bluegrey: ["Gray", "#657d8a"], bluegray: ["Gray", "#657d8a"], greyblue: ["Gray", "#657d8a"], grayblue: ["Gray", "#657d8a"],
    cherryred: ["Red", "#a72b3d"], voronred: ["Red", "#d52f34"],
    chocolate: ["Brown", "#66412d"], wood: ["Brown", "#bd976b"], oak: ["Brown", "#b99461"],
    magenta: ["Pink", "#c13485"], highlightyellow: ["Yellow", "#e5f32d"], sunnyorange: ["Orange", "#f29a26"]
  };
  const normalize = (color) => color.toLowerCase().trim().replace(/\s+/g, " ");
  const wordsOf = (color) => normalize(color).split(/[^a-z]+/).filter(Boolean);
  const shadeOf = (color) => {
    const key = normalize(color).replace(/[\s-]/g, "");
    return Object.hasOwn(shades, key) ? shades[key] : null;
  };
  function colorFamily(color) {
    const shade = shadeOf(color);
    if (shade) return shade[0];
    const words = wordsOf(color);
    if (words.some((word) => ["multicolor", "multicolour", "rainbow", "tricolor", "tricolour", "bicolor", "bicolour", "dual", "tri"].includes(word))) return "Multicolor";
    const families = new Set();
    for (const word of words) {
      const base = word.replace(/^(?:(?:light|dark|cherry|bright|deep|pale|neon|pastel|matte|silk))+(?=[a-z])/, "");
      const family = Object.hasOwn(aliases, base) ? aliases[base] : base;
      if (Object.hasOwn(swatches, family)) families.add(family);
    }
    // Transparency describes the finish when another color is named.
    if (families.size > 1) families.delete("clear");
    if (families.size > 1) return "Multicolor";
    if (families.size === 1) {
      const [family] = families;
      return family[0].toUpperCase() + family.slice(1);
    }
    return normalize(color);
  }
  function spoolAppearance(color) {
    const family = colorFamily(color);
    const key = family.toLowerCase();
    const words = wordsOf(color);
    let hex = shadeOf(color)?.[1] ?? (Object.hasOwn(swatches, key) ? swatches[key] : "#b5b5b5");
    if (!shadeOf(color) && /^(light|pale|pastel|dark|deep)\s*/.test(normalize(color)) && Object.hasOwn(swatches, key)) {
      const light = /^(light|pale|pastel)/.test(normalize(color));
      const target = light ? 255 : 0;
      const amount = light ? .4 : .3;
      hex = "#" + hex.slice(1).match(/../g).map((part) => Math.round(parseInt(part, 16) * (1 - amount) + target * amount).toString(16).padStart(2, "0")).join("");
    }
    const finish = family === "Multicolor" ? "multicolor" : family === "Marble" ? "marble" :
      words.some((word) => ["transparent", "translucent", "clear"].includes(word)) ? "transparent" :
      words.some((word) => ["sparkle", "galaxy", "glitter"].includes(word)) ? "sparkle" : "solid";
    return { color: hex, finish };
  }
  const api = { colorFamily, spoolAppearance };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FilamentColors = api;
})(globalThis);
