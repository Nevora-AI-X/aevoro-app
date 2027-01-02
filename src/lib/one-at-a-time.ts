import "server-only";

/** Nothing was started: the same request can simply be sent again. */
export class BusyError extends Error {}

/** Runs a request's heavy work, or throws BusyError. */
export type Turn = <T>(work: () => Promise<T>) => Promise<T>;

/**
 * Lets one piece of heavy work run at a time in each running copy of a server function.
 * Supabase gives a copy 2 seconds of computing in total, shared by every request it is handling, and stops
 * all of them when it is used up. It sends no new requests to a copy that has used half. So work may start
 * only for a request that came in after the last work here was finished. Any other is refused, not kept
 * waiting: it has to reach another copy.
 */
export function oneAtATime() {
  let started = 0;
  let running = false;
  /** Call this when the request comes in, and the result when its work is ready to start. */
  return (): Turn => {
    const seen = running ? -1 : started;
    return async (work) => {
      if (seen !== started) throw new BusyError("busy");
      started++;
      running = true;
      try {
        return await work();
      } finally {
        running = false;
      }
    };
  };
}
