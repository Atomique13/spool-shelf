"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function app(saved = null, preferences = {}, demoMode = false) {
  const nodes = new Map();
  const writes = [];
  const reads = [];
  const requests = [];
  const stored = new Map(Object.entries(preferences));
  if (saved !== null) stored.set("spool-shelf-v1", saved);
  const element = () => ({
    elements: {}, value: "", children: [], textContent: "", hidden: false,
    style: {}, classList: { toggle() {} }, listeners: {},
    addEventListener(name, handler) { this.listeners[name] = handler; }, setAttribute() {},
    reset() {}, setCustomValidity() {},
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
    localStorage: {
      getItem: (key) => { reads.push(key); return stored.get(key) ?? null; },
      setItem: (key, value) => { writes.push([key, value]); stored.set(key, value); }
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "data-model.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "spool-visuals.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "filament-colors.js"), "utf8"), context);
  if (demoMode) {
    context.fetch = async (...args) => { requests.push(args); throw new Error("Demo must not call the backend"); };
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "demo", "demo.js"), "utf8"), context);
  }
  vm.runInContext(source, context);
  const evaluate = (expression) => JSON.parse(JSON.stringify(vm.runInContext(expression, context)));
  return { get, writes, evaluate, context, stored, reads, requests };
}

function networkApp(saved = null) {
  const instance = app(saved);
  instance.context.AbortSignal = AbortSignal;
  instance.context.location = { protocol: "http:", replace(url) { this.redirected = url; } };
  instance.context.confirm = () => true;
  return instance;
}

test("automatic color preview follows typing and custom colors survive save and reload", async () => {
  const instance = app();
  const { get, evaluate } = instance;
  const fields = spoolFields(instance);
  evaluate('openSpool(); null');
  fields.brand.value = "SUNLU";
  fields.color.value = "Dark mint green";
  fields.percent.value = "75";
  get("spool-form").listeners.input({ target: fields.color });
  assert.equal(get("color-swatch").value, evaluate('spoolAppearance("Dark mint green").color'));
  get("color-swatch").value = "#123456";
  get("color-swatch").listeners.input();
  assert.equal(get("color-preview-status").textContent, "Custom color");
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-another") });
  assert.equal(evaluate("state.spools[0].colorHex"), "#123456");
  assert.equal(evaluate("draftColorHex"), null);
  assert.equal(get("auto-color").hidden, true);
  assert.equal(fields.color.value, "");
  const refreshed = app(JSON.stringify(evaluate("state")));
  spoolFields(refreshed);
  refreshed.evaluate('openSpool(state.spools[0]); null');
  assert.equal(refreshed.get("color-swatch").value, "#123456");
  refreshed.get("auto-color").listeners.click();
  await refreshed.get("spool-form").listeners.submit({ preventDefault() {}, submitter: refreshed.get("save-spool") });
  assert.equal(refreshed.evaluate('Object.hasOwn(state.spools[0], "colorHex")'), false);
});

test("changing a custom color name returns to inference and unusual names can be chosen manually", () => {
  const instance = app();
  const { get, evaluate } = instance;
  const fields = spoolFields(instance);
  evaluate('openSpool(); null');
  get("color-swatch").value = "#abcdef";
  get("color-swatch").listeners.input();
  fields.color.value = "Ocean Mist";
  get("spool-form").listeners.input({ target: fields.color });
  assert.equal(evaluate("draftColorHex"), null);
  assert.match(get("color-preview-status").textContent, /Unknown shade/);
  assert.equal(get("color-swatch").value, "#b5b5b5");
});

