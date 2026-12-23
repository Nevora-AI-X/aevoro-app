import type { SupabaseClient } from "@supabase/supabase-js";

/** What goes in the customer's copy, and the column that puts it in order. */
const TABLES = {
  profile_versions: ["customer_profiles", "version"],
  consents: ["customer_consents", "seq"],
  privacy_notices_read: ["notice_acknowledgements", "created_at"],
  skin_analyses: ["skin_assessments", "assessed_at"],
  skin_measurements: ["skin_metrics", "id"],
  skin_observations: ["area_findings", "id"],
  suggestions_to_see_a_doctor: ["referral_flags", "id"],
  care_suggestions: ["treatment_recommendations", "id"],
  care_plans: ["action_plans", "id"],
  face_areas: ["face_areas", "id"],
  face_regions: ["facial_analysis_regions", "id"],
  photos: ["assessment_images", "created_at"],
  pdf_reports: ["report_documents", "generated_at"],
  question_forms: ["consultations", "created_at"],
  answers: ["consultation_answers", "seq"],
  professional_notes: ["consultation_notes", "created_at"],
  treatments: ["treatment_sessions", "performed_at"],
  treatment_photos: ["treatment_photos", "created_at"],
  deletion_requests: ["deletion_requests", "requested_at"],
} as const;

const PAGE = 1000;

// Internal references, which mean nothing to the customer and can point at staff accounts or storage.
const HIDDEN = new Set([
  "customer_id", "created_by", "author_id", "recorded_by", "taken_by", "edited_by", "answered_by", "started_by",
  "error_marked_by", "requested_by", "executed_by", "storage_path", "rule_id", "mask_image_id",
]);

async function rows(db: SupabaseClient, table: string, order: string, customerId: string) {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .eq("customer_id", customerId)
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !HIDDEN.has(key))));
}

/**
 * Everything AEVORO keeps about one customer, for them to download. Pass the customer's own
 * signed-in client: the database's access rules then also limit it to their record.
 */
export async function customerExport(db: SupabaseClient, customer: { id: string; customer_code: string; created_at: string }, email: string) {
  const [views, ...tables] = await Promise.all([
    db.rpc("my_record_views"),
    ...Object.entries(TABLES).map(async ([name, [table, order]]) => [name, await rows(db, table, order, customer.id)] as const),
  ]);
  if (views.error) throw new Error(`Could not read the record views: ${views.error.message}`);
  return {
    about: {
      made_by: "AEVORO AI Skin Intelligence",
      made_at: new Date().toISOString(),
      customer_id: customer.customer_code,
      email,
      account_created_at: customer.created_at,
      not_in_this_file:
        "Photos and PDF reports are separate downloads in the app. AEVORO's internal references and staff names are left out. For technical sign-in records (such as IP addresses), contact AEVORO.",
    },
    ...Object.fromEntries(tables),
    record_opened_by_staff: views.data,
  };
}
