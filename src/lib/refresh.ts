let version = 0;
const listeners = new Set<() => void>();

/** Loads the data on the open page again, after a change was saved. */
export function refresh() {
  version += 1;
  for (const tell of listeners) tell();
}

export const refreshCount = () => version;

export function onRefresh(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}
