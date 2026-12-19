# Baseline screenshots

Use the [E2E guide](../E2E_GUIDE.md) for setup and comparison rules. The runner prepares the local data, browser build and emulator ports.

For example, after an intentional change to Today, run the following commands from the repository root.

```sh
npm run test:e2e -- 027-today --update-snapshots
git status --short e2e/027-today
npm run test:e2e -- 027-today
```

Inspect the generated images, checks and links. Commit the reviewed baselines with the spec and generated README. Never regenerate every screen to fix one feature.
