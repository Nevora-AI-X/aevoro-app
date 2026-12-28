"use client";

import { ComparisonView } from "@/components/comparison";
import { Card } from "@/components/ui";
import { loadPhotoSummary } from "@/lib/assessments/summary";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { one, sessionLabel, TIMING_LABEL, type Embedded, type Timing } from "@/lib/treatments";
import { live } from "@/components/live";

type Option = {
  id: string;
  assessment_number: number;
  assessed_at: string;
  treatment_photos: Embedded<{
    timing: Timing;
    treatment_sessions: { session_number: number; treatment_types: { name: string } | null } | null;
  }>;
};

function optionLabel(o: Option) {
  const t = one(o.treatment_photos);
  const visit = t?.treatment_sessions
    ? ` · ${sessionLabel(t.treatment_sessions.treatment_types?.name ?? "Treatment", t.treatment_sessions.session_number)}, ${TIMING_LABEL[t.timing].toLowerCase()}`
    : "";
  return `Skin analysis ${o.assessment_number} · ${formatDateTime(o.assessed_at)}${visit}`;
}

/**
 * Pick any two of a customer's analyses and see them side by side. Used by the customer
 * (their own) and by clinic staff (a client who shares with them).
 */
export const ComparePicker = live(async (_query, {
  customerId,
  a,
  b,
  formAction,
  recordId,
  hrefFor,
}: {
  customerId: string;
  a?: string;
  b?: string;
  /** Where the choice form sends the two ids. */
  formAction: string;
  /** For clinic staff: the client whose page this is. */
  recordId?: string;
  hrefFor: (id: string) => string;
}) => {
  const supabase = createClient();
  const { data } = await supabase
    .from("skin_assessments")
    .select("id, assessment_number, assessed_at, treatment_photos(timing, treatment_sessions(session_number, treatment_types(name)))")
    .eq("customer_id", customerId)
    .eq("status", "completed")
    .order("assessed_at");
  const options = (data ?? []) as unknown as Option[];

  if (options.length < 2) {
    return (
      <Card>
        <p className="text-muted">Two skin analyses are needed for a comparison. There is {options.length === 1 ? "only one" : "none"} so far.</p>
      </Card>
    );
  }

  const ids = new Set(options.map((o) => o.id));
  const first = a && ids.has(a) ? a : options[0].id;
  const latest = options.at(-1)!.id;
  const second = b && ids.has(b) && b !== first ? b : latest !== first ? latest : options[0].id;
  const [left, right] = await Promise.all([loadPhotoSummary(supabase, first), loadPhotoSummary(supabase, second)]);

  return (
    <div className="space-y-6">
      <Card>
        <form action={formAction} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
          {recordId && <input type="hidden" name="id" value={recordId} />}
          {[
            { name: "a", label: "First analysis", value: first },
            { name: "b", label: "Second analysis", value: second },
          ].map((f) => (
            <div key={f.name}>
              <label htmlFor={`compare-${f.name}`} className="block text-sm font-medium">
                {f.label}
              </label>
              <select
                id={`compare-${f.name}`}
                name={f.name}
                defaultValue={f.value}
                className="mt-2 block min-h-12 w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 text-base"
              >
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {optionLabel(o)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-control px-6 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
          >
            Compare
          </button>
        </form>
      </Card>
      {left && right && (
        <Card>
          <ComparisonView a={left} b={right} hrefFor={hrefFor} />
        </Card>
      )}
    </div>
  );
});
