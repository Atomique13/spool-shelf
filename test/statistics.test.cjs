"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function app(saved = null) {
  const nodes = new Map();
  const writes = [];
  const element = () => ({
    elements: {}, value: "", children: [], textContent: "", hidden: false,
    addEventListener() {}, setAttribute() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  });
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  const context = vm.createContext({
    Intl, setTimeout, clearTimeout,
    document: { getElementById: get, createElement: element, querySelectorAll: () => [], querySelector: () => null },
    localStorage: { getItem: () => saved, setItem: (...args) => writes.push(args) }
  });
  vm.runInContext(source, context);
  const evaluate = (expression) => JSON.parse(JSON.stringify(vm.runInContext(expression, context)));
  return { get, writes, evaluate };
}

test("color shades combine, joined names work, ambiguous names stay separate", () => {
  const { evaluate } = app();
  for (const name of ["Red", "Cherry Red", "Lightred", "DARK RED", "Crimson"]) {
    assert.equal(evaluate(`colorFamily(${JSON.stringify(name)})`), "Red");
  }
  assert.equal(evaluate('colorFamily("Light Grey")'), "Gray");
  assert.equal(evaluate('colorFamily("Red / Blue")'), "Multicolor");
  assert.equal(evaluate('colorFamily("Rainbow")'), "Multicolor");
  assert.equal(evaluate('colorFamily("Infrared")'), "infrared");
  assert.equal(evaluate('colorFamily("Ocean Mist")'), "ocean mist");
});

test("three red PLA shades total 3 kg full and 1.5 kg half-full", () => {
  const { evaluate } = app();
  for (const percent of [100, 50]) {
    const spools = ["Red", "Cherry Red", "Lightred"].map((color, i) => ({
      type: ["PLA", "pla", " PLA "][i], color, percent
    }));
    const stats = evaluate(`inventoryStatistics(${JSON.stringify(spools)})`);
    assert.equal(stats.groups.length, 1);
    assert.equal(stats.groups[0].spools, 3);
    assert.equal(stats.totalGrams, percent === 100 ? 3000 : 1500);
  }
});

test("materials stay separate and empty spools contribute zero weight", () => {
  const { evaluate } = app();
  const stats = evaluate(`inventoryStatistics([
    {type:"PLA",color:"Red",percent:0},
    {type:"PETG",color:"Red",percent:75},
    {type:"PLA+",color:"Red",percent:25}
  ])`);
  assert.equal(stats.groups.length, 3);
  assert.equal(stats.totalGrams, 1000);
  assert.equal(stats.groups.find((group) => group.material === "PLA").grams, 0);
});

test("legacy grams and unknown weights are handled without stale grams overriding percentages", () => {
  const { evaluate } = app();
  const stats = evaluate(`inventoryStatistics([
    {type:"PLA",color:"Blue",remaining:375},
    {type:"PLA",color:"Blue",remaining:null},
    {type:"PLA",color:"Blue",percent:50,remaining:1000}
  ])`);
  assert.equal(stats.totalGrams, 875);
  assert.equal(stats.unknown, 1);
  assert.equal(stats.groups[0].unknown, 1);
});

test("statistics render, update after edits, and never write inventory data", () => {
  const { evaluate, get, writes } = app();
  assert.equal(get("statistics-total").textContent, "0 kg remaining");
  assert.equal(get("statistics-table").hidden, true);
  evaluate(`state.spools = ["Red", "Cherry Red", "Lightred"].map(color => ({type:"PLA",color,percent:100})); renderStatistics(); null`);
  assert.equal(get("statistics-total").textContent, "3 kg remaining");
  assert.equal(get("statistics-body").children.length, 1);
  assert.deepEqual(get("statistics-body").children[0].children.map((cell) => cell.textContent), ["PLA", "Red", "3", "3 kg"]);
  evaluate('state.spools[0].percent = 50; renderStatistics(); null');
  assert.equal(get("statistics-total").textContent, "2.5 kg remaining");
  evaluate('state.spools.push({type:"PLA",color:"Red",remaining:null}); renderStatistics(); null');
  assert.equal(get("statistics-total").textContent, "2.5 kg known remaining");
  assert.equal(get("statistics-body").children[0].children[3].textContent, "2.5 kg + unknown");
  assert.equal(writes.length, 0);
});

test("version 1 percentage and legacy weight backups remain valid", () => {
  const { evaluate } = app();
  const spools = [
    { id: 1, brand: "eSUN", type: "PLA", color: "Red", percent: 100 },
    { id: 1, brand: "", type: "PLA", color: "Red", mode: "direct", remaining: 375, tare: null, gross: null },
    { id: 1, brand: "", type: "PLA", color: "Red", mode: "scale", remaining: 750, tare: 250, gross: 1000 },
    { id: 1, brand: "", type: "PLA", color: "Red", mode: "unknown", remaining: null, tare: null, gross: null }
  ];
  for (const spool of spools) {
    const backup = { version: 1, nextId: 2, spools: [spool], count: { checked: [1] }, lastCount: null };
    assert.equal(evaluate(`isBackup(${JSON.stringify(backup)})`), true);
  }
  assert.equal(evaluate('isBackup({version:1,nextId:2,spools:[{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:33}],count:null,lastCount:null})'), false);
});

test("invalid saved inventory is preserved and blocks overwriting", () => {
  const { evaluate, writes } = app('{"version":999}');
  assert.equal(evaluate('loadProblem'), true);
  assert.equal(evaluate('commit(emptyShelf())'), false);
  assert.equal(writes.length, 0);
});
