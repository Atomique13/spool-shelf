"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { isBackup, rackSlots } = require("../data-model");
const { createInventory } = require("../demo/demo");
const { build } = require("../scripts/build-demo.cjs");

test("demo examples are valid, varied, repeatable, and have occupied and free rack positions", () => {
  const data = createInventory();
  assert.equal(isBackup(data), true);
  assert.deepEqual(createInventory(), data);
  const assigned = data.spools.filter((spool) => spool.rackSlot);
  assert.ok(assigned.length > 20 && assigned.length < rackSlots.length);
  assert.equal(data.spools.filter((spool) => !spool.rackSlot).length, 4);
  assert.ok(new Set(data.spools.map((spool) => spool.type)).size >= 3);
  assert.ok(new Set(data.spools.map((spool) => spool.percent)).size >= 4);
  data.spools[0].color = "Changed";
  assert.notEqual(createInventory().spools[0].color, "Changed");
});

test("Pages artifact contains only public files and loads the demo before the app", () => {
  const output = build();
  const files = fs.readdirSync(output).sort();
  assert.deepEqual(files, [".nojekyll", "app.js", "assets", "data-model.js", "demo.js", "favicon.ico", "index.html", "site.webmanifest", "spool-visuals.js", "filament-colors.js", "style.css"].sort());
  const html = fs.readFileSync(path.join(output, "index.html"), "utf8");
  assert.ok(html.indexOf('src="data-model.js') < html.indexOf('src="demo.js'));
  assert.ok(html.indexOf('src="demo.js') < html.indexOf('src="app.js'));
  assert.match(html, /<title>Spool Shelf Demo<\/title>/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), /src="demo\.js/);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, "site.webmanifest"), "utf8"));
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(output, icon.src)));
  const preview = fs.readFileSync(path.join(__dirname, "..", "docs", "preview.svg"), "utf8");
  assert.ok(preview.includes(createInventory().spools.length + " spools"));
});