test("spool type selection survives batch entry, editing, reload and can be cleared", async () => {
  const instance = app();
  const { get, evaluate } = instance;
  const fields = spoolFields(instance);
  evaluate('openSpool(); null');
  fields.brand.value = "SUNLU";
  fields.color.value = "Red";
  fields.percent.value = "75";
  get("spool-type-select").value = "SUNLU Gen 3";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-another") });
  assert.equal(evaluate("state.spools[0].spoolType"), "SUNLU Gen 3");
  assert.equal(get("spool-type-select").value, "SUNLU Gen 3");
  assert.equal(fields.color.value, "");
  assert.equal(fields.percent.value, "");
  const refreshed = app(JSON.stringify(evaluate("state")));
  spoolFields(refreshed);
  refreshed.evaluate('openSpool(state.spools[0]); null');
  assert.equal(refreshed.get("spool-type-select").value, "SUNLU Gen 3");
  refreshed.get("spool-type-select").value = "";
  await refreshed.get("spool-form").listeners.submit({ preventDefault() {}, submitter: refreshed.get("save-spool") });
  assert.equal(refreshed.evaluate('Object.hasOwn(state.spools[0], "spoolType")'), false);
});

test("type manager adds weights and renames a type while retaining an open spool draft", async () => {
  const instance = app();
  const { get, evaluate } = instance;
  const fields = spoolFields(instance);
  evaluate('openSpool(); null');
  fields.color.value = "My unsaved color";
  get("manage-spool-types").listeners.click();
  get("spool-type-name").value = "Custom cardboard";
  get("spool-type-weight").value = "123.5";
  await get("spool-type-form").listeners.submit({ preventDefault() {} });
  assert.equal(get("spool-type-select").value, "Custom cardboard");
  assert.match(get("spool-empty-weight").textContent, /123.5 g/);
  assert.equal(fields.color.value, "My unsaved color");
  const row = get("spool-type-list").children.find((row) => row.children[0].textContent.startsWith("Custom cardboard"));
  row.children[1].children[0].listeners.click();
  get("spool-type-name").value = "Custom plastic";
  get("spool-type-weight").value = "";
  await get("spool-type-form").listeners.submit({ preventDefault() {} });
  assert.equal(get("spool-type-select").value, "Custom plastic");
  assert.equal(fields.color.value, "My unsaved color");
  assert.equal(evaluate('state.spoolTypes.find(type => type.name === "Custom plastic").emptyWeight'), null);
  assert.equal(evaluate('state.spoolTypes.some(type => type.name === "Custom cardboard")'), false);
});

test("a failed type edit preserves confirmed catalog, assigned spools and form values", async () => {
  const instance = networkApp();
  const { get, evaluate, context } = instance;
  evaluate('storageMode = "server"; serverReady = true; serverRevision = "revision-1"; null');
  const before = evaluate("state");
  get("spool-type-name").value = "Custom";
  get("spool-type-weight").value = "200";
  context.fetch = async () => response({ error: "Inventory changed" }, 409);
  await get("spool-type-form").listeners.submit({ preventDefault() {} });
  assert.deepEqual(evaluate("state"), before);
  assert.equal(get("spool-type-name").value, "Custom");
  assert.equal(get("spool-type-weight").value, "200");
  assert.match(get("spool-type-status").textContent, /Could not save/);
});

const response = (data, status = 200, revision = '"revision-1"') => ({
  ok: status >= 200 && status < 300, status,
  json: async () => data,
  headers: { get: () => revision }
});

function spoolFields(instance) {
  const { get } = instance;
  const fields = get("spool-form").elements;
  fields.brand = get("brand-select");
  fields.type = get("material-input");
  fields.color = get("color-input");
  fields.rackSlot = get("spool-rack-slot");
  for (const key of ["brand", "type", "color"]) fields[key].required = true;
  fields.type.value = "PLA";
  fields.percent = [0, 25, 50, 75, 100].map((value) => ({ value: String(value), checked: false }));
  Object.defineProperty(fields.percent, "value", {
    get() { return this.find((option) => option.checked)?.value ?? ""; },
    set(value) { this.forEach((option) => { option.checked = option.value === value; }); }
  });
  get("spool-form").reset = () => {
    fields.brand.value = "";
    fields.type.value = "PLA";
    fields.color.value = "";
    fields.percent.value = "";
    fields.rackSlot.value = "";
  };
  return fields;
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
  const instance = networkApp();
  const { get, context, writes, evaluate } = instance;
  const fields = spoolFields(instance);
  fields.brand.value = "eSUN";
  fields.type.value = "PETG";
  fields.color.value = "Cherry Red";
  fields.percent.value = "75";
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
  assert.equal(writes.filter(([key]) => key === "spool-shelf-v1").length, 0);
  assert.equal(evaluate("lastBrand"), "eSUN");
});

