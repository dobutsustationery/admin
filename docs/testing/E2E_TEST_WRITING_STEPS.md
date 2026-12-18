# Writing E2E steps

Follow the [E2E guide and working example](../../E2E_GUIDE.md). Use TestStepHelper for new steps and keep assertions with their screenshot.

1. Choose a user story and create its own numbered directory under `e2e/`.
2. Import the admin fixture and set the scenario metadata.
3. Drive each transition and verify the resulting DOM in `steps.step()`. Use a descriptive slug. The helper supplies the number and file extension.
4. Call `steps.generateDocs()` once. Review the [generated example](../../e2e/028-account/README.md).
5. Generate only that scenario’s baselines and rerun it in comparison mode. Commit the spec, README and screenshots.
