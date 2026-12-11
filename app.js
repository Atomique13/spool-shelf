"use strict";

const $ = (id) => document.getElementById(id);
const storageKey = "spool-shelf-v1";
const levels = [0, 25, 50, 75, 100];
const modes = ["unknown", "full", "scale", "direct"];
const grams = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const form = $("spool-form");
const fields = form.elements;
const emptyShelf = () => ({ version: 1, nextId: 1, spools: [], count: null, lastCount: null });

let view = "shelf";
let editingId = null;
let toastTimer;
let state = emptyShelf();
let loadProblem = false;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const data = JSON.parse(saved);
    if (!isBackup(data)) throw new Error("Invalid inventory");
    state = data;
  }
} catch {
  loadProblem = true;
}

function isWeight(value, minimum = 0) {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= 100000;
}

function isSpool(spool) {
  if (!spool || !Number.isSafeInteger(spool.id) || spool.id < 1 ||
      !["color", "brand", "type"].every((key) => typeof spool[key] === "string" && spool[key].length <= 60) ||
      !spool.color.trim() || !spool.type.trim() ||
      (spool.location !== undefined && (typeof spool.location !== "string" || spool.location.length > 60))) return false;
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
  const ids = new Set(data.spools.map((spool) => spool.id));
  if (ids.size !== data.spools.length || data.spools.some((spool) => spool.id >= data.nextId)) return false;
  const count = data.count;
  if (count !== null && (!count || !Array.isArray(count.checked) ||
      new Set(count.checked).size !== count.checked.length || !count.checked.every((id) => ids.has(id)))) return false;
  const last = data.lastCount;
  return last === null || (last && typeof last.finishedAt === "string" &&
    Number.isFinite(Date.parse(last.finishedAt)) && Number.isSafeInteger(last.checked) && last.checked >= 0 &&
    Array.isArray(last.pending) && last.pending.every((id) => Number.isSafeInteger(id) && id > 0 && id < data.nextId));
}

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

