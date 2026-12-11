# Development

[Back to README](../README.md)

Use Node.js 22 or later:

```sh
npm ci
npm test
```

For the backend at http://localhost:3000, set credentials in your shell and run `npm start`. In PowerShell:

```powershell
$env:AUTH_USERNAME = 'admin'
$env:AUTH_PASSWORD = 'admin'
npm start
```

No frontend build is needed. Tests cover storage, login, backup recovery, conflicting saves, browser migration, batch entry, statistics, and older backup compatibility.

## Docker checks

```sh
docker build -t spool-shelf:test .
node scripts/docker-smoke.cjs spool-shelf:test
```

The smoke test checks health, login, saves, backups, runtime files, and persistence after replacing the container. It uses a temporary container and volume and removes both afterward. Your workshop inventory is untouched.

On Windows, `.\test-local.ps1` builds and starts the [local Compose configuration](../docker-compose.local.yml) with the regular `data/` mount for manual testing.

## GitHub image workflow

The Docker workflow runs tests and an AMD64 container check on pull requests, pushes to `main`/`master`, version tags (`v*`), and manual runs. Pull requests do not publish.

Successful push/manual runs publish AMD64 and ARM64 images to `ghcr.io/atomique13/spool-shelf`. Tags include `sha-<full-commit>`, branch names, version and major.minor tags for version releases, and `latest` for the default branch. The workflow uses `GITHUB_TOKEN`, with package-write permission only in the publishing job.

## Demo on GitHub Pages

The Pages workflow publishes the demo on pushes to `main` and manual runs. `node scripts/build-demo.cjs` stages only the public app files in `_site/` and generates the README's rack preview from `demo/demo.js`. No server code, credentials, or workshop data are published. Example data is loaded only by the generated demo page; the normal app starts with your inventory.

The demo opens on the rack and uses separate browser keys for its inventory and last-brand preference. It does not call the backend. Example spools are reproducible so the README preview matches the live demo; reset restores the same starting data.
