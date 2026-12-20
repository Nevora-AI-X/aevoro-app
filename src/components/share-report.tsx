"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const look =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-control px-5 text-[13px] font-medium uppercase tracking-[0.12em] text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

/** Whether this browser can hand a PDF file to the device's share sheet. Known only in the browser. */
function browserCanShareFiles() {
  if (typeof navigator.canShare !== "function") return false;
  return navigator.canShare({ files: [new File([new Blob(["%PDF-"])], "probe.pdf", { type: "application/pdf" })] });
}
const noSubscription = () => () => {};

export type ShareContact = {
  /** wa.me number: country code and number, digits only. Null opens WhatsApp to choose a contact. */
  whatsapp: string | null;
  email: string | null;
};

/**
 * Sends a report to the client in one click:
 * - WhatsApp and Email open the app with a ready message holding a secure link (the client signs in to see it);
 * - Share PDF hands the PDF file itself to the device's share sheet (WhatsApp, Mail, AirDrop…), where supported.
 */
export function ShareReport({
  pdfHref,
  fileName,
  message,
  subject,
  contact,
  audience,
}: {
  pdfHref: string;
  fileName: string;
  message: string;
  subject: string;
  contact: ShareContact | null;
  audience: "staff" | "customer";
}) {
  const canShareFiles = useSyncExternalStore(noSubscription, browserCanShareFiles, () => false);
  const [status, setStatus] = useState<"idle" | "preparing" | "again" | "error">("idle");
  const pdf = useRef<Promise<File> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Fetch the PDF once the buttons come into view, so the share sheet can open straight from the tap
  // (Safari only opens it while the tap is fresh).
  useEffect(() => {
    if (!canShareFiles || !box.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        load();
        seen.disconnect();
      }
    });
    seen.observe(box.current);
    return () => seen.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once when visible
  }, [canShareFiles]);

  function load() {
    pdf.current ??= fetch(pdfHref, { credentials: "same-origin" })
      .then((r) => {
        if (!r.ok) throw new Error(`PDF ${r.status}`);
        return r.blob();
      })
      .then((blob) => new File([blob], fileName, { type: "application/pdf" }));
    pdf.current.catch(() => {
      pdf.current = null;
    });
    return pdf.current;
  }

  async function sharePdf() {
    setStatus("preparing");
    try {
      const file = await load();
      await navigator.share({ files: [file], title: subject });
      setStatus("idle");
    } catch (error) {
      const name = (error as Error).name;
      if (name === "AbortError") setStatus("idle");
      else if (name === "NotAllowedError") setStatus("again"); // the tap went stale while the PDF loaded
      else setStatus("error");
    }
  }

  const whatsappHref = contact
    ? `https://wa.me/${contact.whatsapp ?? ""}?text=${encodeURIComponent(message)}`
    : null;
  const mailHref = contact?.email
    ? `mailto:${encodeURIComponent(contact.email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
    : null;

  if (!whatsappHref && !mailHref && !canShareFiles) return null;

  return (
    <div ref={box} className="space-y-3 border-t border-line pt-4">
      <h3 className="font-medium">{audience === "staff" ? "Send to the client" : "Send or save your report"}</h3>
      <div className="flex flex-wrap gap-2">
        {whatsappHref && (
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={look}>
            WhatsApp
          </a>
        )}
        {mailHref && (
          <a href={mailHref} className={look}>
            Email
          </a>
        )}
        {canShareFiles && (
          <button type="button" onClick={sharePdf} disabled={status === "preparing"} className={look}>
            {status === "preparing" ? "Preparing PDF…" : "Share PDF"}
          </button>
        )}
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {status === "again"
          ? "The PDF is ready. Tap Share PDF again."
          : status === "error"
            ? "The PDF couldn't be prepared. Please try again, or use Download PDF."
            : audience === "staff"
              ? [
                  `${mailHref ? "WhatsApp and Email open" : "WhatsApp opens"} a ready message with a secure link. The client signs in to see the report.`,
                  contact?.whatsapp ? "" : "There's no WhatsApp number on the client's profile, so WhatsApp will ask you to choose the contact.",
                  canShareFiles ? "Share PDF sends the file itself, which includes the client's photo, so send it only to the client." : "",
                ]
                  .filter(Boolean)
                  .join(" ")
              : "Share PDF sends the file itself by WhatsApp, email or another app on this device. It includes your photo and details."}
      </p>
    </div>
  );
}
