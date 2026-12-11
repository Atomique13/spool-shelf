# Spool Shelf

A small filament inventory for quick entry and stocktakes on a phone. Plain HTML, CSS, and JavaScript. No build step or runtime dependencies outside the browser.

## Local preview

Open the folder in VS Code and run:

```powershell
python -m http.server 8000 --bind 0.0.0.0
```

Open http://localhost:8000. On Android Chrome, use `http://YOUR-PC-IP:8000` on the same Wi-Fi. Run `ipconfig` to find the PC's IPv4 address. Allow Python on your private network if Windows Firewall prompts. Stop the preview with Ctrl+C.

## Docker

With Docker running, from this folder:

```sh
docker compose up -d --build --wait
```

Open http://localhost:8080 or `http://YOUR-SERVER-IP:8080` from your phone. The container runs Nginx as a non-root user and has a health check.

To change the published port, create `.env` containing `SPOOL_SHELF_PORT=8090`, then run the command again.

```sh
docker compose ps
docker compose logs --tail=50
docker compose down
```

After updating source files, run `docker compose up -d --build --wait` again.

## Inventory and backups

- Material defaults to PLA. Tap 0%, 25%, 50%, 75%, or 100% remaining.
- **Save & add another** keeps brand and material, clears color and percentage, and focuses color.
- **Stocktake** separates counted spools from unchecked spools and saves progress. Editing a spool is separate from marking it counted; new spools added during a stocktake are counted automatically.
- **Statistics** totals the whole inventory by material and color family, regardless of search filters. Red, Cherry Red, and Lightred combine as Red. Materials are compared without case differences; PLA, PLA+, and Silk PLA stay separate. Unrecognized color names stay separate, and multiple recognized colors are grouped as Multicolor.
- Kilograms assume 1 kg per full spool and use the remaining percentage. Three full red PLA spools total 3 kg; three at 50% total 1.5 kg. Older weight-based entries use their recorded grams. Unknown weights are excluded and flagged.
- **Backup** downloads JSON. Restore replaces the inventory in the current browser. Existing version 1 inventories and weight-based backups remain supported.

Data stays in this browser under the `spool-shelf-v1` storage key. Docker serves the app; it does not store or synchronize inventories. Clearing site data removes the inventory. Use regular browsing and download backups.

The protocol, hostname, and port define a separate browser storage area. Before moving from the Python preview to Docker, changing an address, or switching devices, export a backup at the old address and restore it at the new one. There is no guaranteed offline reload support.

## Checks

Node.js is optional and used only for tests:

```sh
node --check app.js
node --test
```

The tests cover color grouping, remaining-weight calculations, unknown weights, statistics rendering, and compatibility with version 1 percentage and weight-based inventories.
