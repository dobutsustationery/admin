# E2E verification guidelines

The [project E2E guide](../../E2E_GUIDE.md) defines the rules for new and revised tests. See [Writing E2E steps](E2E_TEST_WRITING_STEPS.md) for the workflow.

Review the generated README alongside the spec. Each screenshot must have a working relative link and checks that verify the state shown. Confirm zero differing pixels, zero color tolerance, a maximum of two seconds per condition and no arbitrary waits. Keep the menu and other shared controls in separate snapshots so an unrelated page never needs a replacement baseline for a navigation change.
