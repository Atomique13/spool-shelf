"use strict";

const $ = (id) => document.getElementById(id);
const demo = globalThis.SpoolShelfDemo ?? null;
const storageKey = demo ? "spool-shelf-demo-v1" : "spool-shelf-v1";
const lastBrandKey = demo ? "spool-shelf-demo-last-brand" : "spool-shelf-last-brand";
const { emptyShelf, isWeight, isSpool, isBackup, normalizeBrand, getBrands, getSpoolTypes, saveSpoolType, removeSpoolType, rackSlots, rackLabel, moveRackSpool } = ShelfData;
const { spoolSvg, emptySlotSvg } = SpoolVisuals;
const grams = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const form = $("spool-form");
const fields = form.elements;

let view = demo ? "rack" : "shelf";
let editingId = null;
let toastTimer;
let state = demo ? demo.createInventory() : emptyShelf();
let loadProblem = false;
let storageMode = demo ? "demo" : "local";
let serverReady = false;
let serverRevision = null;
let saving = false;
let browserInventory = null;
let lastBrand = "";
let activeRackSlot = null;
let editingSpoolType = null;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const data = JSON.parse(saved);
    if (!isBackup(data)) throw new Error("Invalid inventory");
    state = data;
    if (!demo && (data.spools.length || data.brands?.length || data.spoolTypes?.length) && localStorage.getItem("spool-shelf-server-migrated") !== "true") browserInventory = data;
  }
} catch {
  loadProblem = !demo;
}
try { lastBrand = localStorage.getItem(lastBrandKey) || ""; } catch {}

function notify(message) {
  const dialog = document.querySelector("dialog[open]");
  if (dialog) {
    dialog.querySelector('[role="status"]').textContent = message;
    return;
  }
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 4200);
}

function setBusy(busy) {
  const controls = [...document.querySelectorAll("button, input, select")];
  const previous = controls.map((control) => control.disabled);
  if (busy) controls.forEach((control) => { control.disabled = true; });
  return () => controls.forEach((control, index) => { control.disabled = previous[index]; });
}

function storageStatus(message) {
  $("storage-status").textContent = message;
}

async function requestJSON(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000), ...options });
  if (!response.ok) {
    if (response.status === 401) $("sign-in").hidden = false;
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.error || "Could not reach server storage. Refresh before retrying.");
  }
  return { data: await response.json(), revision: response.headers.get("ETag") };
}

async function connectStorage() {
  storageMode = "loading";
  storageStatus("Connecting…");
  const unlock = setBusy(true);
  try {
    const response = await fetch("/api/data", { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (response.status === 404) {
      storageMode = "local";
      storageStatus("Saved in this browser.");
      return;
    }
    storageMode = "server";
    if (response.status === 401) {
      location.replace("/login.html");
      throw new Error("Sign in to load your inventory.");
    }
    if (!response.ok) throw new Error("Could not load server inventory. Refresh to retry.");
    const data = await response.json();
    const revision = response.headers.get("ETag");
    if (!isBackup(data) || !revision) throw new Error("Could not read server inventory. No changes were made.");
    state = data;
    serverRevision = revision;
    serverReady = true;
    loadProblem = false;
    $("logout").hidden = false;
    $("refresh-shelf").hidden = false;
    $("backup-description").textContent = "Restore replaces the shared inventory.";
    $("server-backups").hidden = false;
    $("import-browser").hidden = !browserInventory;
    if (browserInventory) storageStatus("Saved on server. Browser inventory available in Backup.");
    else storageStatus("Saved on server.");
  } catch (error) {
    storageMode = "server";
    storageStatus(error.message || "Server unavailable. Refresh to retry.");
    $("refresh-shelf").hidden = false;
  } finally {
    unlock();
    render();
  }
}

async function commit(next, restore = false) {
  if (saving) return false;
  if (storageMode === "loading" || (storageMode === "server" && !serverReady)) {
    notify("Load the server inventory before saving. Refresh to retry.");
    return false;
  }
  if (loadProblem && !restore) {
    notify("The saved shelf could not be opened. Restore a backup before saving changes.");
    return false;
  }
  saving = true;
  const unlock = setBusy(true);
  try {
    if (storageMode === "server") {
      const result = await requestJSON(restore ? "/api/import" : "/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "If-Match": serverRevision },
        body: JSON.stringify(next)
      });
      if (!isBackup(result.data) || !result.revision) throw new Error("Could not confirm the save. Refresh before retrying.");
      next = result.data;
      serverRevision = result.revision;
      storageStatus("Saved on server.");
    } else if (storageMode === "demo") {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        storageStatus("Demo · Saved in this browser.");
      } catch { storageStatus("Demo · Changes reset when you reload."); }
    } else {
      localStorage.setItem(storageKey, JSON.stringify(next));
    }
    loadProblem = false;
    state = next;
    render();
    return true;
  } catch (error) {
    const message = storageMode === "server" ? error.message || "Could not confirm the save. Refresh before retrying." : "Couldn’t save. Check that this browser allows site storage.";
    notify(message);
    storageStatus(message);
    return false;
  } finally {
    saving = false;
    unlock();
  }
}

