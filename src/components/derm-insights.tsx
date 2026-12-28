"use client";

import { Card } from "@/components/ui";
import type { Concern } from "@/lib/interpret/engine";
import { interpretAssessment } from "@/lib/interpret/load";
import { buildPlan, insightsAreDraft } from "@/lib/plan/build";
import { topicsFrom } from "@/lib/questionnaire/select";
import { createClient } from "@/lib/supabase/client";
import { DownloadButton } from "@/components/download-button";
import { fetchPdf } from "@/lib/server-functions";
import { live } from "@/components/live";

const TAG = { client_confirmed: "You told us", to_check: "Commonly linked, worth checking", client_ruled_out: "Ruled out by your answers" } as const;

function Part({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function ConcernDetails({ c, letter, staff }: { c: Concern; letter: string; staff: boolean }) {
  return (
    <details className="group rounded-[var(--radius-md)] border border-line bg-white p-4">
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <span className="data rounded bg-action px-1.5 text-xs text-white">{c.priority}</span>
        <span className="font-medium">
          {letter}. {c.title}
        </span>
        <span className="ml-auto text-sm text-action group-open:hidden">Show</span>
        <span className="ml-auto hidden text-sm text-action group-open:inline">Hide</span>
      </summary>
      <div className="mt-4 space-y-3">
        <Part title="What the scan saw" items={[c.observation.summary, ...(c.observation.confidenceNote ? [c.observation.confidenceNote] : [])]} />
        <Part title="What this may mean" items={c.science.map((b) => b.text)} />
        <Part title="How it may affect your day" items={c.impact.map((b) => b.text)} />
        <Part title="What may be playing a part" items={c.factors.map((f) => `${TAG[f.status]}: ${f.text}`)} />
        <Part title="Questions for your consultation" items={c.questions.map((b) => b.text)} />
        <Part title="Care focus" items={c.care.map((b) => b.text)} />
        {staff && (
          <>
            <Part title={`Why ${c.priority} (therapist only)`} items={c.priorityReasons} />
            <Part title="Possibilities to rule out (therapist only, not a diagnosis)" items={c.staff.possibilities.map((b) => b.text)} />
            <Part title="Safety and referral (therapist only)" items={[...c.staff.safety, ...c.staff.referral].map((b) => b.text)} />
          </>
        )}
      </div>
    </details>
  );
}

/**
 * Skin & lifestyle insights on screen, one folding panel per concern. Staff always see them,
 * marked as drafts until approved; clients see them only once every block is approved.
 */
export const DermInsights = live(async (_query, { id, staff }: { id: string; staff: boolean }) => {
  const supabase = createClient();
  const { answers, result } = await interpretAssessment(supabase, id);
  const plan = buildPlan({ result, answers, topics: topicsFrom(answers) });
  const draft = insightsAreDraft(result, plan);
  if (!staff && draft) return null;
  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-light">Skin &amp; lifestyle insights</h2>
        {draft && (
          <p className="text-sm text-demo">DRAFT wording, not yet approved by a named professional. Staff only: do not share with the client.</p>
        )}
        {result.summary.mostNoticeable.length > 0 && (
          <p className="text-sm text-muted">Most noticeable: {result.summary.mostNoticeable.join("; ")}.</p>
        )}
      </div>
      {result.medicalCheck.length > 0 && (
        <p className="rounded-[var(--radius-md)] border border-demo/40 bg-[#fff6e5] p-3 text-sm text-demo">
          Medical check advised: {result.medicalCheck.map((m) => `${m.label} (${m.reason})`).join("; ")}.
        </p>
      )}
      <div className="space-y-3">
        {result.concerns.length ? (
          result.concerns.map((c, i) => <ConcernDetails key={c.module} c={c} letter={"ABCDEFGHIJKL"[i]} staff={staff} />)
        ) : (
          <p className="text-sm text-muted">No concern stood out clearly in this photo.</p>
        )}
      </div>
      {!staff && (
        <DownloadButton file={() => fetchPdf(id, "insights", "client")}>Download insights (PDF)</DownloadButton>
      )}
    </Card>
  );
});
