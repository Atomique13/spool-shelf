"use strict";
(function (root) {
  const model = typeof module !== "undefined" && module.exports ? require("../data-model") : root.ShelfData;

  function createInventory() {
    let seed = 4242;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const choose = (values) => values[Math.floor(random() * values.length)];
    const brands = ["SUNLU", "eSUN", "Bambu Lab", "Prusament", "Polymaker", "Overture"];
    const colors = ["Matte Black", "White", "Red", "Cherry Red", "Light Red", "Orange", "Yellow", "Forest Green", "Blue", "Light Blue", "Purple", "Pink", "Silver", "Gold", "Beige", "Teal"];
    const spools = [];
    for (const rackSlot of model.rackSlots) {
      if (rackSlot === "R6-5" || (!rackSlot.startsWith("L1-") && random() > 0.7)) continue;
      const id = spools.length + 1;
      const firstColors = ["Red", "Cherry Red", "Light Red"];
      spools.push({
        id, brand: choose(brands.slice(0, 5)), type: id <= 3 ? "PLA" : choose(["PLA", "PLA", "PLA", "PETG", "PETG", "TPU", "ASA"]),
        color: firstColors[id - 1] ?? choose(colors),
        percent: id <= 3 ? 100 : choose([0, 25, 50, 75, 75, 100, 100, 100]), rackSlot
      });
    }
    for (const color of ["Matte Black", "Transparent", "Light Blue", "Cherry Red"]) {
      spools.push({ id: spools.length + 1, brand: choose(brands.slice(0, 5)), type: choose(["PLA", "PETG", "TPU"]), color, percent: choose([25, 50, 75, 100]), rackSlot: null });
    }
    for (const spool of spools) {
      if (spool.brand === "SUNLU") spool.spoolType = "SUNLU Gen " + (spool.id % 3 + 1);
      if (spool.brand === "Bambu Lab") spool.spoolType = "Bambu spool";
    }
    return { ...model.emptyShelf(), brands, nextId: spools.length + 1, spools: spools.reverse() };
  }

  const demo = { createInventory };
  if (typeof module !== "undefined" && module.exports) module.exports = demo;
  else root.SpoolShelfDemo = demo;
})(globalThis);
