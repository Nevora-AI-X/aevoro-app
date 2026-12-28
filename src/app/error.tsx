"use client";

import { Button } from "@/components/ui";

export default function ErrorPage() {
  return (
    <div role="alert" className="mx-auto w-full max-w-xl space-y-4 px-5 py-16">
      <p className="font-display text-2xl font-light">We couldn&apos;t load this page</p>
      <p className="text-muted">Please check your internet connection and try again. Nothing you saved is lost.</p>
      <Button type="button" onClick={() => location.reload()}>
        Try again
      </Button>
    </div>
  );
}
