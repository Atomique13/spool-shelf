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
    style: {}, classList: { toggle() {} }, listeners: {},
    addEventListener(name, handler) { this.listeners[name] = handler; }, setAttribute() {},
    focus() { this.focused = true; }, close() {}, showModal() {},
    querySelector() { return element(); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  });
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, element());
    if (id === "row-template") nodes.get(id).content = { firstElementChild: { cloneNode: element } };
    return nodes.get(id);
  };
  const context = vm.createContext({
    Intl, setTimeout, clearTimeout,
    document: { getElementById: get, createElement: element, querySelectorAll: () => [], querySelector: () => null },
    localStorage: { getItem: () => saved, setItem: (...args) => writes.push(args) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "data-model.js"), "utf8"), context);
  vm.runInContext(source, context);
  const evaluate = (expression) => JSON.parse(JSON.stringify(vm.runInContext(expression, context)));
  return { get, writes, evaluate, context };
}

function networkApp(saved = null) {
  const instance = app(saved);
  instance.context.AbortSignal = AbortSignal;
  instance.context.location = { protocol: "http:", replace(url) { this.redirected = url; } };
  instance.context.confirm = () => true;
  return instance;
}

const response = (data, status = 200, revision = '"revision-1"') => ({
  ok: status >= 200 && status < 300, status,
  json: async () => data,
  headers: { get: () => revision }
});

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

test("invalid saved inventory is preserved and blocks overwriting", async () => {
  const { evaluate, writes, context } = app('{"version":999}');
  assert.equal(evaluate('loadProblem'), true);
  assert.equal(await vm.runInContext('commit(emptyShelf())', context), false);
  assert.equal(writes.length, 0);
});

test("server mode loads shared inventory while preserving browser data for migration", async () => {
  const local = { version: 1, nextId: 2, spools: [{ id: 1, brand: "Old", type: "PLA", color: "Red", percent: 100 }], count: null, lastCount: null };
  const { get, writes, context, evaluate } = networkApp(JSON.stringify(local));
  context.fetch = async () => response({ version: 1, nextId: 1, spools: [], count: null, lastCount: null });
  await vm.runInContext("connectStorage()", context);
  assert.equal(evaluate("storageMode"), "server");
  assert.equal(evaluate("state.spools.length"), 0);
  assert.deepEqual(evaluate("browserInventory"), local);
  assert.equal(get("import-browser").hidden, false);
  assert.equal(writes.length, 0);
});

test("an unavailable backend blocks writes rather than silently saving locally", async () => {
  const { context, writes, evaluate } = networkApp();
  context.fetch = async () => response({}, 503);
  await vm.runInContext("connectStorage()", context);
  assert.equal(evaluate("serverReady"), false);
  assert.equal(await vm.runInContext("commit(emptyShelf())", context), false);
  assert.equal(writes.length, 0);
});

test("importing a browser inventory saves it to the server and keeps the original browser copy", async () => {
  const local = { version: 1, nextId: 2, spools: [{ id: 1, brand: "Old", type: "PLA", color: "Red", percent: 100 }], count: null, lastCount: null };
  const { get, writes, context, evaluate } = networkApp(JSON.stringify(local));
  const requests = [];
  context.fetch = async (url, options) => {
    requests.push(url);
    if (!options.method) return response({ version: 1, nextId: 1, spools: [], count: null, lastCount: null });
    return response(JSON.parse(options.body), 200, '"imported"');
  };
  await vm.runInContext("connectStorage()", context);
  await get("import-browser").listeners.click();
  assert.deepEqual(evaluate("state"), local);
  assert.deepEqual(requests, ["/api/data", "/api/import"]);
  assert.deepEqual(writes, [["spool-shelf-server-migrated", "true"]]);
  assert.equal(get("import-browser").hidden, true);
});

test("static hosting keeps browser-only mode, while expired login redirects", async () => {
  const { context, evaluate } = networkApp();
  context.fetch = async () => response({}, 404);
  await vm.runInContext("connectStorage()", context);
  assert.equal(evaluate("storageMode"), "local");
  context.fetch = async () => response({}, 401);
  await vm.runInContext("connectStorage()", context);
  assert.equal(context.location.redirected, "/login.html");
  assert.equal(evaluate("storageMode"), "server");
});

test("Save & add another waits for server confirmation and keeps brand and material", async () => {
  const { get, context, writes, evaluate } = networkApp();
  const fields = get("spool-form").elements;
  fields.brand = { value: "eSUN", required: true };
  fields.type = { value: "PETG", required: true };
  fields.color = { value: "Cherry Red", required: true, focus() { this.focused = true; } };
  fields.percent = [0, 25, 50, 75, 100].map((value) => ({ value: String(value), checked: value === 75 }));
  Object.defineProperty(fields.percent, "value", { get() { return this.find((option) => option.checked)?.value ?? ""; } });
  vm.runInContext('storageMode = "server"; serverReady = true; serverRevision = "old";', context);
  let release;
  let submitted;
  context.fetch = async (_url, options) => {
    submitted = JSON.parse(options.body);
    await new Promise((resolve) => { release = resolve; });
    return response(submitted);
  };
  const handler = get("spool-form").listeners.submit;
  const pending = handler({ preventDefault() {}, submitter: get("save-another") });
  assert.equal(fields.color.value, "Cherry Red");
  assert.equal(evaluate("state.spools.length"), 0);
  assert.equal(await vm.runInContext("commit(emptyShelf())", context), false);
  release();
  await pending;
  assert.equal(fields.brand.value, "eSUN");
  assert.equal(fields.type.value, "PETG");
  assert.equal(fields.color.value, "");
  assert.equal(fields.color.focused, true);
  assert.equal(fields.percent.value, "");
  assert.equal(submitted.spools[0].percent, 75);
  assert.equal(evaluate("state.spools.length"), 1);
  assert.equal(writes.length, 0);
});

test("failed or conflicting server saves retain the form and last confirmed state", async () => {
  const { get, context, evaluate, writes } = networkApp();
  vm.runInContext('storageMode = "server"; serverReady = true; serverRevision = "old";', context);
  context.fetch = async () => response({ error: "Inventory changed on another device. Refresh before saving." }, 409);
  assert.equal(await vm.runInContext("commit({...emptyShelf(), nextId: 5})", context), false);
  assert.equal(evaluate("state.nextId"), 1);
  assert.equal(evaluate("serverRevision"), "old");
  assert.match(get("storage-status").textContent, /another device/);
  context.fetch = async () => { throw new Error("Network unavailable"); };
  assert.equal(await vm.runInContext("commit({...emptyShelf(), nextId: 5})", context), false);
  assert.equal(evaluate("state.nextId"), 1);
  assert.equal(writes.length, 0);
});
