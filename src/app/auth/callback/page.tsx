import type { Metadata } from "next";
import { Callback } from "./content";

// The address holds a one-time code, so it is never passed on to other sites.
export const metadata: Metadata = { title: "Signing you in", referrer: "no-referrer" };

export default function CallbackPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16">
      <Callback />
    </main>
  );
}
