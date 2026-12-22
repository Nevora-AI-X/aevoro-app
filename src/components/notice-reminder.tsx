import Link from "next/link";
import { Alert } from "@/components/ui";

/** Shown until the customer accepts the current privacy notice. Their saved reports stay open to them. */
export function NoticeReminder() {
  return (
    <Alert tone="info">
      We have a new privacy notice. Please read and accept it before your next skin analysis.{" "}
      <Link href="/portal/privacy/notice" className="font-medium text-action underline underline-offset-4">
        Review the new notice
      </Link>
      <span lang="ms" className="mt-1 block text-muted">
        Kami mempunyai notis privasi baharu. Sila baca dan terima notis ini sebelum analisis kulit anda yang seterusnya.
      </span>
    </Alert>
  );
}
