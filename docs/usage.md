# Usage

[Back to README](../README.md)

The [live demo](https://atomique13.github.io/spool-shelf/) starts with example inventory and a populated rack. Try any entry, brand, rack, stocktake, or JSON backup action. Changes stay in your browser, separately from your real inventory; **Reset demo** restores the examples. The demo has no login or automatic server backups.

Add a spool with brand, material, color, and a remaining percentage. Material defaults to PLA. **Save & add another** keeps brand and material and clears color and percentage after a successful save.

Choose a brand from the dropdown. **Lists** in the header lets you add brands before entering spools; **New** beside the dropdown adds one without leaving the spool form. Existing spool brands appear automatically. Unused brands can be removed from the list; brands in use stay available. The list is shared across devices and included in JSON backups.

**Spool type** is an optional choice for the physical reel, separate from filament material. **Lists → Spool types**, or **Manage** beside the picker, lets you add types, edit their names and empty weights in grams, and remove unused types. Starter names include SUNLU Gen 1/2/3, Bambu spool, and Elegoo cardboard; weights are blank until you enter them. Renaming a type updates every assigned spool. **Save & add another** also keeps the selected spool type. Types and assignments are shared across devices and included in backups. Empty weights are reference information; percentage estimates and older recorded filament weights keep their existing values.

New spool entries default to the last brand you added or used on this browser, including after a refresh. On first use, the newest spool's brand is selected. Color and percentage start empty; editing a spool keeps that spool's own brand.

**Stocktake** tracks counted and unchecked spools while you walk around the workshop. Edit the percentage when needed, then mark the spool counted. New spools added during a stocktake are counted automatically.

**Rack** mirrors 2 columns and 6 rows, with 5 spool positions per compartment (60 total). Row 1 is at the top; positions run left to right. `L1-1` means left column, row 1, position 1; `R6-5` is the bottom-right compartment's last position.

Tap a compartment, then an empty position to place an existing spool or add a new one there. Tap an occupied position to edit that spool. You can move it using **Rack position**, or select **Not on rack** to unassign it. Occupied positions cannot be assigned twice. **Save & add another** advances to the next free position in the same compartment, or leaves the position unassigned when no later position is free.

To swap two placed spools, edit one and choose the other spool's occupied **Rack position**. Save and confirm the exchange; both positions change together. Each spool keeps its own brand, material, remaining amount, and stocktake status. A new or unplaced spool can only move to an empty position.

Rack labels show material and remaining amount. Spool drawings show different amounts of wound filament for 0%, 25%, 50%, 75%, and 100%. The 0% estimate keeps a small band of filament color visible for an almost-empty spool. A dashed plus marks a free position; older records without a percentage show a neutral question mark and their recorded grams. Spool IDs remain in the compartment details and inventory.

Existing spools start under **Not on rack** until you place them. Rack positions are shared across devices and included in JSON and server backups; older location notes are preserved. Removing a spool frees its position.

**Statistics** groups the whole inventory by material and color family. Red, Cherry Red, and Lightred combine as Red. PLA, PLA+, and Silk PLA stay separate. Kilograms assume 1 kg per full spool and use the remaining percentage; older entries use their recorded grams. Unknown weights are excluded and flagged.

Spool icons interpret color words and reusable modifiers such as light, dark, pastel, mint, sky, and forest. New combinations like **dark mint green** or **pastel sky blue** work without adding a full-name entry, including joined names such as **lightred**. Shades still total by broad color family. Blue grey is blended as Gray; explicitly separated colors such as Red / Blue are multicolor. Marble, multicolor, transparent, and sparkle finishes have distinct drawings.

The swatch below **Color** previews the inferred shade as you type. Tap it to pick an exact color, or choose **Use automatic** to return to inference. Custom colors are saved with the spool and included in backups; changing the name or saving another spool resets to automatic. Invented marketing names without a recognizable color word, such as **Ocean Mist**, need a manual choice. Previews are approximate and run locally without an external service or API key. Icon corrections do not change statistics grouping.

**Backup** downloads JSON or restores an existing backup. Server mode also offers automatic and manual server backups. Restore replaces the inventory after confirmation. Version 1 percentage and older weight-based backups remain compatible.

## Existing browser inventories

At the same address, choose **Backup → Import browser inventory** after signing in. The original browser copy is preserved. If changing addresses, download a backup at the old address and restore it at the new one.

For an inventory saved at the old Python preview on port 8000, temporarily change Compose to `8000:80` and visit the original address to import it. Browser storage belongs to the protocol, hostname, and port.

The app also works as static files without a backend, using browser-only storage. Static mode has no shared storage or automatic server backups. Offline reloads are not guaranteed.
