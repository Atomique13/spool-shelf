"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { isBackup, rackSlots } = require("../data-model");
const { createInventory } = require("../demo/demo");
const { spoolSvg, emptySlotSvg } = require("../spool-visuals");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "_site");

function preview(data) {
  const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[char]));
  const colors = { black: "#0b0b0b", white: "#f5f7fb", red: "#ff8080", orange: "#ffb46d", yellow: "#f7de77", green: "#8edb9f", blue: "#82baff", purple: "#c5a5ff", pink: "#f6a9d8", silver: "#c1cad8", gold: "#f3ca74", beige: "#e6ceaa", teal: "#73d8cb" };
  const occupied = new Map(data.spools.filter((spool) => spool.rackSlot).map((spool) => [spool.rackSlot, spool]));
  const kg = data.spools.reduce((total, spool) => total + spool.percent / 100, 0);
  const icon = fs.readFileSync(path.join(root, "assets/icon.svg"), "utf8").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="960" viewBox="0 0 1000 960" role="img" aria-labelledby="title desc">',
    '<title id="title">Spool Shelf example rack</title><desc id="desc">Illustration of the demo inventory in a rack with two columns, six rows, and five spool positions per compartment.</desc>',
    '<rect width="1000" height="960" rx="18" fill="#1a1a1a"/>',
    '<g font-family="system-ui, sans-serif" fill="#e8e8e8">',
    '<svg x="32" y="24" width="48" height="48" viewBox="0 0 512 512">' + icon + '</svg>',
    '<text x="96" y="57" font-size="27" font-weight="700">Spool Shelf</text>',
    '<text x="968" y="54" text-anchor="end" font-size="15" fill="#b5b5b5">Interactive demo</text>',
    '<text x="32" y="108" font-size="17" fill="#b5b5b5">' + data.spools.length + ' spools · ' + occupied.size + ' / 60 rack positions · ' + kg.toFixed(2) + ' kg remaining</text>',
    '<path d="M32 130h936" stroke="#484848"/>',
    '<text x="32" y="168" font-size="21" font-weight="650">Your rack</text>',
    '<text x="968" y="167" text-anchor="end" font-size="13" fill="#b5b5b5">Rows top to bottom · Positions left to right</text>',
    '<path d="M36 190v722h928V190" fill="none" stroke="#555" stroke-width="8"/>'
  ];
  for (let row = 1; row <= 6; row++) {
    for (const [column, side] of ["L", "R"].entries()) {
      const x = 44 + column * 460;
      const y = 196 + (row - 1) * 120;
      parts.push('<rect x="' + x + '" y="' + y + '" width="452" height="112" rx="3" fill="#262626" stroke="#484848"/>');
      parts.push('<path d="M' + x + ' ' + (y + 108) + 'h452" stroke="#555" stroke-width="5"/>');
      parts.push('<text x="' + (x + 12) + '" y="' + (y + 20) + '" font-size="13" fill="#b5b5b5">Row ' + row + ' · ' + (side === "L" ? "Left" : "Right") + '</text>');
      for (let position = 1; position <= 5; position++) {
        const spool = occupied.get(side + row + "-" + position);
        const cx = x + (position - 0.5) * 90.4;
        const cy = y + 49;
        const family = spool && Object.keys(colors).find((color) => spool.color.toLowerCase().includes(color));
        const color = colors[family] ?? "#b5b5b5";
        parts.push('<g transform="translate(' + (cx - 27) + ' ' + (cy - 27) + ') scale(.84375)" color="' + color + '">' + (spool ? spoolSvg(spool.percent) : emptySlotSvg()) + '</g>');
        parts.push('<text x="' + cx + '" y="' + (y + 88) + '" text-anchor="middle" font-size="12">' + escape(spool ? spool.type : "—") + '</text>');
        if (spool) parts.push('<text x="' + cx + '" y="' + (y + 102) + '" text-anchor="middle" font-size="11" fill="#b5b5b5">' + spool.percent + '%</text>');
      }
    }
  }
  parts.push('<text x="32" y="945" font-size="14" fill="#b5b5b5">Example inventory · Material labels and remaining filament shown on each spool</text></g></svg>');
  return parts.join("\n") + "\n";
}

function build() {
  const data = createInventory();
  if (!isBackup(data) || rackSlots.length !== 60) throw new Error("Invalid demo inventory.");
  // Only this generated directory is removed; never follow an output symlink.
  if (path.dirname(output) !== root || path.basename(output) !== "_site" ||
      (fs.existsSync(output) && fs.lstatSync(output).isSymbolicLink())) throw new Error("Unexpected Pages output path.");
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output);
  for (const file of ["app.js", "data-model.js", "spool-visuals.js", "style.css", "favicon.ico", "site.webmanifest"]) fs.copyFileSync(path.join(root, file), path.join(output, file));
  fs.cpSync(path.join(root, "assets"), path.join(output, "assets"), { recursive: true });
  fs.copyFileSync(path.join(root, "demo/demo.js"), path.join(output, "demo.js"));
  const original = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const html = original.replace(/<script src="app\.js(?:\?[^"]*)?" defer><\/script>/,
    (tag) => '<script src="demo.js?v=1" defer></script>\n' + tag).replace("<title>Spool Shelf</title>", "<title>Spool Shelf Demo</title>");
  if (html === original) throw new Error("Could not find the app script for the demo entry page.");
  fs.writeFileSync(path.join(output, "index.html"), html);
  fs.writeFileSync(path.join(output, ".nojekyll"), "");
  fs.writeFileSync(path.join(root, "docs/preview.svg"), preview(data));
  console.log("Demo staged in _site/ with " + data.spools.length + " example spools. README preview updated.");
  return output;
}

if (require.main === module) build();
module.exports = { build };
