# E2E guide

Every new admin page needs Playwright coverage. Review the user story and [screen designs](docs/design/admin/README.md) before implementing it. Test the rendered app with Chromium, the Firebase emulators and repeatable local data. Use the same rules when extending a legacy workflow.

## One step, one source of truth

Create one scenario per `e2e/NNN-name/` directory. Commit the spec, generated `README.md` and numbered PNGs under `screenshots/` together. The [admin fixture](e2e/fixtures/admin.ts) provides a signed-in page and a [TestStepHelper](e2e/helpers/test-step-helper.ts) named `steps`.

```ts
import { test, expect, waitForAdmin } from "../fixtures/admin";

test("Open the account", async ({ page, steps }) => {
  steps.setMetadata("Account", "As shop staff I can check my Google access.");
  await page.goto("/account");
  await waitForAdmin(page);
  const main = page.getByRole("main");
  await steps.step("disconnected", {
    description: "Connect Google from the signed-in account",
    target: main,
    verifications: [
      {
        spec: "The Google connection action is enabled",
        check: () =>
          expect(main.getByRole("button", { name: "Connect Google" })).toBeEnabled(),
      },
    ],
  });
  steps.generateDocs();
});
```

Each step runs its DOM checks before comparing pixels and records the same checks and image for the README. A slug describes the state. The helper owns the filename, counter starting at 000 and Markdown. Never hand-number steps, edit the gallery by hand or split a new step between screenshot and documentation helpers. Older tests still use FlowHelper or separate helpers. Migrate those as their screens change.

The [Amazon refresh test](e2e/032-amazon-refresh/032-amazon-refresh.spec.ts) combines the admin fixture with [queued requests](e2e/fixtures/queued-requests.ts) using Playwright's `mergeTests`. Use this combination when a screen submits work to the Functions emulator. It pauses background triggers before the first write so the test can supply deterministic worker events without calling real marketplaces.

## Exact comparisons

- Every visual checkpoint needs a meaningful DOM assertion. Check values, names, selection, focus, disabled reasons and the resulting record or destination. Exercise failures and recovery as well as success.
- Set a **2,000 ms maximum per condition**, including actions and screenshot comparisons. The total scenario budget is separate. Use `waitForAdmin(page)` after a cold start or reload to verify the Firebase identity, signed-in header and history replay separately. Wait for the relevant UI change. Avoid sleeps, generic network-idle waits, retries and arbitrary delays.
- Require zero different pixels and zero color tolerance. Never mask a problem or loosen a comparison. The admin fixture pins the clock, account, locale and software rendering. The shared config pins Chromium, UTC and scale. Use fixed seeds, stable data, local images and controlled service responses. The non-live runner pins the displayed build identifier.
- Capture the entire page body with `target: page.getByRole("main")`. Give the header, open menu, search results and dialogs independent targets. Omit `target` for a full composed view to catch overlap and spacing at desktop and phone widths. Changing a menu link should affect only the menu baseline.
- The [navigation](e2e/026-admin-navigation/README.md), [Today](e2e/027-today/README.md), [Account](e2e/028-account/README.md), [history replay](e2e/029-business-history/README.md) and [opening orders](e2e/030-orders-hover/README.md) scenarios show the pattern. The strict timing and rendering settings apply to these new tests. Existing tests retain their own settings until migrated.

## Run and review

Use the project's Nix shell (`nix develop` or the approved direnv environment). Install dependencies and Playwright Chromium. Run from the project root.

```sh
npm run test:e2e -- 026-admin 027-today 028-account 029-business 030-orders 031-customer 032-amazon
npm run test:e2e -- 027-today --update-snapshots
npm run test:e2e -- 027-today
npm run test:e2e
```

The runner uses the isolated demo project, Firestore on 18080, Auth on 19099 and preview on 14173. It clears the test database, loads a ten-JAN selection from `test-data/firestore-export.json`, builds in emulator mode and runs serially with no retries. The [admin fixture data](e2e/fixtures/admin-data.ts) replaces the emulator contents with six stocked products and 21 orders before each new scenario. The worker restores the shared selection when it exits. Keep those ports dedicated to tests. A bare Playwright command skips that setup.

For a new or deliberately changed state, scope the update to its scenario. Inspect each generated image and the Git diff. Rerun without the update flag. An unexpected pixel change calls for investigation. Use `npm run test:e2e:report` to inspect failures. Keep real Google credentials out of these tests. [Live tests](docs/setup/LIVE_E2E_SETUP.md) run separately.
