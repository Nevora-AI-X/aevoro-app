import Link from "next/link";
import { FieldError } from "@/components/ui";
import type { FieldErrors } from "@/lib/validation";

function ConsentBox({
  name,
  required,
  defaultChecked,
  errors,
  children,
}: {
  name: string;
  required?: boolean;
  defaultChecked?: boolean;
  errors?: string[];
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="flex cursor-pointer gap-3 rounded-[var(--radius-sm)] border border-line bg-white p-4 has-[:checked]:border-action has-[:checked]:bg-action/5">
        <input
          type="checkbox"
          name={name}
          required={required}
          defaultChecked={defaultChecked}
          aria-invalid={errors?.length ? true : undefined}
          aria-describedby={errors?.length ? `${name}-error` : undefined}
          className="mt-1 size-4 shrink-0 accent-[#0B66D0]"
        />
        <span className="text-sm leading-relaxed">
          {children}
          {required ? (
            <span className="ml-1 font-medium text-muted">Required</span>
          ) : (
            <span className="ml-1 text-muted">Optional</span>
          )}
        </span>
      </label>
      <FieldError errors={errors} id={`${name}-error`} />
    </div>
  );
}

/** Each consent is its own unticked box, stored separately with the notice version. */
export function RegistrationConsents({ errors = {}, values = {} }: { errors?: FieldErrors; values?: Record<string, unknown> }) {
  const on = (k: string) => values[k] === "on";
  return (
    <fieldset className="space-y-3">
      <legend className="font-display text-xl font-normal">Your consents</legend>
      <p className="pb-2 text-sm text-muted">
        Photos of your face are sensitive personal data. We ask for each permission separately, and you can change the
        optional ones at any time in your profile.
      </p>
      <ConsentBox name="consentPrivacy" required defaultChecked={on("consentPrivacy")} errors={errors.consentPrivacy}>
        I have read the{" "}
        <Link href="/privacy" target="_blank" className="text-action underline underline-offset-4">
          AEVORA privacy notice
        </Link>
        .
      </ConsentBox>
      <ConsentBox name="consentImages" required defaultChecked={on("consentImages")} errors={errors.consentImages}>
        AEVORA may take and process photos of my face to describe the visible appearance of my skin, using an AI model
        run for AEVORA by Anthropic in the United States. I can withdraw this at any time.
      </ConsentBox>
      <ConsentBox name="consentReports" required defaultChecked={on("consentReports")} errors={errors.consentReports}>
        AEVORA may store my skin reports and photos so I can see my history and compare reports over time.
      </ConsentBox>
      <ConsentBox name="consentClinic" defaultChecked={on("consentClinic")}>
        Share my skin record with the AEVORA clinic professional I visit, so they can discuss it with me.
      </ConsentBox>
      <ConsentBox name="consentMarketing" defaultChecked={on("consentMarketing")}>
        Send me news and offers from AEVORA by email.
      </ConsentBox>
      <p className="pt-2 text-sm text-muted">
        AEVORA does not use your photos to train AI models, and Anthropic does not either under its terms.
      </p>
    </fieldset>
  );
}
