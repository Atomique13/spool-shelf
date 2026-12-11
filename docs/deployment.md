# Docker setup

[Back to README](../README.md)

## Published image

Set `AUTH_USERNAME` and `AUTH_PASSWORD` directly in [docker-compose.yml](../docker-compose.yml), then:

```sh
docker compose up -d --wait
```

The default [docker-compose.yml](../docker-compose.yml) uses `ghcr.io/atomique13/spool-shelf:latest`. Open http://localhost:8080, or `http://YOUR-SERVER-IP:8080` from your phone on the same network.

To update:

```sh
docker compose pull
docker compose up -d --wait
```

## Local build

On Windows, run:

```powershell
.\test-local.ps1
```

It builds the local image before replacing the container and waits for health. A failed build leaves the existing container running. Local testing uses **admin/admin** at http://localhost:8080, as set in `docker-compose.local.yml`.

On other platforms:

```sh
docker compose -f docker-compose.local.yml up --build -d --wait
```

Both Compose files use port `8080:80` and mount `./data:/app/data`. They manage the same service; use one configuration at a time. Stop a local `npm start` server before running Docker against the same `data/` folder.

## Storage and configuration

Inventory lives in `data/data.json`. Backups run on startup and every six hours (last five retained), before changed imports (last ten), and on manual request (last ten). **Backup → Server backups** offers download and restore. Back up the `data/` folder when backing up the server.

All signed-in devices share this inventory. Refresh to see changes from another device; stale saves are rejected. Sessions expire after 24 hours and require signing in again after a server restart.

Change the host port in Compose if needed. Optional server variables are `DATA_FILE` for a different storage path, `SESSION_SECRET` for session signing, and `TRUST_PROXY=1` when using exactly one trusted HTTPS reverse proxy. Set these in the Compose `environment` section. `PORT` defaults to 3000 for npm and 80 in the image. Keep your deployment credentials in your own Compose copy; data stays out of Git and Docker images.
