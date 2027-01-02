import "server-only";

/** Nothing was started: the same request can simply be sent again. */
export class BusyError extends Error {}

/**
 * Lets one piece of heavy work run at a time in each running copy of a server function, and refuses the rest.
 * Supabase gives a copy 2 seconds of computing in total, shared by every request it is handling, and stops
 * all of them when it is used up. It sends no new requests to a copy that has used half, so work done one
 * after the other fits. Waiting here would not help: the refused request has to reach another copy.
 */
export function oneAtATime() {
  let running = false;
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running) throw new BusyError("busy");
    running = true;
    try {
      return await work();
    } finally {
      running = false;
    }
  };
}