test("new entries default to the newest saved spool's brand and focus color", () => {
  const instance = app();
  const fields = spoolFields(instance);
  instance.evaluate('state.spools = [{id:2,brand:"SUNLU",type:"PETG",color:"Red",percent:75},{id:1,brand:"eSUN",type:"PLA",color:"Blue",percent:50}]; state.nextId = 3; openSpool(); null');
  assert.equal(fields.brand.value, "SUNLU");
  assert.equal(fields.type.value, "PLA");
  assert.equal(fields.color.value, "");
  assert.equal(fields.percent.value, "");
  assert.equal(fields.color.focused, true);
});

test("normal Save remembers the brand when reopening the form and after a refresh", async () => {
  const instance = app();
  const { get, evaluate, writes } = instance;
  const fields = spoolFields(instance);
  evaluate('state.brands = ["eSUN", "SUNLU"]; null');
  fields.brand.value = "SUNLU";
  fields.color.value = "Red";
  fields.percent.value = "100";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-spool") });
  evaluate('openSpool(); null');
  assert.equal(fields.brand.value, "SUNLU");
  assert.equal(fields.color.value, "");
  assert.equal(fields.percent.value, "");
  assert.ok(writes.some(([key, value]) => key === "spool-shelf-last-brand" && value === "SUNLU"));

  const saved = evaluate("state");
  saved.spools.unshift({ id: 2, brand: "eSUN", type: "PLA", color: "Blue", percent: 100 });
  saved.nextId = 3;
  const refreshed = app(JSON.stringify(saved), { "spool-shelf-last-brand": "SUNLU" });
  const refreshedFields = spoolFields(refreshed);
  refreshed.evaluate('openSpool(); null');
  assert.equal(refreshedFields.brand.value, "SUNLU");
});

test("adding a brand separately makes it the next default", async () => {
  const instance = app();
  const fields = spoolFields(instance);
  instance.evaluate('state.brands = ["eSUN"]; null');
  instance.get("new-brand-name").value = "SUNLU";
  await instance.get("brand-form").listeners.submit({ preventDefault() {} });
  instance.evaluate('openSpool(); null');
  assert.equal(fields.brand.value, "SUNLU");
  assert.equal(instance.evaluate("state.spools.length"), 0);
});

test("editing a spool keeps its own brand and does not change the next-entry default", async () => {
  const instance = app(null, { "spool-shelf-last-brand": "SUNLU" });
  const fields = spoolFields(instance);
  instance.evaluate('state.brands = ["SUNLU", "eSUN"]; state.spools = [{id:1,brand:"eSUN",type:"PETG",color:"Red",percent:75}]; state.nextId = 2; openSpool(state.spools[0]); null');
  assert.equal(fields.brand.value, "eSUN");
  fields.percent.value = "50";
  await instance.get("spool-form").listeners.submit({ preventDefault() {}, submitter: instance.get("save-spool") });
  instance.evaluate('openSpool(); null');
  assert.equal(fields.brand.value, "SUNLU");
});

test("removed brands are not restored by a remembered preference", () => {
  const instance = app(null, { "spool-shelf-last-brand": "SUNLU" });
  const fields = spoolFields(instance);
  instance.evaluate('state.brands = ["eSUN"]; openSpool(); null');
  assert.equal(fields.brand.value, "eSUN");
  instance.evaluate('state.brands = []; openSpool(); null');
  assert.equal(fields.brand.value, "");
});

