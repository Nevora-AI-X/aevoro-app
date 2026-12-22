// Choices offered on the registration and profile forms. Values match the database checks.

export const CONCERNS = [
  { value: "lines", label: "Lines and wrinkles" },
  { value: "pores", label: "Visible pores" },
  { value: "pigmentation", label: "Spots and pigmentation" },
  { value: "redness", label: "Redness" },
  { value: "breakouts", label: "Breakouts and blemishes" },
  { value: "texture", label: "Uneven texture" },
  { value: "uneven_tone", label: "Uneven skin tone" },
  { value: "oiliness", label: "Shine and oiliness" },
  { value: "under_eye", label: "Under-eye area" },
  { value: "other", label: "Something else" },
] as const;

export const SKIN_TYPES = [
  { value: "normal", label: "Normal" },
  { value: "dry", label: "Dry" },
  { value: "oily", label: "Oily" },
  { value: "combination", label: "Combination" },
  { value: "sensitive", label: "Sensitive" },
  { value: "not_sure", label: "Not sure" },
] as const;

export const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

/** AEVORO takes new customers in Malaysia only for now. The full list below is for clinics and older profiles. */
export const CUSTOMER_COUNTRY = "MY";

export const COUNTRIES = [
  { value: "MY", label: "Malaysia" },
  { value: "SG", label: "Singapore" },
  { value: "ID", label: "Indonesia" },
  { value: "TH", label: "Thailand" },
  { value: "PH", label: "Philippines" },
  { value: "VN", label: "Vietnam" },
  { value: "BN", label: "Brunei" },
  { value: "KH", label: "Cambodia" },
  { value: "MM", label: "Myanmar" },
  { value: "LA", label: "Laos" },
  { value: "CN", label: "China" },
  { value: "HK", label: "Hong Kong" },
  { value: "TW", label: "Taiwan" },
  { value: "JP", label: "Japan" },
  { value: "KR", label: "South Korea" },
  { value: "IN", label: "India" },
  { value: "AE", label: "United Arab Emirates" },
  { value: "SA", label: "Saudi Arabia" },
  { value: "AU", label: "Australia" },
  { value: "NZ", label: "New Zealand" },
  { value: "GB", label: "United Kingdom" },
  { value: "IE", label: "Ireland" },
  { value: "DE", label: "Germany" },
  { value: "FR", label: "France" },
  { value: "NL", label: "Netherlands" },
  { value: "IT", label: "Italy" },
  { value: "ES", label: "Spain" },
  { value: "CH", label: "Switzerland" },
  { value: "US", label: "United States" },
  { value: "CA", label: "Canada" },
] as const;

// Version of the privacy notice and consent wording the customer agreed to.
// Bump on every change to src/lib/notice.ts: customers are then asked to accept the new version.
export const NOTICE_VERSION = "2026-12-draft-4";

export const labelFor = (
  list: readonly { value: string; label: string }[],
  value: string | null | undefined,
) => list.find((o) => o.value === value)?.label ?? "Not given";
