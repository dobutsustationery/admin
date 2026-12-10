import type { Readable } from "svelte/store";

// Svelte's derived/writable stores notify for object values even when the
// object reference is unchanged. Filter before notifying view subscribers.
export function selectStore<State, Selected>(
  source: Readable<State>,
  select: (state: State) => Selected,
  equal: (a: Selected, b: Selected) => boolean = Object.is,
): Readable<Selected> {
  return {
    subscribe(run, invalidate) {
      let initialized = false;
      let previous: Selected;
      return source.subscribe((state) => {
        const next = select(state);
        if (initialized && equal(previous, next)) return;
        if (initialized) invalidate?.();
        initialized = true;
        previous = next;
        run(next);
      });
    },
  };
}