function spoolId(id) {
  return "S" + String(id).padStart(3, "0");
}

function weightText(weight) {
  return grams.format(weight) + " g";
}

function remainingText(spool) {
  if (spool.percent !== undefined) return spool.percent + "%";
  return spool.remaining === null ? "Unknown" : weightText(spool.remaining);
}

const swatches = {
  black: "#0b0b0b", white: "#f5f7fb", gray: "#aab5c2", grey: "#aab5c2",
  red: "#ff8080", orange: "#ffb46d", yellow: "#f7de77", green: "#8edb9f",
  blue: "#82baff", cyan: "#78dfe9", teal: "#73d8cb", purple: "#c5a5ff",
  violet: "#c5a5ff", pink: "#f6a9d8", brown: "#c59d84", beige: "#e6ceaa",
  gold: "#f3ca74", silver: "#c1cad8"
};

const colorAliases = { grey: "gray", violet: "purple", crimson: "red", scarlet: "red", burgundy: "red", maroon: "red" };

function colorFamily(color) {
  const words = color.toLowerCase().trim().split(/[^a-z]+/).filter(Boolean);
  const families = new Set();
  for (const word of words) {
    // Recognize joined shade names such as lightred without matching arbitrary substrings.
    const base = word.replace(/^(?:(?:light|dark|cherry|bright|deep|pale|neon|pastel|matte|silk))+(?=[a-z])/, "");
    const family = colorAliases[base] ?? base;
    if (Object.hasOwn(swatches, family)) families.add(family);
  }
  if (families.size > 1 || words.some((word) => ["multicolor", "multicolour", "rainbow"].includes(word))) return "Multicolor";
  if (families.size === 1) {
    const [family] = families;
    return family[0].toUpperCase() + family.slice(1);
  }
  // Keep unrecognized names separate rather than guessing their color.
  return color.trim().toLowerCase().replace(/\s+/g, " ");
}

function inventoryStatistics(spools) {
  const groups = new Map();
  let totalGrams = 0;
  let unknown = 0;
  for (const spool of spools) {
    const material = spool.type.trim().replace(/\s+/g, " ").toUpperCase();
    const color = colorFamily(spool.color);
    const key = JSON.stringify([material, color]);
    if (!groups.has(key)) groups.set(key, { material, color, spools: 0, grams: 0, unknown: 0 });
    const group = groups.get(key);
    group.spools++;
    const remaining = spool.percent !== undefined ? spool.percent * 10 : spool.remaining;
    if (typeof remaining === "number" && Number.isFinite(remaining)) {
      group.grams += remaining;
      totalGrams += remaining;
    } else {
      group.unknown++;
      unknown++;
    }
  }
  return {
    groups: [...groups.values()].sort((a, b) => a.material.localeCompare(b.material) || a.color.localeCompare(b.color)),
    totalGrams, unknown
  };
}

function renderStatistics() {
  const stats = inventoryStatistics(state.spools);
  const kilograms = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
  const kgText = (value) => kilograms.format(value / 1000) + " kg";
  $("statistics-total").textContent = kgText(stats.totalGrams) + (stats.unknown ? " known remaining" : " remaining");
  $("statistics-unknown").textContent = stats.unknown ?
    stats.unknown + " spool(s) have unknown weight and are excluded from kilogram totals." : "";
  $("statistics-empty").hidden = state.spools.length > 0;
  $("statistics-table").hidden = state.spools.length === 0;
  const rows = stats.groups.map((group) => {
    const row = document.createElement("tr");
    const values = [group.material, group.color, String(group.spools),
      group.unknown === group.spools ? "Unknown" : kgText(group.grams) + (group.unknown ? " + unknown" : "")];
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  });
  $("statistics-body").replaceChildren(...rows);
}

