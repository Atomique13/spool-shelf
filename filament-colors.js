"use strict";
(function (root) {
  // Small vocabulary of base colors and reusable modifiers, never complete product names.
  const bases = {
    black: ["Black", "#0b0b0b"], white: ["White", "#f2f1eb"], gray: ["Gray", "#8e949b"],
    red: ["Red", "#dc3434"], orange: ["Orange", "#ef841e"], yellow: ["Yellow", "#efd13b"],
    green: ["Green", "#29964c"], blue: ["Blue", "#2861bc"], cyan: ["Cyan", "#39b9cb"],
    teal: ["Teal", "#29988e"], purple: ["Purple", "#8545ba"], pink: ["Pink", "#e88db5"],
    brown: ["Brown", "#825036"], beige: ["Beige", "#cfb793"], gold: ["Gold", "#c5a145"], silver: ["Silver", "#b9bec5"],
    indigo: ["Blue", "#4a398c"], magenta: ["Pink", "#c13485"], chocolate: ["Brown", "#66412d"],
    wood: ["Brown", "#bd976b"], oak: ["Brown", "#b99461"], crimson: ["Red", "#ac2342"],
    burgundy: ["Red", "#792c40"], maroon: ["Red", "#722c30"],
    clear: ["Clear", "#dbe9e9"], marble: ["Marble", "#e4e1d8"]
  };
  const aliases = { grey: "gray", violet: "purple", scarlet: "red", transparent: "clear", translucent: "clear" };
  // Each operation also works in unseen combinations, e.g. dark mint blue or pastel forest green.
  const modifiers = {
    light: ["#ffffff", .4], pale: ["#ffffff", .5], pastel: ["#ffffff", .45],
    dark: ["#000000", .3], deep: ["#000000", .22], bright: ["saturation", .35],
    neon: ["saturation", .7], highlight: ["saturation", .7], sunny: ["#ffd747", .2],
    cherry: ["#69092e", .35], forest: ["#092e1b", .4], mistletoe: ["#173925", .5],
    mint: ["#dcffeb", .6], sky: ["#caeaff", .55], olive: ["#928139", .7]
  };
  const multi = ["multicolor", "multicolour", "rainbow", "tricolor", "tricolour", "bicolor", "bicolour", "dual", "tri"];
  const transparent = ["transparent", "translucent", "clear"];
  const sparkle = ["sparkle", "galaxy", "glitter"];
  const ignored = ["matte", "silk", "pure"];
  const vocabulary = [...new Set([...Object.keys(bases), ...Object.keys(aliases), ...Object.keys(modifiers), ...multi, ...transparent, ...sparkle, ...ignored])].sort((a,b) => b.length-a.length);
  const normalize = color => color.toLowerCase().trim().replace(/\s+/g, " ");
  function splitWord(word) {
    const cache = new Map();
    function parse(rest) {
      if (!rest) return [];
      if (cache.has(rest)) return cache.get(rest);
      for (const token of vocabulary) {
        if (!rest.startsWith(token)) continue;
        const tail = parse(rest.slice(token.length));
        if (tail !== null) { const result = [token, ...tail]; cache.set(rest, result); return result; }
      }
      cache.set(rest, null);
      return null;
    }
    return parse(word) ?? [word];
  }
  const tokensOf = color => normalize(color).split(/[^a-z]+/).filter(Boolean).flatMap(splitWord);
  const rgb = hex => hex.slice(1).match(/../g).map(part => parseInt(part,16));
  const hexOf = values => "#" + values.map(value => Math.round(value).toString(16).padStart(2,"0")).join("");
  function mix(hex, target, amount) {
    const values = rgb(hex);
    if (target === "saturation") {
      const middle = (Math.max(...values) + Math.min(...values)) / 2;
      return hexOf(values.map(value => Math.max(0, Math.min(255, middle + (value-middle)*(1+amount)))));
    }
    const other = rgb(target);
    return hexOf(values.map((value,index) => value*(1-amount)+other[index]*amount));
  }
  function interpret(color) {
    const words = tokensOf(color);
    const colors = words.map(word => Object.hasOwn(aliases,word) ? aliases[word] : word).filter(word => Object.hasOwn(bases,word));
    const tinted = colors.filter(word => word !== "clear");
    const selected = tinted.length ? tinted : colors;
    const families = new Set(selected.map(word => bases[word][0]));
    const explicitMulti = words.some(word => multi.includes(word)) || /[/+&]/.test(color);
    // Blue gray is a blended shade; explicitly separated colors stay multicolor.
    const blend = !explicitMulti && families.size > 1 && families.has("Gray");
    const family = explicitMulti || (families.size > 1 && !blend) ? "Multicolor" : blend ? "Gray" : [...families][0] ?? normalize(color);
    let hex = selected.length ? bases[selected[0]][1] : "#b5b5b5";
    if (blend) {
      const tint = selected.find(word => bases[word][0] !== "Gray");
      hex = mix(bases.gray[1], bases[tint][1], .4);
    }
    if (selected.length) for (const word of words) {
      if (Object.hasOwn(modifiers,word)) hex = mix(hex, ...modifiers[word]);
    }
    const finish = family === "Multicolor" ? "multicolor" : family === "Marble" ? "marble" :
      words.some(word => transparent.includes(word)) ? "transparent" : words.some(word => sparkle.includes(word)) ? "sparkle" : "solid";
    return { family, color: hex, finish };
  }
  function colorFamily(color) { return interpret(color).family; }
  function spoolAppearance(color, override) {
    const result = interpret(color);
    const custom = typeof override === "string" && /^#[0-9a-f]{6}$/i.test(override);
    return { color: custom ? override.toLowerCase() : result.color, finish: custom && result.finish === "multicolor" ? "solid" : result.finish };
  }
  const api = { colorFamily, spoolAppearance };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FilamentColors = api;
})(globalThis);
