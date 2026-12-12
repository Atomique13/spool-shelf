# Spool Shelf

<img src="assets/icon.svg" width="64" height="64" alt="Spool Shelf icon">

Track filament spools, estimate what remains, and check inventory from your phone. Built with vanilla JavaScript and a small Express backend.

[Try the demo](https://atomique13.github.io/spool-shelf/) · [Usage guide](docs/usage.md) · [Docker setup](docs/deployment.md) · [Development](docs/development.md)

[![Example rack from the Spool Shelf demo](docs/preview.svg)](https://atomique13.github.io/spool-shelf/)

## Get started

**Try it first:** open the demo above—no login needed. It includes example spools and a populated rack. Edits stay in your browser; **Reset demo** restores the examples.

**With Docker:** set your username and password in [docker-compose.yml](docker-compose.yml), then run:

```sh
docker compose up -d --wait
```

Open [localhost:8080](http://localhost:8080) and sign in. Inventory and backups are stored in the mounted `data/` folder and shared across devices.

**Local Docker testing:** run `.\test-local.ps1` on Windows. It builds the image and starts the same address with **admin/admin**. See [Docker setup](docs/deployment.md) for other platforms.

## What it does

- Quickly enter spools with brand, material, color, and remaining percentage.
- Infer icon colors from names and shade modifiers, or pick a custom color.
- Choose saved brands and keep brand/material when saving another spool.
- Manage spool types and their empty weights, then select a type for each spool.
- Track counted and unchecked spools during a stocktake.
- Place, move, or swap spools in a visual rack with 60 positions and remaining-level icons.
- Total remaining kilograms by material and color family.
- Share inventory across devices with login, backups, and JSON import/export.

Weight estimates assume 1 kg per full spool. Existing browser inventories and older JSON backups remain compatible; see the [usage guide](docs/usage.md).

## Development

With Node.js 22 or later:

```sh
npm ci
npm test
```

See [Development](docs/development.md) for running the backend locally, image builds, and CI.
