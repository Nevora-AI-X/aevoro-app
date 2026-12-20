import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>AI Skin Intelligence</Eyebrow>
        <PageTitle>Sign in to your skin record</PageTitle>
      </div>
      <Card>
        <Suspense>
          <LoginForm />
        </Suspense>
      </Card>
    </div>
  );
}
