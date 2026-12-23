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
    </Alert>
  );
}
