/**
 * Minimal localStorage polyfill for bun:test (Node/Bun test runtime has no
 * DOM). Only what services/*.ts actually use: getItem/setItem/removeItem/clear,
 * and length/key() for code that walks every key (the backup).
 * Import for side effects in any test that touches localStorage.
 */

class MemoryStorage {
  private store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get length(): number {
    return this.store.size;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }
}

// Always ours: newer Bun releases define a global localStorage of their own
// (without clear()), which a "only if missing" check would leave in place.
Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage(), configurable: true, writable: true });