function row(spool, counted) {
  const element = $("row-template").content.firstElementChild.cloneNode(true);
  element.querySelector("h3").textContent = spool.color;
  element.querySelector(".spool-meta").textContent =
    [spoolId(spool.id), spool.type, spool.brand, spool.location, spool.rackSlot, spool.spoolType].filter(Boolean).join(" · ");
  paintSpoolIcon(element.querySelector(".spool-icon"), spool);

  const weight = element.querySelector(".spool-weight");
  weight.textContent = remainingText(spool);
  weight.classList.toggle("low", spool.percent === 25 || spool.percent === 0);
  weight.classList.toggle("unknown", spool.percent === undefined && spool.remaining === null);

  const edit = element.querySelector(".edit");
  edit.setAttribute("aria-label", "Edit " + spoolId(spool.id) + " " + spool.color);
  edit.addEventListener("click", () => openSpool(spool));
  if (counted !== undefined) {
    const check = element.querySelector(".check");
    check.hidden = false;
    check.textContent = counted ? "Undo count" : "Mark counted";
    check.setAttribute("aria-label", check.textContent + " for " + spoolId(spool.id) + " " + spool.color);
    check.addEventListener("click", async () => {
      const current = state.count.checked;
      const checked = counted ? current.filter((id) => id !== spool.id) : [...current, spool.id];
      if (await commit({ ...state, count: { checked } })) {
        const nextCheck = $(counted ? "checked-list" : "pending-list").querySelector(".check");
        (nextCheck ?? $("finish-count")).focus();
      }
    });
  }
  return element;
}

function fillList(id, spools, message, counted) {
  const list = $(id);
  list.replaceChildren(...spools.map((spool) => row(spool, counted)));
  if (!spools.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = message;
    list.append(empty);
  }
}

function render() {
  renderStatistics();
  $("total-spools").textContent = state.spools.length;
  $("total-low").textContent = state.spools.filter((spool) => spool.percent === 25).length;
  $("total-empty").textContent = state.spools.filter((spool) => spool.percent === 0).length;
  $("shelf-tab").setAttribute("aria-pressed", String(view === "shelf"));
  $("count-tab").setAttribute("aria-pressed", String(view === "count"));
  $("rack-tab").setAttribute("aria-pressed", String(view === "rack"));
  $("shelf-view").hidden = view !== "shelf";
  $("count-view").hidden = view !== "count";
  $("rack-view").hidden = view !== "rack";
  if (view === "count") {
    renderCount();
    return;
  }
  if (view === "rack") {
    renderRack();
    return;
  }
  const query = $("search").value.trim().toLowerCase().split(/\s+/);
  const filter = $("filter").value;
  const shown = state.spools.filter((spool) => {
    const searchable = [spoolId(spool.id), spool.color, spool.brand, spool.type, spool.location, spool.rackSlot, spool.spoolType].join(" ").toLowerCase();
    return query.every((term) => searchable.includes(term)) &&
      (filter === "all" || (filter === "unestimated" && spool.percent === undefined) || Number(filter) === spool.percent);
  });
  $("results").textContent = shown.length + " of " + state.spools.length;
  fillList("shelf-list", shown, state.spools.length ? "No spools match these filters." :
    "No spools yet. Add your first spool.");
}

function renderCount() {
  const active = state.count !== null;
  $("start-count").hidden = active || state.spools.length === 0;
  $("finish-count").hidden = !active;
  $("cancel-count").hidden = !active;
  $("count-lists").hidden = !active;
  $("count-progress").hidden = !active;
  if (!active) {
    const last = state.lastCount;
    if (last) {
      const missing = last.pending.length ? " Still unchecked at finish: " + last.pending.map(spoolId).join(", ") + "." : " All spools were checked.";
      $("count-description").textContent = "Last stocktake " + shortDate.format(new Date(last.finishedAt)) +
        " · " + last.checked + " counted." + missing;
    } else {
      $("count-description").textContent = state.spools.length ?
        "Check each spool as you find it. Edit its remaining percentage if it has changed." :
        "Add your first spool to start a stocktake.";
    }
    return;
  }
  const checkedIds = new Set(state.count.checked);
  const checked = state.spools.filter((spool) => checkedIds.has(spool.id));
  const pending = state.spools.filter((spool) => !checkedIds.has(spool.id));
  $("count-description").textContent = checked.length + " of " + state.spools.length + " spools counted.";
  $("count-progress").max = Math.max(1, state.spools.length);
  $("count-progress").value = checked.length;
  $("pending-count").textContent = pending.length;
  $("checked-count").textContent = checked.length;
  fillList("pending-list", pending, "Every spool has been checked.", false);
  fillList("checked-list", checked, "Counted spools will appear here.", true);
}

function showView(next) {
  view = next;
  render();
}

function rackOccupant(slot, exceptId = null) {
  return state.spools.find((spool) => spool.rackSlot === slot && spool.id !== exceptId);
}

function paintSpoolIcon(icon, spool) {
  // SVG markup contains only fixed shapes and one of the five validated levels.
  icon.innerHTML = spoolSvg(spool.percent);
  const family = colorFamily(spool.color).toLowerCase();
  icon.style.color = Object.hasOwn(swatches, family) ? swatches[family] : "#b5b5b5";
}

function rackSpoolIcon(spool) {
  const icon = document.createElement("span");
  icon.className = "spool-icon rack-reel" + (spool ? "" : " rack-reel-empty");
  icon.setAttribute("aria-hidden", "true");
  if (spool) {
    paintSpoolIcon(icon, spool);
  } else icon.innerHTML = emptySlotSvg();
  return icon;
}

