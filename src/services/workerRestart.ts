/**
 * A worker's client kept for the whole app, and started anew once its worker
 * broke: cubecore's clients refuse everything after their worker failed (its
 * script not loaded — a blip in the network, a deploy in between), so the one
 * kept is let go at the first refusal that says so, and the next call starts
 * another. What was asked of the broken one stays refused.
 */

/** How cubecore's clients word a worker that failed (not one stopped on purpose, nor a request's own error). */
const FAILED = /^(Solver|Analyzer) worker failed/;
export const workerFailed = (error: unknown): boolean => error instanceof Error && FAILED.test(error.message);

export interface Kept<C> {
  /** The client: the one kept, or a new one. */
  get(): C;
  /** Let the kept one go (after stopping it yourself): the next `get` starts another. */
  drop(): void;
  /** The one kept now, if any. */
  current(): C | null;
}

export function keptClient<C extends object>(start: () => C): Kept<C> {
  let client: C | null = null;
  return {
    get() {
      if (client) return client;
      const made = start();
      const mine: C = new Proxy(made, {
        get(target, key) {
          const value = Reflect.get(target, key, target) as unknown;
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            const result = (value as (...a: unknown[]) => unknown).apply(target, args);
            // (Watched on the side: the caller still gets the refusal.)
            if (result instanceof Promise)
              result.catch((error: unknown) => {
                if (workerFailed(error) && client === mine) client = null;
              });
            return result;
          };
        },
      });
      return (client = mine);
    },
    drop() {
      client = null;
    },
    current: () => client,
  };
}
