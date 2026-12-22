import Link from "next/link";
import { FieldError } from "@/components/ui";
import { CONSENTS, type ConsentKey } from "@/lib/notice";
import type { FieldErrors } from "@/lib/validation";

/** One unticked box with its wording in English and Bahasa Malaysia. */
export function ConsentBox({
  name,
  consent,
  required,
  defaultChecked,
  errors,
}: {
  name: string;
  consent: ConsentKey;
  required?: boolean;
  defaultChecked?: boolean;
  errors?: string[];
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
          {CONSENTS[consent].en}
          {required ? (
            <span className="ml-1 font-medium text-muted">Required</span>
          ) : (
            <span className="ml-1 text-muted">Optional</span>
          )}
          <span lang="ms" className="mt-1 block text-muted">
            {CONSENTS[consent].ms}
          </span>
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
        We ask for each permission separately, because face photos are sensitive. Please read the{" "}
        <Link href="/privacy" target="_blank" className="text-action underline underline-offset-4">
          privacy notice
        </Link>{" "}
        first (
        <Link href="/privacy/ms" target="_blank" lang="ms" className="text-action underline underline-offset-4">
          Bahasa Malaysia
        </Link>
        ). You can change the optional ones at any time in your profile.
      </p>
      <ConsentBox name="consentPrivacy" consent="privacy_notice" required defaultChecked={on("consentPrivacy")} errors={errors.consentPrivacy} />
      <ConsentBox name="consentImages" consent="image_processing" required defaultChecked={on("consentImages")} errors={errors.consentImages} />
      <ConsentBox name="consentReports" consent="report_storage" required defaultChecked={on("consentReports")} errors={errors.consentReports} />
      <ConsentBox name="consentTransfer" consent="overseas_transfer" required defaultChecked={on("consentTransfer")} errors={errors.consentTransfer} />
      <ConsentBox name="consentClinic" consent="clinic_sharing" defaultChecked={on("consentClinic")} />
      <ConsentBox name="consentMarketing" consent="marketing" defaultChecked={on("consentMarketing")} />
    </fieldset>
  );
}
