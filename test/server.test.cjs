"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { createApp, createStore } = require("../server");
const { emptyShelf } = require("../data-model");

const inventory = (percent = 100) => ({
  version: 1, nextId: 2,
  spools: [{ id: 1, brand: "eSUN", type: "PLA", color: "Cherry Red", percent }],
  count: { checked: [1] }, lastCount: null
});

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spool-shelf-test-"));
  t.after(() => {
    const resolved = path.resolve(dir);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith("spool-shelf-test-"));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return dir;
}

async function server(t, options = {}) {
  const dir = directory(t);
  const app = createApp({ username: "test", password: "test-password", dataFile: path.join(dir, "data.json"), backupIntervalMs: 0, ...options });
  const http = app.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(async () => {
    app.locals.close();
    await new Promise((resolve) => http.close(resolve));
  });
  const base = `http://127.0.0.1:${http.address().port}`;
  let cookie = "";
  const request = (url, init = {}) => fetch(base + url, { redirect: "manual", ...init, headers: { Cookie: cookie, ...init.headers } });
  const login = async () => {
    const response = await request("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "test", password: "test-password" }) });
    assert.equal(response.status, 200);
    const header = response.headers.get("set-cookie");
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Lax/i);
    cookie = header.split(";")[0];
  };
  const read = async () => {
    const response = await request("/api/data");
    assert.equal(response.status, 200);
    return { data: await response.json(), revision: response.headers.get("etag") };
  };
  const write = (data, revision, route = "/api/data") => request(route, {
    method: "POST", headers: { "Content-Type": "application/json", "If-Match": revision }, body: JSON.stringify(data)
  });
  return { app, dir, request, login, read, write };
}

test("login protects inventory, app files, and backups; logout ends the session", async (t) => {
  const { request, login } = await server(t);
  assert.equal((await request("/")).status, 302);
  assert.equal((await request("/api/data")).status, 401);
  assert.equal((await request("/api/backups")).status, 401);
  assert.equal((await request("/app.js")).status, 302);
  assert.equal((await request("/filament-colors.js")).status, 302);
  assert.equal((await request("/login.html")).status, 200);
  await login();
  assert.equal((await request("/")).status, 200);
  assert.equal((await request("/filament-colors.js")).status, 200);
  assert.equal((await request("/api/data")).status, 200);
  assert.equal((await request("/api/logout", { method: "POST" })).status, 200);
  assert.equal((await request("/api/data")).status, 401);
});

test("favicons and home-screen icons load before sign-in with valid image formats", async (t) => {
  const { request } = await server(t);
  const svg = await request("/assets/icon.svg");
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get("content-type"), /image\/svg\+xml/);
  assert.match(await svg.text(), /<svg/);
  const favicon = await request("/favicon.ico");
  assert.equal(favicon.status, 200);
  const ico = Buffer.from(await favicon.arrayBuffer());
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  assert.deepEqual([ico[6], ico[22], ico[38]], [16, 32, 48]);
  const manifestResponse = await request("/site.webmanifest");
  assert.equal(manifestResponse.status, 200);
  assert.match(manifestResponse.headers.get("content-type"), /application\/manifest\+json/);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.name, "Spool Shelf");
  for (const icon of [...manifest.icons, { src: "assets/apple-touch-icon.png", sizes: "180x180" }]) {
    const response = await request("/" + icon.src);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /image\/png/);
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), icon.sizes);
  }
  assert.equal((await request("/api/data")).status, 401);
});

test("saved spools and stocktake survive a new storage instance", async (t) => {
  const { login, read, write, dir } = await server(t);
  await login();
  const first = await read();
  assert.deepEqual(first.data, emptyShelf());
  const saved = await write(inventory(), first.revision);
  assert.equal(saved.status, 200);
  assert.notEqual(saved.headers.get("etag"), first.revision);
  assert.deepEqual((await read()).data, inventory());
  const reopened = createStore(path.join(dir, "data.json"));
  assert.deepEqual(reopened.read().data, inventory());
});

test("expired login sessions are removed and cannot access inventory", async (t) => {
  const { app, login, request } = await server(t);
  await login();
  const sessions = app.locals.sessionStore;
  const active = await new Promise((resolve, reject) => sessions.all((error, data) => error ? reject(error) : resolve(data)));
  const [id] = Object.keys(active);
  assert.ok(id);
  active[id].cookie.maxAge = 1;
  await new Promise((resolve, reject) => sessions.set(id, active[id], (error) => error ? reject(error) : resolve()));
  await new Promise((resolve) => setTimeout(resolve, 20));
  sessions.prune();
  assert.equal((await request("/api/data")).status, 401);
  const remaining = await new Promise((resolve, reject) => sessions.length((error, count) => error ? reject(error) : resolve(count)));
  assert.equal(remaining, 0);
});