function renderRack() {
  const assigned = state.spools.filter((spool) => rackSlots.includes(spool.rackSlot));
  $("rack-occupancy").textContent = assigned.length + " / 60 occupied";
  const bays = [];
  for (let row = 1; row <= 6; row++) {
    for (const side of ["L", "R"]) {
      const bay = side + row;
      const slots = rackSlots.filter((slot) => slot.startsWith(bay + "-"));
      const occupied = slots.filter((slot) => rackOccupant(slot)).length;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "rack-compartment";
      button.setAttribute("aria-label", "Row " + row + ", " + (side === "L" ? "left" : "right") + ", " + occupied + " of 5 occupied");
      const title = document.createElement("span");
      title.className = "rack-bay-title";
      title.textContent = "Row " + row + " · " + (side === "L" ? "Left" : "Right");
      const preview = document.createElement("span");
      preview.className = "rack-preview";
      for (const slot of slots) {
        const spool = rackOccupant(slot);
        const position = document.createElement("span");
        position.className = "rack-preview-position";
        const label = document.createElement("span");
        label.className = "rack-preview-material";
        label.textContent = spool ? spool.type : "—";
        const level = document.createElement("span");
        level.className = "rack-preview-level";
        level.textContent = spool ? remainingText(spool) : "";
        position.title = spool ? [spoolId(spool.id), spool.type, spool.color, remainingText(spool), slot].join(" · ") : slot + " · Empty";
        position.append(rackSpoolIcon(spool), label, level);
        preview.append(position);
      }
      button.append(title, preview);
      button.addEventListener("click", () => openRackBay(bay));
      bays.push(button);
    }
  }
  $("rack-grid").replaceChildren(...bays);
  const unplaced = state.spools.filter((spool) => !spool.rackSlot);
  $("rack-unplaced-title").textContent = "Not on rack (" + unplaced.length + ")";
  fillList("rack-unplaced-list", unplaced, "Every spool has a rack position.");
}

function openRackBay(bay) {
  $("rack-bay-title").textContent = "Row " + bay[1] + " · " + (bay[0] === "L" ? "Left" : "Right");
  $("rack-bay-status").textContent = "";
  const buttons = rackSlots.filter((slot) => slot.startsWith(bay + "-")).map((slot) => {
    const spool = rackOccupant(slot);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rack-position quiet";
    const text = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = slot + " · " + (spool ? spoolId(spool.id) + " " + spool.color : "Empty");
    const meta = document.createElement("span");
    meta.className = "hint";
    meta.textContent = spool ? [spool.brand, spool.type, remainingText(spool)].filter(Boolean).join(" · ") : "Place a spool";
    text.append(title, meta);
    button.append(rackSpoolIcon(spool), text);
    button.addEventListener("click", () => {
      $("rack-bay-dialog").close();
      if (spool) openSpool(spool);
      else openRackSlot(slot);
    });
    return button;
  });
  $("rack-bay-slots").replaceChildren(...buttons);
  $("rack-bay-dialog").showModal();
}

function openRackSlot(slot) {
  activeRackSlot = slot;
  $("rack-slot-title").textContent = rackLabel(slot);
  $("rack-slot-status").textContent = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose spool";
  const unplaced = state.spools.filter((spool) => !spool.rackSlot);
  const options = unplaced.map((spool) => {
    const option = document.createElement("option");
    option.value = String(spool.id);
    option.textContent = [spoolId(spool.id), spool.brand, spool.type, spool.color, remainingText(spool)].filter(Boolean).join(" · ");
    return option;
  });
  $("rack-spool-select").replaceChildren(placeholder, ...options);
  $("rack-spool-select").value = unplaced.length === 1 ? String(unplaced[0].id) : "";
  $("rack-place-spool").disabled = unplaced.length === 0;
  $("rack-slot-dialog").showModal();
}

function confirmRackPlacement(source, slot) {
  const target = slot && rackOccupant(slot, source?.id);
  if (!target) return true;
  if (!source || !rackSlots.includes(source.rackSlot)) {
    notify("That rack position is occupied. Choose another.");
    return false;
  }
  return confirm("Swap " + spoolId(source.id) + " in " + source.rackSlot + " with " + spoolId(target.id) + " in " + slot + "?");
}

async function setRackPosition(id, slot) {
  if (slot !== null && !rackSlots.includes(slot)) {
    notify("Choose a rack position.");
    return false;
  }
  const source = state.spools.find((spool) => spool.id === id);
  if (!source || !confirmRackPlacement(source, slot)) return false;
  const spools = moveRackSpool(state.spools, id, slot, true);
  return commit({ ...state, spools });
}

