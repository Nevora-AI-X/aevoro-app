import Link from "next/link";
import { FieldError } from "@/components/ui";
import { ACKNOWLEDGEMENT, CONSENTS, type ConsentKey } from "@/lib/notice";
import type { FieldErrors } from "@/lib/validation";

function Box({
  name,
  text,
  note,
  required,
  defaultChecked,
  errors,
}: {
  name: string;
  text: string;
  note?: string;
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
          {text} <span className={required ? "font-medium text-muted" : "text-muted"}>{required ? "Required" : "Optional"}</span>
          {note && <span className="mt-1 block text-muted">{note}</span>}
        </span>
      </label>
      <FieldError errors={errors} id={`${name}-error`} />
    </div>
  );
}

/** Having read the notice. Kept apart from the consents, because it isn't one. */
export function Acknowledgement({ defaultChecked, errors }: { defaultChecked?: boolean; errors?: string[] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <Link href="/privacy" target="_blank" className="text-action underline underline-offset-4">
          Read the AEVORO Privacy Notice
        </Link>
      </p>
      <Box name="consentPrivacy" text={ACKNOWLEDGEMENT} required defaultChecked={defaultChecked} errors={errors} />
    </div>
  );
}

/** One unticked box with the exact wording that is stored, and why it is asked. */
export function ConsentBox({ consent, ...box }: { name: string; consent: ConsentKey; required?: boolean; defaultChecked?: boolean; errors?: string[] }) {
  return <Box {...box} text={CONSENTS[consent].wording} note={CONSENTS[consent].why} />;
}

/** Each consent is its own unticked box, stored separately with its wording and the notice version. */
export function RegistrationConsents({ errors = {}, values = {} }: { errors?: FieldErrors; values?: Record<string, unknown> }) {
  const on = (k: string) => values[k] === "on";
  return (
    <div className="space-y-10">
      <fieldset className="space-y-3">
        <legend className="font-display text-xl font-normal">Privacy notice</legend>
        <Acknowledgement defaultChecked={on("consentPrivacy")} errors={errors.consentPrivacy} />
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="font-display text-xl font-normal">Your consents</legend>
        <p className="pb-2 text-sm text-muted">
          We ask for each permission separately. You can change your choices at any time on your Privacy page.
        </p>
        <ConsentBox name="consentImages" consent="image_processing" required defaultChecked={on("consentImages")} errors={errors.consentImages} />
        <ConsentBox name="consentTransfer" consent="overseas_transfer" required defaultChecked={on("consentTransfer")} errors={errors.consentTransfer} />
        <ConsentBox name="consentReports" consent="report_storage" defaultChecked={on("consentReports")} />
        <ConsentBox name="consentMarketing" consent="marketing" defaultChecked={on("consentMarketing")} />
      </fieldset>
    </div>
  );
}
