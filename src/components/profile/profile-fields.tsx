import { CONCERNS, COUNTRIES, CUSTOMER_COUNTRY, GENDERS, SKIN_TYPES } from "@/lib/options";
import { Field, FieldError, SelectField, TextArea } from "@/components/ui";
import type { FieldErrors } from "@/lib/validation";

export type ProfileDefaults = {
  fullName?: string;
  age?: number | string;
  gender?: string | null;
  mobile?: string;
  country?: string;
  skinType?: string | null;
  mainConcerns?: string[];
  skincareRoutine?: string | null;
  sensitivities?: string | null;
  previousTreatments?: string | null;
  notes?: string | null;
};

/** Profile questions shared by registration and profile editing. */
export function ProfileFields({
  defaults = {},
  errors = {},
  email,
}: {
  defaults?: ProfileDefaults;
  errors?: FieldErrors;
  email: string;
}) {
  // New customers are in Malaysia; someone who registered from elsewhere keeps their country.
  const countries = COUNTRIES.filter((c) => c.value === CUSTOMER_COUNTRY || c.value === defaults.country);
  const concerns = new Set(defaults.mainConcerns ?? []);
  return (
    <div className="space-y-10">
      <fieldset className="space-y-5">
        <legend className="font-display text-xl font-normal">Personal information</legend>
        <Field label="Full name" name="fullName" autoComplete="name" required defaultValue={defaults.fullName ?? ""} errors={errors.fullName} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Age"
            name="age"
            type="number"
            inputMode="numeric"
            min={18}
            max={120}
            required
            hint="In years. Each report keeps your age on the day of the scan."
            defaultValue={defaults.age ?? ""}
            errors={errors.age}
          />
          <SelectField label="Gender" name="gender" optional options={GENDERS} placeholder="Prefer not to answer" defaultValue={defaults.gender ?? ""} errors={errors.gender} />
        </div>
        <div>
          <p className="block text-sm font-medium">Email</p>
          <p className="mt-2 rounded-[var(--radius-sm)] border border-line bg-surface px-4 py-3 text-base text-muted">{email}</p>
          <p className="mt-1 text-sm text-muted">This is your sign-in email.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Mobile number" name="mobile" type="tel" autoComplete="tel" required placeholder="+60 12-345 6789" defaultValue={defaults.mobile ?? ""} errors={errors.mobile} />
          <SelectField label="Country" name="country" required options={countries} placeholder="Choose your country" defaultValue={defaults.country ?? ""} errors={errors.country} />
        </div>
        <p className="text-sm text-muted">AEVORO is available in Malaysia only for now.</p>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="font-display text-xl font-normal">Your skin</legend>
        <SelectField label="Skin type" name="skinType" optional options={SKIN_TYPES} placeholder="Choose if you know it" defaultValue={defaults.skinType ?? ""} errors={errors.skinType} />
        <div role="group" aria-labelledby="concerns-label" aria-describedby={errors.mainConcerns?.length ? "mainConcerns-error" : undefined}>
          <p id="concerns-label" className="text-sm font-medium">
            Main skin concerns
          </p>
          <p className="mt-1 text-sm text-muted">Choose all that apply.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {CONCERNS.map((c) => (
              <label key={c.value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-sm)] border border-line bg-white px-4 has-[:checked]:border-action has-[:checked]:bg-action/5">
                <input type="checkbox" name="mainConcerns" value={c.value} defaultChecked={concerns.has(c.value)} className="size-4 accent-[#0B66D0]" />
                <span className="text-sm">{c.label}</span>
              </label>
            ))}
          </div>
          <FieldError errors={errors.mainConcerns} id="mainConcerns-error" />
        </div>
        <TextArea label="Current skincare routine" name="skincareRoutine" optional defaultValue={defaults.skincareRoutine ?? ""} errors={errors.skincareRoutine} />
        <TextArea label="Known skin sensitivities" name="sensitivities" optional hint="For example fragrance or retinol. Please leave out illnesses and medicines." defaultValue={defaults.sensitivities ?? ""} errors={errors.sensitivities} />
        <TextArea label="Previous aesthetic treatments" name="previousTreatments" optional defaultValue={defaults.previousTreatments ?? ""} errors={errors.previousTreatments} />
        <TextArea label="Anything else we should know" name="notes" optional hint="Skincare only, please. Health questions come after an analysis, with your separate permission." defaultValue={defaults.notes ?? ""} errors={errors.notes} />
      </fieldset>
    </div>
  );
}

export function profileDefaultsFromValues(values?: Record<string, unknown>): ProfileDefaults | undefined {
  if (!values) return undefined;
  return values as ProfileDefaults;
}