function renderRackPositionOptions(selected = "") {
  const canSwap = rackSlots.includes(state.spools.find((spool) => spool.id === editingId)?.rackSlot);
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Not on rack";
  const groups = [];
  for (let row = 1; row <= 6; row++) {
    for (const side of ["L", "R"]) {
      const group = document.createElement("optgroup");
      group.label = "Row " + row + " · " + (side === "L" ? "Left" : "Right");
      for (let position = 1; position <= 5; position++) {
        const slot = side + row + "-" + position;
        const occupant = rackOccupant(slot, editingId);
        const option = document.createElement("option");
        option.value = slot;
        option.textContent = slot + (occupant ? (canSwap ? " · Swap with " : " · Occupied: ") + occupant.type + " " + occupant.color + " (" + spoolId(occupant.id) + ")" : "");
        option.disabled = Boolean(occupant) && !canSwap;
        group.append(option);
      }
      groups.push(group);
    }
  }
  fields.rackSlot.replaceChildren(placeholder, ...groups);
  fields.rackSlot.value = rackSlots.includes(selected) && (canSwap || !rackOccupant(selected, editingId)) ? selected : "";
}

function nextRackSlot(slot) {
  if (!rackSlots.includes(slot)) return "";
  return rackSlots.find((next) => next.startsWith(slot.slice(0, 3)) && next[3] > slot[3] && !rackOccupant(next)) ?? "";
}

function renderBrandOptions(selected = "") {
  const brands = getBrands(state);
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose brand";
  const options = brands.map((brand) => {
    const option = document.createElement("option");
    option.value = brand;
    option.textContent = brand;
    return option;
  });
  fields.brand.replaceChildren(placeholder, ...options);
  fields.brand.value = brands.find((brand) => brand.toLowerCase() === normalizeBrand(selected).toLowerCase()) ?? "";
}

function rememberBrand(brand) {
  lastBrand = normalizeBrand(brand);
  try { localStorage.setItem(lastBrandKey, lastBrand); } catch {}
}

function preferredBrand() {
  const brands = getBrands(state);
  const recent = state.spools.find((spool) => spool.brand.trim())?.brand ?? "";
  for (const candidate of [lastBrand, recent, brands.length === 1 ? brands[0] : ""]) {
    const match = brands.find((brand) => brand.toLowerCase() === normalizeBrand(candidate).toLowerCase());
    if (match) return match;
  }
  return "";
}

async function saveBrand(value) {
  const brand = normalizeBrand(value);
  if (!brand || brand.length > 60) {
    notify("Enter a brand name up to 60 characters.");
    return false;
  }
  const existing = getBrands(state).find((item) => item.toLowerCase() === brand.toLowerCase());
  if (existing) {
    rememberBrand(existing);
    return existing;
  }
  const brands = getBrands({ ...state, brands: [...(state.brands ?? []), brand] });
  if (!await commit({ ...state, brands })) return false;
  rememberBrand(brand);
  return brand;
}

function brandInUse(brand) {
  return state.spools.some((spool) => normalizeBrand(spool.brand).toLowerCase() === brand.toLowerCase());
}

function renderBrands() {
  const rows = getBrands(state).map((brand) => {
    const row = document.createElement("div");
    row.className = "brand-row";
    const name = document.createElement("span");
    name.textContent = brand;
    const remove = document.createElement("button");
    const inUse = brandInUse(brand);
    remove.type = "button";
    remove.className = "quiet";
    remove.textContent = inUse ? "In use" : "Remove";
    remove.disabled = inUse;
    remove.setAttribute("aria-label", (inUse ? "In use: " : "Remove brand ") + brand);
    remove.addEventListener("click", async () => {
      if (brandInUse(brand)) return;
      const brands = (state.brands ?? []).filter((item) => normalizeBrand(item).toLowerCase() !== brand.toLowerCase());
      if (await commit({ ...state, brands })) renderBrands();
    });
    row.append(name, remove);
    return row;
  });
  $("brand-list").replaceChildren(...rows);
  $("brands-empty").hidden = rows.length > 0;
}

function closeQuickBrand() {
  $("quick-brand").hidden = true;
  $("quick-brand-name").value = "";
  $("quick-brand-name").setCustomValidity("");
}

function renderSpoolTypeOptions(selected = "") {
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Unspecified";
  const types = getSpoolTypes(state);
  const options = types.map((type) => {
    const option = document.createElement("option");
    option.value = type.name;
    option.textContent = type.name + (type.emptyWeight === null ? "" : " · " + grams.format(type.emptyWeight) + " g empty");
    return option;
  });
  $("spool-type-select").replaceChildren(placeholder, ...options);
  $("spool-type-select").value = types.some((type) => type.name === selected) ? selected : "";
  renderEmptyWeight();
}

