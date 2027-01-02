import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { Eyebrow, PageTitle } from "@/components/ui";
import { RegisterContent } from "./content";

export const metadata: Metadata = { title: "Complete your profile" };

export default function RegisterPage() {
  return (
    <>
      <SiteHeader showNav={false} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-20 pt-10 sm:px-8">
        <div className="mb-8 space-y-3">
          <Eyebrow>Step 2 of 2 · Profile and consents</Eyebrow>
          <PageTitle>Set up your skin record</PageTitle>
          <p className="max-w-2xl text-muted">
            We ask only what helps us understand your skin. Fields marked optional can be left blank and added later.
          </p>
        </div>
        <RegisterContent />
      </main>
    </>
  );
}