test("a failed spool save does not replace the remembered brand", async () => {
  const instance = networkApp();
  const { context, evaluate, get } = instance;
  const fields = spoolFields(instance);
  evaluate('storageMode = "server"; serverReady = true; serverRevision = "old"; lastBrand = "SUNLU"; state.brands = ["eSUN", "SUNLU"]; null');
  context.fetch = async () => response({ error: "Inventory changed on another device. Refresh before saving." }, 409);
  fields.brand.value = "eSUN";
  fields.color.value = "Red";
  fields.percent.value = "50";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-spool") });
  assert.equal(evaluate("lastBrand"), "SUNLU");
  assert.equal(fields.color.value, "Red");
});

test("brand dropdown combines saved brands and existing spool brands without case duplicates", () => {
  const instance = app();
  const fields = spoolFields(instance);
  const { evaluate } = instance;
  evaluate('state.brands = ["eSUN", "Bambu Lab"]; state.spools = [{brand:" ESUN "}, {brand:"Prusament"}]; renderBrandOptions("esun"); null');
  assert.deepEqual(fields.brand.children.map((option) => option.textContent), ["Choose brand", "Bambu Lab", "eSUN", "Prusament"]);
  assert.equal(fields.brand.value, "eSUN");
});

test("brands can be added before entering spools and duplicate names do not write again", async () => {
  const { get, context, evaluate, writes } = app();
  get("new-brand-name").value = "  Bambu   Lab  ";
  await get("brand-form").listeners.submit({ preventDefault() {} });
  assert.deepEqual(evaluate("state.brands"), ["Bambu Lab"]);
  assert.equal(evaluate("state.spools.length"), 0);
  assert.equal(get("new-brand-name").value, "");
  assert.equal(get("new-brand-name").focused, true);
  assert.equal(await vm.runInContext('saveBrand("bambu lab")', context), "Bambu Lab");
  assert.equal(writes.filter(([key]) => key === "spool-shelf-v1").length, 1);
});

test("adding a brand inside the spool form preserves the draft and selects the new brand", async () => {
  const instance = app();
  const { get, context, evaluate } = instance;
  const fields = spoolFields(instance);
  fields.type.value = "PETG";
  fields.color.value = "Cherry Red";
  fields.percent.value = "50";
  get("quick-brand-name").value = "Polymaker";
  await vm.runInContext("saveQuickBrand()", context);
  assert.equal(fields.brand.value, "Polymaker");
  assert.equal(fields.type.value, "PETG");
  assert.equal(fields.color.value, "Cherry Red");
  assert.equal(fields.percent.value, "50");
  assert.equal(get("quick-brand").hidden, true);
  assert.deepEqual(evaluate("state.brands"), ["Polymaker"]);
});

test("failed server brand additions preserve the draft and existing brand choices", async () => {
  const instance = networkApp();
  const { get, context, evaluate } = instance;
  const fields = spoolFields(instance);
  fields.brand.value = "eSUN";
  fields.color.value = "Red";
  get("quick-brand").hidden = false;
  get("quick-brand-name").value = "Polymaker";
  vm.runInContext('storageMode = "server"; serverReady = true; serverRevision = "old"; state.brands = ["eSUN"];', context);
  context.fetch = async () => response({ error: "Inventory changed on another device. Refresh before saving." }, 409);
  await vm.runInContext("saveQuickBrand()", context);
  assert.deepEqual(evaluate("state.brands"), ["eSUN"]);
  assert.equal(fields.brand.value, "eSUN");
  assert.equal(fields.color.value, "Red");
  assert.equal(get("quick-brand").hidden, false);
  assert.equal(get("quick-brand-name").value, "Polymaker");
});

test("editing an existing spool retains its brand in the native dropdown", () => {
  const instance = app();
  const { evaluate } = instance;
  const fields = spoolFields(instance);
  evaluate('state.spools = [{id:1,brand:"eSUN",type:"PETG",color:"Red",percent:75}]; openSpool(state.spools[0]); null');
  assert.equal(fields.brand.value, "eSUN");
  assert.equal(fields.type.value, "PETG");
  assert.equal(fields.color.value, "Red");
  assert.equal(fields.percent.value, "75");
});