function renderEmptyWeight() {
  const type = getSpoolTypes(state).find((type) => type.name === $("spool-type-select").value);
  $("spool-empty-weight").textContent = type ? (type.emptyWeight === null ? "Empty weight not set." : "Empty spool: " + grams.format(type.emptyWeight) + " g.") : "";
}

function resetSpoolTypeEditor() {
  editingSpoolType = null;
  $("spool-type-name").value = "";
  $("spool-type-weight").value = "";
  $("save-spool-type").textContent = "Add type";
  $("cancel-spool-type-edit").hidden = true;
}

function renderSpoolTypes() {
  const rows = getSpoolTypes(state).map((type) => {
    const row = document.createElement("div");
    row.className = "brand-row";
    const label = document.createElement("span");
    label.textContent = type.name + " · " + (type.emptyWeight === null ? "Weight not set" : grams.format(type.emptyWeight) + " g empty");
    const actions = document.createElement("div");
    actions.className = "form-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "quiet";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", "Edit " + type.name);
    edit.addEventListener("click", () => {
      editingSpoolType = type.name;
      $("spool-type-name").value = type.name;
      $("spool-type-weight").value = type.emptyWeight === null ? "" : String(type.emptyWeight);
      $("save-spool-type").textContent = "Save type";
      $("cancel-spool-type-edit").hidden = false;
      $("spool-type-status").textContent = "";
      $("spool-type-name").focus();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "quiet";
    remove.disabled = state.spools.some((spool) => spool.spoolType === type.name);
    remove.textContent = remove.disabled ? "In use" : "Remove";
    remove.setAttribute("aria-label", "Remove " + type.name);
    remove.addEventListener("click", async () => {
      if (saving) return;
      try {
        if (!await commit(removeSpoolType(state, type.name))) {
          $("spool-type-status").textContent = "Could not save. Refresh before retrying.";
          return;
        }
        if (editingSpoolType === type.name) resetSpoolTypeEditor();
        renderSpoolTypes();
        renderSpoolTypeOptions($("spool-type-select").value);
        $("spool-type-status").textContent = type.name + " removed.";
      } catch (error) { $("spool-type-status").textContent = error.message; }
    });
    actions.append(edit, remove);
    row.append(label, actions);
    return row;
  });
  $("spool-type-list").replaceChildren(...rows);
}

function openLists(focusTypes = false) {
  $("brand-form").reset();
  $("brand-status").textContent = "";
  $("spool-type-status").textContent = "";
  resetSpoolTypeEditor();
  renderBrands();
  renderSpoolTypes();
  $("brands-dialog").showModal();
  $(focusTypes ? "spool-type-name" : "new-brand-name").focus();
}

$("spool-type-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  try {
    const weight = $("spool-type-weight").value.trim();
    const name = normalizeBrand($("spool-type-name").value);
    const next = saveSpoolType(state, editingSpoolType, name, weight === "" ? null : Number(weight));
    const selected = $("spool-type-select").value;
    const renamed = selected === editingSpoolType;
    if (!await commit(next)) {
      $("spool-type-status").textContent = "Could not save. Refresh before retrying.";
      return;
    }
    renderSpoolTypeOptions(renamed || !editingSpoolType ? name : selected);
    resetSpoolTypeEditor();
    renderSpoolTypes();
    $("spool-type-status").textContent = name + " saved.";
  } catch (error) { $("spool-type-status").textContent = error.message; }
});
$("cancel-spool-type-edit").addEventListener("click", resetSpoolTypeEditor);
$("spool-type-select").addEventListener("change", renderEmptyWeight);
$("manage-spool-types").addEventListener("click", () => openLists(true));

async function saveQuickBrand() {
  const brand = await saveBrand($("quick-brand-name").value);
  if (!brand) return;
  renderBrandOptions(brand);
  closeQuickBrand();
  fields.color.focus();
}

function openSpool(spool, rackSlot = "") {
  form.reset();
  $("form-status").textContent = "";
  closeQuickBrand();
  for (const key of ["brand", "type", "color"]) fields[key].setCustomValidity("");
  editingId = spool?.id ?? null;
  $("dialog-title").textContent = spool ? "Edit " + spoolId(spool.id) : "Add " + spoolId(state.nextId);
  $("save-another").hidden = Boolean(spool);
  $("remove-spool").hidden = !spool;
  fields.brand.required = !spool || Boolean(spool.brand);
  fields.percent[0].required = !spool || spool.percent !== undefined;
  $("previous-weight").textContent = spool?.percent === undefined && isWeight(spool?.remaining) ?
    "Previously recorded: " + weightText(spool.remaining) + " remaining." : "";
  if (spool) {
    for (const key of ["type", "color"]) fields[key].value = spool[key];
    if (spool.percent !== undefined) fields.percent.value = String(spool.percent);
  }
  renderBrandOptions(spool ? spool.brand : preferredBrand());
  renderSpoolTypeOptions(spool?.spoolType ?? "");
  renderRackPositionOptions(spool?.rackSlot ?? rackSlot);
  $("spool-dialog").showModal();
  (spool || fields.brand.value ? fields.color : fields.brand).focus();
}

