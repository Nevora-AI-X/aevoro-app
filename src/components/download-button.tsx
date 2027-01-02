"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { saveFile } from "@/lib/server-functions";

/** Fetches a private file as the signed-in person, then hands it to the browser's download. */
export function DownloadButton({
  file,
  children,
  label,
  className,
}: {
  file: () => Promise<File>;
  children: ReactNode;
  label?: string;
  /** Replaces the button look, for a plain link look. */
  className?: string;
}) {
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  async function download() {
    setStatus("busy");
    try {
      saveFile(await file());
      setStatus("idle");
    } catch {
      setStatus("failed");
    }
  }
  const shared = { type: "button" as const, onClick: download, disabled: status === "busy", "aria-label": label };
  const text = status === "busy" ? "Preparing…" : children;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      {className ? (
        <button {...shared} className={className}>
          {text}
        </button>
      ) : (
        <Button {...shared} variant="secondary">
          {text}
        </Button>
      )}
      {status === "failed" && (
        <span role="alert" className="text-sm text-error">
          The file couldn&apos;t be prepared. Please try again.
        </span>
      )}
    </span>
  );
}