test("only unused brands can be removed from the manager", async () => {
  const { get, evaluate, writes } = app();
  evaluate('state.brands = ["Unused", "eSUN"]; state.spools = [{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:100}]; renderBrands(); null');
  let rows = get("brand-list").children;
  const inUse = rows.find((row) => row.children[0].textContent === "eSUN");
  assert.equal(inUse.children[1].disabled, true);
  await inUse.children[1].listeners.click();
  assert.equal(writes.length, 0);
  const unused = rows.find((row) => row.children[0].textContent === "Unused");
  await unused.children[1].listeners.click();
  assert.deepEqual(evaluate("state.brands"), ["eSUN"]);
  rows = get("brand-list").children;
  assert.equal(rows.length, 1);
});

test("the rack has exactly 60 unique positions in 6 rows and 2 columns", () => {
  const { evaluate } = app();
  const slots = evaluate("rackSlots");
  assert.equal(slots.length, 60);
  assert.equal(new Set(slots).size, 60);
  assert.deepEqual(slots.slice(0, 6), ["L1-1", "L1-2", "L1-3", "L1-4", "L1-5", "R1-1"]);
  assert.equal(slots.at(-1), "R6-5");
  assert.equal(evaluate('rackLabel("L1-1")'), "Row 1 · Left · Position 1");
  assert.equal(evaluate('rackLabel("R6-5")'), "Row 6 · Right · Position 5");
});

test("rack overview renders 12 compartments with 5 positions each", () => {
  const { evaluate, get, writes } = app();
  evaluate('showView("rack"); null');
  const bays = get("rack-grid").children;
  assert.equal(bays.length, 12);
  assert.ok(bays.every((bay) => bay.children[1].children.length === 5));
  assert.equal(bays[0].children[0].textContent, "Row 1 · Left");
  assert.equal(bays[1].children[0].textContent, "Row 1 · Right");
  assert.equal(bays[11].children[0].textContent, "Row 6 · Right");
  assert.equal(get("rack-occupancy").textContent, "0 / 60 occupied");
  assert.equal(get("rack-view").hidden, false);
  assert.equal(get("shelf-view").hidden, true);
  assert.equal(writes.length, 0);
});

test("older inventories stay unassigned and their location notes are preserved", () => {
  const data = { version: 1, nextId: 2, count: null, lastCount: null,
    spools: [{ id: 1, brand: "eSUN", type: "PLA", color: "Red", percent: 100, location: "Old cabinet" }] };
  const { evaluate, get, writes } = app(JSON.stringify(data));
  evaluate('showView("rack"); null');
  assert.equal(get("rack-unplaced-title").textContent, "Not on rack (1)");
  assert.deepEqual(evaluate("state"), data);
  assert.equal(writes.length, 0);
});

test("placing, moving, and unassigning a spool preserve weights, notes, and stocktake", async () => {
  const { context, evaluate } = app();
  const original = { id: 1, brand: "", type: "PLA", color: "Red", location: "Old cabinet", mode: "scale", gross: 1000, tare: 250, remaining: 750 };
  evaluate(`state.spools = [${JSON.stringify(original)}]; state.nextId = 2; state.count = {checked:[1]}; null`);
  assert.equal(await vm.runInContext('setRackPosition(1, "L1-1")', context), true);
  assert.deepEqual(evaluate("state.spools[0]"), { ...original, rackSlot: "L1-1" });
  assert.deepEqual(evaluate("state.count.checked"), [1]);
  assert.equal(await vm.runInContext('setRackPosition(1, "R6-5")', context), true);
  assert.equal(evaluate('rackOccupant("L1-1") ?? null'), null);
  assert.equal(evaluate("state.spools[0].rackSlot"), "R6-5");
  assert.equal(await vm.runInContext('setRackPosition(1, null)', context), true);
  assert.equal(evaluate("state.spools[0].rackSlot"), null);
});

test("a rack position cannot hold two spools and invalid positions cannot be saved", async () => {
  const { context, evaluate, writes } = app();
  evaluate('state.spools = [{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:100,rackSlot:"L1-1"},{id:2,brand:"SUNLU",type:"PLA",color:"Blue",percent:50}]; state.nextId = 3; null');
  const before = evaluate("state");
  assert.equal(await vm.runInContext('setRackPosition(2, "L1-1")', context), false);
  assert.equal(await vm.runInContext('setRackPosition(2, "L7-1")', context), false);
  assert.deepEqual(evaluate("state"), before);
  assert.equal(writes.length, 0);
});