form.addEventListener("input", (event) => {
  event.target.setCustomValidity("");
  $("form-status").textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  for (const key of ["brand", "type", "color"]) {
    const field = fields[key];
    if (field.required && !field.value.trim()) {
      field.setCustomValidity("Fill in this field.");
      field.reportValidity();
      return;
    }
  }
  const adding = editingId === null;
  const previous = adding ? undefined : state.spools.find((item) => item.id === editingId);
  const rackSlot = fields.rackSlot.value || null;
  const spool = {
    ...previous, id: editingId ?? state.nextId, color: fields.color.value.trim(),
    brand: fields.brand.value.trim(), type: fields.type.value.trim(), rackSlot
  };
  const spoolType = $("spool-type-select").value;
  if (spoolType) spool.spoolType = spoolType;
  else delete spool.spoolType;
  if (fields.percent.value !== "") spool.percent = Number(fields.percent.value);
  if (!isSpool(spool)) {
    notify("Choose how much filament is remaining.");
    return;
  }
  if (!confirmRackPlacement(previous, rackSlot)) return;
  const placed = adding ? state.spools : moveRackSpool(state.spools, spool.id, rackSlot, true);
  const spools = adding ? [spool, ...state.spools] :
    placed.map((item) => item.id === spool.id ? spool : item);
  const count = adding && state.count ? { checked: [...state.count.checked, spool.id] } : state.count;
  const nextId = state.nextId + Number(adding);
  const brands = getBrands(state);
  if (!await commit({ ...state, spools, brands, count, nextId })) return;
  if (adding) rememberBrand(spool.brand);
  const savedText = "Saved " + spoolId(spool.id) + ".";
  if (event.submitter === $("save-another")) {
    $("dialog-title").textContent = "Add " + spoolId(state.nextId);
    fields.color.value = "";
    for (const option of fields.percent) option.checked = false;
    renderBrandOptions(spool.brand);
    const nextSlot = nextRackSlot(spool.rackSlot);
    renderRackPositionOptions(nextSlot);
    $("form-status").textContent = savedText + (spool.rackSlot && !nextSlot ? " Choose a position for the next spool." : "");
    fields.color.focus();
  } else {
    $("spool-dialog").close();
    notify(savedText);
  }
});

$("remove-spool").addEventListener("click", async () => {
  if (!confirm("Remove " + spoolId(editingId) + " from your shelf?")) return;
  const spools = state.spools.filter((spool) => spool.id !== editingId);
  const count = state.count ? { checked: state.count.checked.filter((id) => id !== editingId) } : null;
  if (await commit({ ...state, spools, brands: getBrands(state), count })) {
    $("spool-dialog").close();
    notify("Spool removed.");
  }
});

$("shelf-tab").addEventListener("click", () => showView("shelf"));
$("count-tab").addEventListener("click", () => showView("count"));
$("rack-tab").addEventListener("click", () => showView("rack"));
$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);
$("add-spool").addEventListener("click", () => openSpool());
$("rack-assignment-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = Number($("rack-spool-select").value);
  if (await setRackPosition(id, activeRackSlot)) {
    $("rack-slot-dialog").close();
    notify("Placed " + spoolId(id) + " in " + activeRackSlot + ".");
  }
});
$("rack-new-spool").addEventListener("click", () => {
  $("rack-slot-dialog").close();
  openSpool(undefined, activeRackSlot);
});
$("brands-button").addEventListener("click", () => openLists());
$("brand-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  const brand = await saveBrand($("new-brand-name").value);
  if (!brand) return;
  renderBrands();
  $("new-brand-name").value = "";
  $("brand-status").textContent = brand + " saved.";
  $("new-brand-name").focus();
});
$("new-brand").addEventListener("click", () => {
  $("quick-brand").hidden = false;
  $("form-status").textContent = "";
  $("quick-brand-name").focus();
});
$("save-quick-brand").addEventListener("click", saveQuickBrand);
$("cancel-quick-brand").addEventListener("click", () => {
  closeQuickBrand();
  fields.brand.focus();
});
$("quick-brand-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    saveQuickBrand();
  }
});
$("start-count").addEventListener("click", async () => {
  if (await commit({ ...state, count: { checked: [] } })) $("finish-count").focus();
});
$("cancel-count").addEventListener("click", async () => {
  if (confirm("Cancel this stocktake and clear its checkmarks?") &&
      await commit({ ...state, count: null })) notify("Stocktake canceled.");
});
$("finish-count").addEventListener("click", async () => {
  const checked = new Set(state.count.checked);
  const pending = state.spools.filter((spool) => !checked.has(spool.id)).map((spool) => spool.id);
  if (pending.length && !confirm("Finish with " + pending.length + " unchecked? They will stay on your shelf.")) return;
  const lastCount = { finishedAt: new Date().toISOString(), checked: checked.size, pending };
  if (await commit({ ...state, count: null, lastCount })) notify("Stocktake saved.");
});

