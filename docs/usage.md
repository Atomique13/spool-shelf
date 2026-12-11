# Usage

[Back to README](../README.md)

Add a spool with brand, material, color, and a remaining percentage. Material defaults to PLA. **Save & add another** keeps brand and material and clears color and percentage after a successful save.

Choose a brand from the dropdown. **Brands** in the header lets you add brands before entering spools; **New** beside the dropdown adds one without leaving the spool form. Existing spool brands appear automatically. Unused brands can be removed from the list; brands in use stay available. The list is shared across devices and included in JSON backups.

New spool entries default to the last brand you added or used on this browser, including after a refresh. On first use, the newest spool's brand is selected. Color and percentage start empty; editing a spool keeps that spool's own brand.

**Stocktake** tracks counted and unchecked spools while you walk around the workshop. Edit the percentage when needed, then mark the spool counted. New spools added during a stocktake are counted automatically.

**Statistics** groups the whole inventory by material and color family. Red, Cherry Red, and Lightred combine as Red. PLA, PLA+, and Silk PLA stay separate. Kilograms assume 1 kg per full spool and use the remaining percentage; older entries use their recorded grams. Unknown weights are excluded and flagged.

**Backup** downloads JSON or restores an existing backup. Server mode also offers automatic and manual server backups. Restore replaces the inventory after confirmation. Version 1 percentage and older weight-based backups remain compatible.

## Existing browser inventories

At the same address, choose **Backup → Import browser inventory** after signing in. The original browser copy is preserved. If changing addresses, download a backup at the old address and restore it at the new one.

For an inventory saved at the old Python preview on port 8000, temporarily change Compose to `8000:80` and visit the original address to import it. Browser storage belongs to the protocol, hostname, and port.

The app also works as static files without a backend, using browser-only storage. Static mode has no shared storage or automatic server backups. Offline reloads are not guaranteed.
