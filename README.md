# Spool Shelf

Filament inventory, quick entry, and stocktakes for the workshop. Plain HTML, CSS, and JavaScript with a small Node/Express backend. No frontend build step.

## Run locally

With Node.js 22 or later installed:

1. Copy `.env.example` to `.env` and set `AUTH_PASSWORD`. Change `AUTH_USERNAME` if desired.
2. Run:

```sh
npm ci
npm start
```

Open http://localhost:3000 and sign in. On Android Chrome, use `http://YOUR-PC-IP:3000` on the same Wi-Fi. Run `ipconfig` to find the PC's IPv4 address. Allow Node.js on your private network if Windows Firewall prompts. Stop the server with Ctrl+C.

## Docker

Set your username and password in `.env` as above, then:

```sh
docker compose up -d --build --wait
```

Open http://localhost:8080 or `http://YOUR-SERVER-IP:8080` from your phone. The container runs the same Node backend as `npm start`. No Nginx or Python is needed.

Compose mounts `./data` for persistent inventory and backups. Edit `8080:80` in `compose.yaml` to change the published port. After updating the source, run the command above again.

```sh
docker compose ps
docker compose logs --tail=50
docker compose down
```

Run one server per data directory: stop the local Node server before starting Docker with the same `data/` folder.

## Storage and backups

The server stores the shared inventory in `data/data.json`. All devices signed into that server use the same inventory. Refresh to see changes made on another device. A stale copy cannot overwrite newer server data; refresh before retrying a conflicting save.

Backups are created on startup and every six hours (last five retained), and before restoring a different inventory (last ten retained). **Backup → Server backups** lets you download or restore these, or create a manual server backup (last ten retained). **Download backup** exports the current inventory as JSON; **Restore backup** accepts existing version 1 percentage and older weight-based backups. Restore replaces the shared inventory and first backs up the previous data.

Keep a copy of the `data/` folder outside the server when backing up the server itself. Inventory, backup files, and `.env` credentials are excluded from Git and Docker images. Sessions expire after 24 hours; restarting the server requires signing in again.

If hosting behind an HTTPS reverse proxy, set `TRUST_PROXY=1` in the server environment when there is exactly one trusted proxy in front of it. Optional `DATA_FILE` changes the inventory path; backups stay alongside it.

## Move an existing browser inventory

When upgrading at the same address, sign in and choose **Backup → Import browser inventory**. This replaces the shared inventory after confirmation and preserves the original browser copy.

If the address or port changes, first download a JSON backup from the old app and restore it on the new server. Browser storage belongs to the protocol, hostname, and port, so the new address cannot read the old address's browser inventory.

For an inventory saved at the old Python preview on port 8000, you can temporarily set Compose to `8000:80` and visit the original address to use **Import browser inventory**.

The files can still be served as a static app, using browser-only storage if no backend is present. That mode has no shared storage or automatic server backups. Neither mode guarantees offline reloads.

## Using the inventory

- Material defaults to PLA. Tap 0%, 25%, 50%, 75%, or 100% remaining.
- **Save & add another** keeps brand and material, clears color and percentage, and focuses color after the save succeeds.
- **Stocktake** separates counted spools from unchecked spools and saves progress. Editing is separate from marking a spool counted; new spools added during a stocktake are counted automatically.
- **Statistics** totals the whole inventory by material and color family. Red, Cherry Red, and Lightred combine as Red. Materials are compared without case differences; PLA, PLA+, and Silk PLA stay separate. Unrecognized color names stay separate; multiple recognized colors are grouped as Multicolor.
- Kilograms assume 1 kg per full spool and use the remaining percentage. Three full red PLA spools total 3 kg; three at 50% total 1.5 kg. Older weight-based entries use their recorded grams. Unknown weights are excluded and flagged.

## Tests

```sh
npm test
```

Tests cover server persistence, login, backups and recovery, conflicting saves, browser migration, failed saves, batch entry, statistics, and older backup compatibility.
