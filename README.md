# Spool Shelf

Track filament spools, estimate what remains, and check inventory from your phone. Built with vanilla JavaScript and a small Express backend.

[Usage guide](docs/usage.md) · [Docker setup](docs/deployment.md) · [Development](docs/development.md)

## Get started

**With Docker:** copy `.env.example` to `.env`, set your username and password, then run:

```sh
docker compose up -d --wait
```

Open [localhost:8080](http://localhost:8080) and sign in. Inventory and backups are stored in the mounted `data/` folder and shared across devices.

**Local Docker testing:** run `.\test-local.ps1` on Windows. It builds the image and starts the same address with **admin/admin**. See [Docker setup](docs/deployment.md) for other platforms.

## What it does

- Quickly enter spools with brand, material, color, and remaining percentage.
- Keep brand and material when saving another spool.
- Track counted and unchecked spools during a stocktake.
- Total remaining kilograms by material and color family.
- Share inventory across devices with login, backups, and JSON import/export.

Weight estimates assume 1 kg per full spool. Existing browser inventories and older JSON backups remain compatible; see the [usage guide](docs/usage.md).

## Development

With Node.js 22 or later:

```sh
npm ci
npm test
```

Set credentials in `.env`, then use `npm start` for http://localhost:3000. See [Development](docs/development.md) for image builds and CI.