test("stale device saves and invalid inventories do not overwrite shared data", async (t) => {
  const { login, read, write } = await server(t);
  await login();
  const first = await read();
  assert.equal((await write(inventory(), first.revision)).status, 200);
  assert.equal((await write(inventory(25), first.revision)).status, 409);
  const current = await read();
  assert.equal((await write(inventory(33), current.revision)).status, 400);
  assert.equal((await write({ ...inventory(), nextId: 1 }, current.revision)).status, 400);
  assert.deepEqual((await read()).data, inventory());
});

test("import backs up the previous inventory and server backups can be restored", async (t) => {
  const { login, read, write, request } = await server(t);
  await login();
  let current = await read();
  await write(inventory(), current.revision);
  current = await read();
  assert.equal((await write(inventory(25), current.revision, "/api/import")).status, 200);
  const backups = await (await request("/api/backups")).json();
  const previous = backups.find((item) => item.kind === "import");
  assert.ok(previous);
  const recovered = await request("/api/backups/" + previous.name);
  assert.match(recovered.headers.get("content-disposition"), /attachment/);
  const data = await recovered.json();
  assert.deepEqual(data, inventory());
  current = await read();
  assert.equal((await write(data, current.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, inventory());
  const manual = await request("/api/backups", { method: "POST" });
  assert.equal(manual.status, 200);
  assert.ok((await manual.json()).some((item) => item.kind === "manual"));
});

test("older weight-based JSON remains unchanged through import and download", async (t) => {
  const { login, read, write } = await server(t);
  await login();
  const data = inventory();
  data.spools = [{ id: 1, brand: "", type: "PLA", color: "Red", location: "Rack A", mode: "scale", gross: 1000, tare: 250, remaining: 750 }];
  const initial = await read();
  assert.equal((await write(data, initial.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, data);
});

test("brand catalogs persist and survive backup restore, including unused brands", async (t) => {
  const { login, read, write, request, dir } = await server(t);
  await login();
  const data = { ...emptyShelf(), brands: ["eSUN", "Polymaker"] };
  const initial = await read();
  assert.equal((await write(data, initial.revision)).status, 200);
  assert.deepEqual((await read()).data, data);
  assert.deepEqual(createStore(path.join(dir, "data.json")).read().data.brands, data.brands);
  const current = await read();
  assert.equal((await write(inventory(), current.revision, "/api/import")).status, 200);
  const backups = await (await request("/api/backups")).json();
  const previous = backups.find((item) => item.kind === "import");
  const recovered = await (await request("/api/backups/" + previous.name)).json();
  assert.deepEqual(recovered, data);
  const afterImport = await read();
  assert.equal((await write(recovered, afterImport.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, data);
});

test("invalid or duplicate brand catalogs are rejected without overwriting inventory", async (t) => {
  const { login, read, write } = await server(t);
  await login();
  const initial = await read();
  for (const brands of [null, "eSUN", [42], [" "], ["x".repeat(61)], ["eSUN", " ESUN "], ["Bambu Lab", "Bambu  Lab"]]) {
    assert.equal((await write({ ...emptyShelf(), brands }, initial.revision)).status, 400);
  }
  assert.deepEqual((await read()).data, initial.data);
});

test("spool types and empty weights persist, back up and restore alongside older inventories", async (t) => {
  const { login, read, write, request, dir } = await server(t);
  await login();
  const data = inventory(75);
  data.spoolTypes = [{ name: "SUNLU Gen 3", emptyWeight: 145.5 }];
  data.spools[0].spoolType = "SUNLU Gen 3";
  let current = await read();
  assert.equal((await write(data, current.revision)).status, 200);
  assert.deepEqual(createStore(path.join(dir, "data.json")).read().data, data);
  current = await read();
  assert.equal((await write({ ...data, spoolTypes: [] }, current.revision)).status, 400);
  assert.deepEqual((await read()).data, data);
  assert.equal((await write(inventory(), current.revision, "/api/import")).status, 200);
  const backups = await (await request("/api/backups")).json();
  const previous = backups.find((item) => item.kind === "import");
  const recovered = await (await request("/api/backups/" + previous.name)).json();
  assert.deepEqual(recovered, data);
  current = await read();
  assert.equal((await write(recovered, current.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, data);
});

test("custom icon colors persist through backup restore and reject invalid color values", async (t) => {
  const { login, read, write, request, dir } = await server(t);
  await login();
  const data = inventory(75);
  data.spools[0].colorHex = "#123456";
  let current = await read();
  assert.equal((await write(data, current.revision)).status, 200);
  assert.deepEqual(createStore(path.join(dir, "data.json")).read().data, data);
  current = await read();
  for (const colorHex of [null, "red", "#123", "#12345g", 123456]) {
    const invalid = structuredClone(data);
    invalid.spools[0].colorHex = colorHex;
    assert.equal((await write(invalid, current.revision)).status, 400);
  }
  assert.equal((await write(inventory(), current.revision, "/api/import")).status, 200);
  const backups = await (await request("/api/backups")).json();
  const previous = backups.find(item => item.kind === "import");
  const recovered = await (await request("/api/backups/" + previous.name)).json();
  assert.deepEqual(recovered, data);
  current = await read();
  assert.equal((await write(recovered, current.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, data);
});

test("rack positions persist on disk and survive backup restore", async (t) => {
  const { login, read, write, request, dir } = await server(t);
  await login();
  const data = inventory();
  data.spools[0].rackSlot = "L1-1";
  data.spools[0].location = "Original location note";
  let current = await read();
  assert.equal((await write(data, current.revision)).status, 200);
  assert.deepEqual(createStore(path.join(dir, "data.json")).read().data, data);
  current = await read();
  const moved = structuredClone(data);
  moved.spools[0].rackSlot = "R6-5";
  assert.equal((await write(moved, current.revision, "/api/import")).status, 200);
  const backups = await (await request("/api/backups")).json();
  const previous = backups.find((item) => item.kind === "import");
  const recovered = await (await request("/api/backups/" + previous.name)).json();
  assert.deepEqual(recovered, data);
  current = await read();
  assert.equal((await write(recovered, current.revision, "/api/import")).status, 200);
  assert.deepEqual((await read()).data, data);
});

test("duplicate and out-of-range rack positions are rejected without overwriting data", async (t) => {
  const { login, read, write } = await server(t);
  await login();
  const initial = await read();
  for (const rackSlot of ["L0-1", "L7-1", "R1-6", "C1-1", 1, {}]) {
    const data = inventory();
    data.spools[0].rackSlot = rackSlot;
    assert.equal((await write(data, initial.revision)).status, 400);
  }
  const duplicate = inventory();
  duplicate.spools[0].rackSlot = "L1-1";
  duplicate.spools.push({ ...duplicate.spools[0], id: 2 });
  duplicate.nextId = 3;
  assert.equal((await write(duplicate, initial.revision)).status, 400);
  assert.deepEqual((await read()).data, initial.data);
});

test("a rack swap persists as one revision and stale retries cannot reverse it", async (t) => {
  const { moveRackSpool } = require("../data-model");
  const { login, read, write, dir } = await server(t);
  await login();
  const data = inventory();
  data.spools[0].rackSlot = "L1-1";
  data.spools.push({ id: 2, brand: "Prusament", type: "PETG", color: "Blue", percent: 25, rackSlot: "R6-5", location: "Keep this note" });
  data.nextId = 3;
  let current = await read();
  assert.equal((await write(data, current.revision)).status, 200);
  current = await read();
  const swapped = { ...data, spools: moveRackSpool(data.spools, 1, "R6-5", true) };
  const response = await write(swapped, current.revision);
  assert.equal(response.status, 200);
  assert.notEqual(response.headers.get("etag"), current.revision);
  assert.deepEqual((await read()).data, swapped);
  assert.deepEqual(createStore(path.join(dir, "data.json")).read().data, swapped);
  assert.equal((await write(data, current.revision)).status, 409);
  assert.deepEqual((await read()).data, swapped);
});

test("a full 60-position rack still allows extra unassigned inventory", async (t) => {
  const { login, read, write } = await server(t);
  const { rackSlots } = require("../data-model");
  await login();
  const data = { ...emptyShelf(), nextId: 61, spools: rackSlots.map((rackSlot, index) => ({
    id: index + 1, brand: "SUNLU", type: "PLA", color: "Red", percent: 100, rackSlot
  })) };
  let current = await read();
  assert.equal((await write(data, current.revision)).status, 200);
  current = await read();
  data.spools.push({ id: 61, brand: "SUNLU", type: "PLA", color: "Blue", percent: 100 });
  data.nextId = 62;
  assert.equal((await write(data, current.revision)).status, 200);
  assert.equal((await read()).data.spools.length, 61);
});

test("automatic backups run on startup and periodically", async (t) => {
  const { app } = await server(t, { backupIntervalMs: 20 });
  assert.equal(app.locals.store.backups().filter((item) => item.kind === "auto").length, 1);
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.ok(app.locals.store.backups().filter((item) => item.kind === "auto").length > 1);
});

test("backup retention keeps 5 automatic and 10 import backups", (t) => {
  const store = createStore(path.join(directory(t), "data.json"));
  for (let i = 0; i < 13; i++) {
    store.backup("auto");
    store.backup("import");
  }
  assert.equal(store.backups().filter((item) => item.kind === "auto").length, 5);
  assert.equal(store.backups().filter((item) => item.kind === "import").length, 10);
});

test("corrupt saved data is preserved rather than reset during startup", (t) => {
  const file = path.join(directory(t), "data.json");
  fs.writeFileSync(file, '{"version":999}');
  assert.throws(() => createStore(file), /invalid/i);
  assert.equal(fs.readFileSync(file, "utf8"), '{"version":999}');
});

test("failed atomic writes preserve the last confirmed inventory", (t) => {
  const file = path.join(directory(t), "data.json");
  const store = createStore(file);
  const initial = store.read();
  fs.mkdirSync(file + ".tmp");
  assert.throws(() => store.save(inventory(), initial.revision));
  assert.deepEqual(store.read(), initial);
});
