"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function app(saved = null, preferences = {}) {
  const nodes = new Map();
  const writes = [];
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
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => { writes.push([key, value]); stored.set(key, value); }
    }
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

function spoolFields(instance) {
  const { get } = instance;
  const fields = get("spool-form").elements;
  fields.brand = get("brand-select");
  fields.type = get("material-input");
  fields.color = get("color-input");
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