function commit(next, restore = false) {
  if (loadProblem && !restore) {
    notify("The saved shelf could not be opened. Restore a backup before saving changes.");
    return false;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    notify("Couldn’t save. Check that this browser allows site storage.");
    return false;
  }
  loadProblem = false;
  state = next;
  render();
  return true;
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
  black: "#a7adb9", white: "#f5f7fb", gray: "#aab5c2", grey: "#aab5c2",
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
    [spoolId(spool.id), spool.type, spool.brand, spool.location].filter(Boolean).join(" · ");
  const colorName = spool.color.toLowerCase().split(/[^a-z]+/).find((word) => Object.hasOwn(swatches, word));
  if (colorName) element.querySelector(".spool-icon").style.color = swatches[colorName];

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
    check.addEventListener("click", () => {
      const current = state.count.checked;
      const checked = counted ? current.filter((id) => id !== spool.id) : [...current, spool.id];
      if (commit({ ...state, count: { checked } })) {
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
  $("shelf-view").hidden = view !== "shelf";
  $("count-view").hidden = view !== "count";
  if (view === "count") {
    renderCount();
    return;
  }
  const query = $("search").value.trim().toLowerCase().split(/\s+/);
  const filter = $("filter").value;
  const shown = state.spools.filter((spool) => {
    const searchable = [spoolId(spool.id), spool.color, spool.brand, spool.type, spool.location].join(" ").toLowerCase();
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

function netWeight(gross, tare) {
  return Math.round((gross - tare) * 100) / 100;
}

function renderBrandSuggestions() {
  const brands = new Map();
  for (const { brand } of state.spools) {
    if (brand && !brands.has(brand.toLowerCase())) brands.set(brand.toLowerCase(), brand);
  }
  const options = [...brands.values()].sort((a, b) => a.localeCompare(b)).map((brand) => {
    const option = document.createElement("option");
    option.value = brand;
    return option;
  });
  $("known-brands").replaceChildren(...options);
}

function openSpool(spool) {
  form.reset();
  $("form-status").textContent = "";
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
    for (const key of ["brand", "type", "color"]) fields[key].value = spool[key];
    if (spool.percent !== undefined) fields.percent.value = String(spool.percent);
  }
  renderBrandSuggestions();
  $("spool-dialog").showModal();
  (spool ? fields.color : fields.brand).focus();
}

form.addEventListener("input", (event) => {
  event.target.setCustomValidity("");
  $("form-status").textContent = "";
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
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
  const spool = {
    ...previous, id: editingId ?? state.nextId, color: fields.color.value.trim(),
    brand: fields.brand.value.trim(), type: fields.type.value.trim()
  };
  if (fields.percent.value !== "") spool.percent = Number(fields.percent.value);
  if (!isSpool(spool)) {
    notify("Choose how much filament is remaining.");
    return;
  }
  const spools = adding ? [spool, ...state.spools] :
    state.spools.map((item) => item.id === spool.id ? spool : item);
  const count = adding && state.count ? { checked: [...state.count.checked, spool.id] } : state.count;
  const nextId = state.nextId + Number(adding);
  if (!commit({ ...state, spools, count, nextId })) return;
  const savedText = "Saved " + spoolId(spool.id) + ".";
  if (event.submitter === $("save-another")) {
    $("dialog-title").textContent = "Add " + spoolId(state.nextId);
    fields.color.value = "";
    for (const option of fields.percent) option.checked = false;
    renderBrandSuggestions();
    $("form-status").textContent = savedText;
    fields.color.focus();
  } else {
    $("spool-dialog").close();
    notify(savedText);
  }
});

$("remove-spool").addEventListener("click", () => {
  if (!confirm("Remove " + spoolId(editingId) + " from your shelf?")) return;
  const spools = state.spools.filter((spool) => spool.id !== editingId);
  const count = state.count ? { checked: state.count.checked.filter((id) => id !== editingId) } : null;
  if (commit({ ...state, spools, count })) {
    $("spool-dialog").close();
    notify("Spool removed.");
  }
});

$("shelf-tab").addEventListener("click", () => showView("shelf"));
$("count-tab").addEventListener("click", () => showView("count"));
$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);
$("add-spool").addEventListener("click", () => openSpool());
$("start-count").addEventListener("click", () => {
  if (commit({ ...state, count: { checked: [] } })) $("finish-count").focus();
});
$("cancel-count").addEventListener("click", () => {
  if (confirm("Cancel this stocktake and clear its checkmarks?") &&
      commit({ ...state, count: null })) notify("Stocktake canceled.");
});
$("finish-count").addEventListener("click", () => {
  const checked = new Set(state.count.checked);
  const pending = state.spools.filter((spool) => !checked.has(spool.id)).map((spool) => spool.id);
  if (pending.length && !confirm("Finish with " + pending.length + " unchecked? They will stay on your shelf.")) return;
  const lastCount = { finishedAt: new Date().toISOString(), checked: checked.size, pending };
  if (commit({ ...state, count: null, lastCount })) notify("Stocktake saved.");
});

$("backup-button").addEventListener("click", () => {
  $("backup-status").textContent = "";
  $("backup-dialog").showModal();
});
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => $(button.dataset.close).close());
});
$("export").addEventListener("click", () => {
  if (loadProblem) {
    notify("The saved shelf could not be opened for backup.");
    return;
  }
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "spool-shelf-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});
$("import-button").addEventListener("click", () => $("import").click());
$("import").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!isBackup(data)) throw new Error("Invalid backup");
    if (confirm("Replace this browser’s shelf with " + data.spools.length + " spools from the backup?") &&
        commit(data, true)) {
      $("backup-dialog").close();
      notify("Backup restored.");
    }
  } catch {
    $("backup-dialog").close();
    notify("Choose a valid Spool Shelf backup file.");
  }
});

render();
if (loadProblem) notify("The saved shelf could not be opened. You can restore a backup from the Backup menu.");
