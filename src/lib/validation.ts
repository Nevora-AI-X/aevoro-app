import { z } from "zod";
import { CONCERNS, COUNTRIES, CUSTOMER_COUNTRY, GENDERS, SKIN_TYPES } from "./options";

const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

const optionalText = z
  .string()
  .trim()
  .max(1000, "Please keep this under 1,000 characters")
  .optional()
  .transform((v) => (v ? v : undefined));

const optionalChoice = <T extends [string, ...string[]]>(choices: T) =>
  z
    .union([z.enum(choices), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined));

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(120, "Name is too long"),
  // An empty box means "not answered", not age 0.
  age: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.coerce
      .number({ message: "Enter your age in years" })
      .int("Enter your age in whole years")
      .min(18, "AEVORO Skin Intelligence is for people aged 18 and over")
      .max(120, "Enter your age in years"),
  ),
  gender: optionalChoice(values(GENDERS)),
  mobile: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a mobile number with country code, for example +60 12-345 6789"),
  country: z.enum(values(COUNTRIES), { message: "Choose your country" }),
  skinType: optionalChoice(values(SKIN_TYPES)),
  mainConcerns: z
    .array(z.enum(values(CONCERNS)))
    .min(1, "Choose at least one main concern"),
  skincareRoutine: optionalText,
  sensitivities: optionalText,
  previousTreatments: optionalText,
  notes: optionalText,
});

const required = (message: string) => z.literal("on", { message });

export const registrationSchema = profileSchema.extend({
  country: z.literal(CUSTOMER_COUNTRY, { message: "AEVORO is available in Malaysia only for now" }),
  consentPrivacy: required("Please read and accept the privacy notice"),
  consentImages: required("Photo processing consent is needed to analyse your skin"),
  consentReports: required("Report storage consent is needed to keep your skin record"),
  consentTransfer: required("This consent is needed, because AEVORO's systems are in the United States"),
  consentMarketing: z.literal("on").optional(),
  consentClinic: z.literal("on").optional(),
});

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/[0-9]/, "Include a number");

export const signupSchema = z.object({
  email: z.email("Enter a valid email address").max(254),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

/** Reads the shared profile fields out of a submitted form. */
export function profileFields(form: FormData) {
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    fullName: text("fullName"),
    age: text("age"),
    gender: text("gender"),
    mobile: text("mobile"),
    country: text("country"),
    skinType: text("skinType"),
    mainConcerns: form.getAll("mainConcerns").filter((v): v is string => typeof v === "string"),
    skincareRoutine: text("skincareRoutine"),
    sensitivities: text("sensitivities"),
    previousTreatments: text("previousTreatments"),
    notes: text("notes"),
  };
}

export type FieldErrors = Record<string, string[] | undefined>;

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: FieldErrors;
  values?: Record<string, unknown>;
};

export function fieldErrors(error: z.ZodError): FieldErrors {
  return z.flattenError(error).fieldErrors as FieldErrors;
}

/** Only allow redirects back into this site. */
export function safeNext(next: unknown, fallback = "/portal") {
  // Browsers read a backslash as "/" and drop tabs and line breaks, so "/\evil.com" would leave the site.
  if (typeof next !== "string" || !next.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(next)) return fallback;
  const base = "https://aevoro.invalid";
  const url = URL.canParse(next, base) ? new URL(next, base) : null;
  return url?.origin === base && !url.pathname.startsWith("//") ? next : fallback;
}
