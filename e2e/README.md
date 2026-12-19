# End-to-end tests

Start with the [E2E guide](../E2E_GUIDE.md) for the TestStepHelper API, DOM verifications, exact snapshots, deterministic fixtures and the two-second condition limit.

- [Updating a baseline](BASELINE_SETUP.md)
- [Local images](LOCAL_IMAGES_SETUP.md)
- [Live Google tests](../docs/setup/LIVE_E2E_SETUP.md)
- [Navigation](026-admin-navigation/README.md)
- [Today](027-today/README.md)
- [Account](028-account/README.md)
- [Business history replay](029-business-history/README.md)
- [Opening customer orders](030-orders-hover/README.md)
- [Customer orders](031-customer-orders/README.md)
- [Amazon order refresh](032-amazon-refresh/README.md)

Run `npm run test:e2e` from the repository root for non-live coverage. For a particular scenario use `npm run test:e2e -- 027-today`. The HTML report is available through `npm run test:e2e:report`.

## Troubleshooting

### Emulators Not Starting

Check for other processes on the isolated test ports.

```bash
# Check if ports are in use
lsof -i :18080  # Firestore
lsof -i :19099  # Auth
lsof -i :14000  # Emulator UI
```

### Test Data Not Loading

Verify the test data file exists:

```bash
ls -lh test-data/firestore-export.json
```

### Build Failures

Use the runner to supply the correct project ID, ports and build metadata.

```bash
npm run test:e2e -- 027-today
```

### Browser Installation Issues

Install Chromium in the project shell.

```bash
npx playwright install chromium
```

## Environment Variables

Tests use these environment variables (automatically set):

```
VITE_FIREBASE_ENV=local
VITE_FIREBASE_LOCAL_PROJECT_ID=demo-test-project
VITE_EMULATOR_FIRESTORE_HOST=localhost
VITE_EMULATOR_FIRESTORE_PORT=18080
VITE_EMULATOR_AUTH_HOST=localhost
VITE_EMULATOR_AUTH_PORT=19099
```
