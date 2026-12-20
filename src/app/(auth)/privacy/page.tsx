import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Alert, Eyebrow, PageTitle } from "@/components/ui";
import { NOTICE_VERSION } from "@/lib/options";

export const metadata: Metadata = { title: "Privacy notice" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl font-light">{title}</h2>
      <div className="space-y-3 leading-relaxed text-ink/90">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <article className="space-y-10">
      <div className="space-y-3">
        <Eyebrow>Version {NOTICE_VERSION}</Eyebrow>
        <PageTitle>Privacy notice</PageTitle>
      </div>

      <Alert tone="demo">
        DRAFT for legal review. This notice is not yet in force and will be checked by a Malaysian privacy lawyer before
        AEVORA accepts real customers. A Bahasa Malaysia version will be published alongside it.
      </Alert>

      <Section title="Who we are">
        <p>
          AEVORA AI Skin Intelligence is run by AEVORA (company name and registration number to be confirmed). For any
          privacy question, contact our Data Protection Officer at the address we will publish here.
        </p>
      </Section>

      <Section title="What we collect">
        <ul className="list-disc space-y-2 pl-5">
          <li>Your name, age, email, mobile number and country.</li>
          <li>Optional details you choose to share: gender, skin type, skin concerns, routine, sensitivities and past treatments.</li>
          <li>The face photos you take for each skin analysis, and the results and reports made from them.</li>
          <li>
            If you link a clinic: the treatments it records for you (which treatment, the date, the areas treated and the
            professional&apos;s notes), and the photos its professionals take before and after a treatment.
          </li>
          <li>Records of your consents, sign-ins and changes to your account, kept for security.</li>
        </ul>
        <p>We do not ask for your identity card number, address or payment details for skin analysis.</p>
      </Section>

      <Section title="Why we use it">
        <p>
          To describe the visible appearance of your skin with an AI model (shown to you as AI observations), show you
          your reports and how they change over time, and keep your account secure. AEVORA describes appearance for cosmetic purposes. It does not diagnose or treat any medical
          condition.
        </p>
      </Section>

      <Section title="Face photos are sensitive">
        <p>
          We treat your face photos and skin results as sensitive personal data. We only process them with your separate,
          explicit consent, which you can withdraw in your profile at any time. Photos are stored privately and are never
          made public.
        </p>
        <p>AEVORA does not use your photos to train AI models.</p>
      </Section>

      <Section title="Who can see it">
        <ul className="list-disc space-y-2 pl-5">
          <li>You, after signing in.</li>
          <li>
            Professionals at the clinic you link with its code, only while clinic sharing is on. Every time they open your
            record, we log who opened it and when. You can stop sharing at any time in your profile; treatments they
            already recorded stay in your history.
          </li>
          <li>A small number of AEVORA administrators, for support and security. Their access is logged.</li>
          <li>
            Service providers who host the platform for us, under contracts that stop them using your data for anything
            else. Your data is stored in Singapore.
          </li>
          <li>
            Anthropic, which runs the AI skin analysis for us in the United States. For each analysis it receives only the
            face part of the photo, never your name, age or contact details. Under its commercial terms it does not use the
            photos to train its AI models, and it deletes them within 30 days unless it must keep them longer to enforce its
            usage policy or by law.
          </li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <ul className="list-disc space-y-2 pl-5">
          <li>Your reports are kept while your account is open, so you can compare them over time. A new analysis never replaces an older one.</li>
          <li>If you don&apos;t sign in for 24 months, we email you. If you still don&apos;t sign in within 30 days, we delete the account.</li>
          <li>When you ask us to delete your account, we finish within 21 days. Deleted data leaves our backups within 7 more days.</li>
          <li>Security records are kept for 24 months. They do not contain your photos or results.</li>
        </ul>
      </Section>

      <Section title="Your rights">
        <p>
          You can see and correct your details, withdraw a consent, ask for a copy of your data in a common format, or ask
          us to delete your account, all from your profile or by contacting us. If a data breach is likely to affect you, we
          will tell you promptly.
        </p>
      </Section>
    </article>
  );
}