async function loadServerBackups() {
  const { data } = await requestJSON("/api/backups");
  const options = data.map((item) => {
    const option = document.createElement("option");
    option.value = item.name;
    option.textContent = item.kind + " · " + new Date(item.createdAt).toLocaleString();
    return option;
  });
  $("server-backup-select").replaceChildren(...options);
  $("download-server-backup").disabled = options.length === 0;
  $("restore-server-backup").disabled = options.length === 0;
}

$("backup-button").addEventListener("click", async () => {
  $("backup-status").textContent = "";
  $("backup-dialog").showModal();
  if (storageMode === "server" && serverReady) {
    try { await loadServerBackups(); } catch (error) { notify(error.message); }
  }
});

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => $(button.dataset.close).close());
});

function downloadInventory(data, filename = (demo ? "spool-shelf-demo-" : "spool-shelf-") + new Date().toISOString().slice(0, 10) + ".json") {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

$("export").addEventListener("click", async () => {
  try {
    if (storageMode === "server") {
      const { data } = await requestJSON("/api/data");
      if (!isBackup(data)) throw new Error("Could not read the inventory for backup.");
      downloadInventory(data);
    } else {
      if (loadProblem) throw new Error("The saved shelf could not be opened for backup.");
      downloadInventory(state);
    }
  } catch (error) { notify(error.message); }
});

async function restoreInventory(data) {
  if (!isBackup(data)) throw new Error("Choose a valid Spool Shelf backup file.");
  const destination = demo ? "this demo inventory" : storageMode === "server" ? "the shared inventory" : "this browser’s inventory";
  if (!confirm("Replace " + destination + " with " + data.spools.length + " spools?")) return false;
  if (!await commit(data, true)) return false;
  $("backup-dialog").close();
  notify("Inventory restored.");
  return true;
}

$("import-button").addEventListener("click", () => $("import").click());
$("import").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  try { await restoreInventory(JSON.parse(await file.text())); }
  catch { notify("Choose a valid Spool Shelf backup file."); }
});

$("import-browser").addEventListener("click", async () => {
  if (!browserInventory) return;
  try {
    if (await restoreInventory(browserInventory)) {
      browserInventory = null;
      $("import-browser").hidden = true;
      // Preserve the original browser data as a recovery copy.
      try { localStorage.setItem("spool-shelf-server-migrated", "true"); } catch {}
    }
  } catch (error) { notify(error.message); }
});

$("backup-now").addEventListener("click", async () => {
  try {
    await requestJSON("/api/backups", { method: "POST" });
    await loadServerBackups();
    notify("Server backup created.");
  } catch (error) { notify(error.message); }
});
$("download-server-backup").addEventListener("click", async () => {
  const name = $("server-backup-select").value;
  if (!name) return;
  try {
    const { data } = await requestJSON("/api/backups/" + encodeURIComponent(name));
    if (!isBackup(data)) throw new Error("Invalid server backup.");
    downloadInventory(data, name);
  } catch (error) { notify(error.message); }
});
$("restore-server-backup").addEventListener("click", async () => {
  const name = $("server-backup-select").value;
  if (!name) return;
  try {
    const { data } = await requestJSON("/api/backups/" + encodeURIComponent(name));
    await restoreInventory(data);
  } catch (error) { notify(error.message); }
});
$("refresh-shelf").addEventListener("click", () => {
  if (document.querySelector("dialog[open]") && !confirm("Refresh inventory and discard unsaved form entries?")) return;
  location.reload();
});
$("logout").addEventListener("click", async () => {
  try {
    await requestJSON("/api/logout", { method: "POST" });
    location.replace("/login.html");
  } catch (error) { notify(error.message); }
});

$("reset-demo").addEventListener("click", async () => {
  if (!demo || !confirm("Reset the demo examples? Your demo edits will be replaced.")) return;
  if (await commit(demo.createInventory(), true)) {
    rememberBrand("");
    showView("rack");
    notify("Demo examples restored.");
  }
});

if (demo) {
  $("demo-banner").hidden = false;
  $("backup-description").textContent = "Restore replaces your demo inventory.";
  storageStatus("Demo · Changes stay in this browser.");
  render();
} else if (typeof fetch === "function" && location.protocol !== "file:") connectStorage();
else {
  render();
  if (loadProblem) notify("The saved shelf could not be opened. You can restore a backup from the Backup menu.");
}