test("rack taps open occupied spools or let you place an unassigned spool", async () => {
  const instance = app();
  const { evaluate, get } = instance;
  const fields = spoolFields(instance);
  evaluate('state.spools = [{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:100,rackSlot:"L1-3"},{id:2,brand:"SUNLU",type:"PETG",color:"Blue",percent:50}]; state.nextId = 3; openRackBay("L1"); null');
  get("rack-bay-slots").children[2].listeners.click();
  assert.equal(fields.rackSlot.value, "L1-3");
  assert.equal(fields.color.value, "Red");
  evaluate('openRackBay("L1"); null');
  get("rack-bay-slots").children[0].listeners.click();
  assert.equal(get("rack-spool-select").value, "2");
  await get("rack-assignment-form").listeners.submit({ preventDefault() {} });
  assert.equal(evaluate("state.spools[1].rackSlot"), "L1-1");
  evaluate('openRackSlot("L1-2"); null');
  get("rack-new-spool").listeners.click();
  assert.equal(fields.rackSlot.value, "L1-2");
  assert.equal(fields.color.value, "");
  assert.equal(fields.percent.value, "");
});

test("placed spools can choose occupied positions for swapping, while new spools cannot", () => {
  const instance = app();
  const fields = spoolFields(instance);
  instance.evaluate('state.spools = [{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:100,rackSlot:"L1-1"},{id:2,brand:"eSUN",type:"PLA",color:"Blue",percent:100,rackSlot:"L1-2"}]; state.nextId = 3; openSpool(state.spools[0]); null');
  const options = fields.rackSlot.children.slice(1).flatMap((group) => group.children);
  assert.equal(fields.rackSlot.value, "L1-1");
  assert.equal(options.find((option) => option.value === "L1-1").disabled, false);
  assert.equal(options.find((option) => option.value === "L1-2").disabled, false);
  assert.match(options.find((option) => option.value === "L1-2").textContent, /Swap with/);
  assert.equal(options.find((option) => option.value === "R6-5").disabled, false);
  instance.evaluate('openSpool(); null');
  const newOptions = fields.rackSlot.children.slice(1).flatMap((group) => group.children);
  assert.equal(newOptions.find((option) => option.value === "L1-2").disabled, true);
});

test("saving to an occupied position confirms and swaps both spools in one save", async () => {
  const instance = networkApp();
  const { get, context, evaluate, writes } = instance;
  const fields = spoolFields(instance);
  const source = { id: 1, brand: "SUNLU", type: "PLA", color: "Red", percent: 75, rackSlot: "L1-1", location: "Source note" };
  const target = { id: 2, brand: "Prusament", type: "PETG", color: "Blue", percent: 25, rackSlot: "R6-5", location: "Target note" };
  evaluate(`state.spools = ${JSON.stringify([source, target])}; state.nextId = 3; state.count = {checked:[2]}; openSpool(state.spools[0]); null`);
  const confirmations = [];
  context.confirm = (message) => { confirmations.push(message); return true; };
  fields.rackSlot.value = "R6-5";
  fields.percent.value = "50";
  fields.type.value = "PLA+";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-spool") });
  assert.deepEqual(evaluate("state.spools[0]"), { ...source, rackSlot: "R6-5", percent: 50, type: "PLA+" });
  assert.deepEqual(evaluate("state.spools[1]"), { ...target, rackSlot: "L1-1" });
  assert.deepEqual(evaluate("state.count.checked"), [2]);
  assert.equal(evaluate("isBackup(state)"), true);
  assert.equal(writes.filter(([key]) => key === "spool-shelf-v1").length, 1);
  assert.equal(confirmations.length, 1);
  assert.match(confirmations[0], /S001 in L1-1 with S002 in R6-5/);
});

