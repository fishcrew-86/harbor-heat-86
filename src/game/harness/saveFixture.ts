/** Runs with an in-memory localStorage, so a second simulation really loads what the first one saved */
export function withSavedCareer(run: () => void): void {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  const memory = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memory });
  try {
    run();
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
}
