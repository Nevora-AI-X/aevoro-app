import type { Metadata } from "next";
import Link from "next/link";
import { Card, Eyebrow, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Confirm your email</Eyebrow>
        <PageTitle>Check your inbox</PageTitle>
      </div>
      <Card className="space-y-4">
        <p>
          We&apos;ve sent a confirmation link to your email. It works once, for 1 hour. Open it to continue to your profile.
        </p>
        <p className="text-sm text-muted">
          Already have an AEVORO account with this email? Then no new email is sent.{" "}
          <Link href="/login" className="text-action underline-offset-4 hover:underline">
            Sign in
          </Link>{" "}
          instead, or{" "}
          <Link href="/forgot-password" className="text-action underline-offset-4 hover:underline">
            reset your password
          </Link>
          .
        </p>
        <p className="text-sm text-muted">
          No email after a few minutes? Check your spam folder, or{" "}
          <Link href="/confirm-email" className="text-action underline-offset-4 hover:underline">
            get a new link
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
