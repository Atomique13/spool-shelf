"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spoolSvg, emptySlotSvg } = require("../spool-visuals");
const { moveRackSpool, isBackup, emptyShelf } = require("../data-model");

test("five remaining levels have distinct spool graphics and free spots have a separate symbol", () => {
  const icons = [0, 25, 50, 75, 100].map(spoolSvg);
  assert.equal(new Set(icons).size, 5);
  for (const icon of icons) {
    assert.match(icon, /viewBox="0 0 64 64"/);
    assert.doesNotMatch(icon, />\?<\/text>/);
    assert.notEqual(icon, emptySlotSvg());
  }
  assert.doesNotMatch(spoolSvg(0), /fill="currentColor"/);
  assert.match(spoolSvg(100), /fill="currentColor"/);
  assert.match(emptySlotSvg(), /stroke-dasharray/);
});

test("unknown weights are not silently represented as empty or full spools", () => {
  const unknown = spoolSvg(undefined);
  assert.match(unknown, />\?<\/text>/);
  assert.equal(spoolSvg(null), unknown);
  assert.notEqual(unknown, spoolSvg(0));
  assert.notEqual(unknown, spoolSvg(100));
  assert.notEqual(unknown, emptySlotSvg());
});

test("swapping is immutable, preserves metadata, and leaves a valid unique placement", () => {
  const source = Object.freeze({ id: 1, brand: "SUNLU", type: "PLA", color: "Red", percent: 75, rackSlot: "L1-1" });
  const target = Object.freeze({ id: 2, brand: "eSUN", type: "PETG", color: "Blue", percent: 25, rackSlot: "R6-5" });
  const spools = Object.freeze([source, target]);
  const swapped = moveRackSpool(spools, 1, "R6-5", true);
  assert.deepEqual(swapped, [{ ...source, rackSlot: "R6-5" }, { ...target, rackSlot: "L1-1" }]);
  assert.equal(source.rackSlot, "L1-1");
  assert.equal(target.rackSlot, "R6-5");
  assert.equal(isBackup({ ...emptyShelf(), nextId: 3, spools: swapped }), true);
});

test("an unplaced spool cannot evict an occupant and ordinary moves require no swap", () => {
  const spools = [{ id: 1, rackSlot: null }, { id: 2, rackSlot: "L1-1" }];
  assert.throws(() => moveRackSpool(spools, 1, "L1-1", true), /occupied/);
  assert.throws(() => moveRackSpool(spools, 2, "L7-1"), /position/);
  const moved = moveRackSpool(spools, 2, "R6-5");
  assert.equal(moved[1].rackSlot, "R6-5");
  assert.equal(moved[0].rackSlot, null);
});