test("canceling a swap preserves both positions and keeps the unsaved form", async () => {
  const instance = networkApp();
  const { get, context, evaluate, writes } = instance;
  const fields = spoolFields(instance);
  evaluate('state.spools = [{id:1,brand:"SUNLU",type:"PLA",color:"Red",percent:75,rackSlot:"L1-1"},{id:2,brand:"eSUN",type:"PETG",color:"Blue",percent:25,rackSlot:"R6-5"}]; state.nextId = 3; openSpool(state.spools[0]); null');
  const before = evaluate("state");
  context.confirm = () => false;
  fields.rackSlot.value = "R6-5";
  fields.color.value = "Cherry Red";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-spool") });
  assert.deepEqual(evaluate("state"), before);
  assert.equal(fields.color.value, "Cherry Red");
  assert.equal(fields.rackSlot.value, "R6-5");
  assert.equal(writes.length, 0);
});

test("a failed server swap keeps both confirmed positions and sends one complete exchange", async () => {
  const instance = networkApp();
  const { get, context, evaluate, writes } = instance;
  const fields = spoolFields(instance);
  evaluate('state.spools = [{id:1,brand:"SUNLU",type:"PLA",color:"Red",percent:75,rackSlot:"L1-1"},{id:2,brand:"eSUN",type:"PETG",color:"Blue",percent:25,rackSlot:"R6-5"}]; state.nextId = 3; storageMode = "server"; serverReady = true; serverRevision = "old"; openSpool(state.spools[0]); null');
  const before = evaluate("state");
  const submitted = [];
  context.fetch = async (_url, options) => {
    submitted.push(JSON.parse(options.body));
    return response({ error: "Inventory changed on another device. Refresh before saving." }, 409);
  };
  fields.rackSlot.value = "R6-5";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-spool") });
  assert.deepEqual(evaluate("state"), before);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].spools[0].rackSlot, "R6-5");
  assert.equal(submitted[0].spools[1].rackSlot, "L1-1");
  assert.equal(writes.length, 0);
});

test("rack labels show material and remaining level, with spool IDs kept in details", () => {
  const { evaluate, get } = app();
  evaluate('state.spools = [{id:1,brand:"SUNLU",type:"PETG",color:"Red",percent:25,rackSlot:"L1-1"}]; state.nextId = 2; showView("rack"); null');
  const positions = get("rack-grid").children[0].children[1].children;
  assert.equal(positions[0].children[1].textContent, "PETG");
  assert.equal(positions[0].children[2].textContent, "25%");
  assert.match(positions[0].title, /S001/);
  assert.notEqual(positions[0].children[0].innerHTML, positions[1].children[0].innerHTML);
});

test("legacy weights use a neutral unknown-level icon and keep their recorded grams", () => {
  const { evaluate, get } = app();
  evaluate('state.spools = [{id:1,brand:"SUNLU",type:"PLA",color:"Red",mode:"direct",remaining:375,gross:null,tare:null,rackSlot:"L1-1"}]; state.nextId = 2; showView("rack"); null');
  const position = get("rack-grid").children[0].children[1].children[0];
  assert.equal(position.children[2].textContent, "375 g");
  assert.match(position.children[0].innerHTML, />\?<\/text>/);
  assert.equal(evaluate("state.spools[0].percent ?? null"), null);
});

test("batch entry advances to the next free spot in the same compartment", async () => {
  const instance = app();
  const { evaluate, get } = instance;
  const fields = spoolFields(instance);
  evaluate('state.brands = ["SUNLU"]; state.spools = [{id:1,brand:"SUNLU",type:"PLA",color:"Blue",percent:100,rackSlot:"L1-2"}]; state.nextId = 2; openSpool(undefined, "L1-1"); null');
  fields.color.value = "Red";
  fields.percent.value = "100";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-another") });
  assert.equal(evaluate("state.spools[0].rackSlot"), "L1-1");
  assert.equal(fields.rackSlot.value, "L1-3");
  assert.equal(fields.brand.value, "SUNLU");
  assert.equal(fields.color.value, "");
  assert.equal(fields.percent.value, "");
  assert.equal(evaluate('nextRackSlot("L1-5")'), "");
  fields.rackSlot.value = "L1-5";
  fields.color.value = "Green";
  fields.percent.value = "100";
  await get("spool-form").listeners.submit({ preventDefault() {}, submitter: get("save-another") });
  assert.equal(fields.rackSlot.value, "");
  assert.match(get("form-status").textContent, /Choose a position/);
});

