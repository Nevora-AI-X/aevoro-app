import type { Metadata } from "next";
import Link from "next/link";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Step 1 of 2 · Account</Eyebrow>
        <PageTitle>Create your AEVORA skin record</PageTitle>
        <p className="text-muted">
          Start with your email and a password. After you confirm your email, you&apos;ll add your profile and
          choose your consents.
        </p>
      </div>
      <Card>
        <SignupForm />
      </Card>
      <p className="text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="text-action underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
