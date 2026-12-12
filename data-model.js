"use strict";
(function (root) {
const levels = [0, 25, 50, 75, 100];
const modes = ["unknown", "full", "scale", "direct"];
const emptyShelf = () => ({ version: 1, nextId: 1, spools: [], brands: [], count: null, lastCount: null });
const rackSlots = Array.from({ length: 6 }, (_, row) => ["L", "R"].flatMap((side) =>
  Array.from({ length: 5 }, (_, position) => side + (row + 1) + "-" + (position + 1)))).flat();

function rackLabel(slot) {
  if (!rackSlots.includes(slot)) return "Not on rack";
  return "Row " + slot[1] + " · " + (slot[0] === "L" ? "Left" : "Right") + " · Position " + slot[3];
}

function moveRackSpool(spools, id, slot, swap = false) {
  if (slot === "") slot = null;
  if (slot !== null && !rackSlots.includes(slot)) throw new Error("Choose a rack position.");
  const source = spools.find((spool) => spool.id === id);
  if (!source) throw new Error("Spool not found.");
  const target = slot && spools.find((spool) => spool.rackSlot === slot && spool.id !== id);
  if (target && (!swap || !rackSlots.includes(source.rackSlot))) throw new Error("That rack position is occupied. Choose another.");
  return spools.map((spool) => {
    if (spool.id === id) return { ...spool, rackSlot: slot };
    if (target && spool.id === target.id) return { ...spool, rackSlot: source.rackSlot };
    return spool;
  });
}

function normalizeBrand(brand) {
  return brand.trim().replace(/\s+/g, " ");
}

function getBrands(data) {
  const brands = new Map();
  for (const value of [...(data.brands ?? []), ...data.spools.map((spool) => spool.brand)]) {
    const brand = normalizeBrand(value);
    if (brand && !brands.has(brand.toLowerCase())) brands.set(brand.toLowerCase(), brand);
  }
  return [...brands.values()].sort((a, b) => a.localeCompare(b));
}

function isWeight(value, minimum = 0) {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= 100000;
}

function isSpool(spool) {
  if (!spool || !Number.isSafeInteger(spool.id) || spool.id < 1 ||
      !["color", "brand", "type"].every((key) => typeof spool[key] === "string" && spool[key].length <= 60) ||
      !spool.color.trim() || !spool.type.trim() ||
      (spool.location !== undefined && (typeof spool.location !== "string" || spool.location.length > 60)) ||
      (spool.rackSlot != null && spool.rackSlot !== "" && !rackSlots.includes(spool.rackSlot))) return false;
  if (Object.hasOwn(spool, "percent")) return levels.includes(spool.percent);
  return modes.includes(spool.mode) &&
    (spool.tare === null || isWeight(spool.tare)) &&
    (spool.mode === "unknown" ? spool.remaining === null : isWeight(spool.remaining)) &&
    (spool.mode === "scale" ? isWeight(spool.gross) && spool.tare !== null &&
      spool.gross >= spool.tare && spool.remaining === netWeight(spool.gross, spool.tare) : spool.gross === null) &&
    (spool.mode !== "full" || spool.remaining >= 1);
}

function isBackup(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.spools) ||
      !data.spools.every(isSpool) || !Number.isSafeInteger(data.nextId) || data.nextId < 1) return false;
  if (data.brands !== undefined && (!Array.isArray(data.brands) ||
      !data.brands.every((brand) => typeof brand === "string" && brand.length <= 60 && brand.trim()) ||
      new Set(data.brands.map((brand) => normalizeBrand(brand).toLowerCase())).size !== data.brands.length)) return false;
  const ids = new Set(data.spools.map((spool) => spool.id));
  if (ids.size !== data.spools.length || data.spools.some((spool) => spool.id >= data.nextId)) return false;
  const occupied = data.spools.map((spool) => spool.rackSlot).filter(Boolean);
  if (new Set(occupied).size !== occupied.length) return false;
  const count = data.count;
  if (count !== null && (!count || !Array.isArray(count.checked) ||
      new Set(count.checked).size !== count.checked.length || !count.checked.every((id) => ids.has(id)))) return false;
  const last = data.lastCount;
  return last === null || (last && typeof last.finishedAt === "string" &&
    Number.isFinite(Date.parse(last.finishedAt)) && Number.isSafeInteger(last.checked) && last.checked >= 0 &&
    Array.isArray(last.pending) && last.pending.every((id) => Number.isSafeInteger(id) && id > 0 && id < data.nextId));
}

function netWeight(gross, tare) {
  return Math.round((gross - tare) * 100) / 100;
}

const api = { levels, emptyShelf, isWeight, isSpool, isBackup, netWeight, normalizeBrand, getBrands, rackSlots, rackLabel, moveRackSpool };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.ShelfData = api;
})(globalThis);
