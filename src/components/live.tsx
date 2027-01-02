"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { onRefresh, refreshCount } from "@/lib/refresh";
import { lostRequestSince } from "@/lib/supabase/client";

/** The part of the address after "?". */
export type Query = Record<string, string | undefined>;

/**
 * A part of a page that loads its data in the browser, straight from the database as the signed-in
 * person. `load` runs when the page opens, when its props or the address change, and after refresh().
 * Until the next result is ready the current one stays on screen, so forms keep what was typed.
 * It may call redirect() and notFound(). It is not a component itself, so it can't use hooks.
 */
export function live<P extends object>(load: (query: Query, props: P) => Promise<ReactNode>, loading?: string) {
  const waiting = loading ? <p className="text-muted">{loading}</p> : null;

  function Live({ props }: { props: P }) {
    const search = useSearchParams().toString();
    const version = useSyncExternalStore(onRefresh, refreshCount, refreshCount);
    const [result, setResult] = useState<{ node: ReactNode } | { error: unknown }>({ node: waiting });
    const arrived = useRef(false);
    // Props that are functions, such as link builders, depend only on the others.
    const key = JSON.stringify(props);

    useEffect(() => {
      let current = true;
      const started = Date.now();
      load(Object.fromEntries(new URLSearchParams(search)), props).then(
        (node) => {
          if (!current) return;
          setResult(lostRequestSince(started) ? { error: new Error("The connection was lost while loading") } : { node });
        },
        (error: unknown) => current && setResult({ error }),
      );
      return () => {
        current = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the props
    }, [search, version, key]);

    // The browser looked for the #section of the address before this part was there.
    useEffect(() => {
      if (arrived.current || "error" in result || result.node === waiting) return;
      arrived.current = true;
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }, [result]);

    // Thrown while rendering, so that Next.js follows redirects and shows its "not found" and error pages.
    if ("error" in result) throw result.error;
    return result.node;
  }

  return function LivePart(props: P) {
    return (
      <Suspense fallback={waiting}>
        <Live props={props} />
      </Suspense>
    );
  };
}
