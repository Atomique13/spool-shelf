"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { colorFamily, spoolAppearance } = require("../filament-colors");
const { spoolSvg } = require("../spool-visuals");

test("named shades keep their family while producing distinct representative colors", () => {
  for (const [family, names] of [
    ["Green", ["Green", "Mint Green", "Olive green", "Bright Green", "Mistletoe Green"]],
    ["Blue", ["Blue", "Sky blue", "Dark Blue", "Indigo"]],
    ["Brown", ["Brown", "Chocolate", "Oak", "Wood"]],
    ["Pink", ["Pink", "Magenta"]]
  ]) {
    assert.ok(names.every((name) => colorFamily(name) === family));
    assert.equal(new Set(names.map((name) => spoolAppearance(name).color)).size, names.length);
    assert.ok(names.every((name) => spoolAppearance(name).color !== "#b5b5b5"));
  }
  assert.equal(colorFamily("Blue grey"), "Gray");
  assert.equal(colorFamily("Bluegray"), "Gray");
  assert.notEqual(spoolAppearance("Blue grey").color, spoolAppearance("Grey").color);
  assert.equal(colorFamily("Green silk voma"), "Green");
  assert.equal(colorFamily("Voron Red"), "Red");
  assert.equal(colorFamily("Highlight Yellow"), "Yellow");
});

test("unseen combinations compose modifiers and joined names without a full-name lookup", () => {
  for (const [name, joined, base] of [
    ["Dark mint green", "darkmintgreen", "Green"],
    ["Pale forest blue", "paleforestblue", "Blue"],
    ["Pastel sky purple", "pastelskypurple", "Purple"],
    ["Neon deep pink", "neondeeppink", "Pink"]
  ]) {
    assert.equal(colorFamily(name), base);
    assert.deepEqual(spoolAppearance(name), spoolAppearance(joined));
    assert.notEqual(spoolAppearance(name).color, spoolAppearance(base).color);
  }
  assert.deepEqual(spoolAppearance("Klein Blue"), spoolAppearance("Blue")); // Unknown branding uses the named base.
  assert.equal(colorFamily("Infrared"), "infrared");
  assert.notEqual(spoolAppearance("Sky Blue").color, spoolAppearance("Light Sky Blue").color);
});

test("a valid custom swatch overrides the inferred shade without changing statistics or finishes", () => {
  assert.equal(spoolAppearance("Ocean Mist", "#Ab12Cd").color, "#ab12cd");
  assert.equal(colorFamily("Ocean Mist"), "ocean mist");
  assert.equal(spoolAppearance("Sparkle Gold", "#987654").finish, "sparkle");
  assert.deepEqual(spoolAppearance("Tricolor", "#987654"), { color: "#987654", finish: "solid" });
  for (const invalid of [null, "red", "#123", "#12345g", '<svg onload="alert(1)">']) {
    assert.deepEqual(spoolAppearance("Blue", invalid), spoolAppearance("Blue"));
  }
});

test("clear and translucent colors retain the appropriate statistics family and finish", () => {
  assert.equal(colorFamily("Transparent"), "Clear");
  assert.equal(colorFamily("Translucent Blue"), "Blue");
  assert.equal(spoolAppearance("Translucent Blue").color, spoolAppearance("Blue").color);
  assert.equal(spoolAppearance("Translucent Blue").finish, "transparent");
  assert.equal(spoolAppearance("Transparent").finish, "transparent");
  assert.equal(colorFamily("Tricolor"), "Multicolor");
  assert.equal(colorFamily("Red / Blue"), "Multicolor");
});

test("finishes remain visible at every level, including almost-empty spools", () => {
  const finishes = { "Marble": "marble", "Tricolor": "multicolor", "Galaxy Black": "sparkle", "Sparkle Gold": "sparkle", "Transparent": "transparent" };
  for (const [name, finish] of Object.entries(finishes)) {
    const appearance = spoolAppearance(name);
    assert.equal(appearance.finish, finish);
    for (const level of [0,25,50,75,100]) {
      const svg = spoolSvg(level, finish);
      assert.notEqual(svg, spoolSvg(level));
      assert.match(svg, /fill="currentColor"/);
      assert.doesNotMatch(svg, /\bid=|url\(/); // Repeated icons cannot share paint-server IDs.
    }
  }
  assert.equal(spoolAppearance("Galaxy black").color, "#0b0b0b");
});

test("light and dark variants differ without matching arbitrary words or inserting markup", () => {
  assert.notEqual(spoolAppearance("Lightred").color, spoolAppearance("Red").color);
  assert.notEqual(spoolAppearance("Dark Blue").color, spoolAppearance("Blue").color);
  assert.equal(colorFamily("Infrared"), "infrared");
  assert.equal(colorFamily("Ocean Mist"), "ocean mist");
  for (const name of ["constructor", "__proto__", '<img src=x onerror="alert(1)">']) {
    assert.deepEqual(spoolAppearance(name), { color: "#b5b5b5", finish: "solid" });
    assert.equal(spoolSvg(100, name), spoolSvg(100));
  }
});
