"use client";

import { ButtonLink, Card } from "@/components/ui";
import { Top5Editor } from "@/components/top5-editor";
import { formatDateTime } from "@/lib/format";
import { interpretAssessment } from "@/lib/interpret/load";
import { buildPlan } from "@/lib/plan/build";
import type { RoutineSlot } from "@/lib/plan/catalogue";
import { topicsFrom } from "@/lib/questionnaire/select";
import { createClient } from "@/lib/supabase/client";
import { DownloadButton } from "@/components/download-button";
import { fetchPdf } from "@/lib/server-functions";
import { live } from "@/components/live";

const SLOT_LABEL: Record<RoutineSlot, string> = { morning: "Morning", day: "During the day", evening: "Evening" };

/**
 * Top 5 actions, daily routine and lifestyle plan for one analysis.
 * The client sees only the Top 5 a professional has saved: the suggested routine and wording are
 * DRAFT rules until a named professional approves them, so they are shown to staff only, marked
 * as drafts, for the professional to review and edit.
 */
export const ActionPlan = live(async (_query, { id, staff }: { id: string; staff: boolean }) => {
  const supabase = createClient();
  const { data: saved } = await supabase
    .from("action_plans")
    .select("items, version, created_at")
    .eq("assessment_id", id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const items = (saved?.items as string[] | undefined) ?? [];

  if (!staff) {
    if (!items.length) return null;
    return (
      <Card className="space-y-4">
        <h2 className="font-display text-2xl font-light">Your Top 5 actions</h2>
        <p className="text-sm text-muted">From your skin professional, {formatDateTime(saved!.created_at)}.</p>
        <ol className="list-decimal space-y-2 pl-5">
          {items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      </Card>
    );
  }

  const { answers, result } = await interpretAssessment(supabase, id);
  const plan = buildPlan({ result, answers, topics: topicsFrom(answers) });
  return (
    <Card className="space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-light">Plan for the client</h2>
        <p className="text-sm text-muted">
          Suggested from DRAFT rules ({plan.version}) that a named professional has not yet approved. Review and edit before
          saving. The client sees only the Top 5 you save.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <DownloadButton file={() => fetchPdf(id, "insights", "therapist")}>Therapist sheet (PDF)</DownloadButton>
        <DownloadButton file={() => fetchPdf(id, "insights", "client")}>Client insights preview (PDF)</DownloadButton>
        <ButtonLink variant="secondary" href={`/clinic/assessments/coach?id=${id}`}>
          Skin Coach preview
        </ButtonLink>
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">Top 5 actions</h3>
        {saved && <p className="text-sm text-muted">Version {saved.version} saved {formatDateTime(saved.created_at)}.</p>}
        <Top5Editor assessmentId={id} items={items.length ? items : plan.top5.map((a) => a.text)} />
      </div>
      {plan.notes.length > 0 && (
        <ul className="space-y-1 text-sm">
          {plan.notes.map((n) => (
            <li key={n} className="rounded-[var(--radius-md)] border border-demo/40 bg-[#fff6e5] p-3">{n}</li>
          ))}
        </ul>
      )}
      <div className="space-y-3">
        <h3 className="font-medium">Suggested routine (draft)</h3>
        <div className="grid gap-4 md:grid-cols-3">
          {(Object.keys(SLOT_LABEL) as RoutineSlot[]).map((slot) => (
            <div key={slot} className="space-y-2 rounded-[var(--radius-md)] border border-line bg-white p-4">
              <p className="eyebrow">{SLOT_LABEL[slot]}</p>
              {plan.routine[slot].length ? (
                <ol className="space-y-3 text-sm">
                  {plan.routine[slot].map((s) => (
                    <li key={s.key}>
                      <p className="font-medium">
                        {s.category}
                        {s.alreadyUsing ? " (already uses)" : ""}
                      </p>
                      <p className="text-muted">{s.how}</p>
                      <p className="text-muted">Take care: {s.precautions}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Nothing extra.</p>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">Lifestyle (from the client&apos;s answers)</h3>
        {plan.lifestyle.forYou.length + plan.lifestyle.toDiscuss.length === 0 ? (
          <p className="text-sm text-muted">No lifestyle factors from the client&apos;s answers yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {plan.lifestyle.forYou.map((t) => (
              <li key={t.key}>
                <span className="font-medium">{t.title}:</span> {t.text}
              </li>
            ))}
            {plan.lifestyle.toDiscuss.map((t) => (
              <li key={t.key} className="text-muted">
                <span className="font-medium">{t.title} (client not sure, worth discussing):</span> {t.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
});
