export interface SnapshotPatch {
  path: string[];
  value?: any;
  removed?: boolean;
}

// Both are reconstructed by the queue listener rather than inventory replay.
const transient = new Set(["syncQueue", "shopifySync"]);
export function snapshotState(state: any) {
  return Object.fromEntries(
    Object.entries(state).filter(([key]) => !transient.has(key)),
  );
}
const record = (value: any) =>
  value !== null &&
  typeof value === "object" &&
  Object.getPrototypeOf(value) === Object.prototype;

export function snapshotChanges(before: any, after: any): SnapshotPatch[] {
  const patches: SnapshotPatch[] = [];
  function visit(old: any, value: any, path: string[], present: boolean) {
    if (old === value && present) return;
    if (path.length < 3 && record(old) && record(value)) {
      for (const key of new Set([...Object.keys(old), ...Object.keys(value)]))
        visit(old[key], value[key], [...path, key], Object.hasOwn(value, key));
    } else patches.push(present ? { path, value } : { path, removed: true });
  }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (!transient.has(key))
      visit(before[key], after[key], [key], Object.hasOwn(after, key));
  return patches;
}

// `base` is owned by the hydration call that just read it from IndexedDB.
export function applySnapshotChanges(base: any, patches: SnapshotPatch[]) {
  for (const patch of patches) {
    let parent = base;
    for (const key of patch.path.slice(0, -1)) {
      if (!record(parent[key])) parent[key] = {};
      parent = parent[key];
    }
    const key = patch.path[patch.path.length - 1];
    if (patch.removed) delete parent[key];
    else parent[key] = patch.value;
  }
  return base;
}

// Another tab may have changed a path this tab has not changed locally.
// Record this tab's value for that path so its checkpoint remains exact.
export function snapshotPath(state: any, path: string[]): SnapshotPatch {
  let value = state;
  for (const key of path) {
    if (
      value === null ||
      typeof value !== "object" ||
      !Object.hasOwn(value, key)
    )
      return { path, removed: true };
    value = value[key];
  }
  return { path, value };
}
export function enclosingSnapshotChanges(patches: SnapshotPatch[]) {
  return patches.filter(
    (patch, index) =>
      !patches.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          other.path.length <= patch.path.length &&
          other.path.every((key, i) => key === patch.path[i]) &&
          (other.path.length < patch.path.length || otherIndex > index),
      ),
  );
}
