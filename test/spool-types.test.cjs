"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { emptyShelf, isBackup, getSpoolTypes, saveSpoolType, removeSpoolType } = require("../data-model");

test("older inventories need no spool types or assignments and are not modified", () => {
  const data = { version: 1, nextId: 2, count: null, lastCount: null,
    spools: [{ id: 1, brand: "SUNLU", type: "PLA", color: "Black", percent: 75 }] };
  const original = JSON.stringify(data);
  assert.equal(isBackup(data), true);
  assert.equal(getSpoolTypes(data).length, 5);
  assert.ok(getSpoolTypes(data).every((type) => type.emptyWeight === null));
  assert.equal(JSON.stringify(data), original);
});

test("renaming a spool type preserves filament weights, notes, rack, and count", () => {
  let data = saveSpoolType(emptyShelf(), null, "Custom reel", 145.5);
  data = { ...data, nextId: 2, count: { checked: [1] }, spools: [
    { id: 1, brand: "SUNLU", type: "PLA", color: "Black", mode: "scale", gross: 700, tare: 200, remaining: 500, location: "Printer", rackSlot: "L1-1", spoolType: "Custom reel" }
  ] };
  const original = structuredClone(data);
  const next = saveSpoolType(data, "Custom reel", "Reusable reel", 160);
  assert.equal(isBackup(next), true);
  assert.deepEqual(next.spools, [{ ...original.spools[0], spoolType: "Reusable reel" }]);
  assert.deepEqual(next.count, original.count);
  assert.deepEqual(data, original);
  assert.throws(() => removeSpoolType(next, "Reusable reel"), /in use/);
  assert.equal(getSpoolTypes(removeSpoolType({ ...next, spools: [] }, "Reusable reel")).some((type) => type.name === "Reusable reel"), false);
});

test("invalid type catalogs, weights and dangling spool references are rejected", () => {
  for (const spoolTypes of [null, {}, [null], [{ name: " ", emptyWeight: null }],
    [{ name: "Reel", emptyWeight: -1 }], [{ name: "Reel", emptyWeight: "100" }],
    [{ name: "Reel", emptyWeight: null }, { name: "reel", emptyWeight: 100 }]]) {
    assert.equal(isBackup({ ...emptyShelf(), spoolTypes }), false);
  }
  for (const emptyWeight of [-1, NaN, Infinity, "100", 100001]) {
    assert.throws(() => saveSpoolType(emptyShelf(), null, "Custom", emptyWeight), /weight/);
  }
  assert.throws(() => saveSpoolType(emptyShelf(), null, "sunlu gen 1", null), /already exists/);
  assert.throws(() => saveSpoolType(emptyShelf(), "Missing", "Custom", 100), /no longer exists/);
  const data = { ...emptyShelf(), nextId: 2, spools: [{ id: 1, brand: "SUNLU", type: "PLA", color: "Red", percent: 50, spoolType: "Missing" }] };
  assert.equal(isBackup(data), false);
  for (const value of [0, 100.25, null]) assert.equal(isBackup(saveSpoolType(emptyShelf(), null, "Custom", value)), true);
});
