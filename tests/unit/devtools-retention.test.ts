import { describe, expect, it } from "vitest";
import { get } from "svelte/store";
import { devtoolsStore } from "$lib/devtools-middleware";

describe("debug history retention", () => {
  it("keeps action history but releases all except the latest 50 state snapshots", () => {
    devtoolsStore.clear();
    for (let id = 0; id < 2100; id++)
      devtoolsStore.add({
        id,
        timestamp: id,
        action: { type: "test", id },
        state: { id },
      });
    const entries = get(devtoolsStore);
    expect(entries).toHaveLength(2000);
    expect(entries.filter((entry) => entry.state !== undefined)).toHaveLength(
      50,
    );
    expect(entries[0].state).toEqual({ id: 2099 });
    expect(entries[49].state).toEqual({ id: 2050 });
    expect(entries[50].action.id).toBe(2049);
    expect(entries[50].state).toBeUndefined();
    devtoolsStore.clear();
  });
});
