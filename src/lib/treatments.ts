// Treatment records: the words used on screens and in reports. Values match the database checks.

export const TREATMENT_AREAS = [
  { value: "whole_face", label: "Whole face" },
  { value: "forehead", label: "Forehead" },
  { value: "under_eyes", label: "Under the eyes" },
  { value: "nose", label: "Nose" },
  { value: "left_cheek", label: "Left cheek" },
  { value: "right_cheek", label: "Right cheek" },
  { value: "chin", label: "Chin" },
  { value: "neck", label: "Neck" },
] as const;

export type TreatmentArea = (typeof TREATMENT_AREAS)[number]["value"];
export type Timing = "before" | "after";

export const TIMING_LABEL: Record<Timing, string> = {
  before: "Before treatment",
  after: "After treatment",
};

export function sessionLabel(treatment: string, sessionNumber: number) {
  return `${treatment}, session ${sessionNumber}`;
}

export function areasText(areas: string[]) {
  const labels = TREATMENT_AREAS.filter((a) => areas.includes(a.value)).map((a) => a.label);
  return labels.length ? labels.join(", ") : "Not recorded";
}

/** A related row that the database API may return as an object or a one-item list. */
export type Embedded<T> = T | T[] | null | undefined;
export function one<T>(value: Embedded<T>): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

/** One treatment visit as the screens show it. */
export type Visit = {
  id: string;
  treatment: string;
  sessionNumber: number;
  performedAt: string;
  clinic: string;
  areas: string[];
  notes: string | null;
  status: "active" | "entered_in_error";
  errorReason: string | null;
  recordedBy: string | null;
  photos: { assessmentId: string; timing: Timing; assessmentNumber: number; assessedAt: string }[];
};

type Row = {
  id: string;
  session_number: number;
  performed_at: string;
  areas: string[];
  notes: string | null;
  status: "active" | "entered_in_error";
  error_reason: string | null;
  treatment_types: { name: string } | null;
  clinics: { name: string } | null;
  clinic_users?: { full_name: string } | null;
  treatment_photos: { assessment_id: string; timing: Timing; skin_assessments: { assessment_number: number; assessed_at: string } | null }[];
};

/** The select used for visits, so every screen reads the same fields. */
export const VISIT_SELECT =
  "id, session_number, performed_at, areas, notes, status, error_reason, treatment_types(name), clinics(name), treatment_photos(assessment_id, timing, skin_assessments(assessment_number, assessed_at))";

export function toVisit(row: Row): Visit {
  return {
    id: row.id,
    treatment: row.treatment_types?.name ?? "Treatment",
    sessionNumber: row.session_number,
    performedAt: row.performed_at,
    clinic: row.clinics?.name ?? "Clinic",
    areas: row.areas,
    notes: row.notes,
    status: row.status,
    errorReason: row.error_reason,
    recordedBy: row.clinic_users?.full_name ?? null,
    photos: row.treatment_photos
      .map((p) => ({
        assessmentId: p.assessment_id,
        timing: p.timing,
        assessmentNumber: p.skin_assessments?.assessment_number ?? 0,
        assessedAt: p.skin_assessments?.assessed_at ?? "",
      }))
      .sort((a, b) => a.assessedAt.localeCompare(b.assessedAt)),
  };
}

/** The newest before photo and the newest after photo of a visit, if it has both. */
export function beforeAfterPair(visit: Visit) {
  const latest = (t: Timing) => visit.photos.filter((p) => p.timing === t).at(-1);
  const before = latest("before");
  const after = latest("after");
  return before && after ? { before: before.assessmentId, after: after.assessmentId } : null;
}