test("deleting a spool frees its rack position", async () => {
  const instance = networkApp();
  const { evaluate, get } = instance;
  spoolFields(instance);
  evaluate('state.spools = [{id:1,brand:"eSUN",type:"PLA",color:"Red",percent:100,rackSlot:"L1-1"}]; state.nextId = 2; showView("rack"); openSpool(state.spools[0]); null');
  await get("remove-spool").listeners.click();
  assert.equal(evaluate('rackOccupant("L1-1") ?? null'), null);
  assert.equal(get("rack-occupancy").textContent, "0 / 60 occupied");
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

test("demo starts with a populated rack without reading real inventory or calling the backend", () => {
  const { evaluate, get, reads, requests } = app("PRIVATE_INVENTORY", { "spool-shelf-last-brand": "Private brand" }, true);
  assert.equal(evaluate("storageMode"), "demo");
  assert.equal(evaluate("view"), "rack");
  assert.equal(evaluate("isBackup(state)"), true);
  assert.ok(evaluate("state.spools.length") > 20);
  assert.equal(get("demo-banner").hidden, false);
  assert.equal(get("rack-grid").children.length, 12);
  assert.ok(reads.every((key) => key.startsWith("spool-shelf-demo")));
  assert.equal(evaluate("browserInventory"), null);
  assert.equal(requests.length, 0);
});

test("demo edits persist separately and reset never changes a real inventory or preference", async () => {
  const real = JSON.stringify({ version: 1, nextId: 1, spools: [], count: null, lastCount: null });
  const instance = app(real, { "spool-shelf-last-brand": "Private brand" }, true);
  const { evaluate, context, get, stored, writes, requests } = instance;
  context.confirm = () => true;
  const initial = evaluate("state");
  assert.equal(await vm.runInContext('commit({...state, spools:state.spools.slice(1)})', context), true);
  evaluate('rememberBrand("SUNLU"); null');
  const edited = evaluate("state");
  const refreshed = app(real, Object.fromEntries(stored), true);
  assert.deepEqual(refreshed.evaluate("state"), edited);
  assert.equal(refreshed.evaluate("lastBrand"), "SUNLU");
  await get("reset-demo").listeners.click();
  assert.deepEqual(evaluate("state"), initial);
  assert.equal(stored.get("spool-shelf-v1"), real);
  assert.equal(stored.get("spool-shelf-last-brand"), "Private brand");
  assert.ok(writes.every(([key]) => key.startsWith("spool-shelf-demo")));
  assert.equal(requests.length, 0);
});

test("demo remains interactive when browser persistence is unavailable", async () => {
  const { context, evaluate, get, requests } = app(null, {}, true);
  context.localStorage.setItem = () => { throw new Error("Storage unavailable"); };
  const before = evaluate("state.spools.length");
  assert.equal(await vm.runInContext('commit({...state, spools:state.spools.slice(1)})', context), true);
  assert.equal(evaluate("state.spools.length"), before - 1);
  assert.match(get("storage-status").textContent, /reset when you reload/);
  assert.equal(requests.length, 0);
});

test("corrupted demo storage restores examples while normal app remains empty without user data", () => {
  const demo = app(null, { "spool-shelf-demo-v1": "not valid JSON" }, true);
  assert.equal(demo.evaluate("loadProblem"), false);
  assert.equal(demo.evaluate("isBackup(state)"), true);
  const normal = app();
  assert.equal(normal.evaluate("state.spools.length"), 0);
  assert.equal(normal.evaluate("demo"), null);
  assert.equal(normal.evaluate("storageKey"), "spool-shelf-v1");
});
