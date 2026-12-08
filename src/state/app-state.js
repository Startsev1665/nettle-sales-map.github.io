export function createAppState(initial) {
  let state = initial;
  const listeners = new Set();
  return { getState: () => state,
    dispatch(patch) { state = { ...state, ...patch }; for (const listener of listeners) listener(state); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
