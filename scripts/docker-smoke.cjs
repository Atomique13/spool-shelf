"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

const image = process.argv[2] || "spool-shelf:test";
const name = "spool-shelf-smoke-" + process.pid + "-" + randomBytes(4).toString("hex");
const volume = name + "-data";
const password = randomBytes(18).toString("hex");
let base;
let cookie = "";
let volumeCreated = false;
let containerCreated = false;

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", timeout: 60000 }).trim();
const request = (url, options = {}) => fetch(base + url, {
  redirect: "manual", signal: AbortSignal.timeout(5000), ...options,
  headers: { Cookie: cookie, ...options.headers }
});

async function start() {
  docker("run", "-d", "--name", name, "--publish", "127.0.0.1::80",
    "--mount", "type=volume,source=" + volume + ",target=/app/data",
    "--env", "AUTH_USERNAME=test", "--env", "AUTH_PASSWORD=" + password, image);
  containerCreated = true;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const info = JSON.parse(docker("inspect", name))[0];
    if (!info.State.Running || info.State.Health?.Status === "unhealthy") throw new Error("Test container stopped or became unhealthy.");
    if (info.State.Health?.Status === "healthy") {
      base = "http://127.0.0.1:" + info.NetworkSettings.Ports["80/tcp"][0].HostPort;
      cookie = "";
      return;
    }
    await delay(1000);
  }
  throw new Error("Test container did not become healthy within 60 seconds.");
}

async function login() {
  const response = await request("/api/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "test", password })
  });
  assert.equal(response.status, 200);
  cookie = response.headers.get("set-cookie").split(";")[0];
}

async function read() {
  const response = await request("/api/data");
  assert.equal(response.status, 200);
  return { data: await response.json(), revision: response.headers.get("etag") };
}

const save = (data, revision, route = "/api/data") => request(route, {
  method: "POST", headers: { "Content-Type": "application/json", "If-Match": revision },
  body: JSON.stringify(data)
});

async function main() {
  docker("volume", "create", volume);
  volumeCreated = true;
  try {
    console.log("Starting isolated Docker smoke test...");
    await start();
    assert.equal((await request("/login.html")).status, 200);
    assert.equal((await request("/favicon.ico")).status, 200);
    assert.equal((await request("/assets/icon.svg")).status, 200);
    const manifest = await (await request("/site.webmanifest")).json();
    for (const icon of manifest.icons) assert.equal((await request("/" + icon.src)).status, 200);
    assert.equal((await request("/api/data")).status, 401);
    await login();
    assert.equal((await request("/")).status, 200);
    for (const asset of ["app.js", "data-model.js", "spool-visuals.js", "filament-colors.js", "style.css"]) assert.equal((await request("/" + asset)).status, 200);

    const initial = await read();
    const data = { version: 1, nextId: 2, brands: ["Smoke test", "Unused brand"],
      spoolTypes: [{ name: "Test reel", emptyWeight: 145.5 }],
      spools: [{ id: 1, brand: "Smoke test", type: "PLA", color: "Cherry Red", colorHex: "#123456", percent: 100, rackSlot: "L1-1", spoolType: "Test reel" }],
      count: { checked: [1] }, lastCount: null };
    assert.equal((await save(data, initial.revision)).status, 200);
    assert.equal((await save(data, initial.revision)).status, 409);
    const current = await read();
    data.spools[0].percent = 25;
    assert.equal((await save(data, current.revision, "/api/import")).status, 200);

    const backupsResponse = await request("/api/backups");
    assert.equal(backupsResponse.status, 200);
    const previous = (await backupsResponse.json()).find((item) => item.kind === "import");
    assert.ok(previous);
    const backupResponse = await request("/api/backups/" + encodeURIComponent(previous.name));
    assert.equal(backupResponse.status, 200);
    const backup = await backupResponse.json();
    assert.equal(backup.spools[0].percent, 100);
    assert.deepEqual(backup.spoolTypes, data.spoolTypes);
    assert.equal(backup.spools[0].spoolType, "Test reel");
    assert.equal(backup.spools[0].colorHex, "#123456");

    docker("exec", name, "node", "-e", "const fs=require('node:fs'); for(const name of ['.env','.git','test','scripts','README.md']) { if(fs.existsSync('/app/'+name)) throw new Error('Unexpected image file: '+name); }");
    console.log("Passed: health, login, saving, conflict detection, backups, and runtime image contents.");

    docker("rm", "-f", name);
    containerCreated = false;
    await start();
    await login();
    assert.deepEqual((await read()).data, data);
    assert.ok((await (await request("/api/backups")).json()).some((item) => item.name === previous.name));
    console.log("Passed: inventory, stocktake, and backups persist after replacing the container.");
  } catch (error) {
    if (containerCreated) {
      try { console.error(docker("logs", "--tail", "30", name)); } catch {}
    }
    throw error;
  } finally {
    if (containerCreated) docker("rm", "-f", name);
    if (volumeCreated) docker("volume", "rm", volume);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
